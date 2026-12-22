<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/** Thin Kelviq (merchant of record) client: customers, hosted checkout, customer portal, webhook signatures. */
class Kelviq
{
    public function enabled(): bool
    {
        return (bool) config('salahslot.billing.kelviq.server_key');
    }

    private function http(): PendingRequest
    {
        $base = config('salahslot.billing.kelviq.sandbox') ? 'https://sandboxapi.kelviq.com/api/v1' : 'https://api.kelviq.com/api/v1';

        return Http::baseUrl($base)->withToken(config('salahslot.billing.kelviq.server_key'))->acceptJson()->timeout(15);
    }

    /** Our stable id for the user in Kelviq. Created once, then reused. */
    public function ensureCustomer(User $user): string
    {
        if ($user->billing_customer_id) {
            return $user->billing_customer_id;
        }
        $id = 'ss_'.$user->id;
        $res = $this->http()->post('/customers/', ['customerId' => $id, 'email' => $user->email, 'name' => $user->name]);
        // 4xx here usually means it already exists (e.g. a retry); anything 5xx is a real failure.
        if ($res->serverError()) {
            throw new RuntimeException('Billing is unavailable right now. Try again in a minute.');
        }
        $user->forceFill(['billing_customer_id' => $id])->save();

        return $id;
    }

    public function checkout(User $user, string $period, string $successUrl, string $cancelUrl): string
    {
        $res = $this->http()->post('/checkout/', [
            'planIdentifier' => config('salahslot.billing.kelviq.plan'),
            'chargePeriod' => $period,
            'customerId' => $this->ensureCustomer($user),
            'email' => $user->email,
            'lockEmail' => true,
            'successUrl' => $successUrl,
            'cancelUrl' => $cancelUrl,
            'metadata' => ['user_id' => (string) $user->id],
        ]);
        if (! $res->successful() || ! $res->json('checkoutUrl')) {
            report(new RuntimeException('Kelviq checkout failed: '.$res->status().' '.$res->body()));
            throw new RuntimeException('Could not start checkout. Try again in a minute.');
        }

        return $res->json('checkoutUrl');
    }

    public function portal(User $user): string
    {
        $res = $this->http()->post('/portal/session/', ['customerId' => $this->ensureCustomer($user)]);
        if (! $res->successful() || ! $res->json('customerPortalUrl')) {
            throw new RuntimeException('Could not open billing. Try again in a minute.');
        }

        return $res->json('customerPortalUrl').'?token='.rawurlencode((string) $res->json('token'));
    }

    /** HMAC-SHA256 over "{id}.{timestamp}.{raw body}", header "v1,<hex>", max 5 min clock skew. */
    public function validSignature(?string $id, ?string $timestamp, ?string $signature, string $body): bool
    {
        $secret = config('salahslot.billing.kelviq.webhook_secret');
        if (! $secret || ! $id || ! $timestamp || ! $signature || ! ctype_digit($timestamp)) {
            return false;
        }
        if (abs(time() - (int) $timestamp) > 300) {
            return false;
        }
        $expected = hash_hmac('sha256', "$id.$timestamp.$body", $secret);
        foreach (explode(' ', $signature) as $part) {
            if (hash_equals($expected, preg_replace('/^v1,/', '', trim($part)))) {
                return true;
            }
        }

        return false;
    }
}
