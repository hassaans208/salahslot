<?php

namespace Tests\Feature;

use App\Models\User;
use Firebase\JWT\JWT;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class ClerkTest extends TestCase
{
    use RefreshDatabase;

    private string $privateKey = '';

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'salahslot.clerk.secret_key' => 'sk_test_x',
            'salahslot.clerk.jwks_url' => 'https://clerk.test/.well-known/jwks.json',
            'salahslot.clerk.authorized_parties' => ['https://salahslot.avinertech.cloud'],
        ]);
        $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        openssl_pkey_export($key, $this->privateKey);
        $d = openssl_pkey_get_details($key)['rsa'];
        $b64 = fn ($v) => rtrim(strtr(base64_encode($v), '+/', '-_'), '=');
        Http::fake([
            'clerk.test/.well-known/jwks.json' => Http::response(['keys' => [[
                'kty' => 'RSA', 'kid' => 'k1', 'use' => 'sig', 'alg' => 'RS256', 'n' => $b64($d['n']), 'e' => $b64($d['e']),
            ]]]),
            'api.clerk.com/v1/users/user_new' => Http::response($this->clerkUser('user_new', 'new@example.com', true)),
            'api.clerk.com/v1/users/user_link' => Http::response($this->clerkUser('user_link', 'h@test.com', true)),
            'api.clerk.com/v1/users/user_unv' => Http::response($this->clerkUser('user_unv', 'h@test.com', false)),
            'api.clerk.com/*' => Http::response([], 200),
        ]);
    }

    private function clerkUser(string $id, string $email, bool $verified): array
    {
        return [
            'id' => $id, 'first_name' => 'Ali', 'last_name' => 'Khan', 'primary_email_address_id' => 'e1',
            'email_addresses' => [['id' => 'e1', 'email_address' => $email, 'verification' => ['status' => $verified ? 'verified' : 'unverified']]],
        ];
    }

    private function jwt(string $sub, array $over = []): string
    {
        return JWT::encode(array_merge([
            'sub' => $sub, 'azp' => 'https://salahslot.avinertech.cloud', 'iat' => time(), 'nbf' => time() - 5, 'exp' => time() + 60,
        ], $over), $this->privateKey, 'RS256', 'k1');
    }

    public function test_new_social_user_is_created_and_reused(): void
    {
        $t = $this->postJson('/api/v1/auth/clerk', ['token' => $this->jwt('user_new'), 'device_name' => 'web'])
            ->assertOk()->assertJsonPath('user.email', 'new@example.com')->assertJsonPath('user.name', 'Ali Khan')->json('token');
        $this->assertNotEmpty($t);
        $this->postJson('/api/v1/auth/clerk', ['token' => $this->jwt('user_new'), 'device_name' => 'web'])->assertOk();
        $this->assertSame(1, User::count());
        $this->assertSame('user_new', User::first()->clerk_id);
    }

    public function test_returning_user_is_served_from_local_db_without_clerk_api(): void
    {
        $this->postJson('/api/v1/auth/clerk', ['token' => $this->jwt('user_new'), 'device_name' => 'web'])->assertOk();
        $users = fn () => Http::recorded(fn ($r) => str_contains($r->url(), 'api.clerk.com/v1/users'))->count();
        $before = $users();
        $this->postJson('/api/v1/auth/clerk', ['token' => $this->jwt('user_new'), 'device_name' => 'web'])
            ->assertOk()->assertJsonPath('user.email', 'new@example.com');
        $this->assertSame($before, $users());
    }

    public function test_links_existing_password_account_by_verified_email(): void
    {
        $this->postJson('/api/v1/auth/register', ['name' => 'H', 'email' => 'h@test.com', 'password' => 'secret123', 'device_name' => 'x']);
        $this->postJson('/api/v1/auth/clerk', ['token' => $this->jwt('user_link'), 'device_name' => 'web'])->assertOk()->assertJsonPath('user.id', 1);
        $this->assertSame(1, User::count());
        $this->assertSame('user_link', User::first()->clerk_id);
        // password login still works
        $this->postJson('/api/v1/auth/login', ['email' => 'h@test.com', 'password' => 'secret123', 'device_name' => 'x'])->assertOk();
    }

    public function test_unverified_email_does_not_take_over_existing_account(): void
    {
        $this->postJson('/api/v1/auth/register', ['name' => 'H', 'email' => 'h@test.com', 'password' => 'secret123', 'device_name' => 'x']);
        $this->postJson('/api/v1/auth/clerk', ['token' => $this->jwt('user_unv'), 'device_name' => 'web'])->assertStatus(409);
        $this->assertNull(User::first()->clerk_id);
    }

    public function test_rejects_wrong_origin_expired_and_tampered_tokens(): void
    {
        $this->postJson('/api/v1/auth/clerk', ['token' => $this->jwt('user_new', ['azp' => 'https://evil.test']), 'device_name' => 'w'])->assertStatus(401);
        $this->postJson('/api/v1/auth/clerk', ['token' => $this->jwt('user_new', ['exp' => time() - 3600]), 'device_name' => 'w'])->assertStatus(401);
        $this->postJson('/api/v1/auth/clerk', ['token' => $this->jwt('user_new').'x', 'device_name' => 'w'])->assertStatus(401);
        $this->assertSame(0, User::count());
    }

    public function test_handoff_code_is_single_use_and_redirect_restricted(): void
    {
        $t = $this->postJson('/api/v1/auth/clerk', ['token' => $this->jwt('user_new'), 'device_name' => 'web'])->json('token');
        $this->withToken($t)->postJson('/api/v1/auth/handoff/code', ['redirect_uri' => 'https://evil.test/cb'])->assertStatus(422);
        $r = $this->withToken($t)->postJson('/api/v1/auth/handoff/code', ['redirect_uri' => 'salahslot://auth'])->assertOk();
        $this->assertStringStartsWith('salahslot://auth?code=', $r->json('redirect'));

        $this->app['auth']->forgetGuards();
        $this->postJson('/api/v1/auth/handoff/exchange', ['code' => $r->json('code'), 'device_name' => 'mobile'])
            ->assertOk()->assertJsonPath('user.email', 'new@example.com');
        $this->postJson('/api/v1/auth/handoff/exchange', ['code' => $r->json('code'), 'device_name' => 'mobile'])->assertStatus(422);
    }

    public function test_social_user_can_delete_account_by_typing_delete(): void
    {
        $t = $this->postJson('/api/v1/auth/clerk', ['token' => $this->jwt('user_new'), 'device_name' => 'web'])->json('token');
        $this->withToken($t)->deleteJson('/api/v1/me', ['confirm' => 'nope'])->assertStatus(422);
        $this->withToken($t)->deleteJson('/api/v1/me', ['confirm' => 'DELETE'])->assertOk();
        $this->assertSame(0, User::count());
    }
}
