<?php

namespace App\Services;

use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/** Verifies Clerk session tokens (RS256, JWKS) and reads the user's verified email from the Backend API. */
class ClerkVerifier
{
    public function enabled(): bool
    {
        return (bool) (config('salahslot.clerk.secret_key') && $this->jwksUrl());
    }

    public function jwksUrl(): ?string
    {
        if ($url = config('salahslot.clerk.jwks_url')) {
            return $url;
        }
        // pk_live_<base64("clerk.example.com$")> → https://clerk.example.com/.well-known/jwks.json
        $pk = (string) config('salahslot.clerk.publishable_key');
        $parts = explode('_', $pk, 3);
        if (count($parts) !== 3) {
            return null;
        }
        $host = rtrim((string) base64_decode($parts[2]), '$');

        return $host ? "https://{$host}/.well-known/jwks.json" : null;
    }

    /** @return array<string, mixed> verified claims */
    public function verify(string $jwt): array
    {
        JWT::$leeway = 30;
        $claims = null;
        foreach ([false, true] as $refresh) {      // retry once with fresh keys (key rotation)
            if ($refresh) {
                Cache::forget('clerk:jwks');
            }
            $jwks = Cache::remember('clerk:jwks', 3600, fn () => Http::timeout(10)->get($this->jwksUrl())->throw()->json());
            try {
                $claims = (array) JWT::decode($jwt, JWK::parseKeySet($jwks, 'RS256'));
                break;
            } catch (\Throwable $e) {
                $last = $e;
            }
        }
        if (! $claims) {
            throw new RuntimeException('Invalid Clerk session.');
        }
        $parties = config('salahslot.clerk.authorized_parties');
        if (! empty($claims['azp']) && $parties && ! in_array($claims['azp'], $parties, true)) {
            throw new RuntimeException('Sign-in came from an origin that is not allowed.');
        }
        if (empty($claims['sub'])) {
            throw new RuntimeException('Invalid Clerk session.');
        }

        return $claims;
    }

    /** @return array{id: string, email: ?string, verified: bool, name: string} */
    public function user(string $clerkId): array
    {
        $u = Http::withToken(config('salahslot.clerk.secret_key'))->timeout(10)
            ->get('https://api.clerk.com/v1/users/'.rawurlencode($clerkId))->throw()->json();
        $primary = collect($u['email_addresses'] ?? [])->firstWhere('id', $u['primary_email_address_id'] ?? null);
        $email = isset($primary['email_address']) ? strtolower($primary['email_address']) : null;
        $name = trim(($u['first_name'] ?? '').' '.($u['last_name'] ?? '')) ?: ($u['username'] ?? '') ?: ($email ? strstr($email, '@', true) : 'SalahSlot user');

        return [
            'id' => $u['id'],
            'email' => $email,
            'verified' => ($primary['verification']['status'] ?? null) === 'verified',
            'name' => mb_substr($name, 0, 80),
        ];
    }

    public function deleteUser(string $clerkId): void
    {
        Http::withToken(config('salahslot.clerk.secret_key'))->timeout(10)->delete('https://api.clerk.com/v1/users/'.rawurlencode($clerkId));
    }
}
