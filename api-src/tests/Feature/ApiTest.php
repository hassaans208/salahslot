<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ApiTest extends TestCase
{
    use RefreshDatabase;

    private function team(): array
    {
        return [
            'name' => 'Core team',
            'data' => [
                'length' => 30,
                'opts' => ['before' => 0, 'after' => 20, 'jumuah' => true, 'ramadan' => false, 'weekendOff' => true],
                'members' => [[
                    'name' => 'Hassaan', 'city' => 'Lahore, Pakistan', 'prays' => true, 'method' => 'Karachi',
                    'madhab' => 'Hanafi', 'start' => '09:00', 'end' => '18:00', 'weekend' => ['Sat', 'Sun'],
                ]],
            ],
        ];
    }

    private function token(string $email = 'a@test.com'): string
    {
        return $this->postJson('/api/v1/auth/register', [
            'name' => 'A', 'email' => $email, 'password' => 'secret123', 'device_name' => 'test',
        ])->assertCreated()->json('token');
    }

    public function test_register_login_me_logout(): void
    {
        $this->token();
        $login = $this->postJson('/api/v1/auth/login', ['email' => 'A@test.com', 'password' => 'secret123', 'device_name' => 'web'])
            ->assertOk()->json('token');
        $this->withToken($login)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.email', 'a@test.com');
        $this->withToken($login)->postJson('/api/v1/auth/logout')->assertOk();
        $this->assertDatabaseCount('personal_access_tokens', 1); // the register token remains
    }

    public function test_wrong_password_rejected(): void
    {
        $this->token();
        $this->postJson('/api/v1/auth/login', ['email' => 'a@test.com', 'password' => 'nope', 'device_name' => 'x'])
            ->assertStatus(422);
    }

    public function test_team_crud_and_ownership(): void
    {
        $a = $this->token('a@test.com');
        $b = $this->token('b@test.com');

        $id = $this->withToken($a)->postJson('/api/v1/teams', $this->team())->assertCreated()->json('data.id');
        $this->withToken($a)->getJson('/api/v1/teams')->assertOk()->assertJsonCount(1, 'data');

        $this->app['auth']->forgetGuards();
        $this->withToken($b)->getJson("/api/v1/teams/$id")->assertNotFound();

        $this->app['auth']->forgetGuards();
        $payload = $this->team();
        $payload['name'] = 'Renamed';
        $this->withToken($a)->putJson("/api/v1/teams/$id", $payload)->assertOk()->assertJsonPath('data.name', 'Renamed');
        $this->withToken($a)->deleteJson("/api/v1/teams/$id")->assertOk();
    }

    public function test_validation_rejects_bad_member(): void
    {
        $t = $this->token();
        $bad = $this->team();
        $bad['data']['members'][0]['start'] = '25:00';
        $this->withToken($t)->postJson('/api/v1/teams', $bad)->assertStatus(422);
    }

    public function test_share_link_is_public_read_only(): void
    {
        $t = $this->token();
        $id = $this->withToken($t)->postJson('/api/v1/teams', $this->team())->json('data.id');
        $token = $this->withToken($t)->postJson("/api/v1/teams/$id/share")->json('data.share_token');

        $this->app['auth']->forgetGuards();
        $this->getJson("/api/v1/shared/$token")->assertOk()->assertJsonPath('data.name', 'Core team');
    }

    public function test_guest_cannot_access_teams(): void
    {
        $this->getJson('/api/v1/teams')->assertUnauthorized();
    }

    public function test_delete_account_removes_teams(): void
    {
        $t = $this->token();
        $this->withToken($t)->postJson('/api/v1/teams', $this->team());
        $this->withToken($t)->deleteJson('/api/v1/me', ['password' => 'secret123'])->assertOk();
        $this->assertSame(0, User::count());
        $this->assertDatabaseCount('teams', 0);
    }
}
