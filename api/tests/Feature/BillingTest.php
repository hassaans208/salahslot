<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class BillingTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'salahslot.billing.kelviq.server_key' => 'kq_test_server',
            'salahslot.billing.kelviq.webhook_secret' => 'kq_whsec_test',
            'salahslot.billing.kelviq.plan' => 'salahslot-pro',
            'salahslot.billing.kelviq.sandbox' => true,
            'salahslot.frontend_url' => 'https://app.test',
        ]);
    }

    private function token(): string
    {
        return $this->postJson('/api/v1/auth/register', [
            'name' => 'H', 'email' => 'h@test.com', 'password' => 'secret123', 'device_name' => 'test',
        ])->assertCreated()->json('token');
    }

    private function team(int $members = 1): array
    {
        $m = ['name' => 'P', 'city' => 'Lahore, Pakistan', 'prays' => true, 'method' => 'Karachi', 'madhab' => 'Hanafi', 'start' => '09:00', 'end' => '18:00', 'weekend' => ['Sat', 'Sun']];

        return ['name' => 'Team', 'data' => [
            'length' => 30,
            'opts' => ['before' => 0, 'after' => 20, 'jumuah' => true, 'ramadan' => false, 'weekendOff' => true],
            'members' => array_fill(0, $members, $m),
        ]];
    }

    private function webhook(array $event, ?string $secret = 'kq_whsec_test', string $id = 'evt-1')
    {
        $body = json_encode($event);
        $ts = (string) time();
        $sig = 'v1,'.hash_hmac('sha256', "$id.$ts.$body", (string) $secret);

        return $this->call('POST', '/api/v1/billing/webhook', [], [], [], [
            'CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json',
            'HTTP_WEBHOOK_ID' => $id, 'HTTP_WEBHOOK_TIMESTAMP' => $ts, 'HTTP_WEBHOOK_SIGNATURE' => $sig,
        ], $body);
    }

    private function sub(string $type, string $status, ?string $endDate = null): array
    {
        return ['id' => 'evt', 'type' => $type, 'created_at' => now()->toIso8601String(), 'data' => ['object' => [
            'status' => $status, 'recurrence' => 'MONTHLY',
            'plan' => ['identifier' => 'salahslot-pro', 'name' => 'Pro'],
            'customer' => ['id' => 'uuid-1', 'customer_id' => 'ss_1'],
            'billing_period_end_time' => now()->addMonth()->toIso8601String(),
            'end_date' => $endDate,
        ]]];
    }

    public function test_free_plan_limits_teams_and_members(): void
    {
        $t = $this->token();
        $this->withToken($t)->getJson('/api/v1/me')->assertJsonPath('user.plan.name', 'free')->assertJsonPath('user.plan.limits.teams', 3);
        for ($i = 0; $i < 3; $i++) {
            $this->withToken($t)->postJson('/api/v1/teams', $this->team())->assertCreated();
        }
        $this->withToken($t)->postJson('/api/v1/teams', $this->team())->assertStatus(402)->assertJsonPath('code', 'upgrade_required');

        $id = User::first()->teams()->first()->id;
        $this->withToken($t)->putJson("/api/v1/teams/$id", $this->team(9))->assertStatus(402);
        $this->withToken($t)->putJson("/api/v1/teams/$id", $this->team(8))->assertOk();
    }

    public function test_webhook_upgrades_and_downgrades(): void
    {
        $t = $this->token();
        $this->webhook($this->sub('subscription.created', 'active'))->assertOk();
        $u = User::first();
        $this->assertTrue($u->isPro());
        $this->assertSame('ss_1', $u->billing_customer_id);
        $this->withToken($t)->getJson('/api/v1/me')->assertJsonPath('user.plan.name', 'pro')->assertJsonPath('user.plan.limits.teams', 50);
        for ($i = 0; $i < 4; $i++) {
            $this->withToken($t)->postJson('/api/v1/teams', $this->team(20))->assertCreated();
        }

        // Scheduled cancellation keeps Pro until the end date
        $this->webhook($this->sub('subscription.updated', 'active', now()->addDays(10)->toIso8601String()), id: 'evt-2')->assertOk();
        $this->assertTrue($u->fresh()->isPro());

        $this->webhook($this->sub('subscription.cancelled', 'canceled', now()->subMinute()->toIso8601String()), id: 'evt-3')->assertOk();
        $this->assertFalse($u->fresh()->isPro());
    }

    public function test_webhook_rejects_bad_signature_and_ignores_duplicates(): void
    {
        $this->token();
        $this->webhook($this->sub('subscription.created', 'active'), 'wrong-secret')->assertStatus(401);
        $this->assertFalse(User::first()->isPro());

        $this->webhook($this->sub('subscription.created', 'active'), id: 'evt-9')->assertOk();
        User::first()->forceFill(['plan' => 'free'])->save();
        $this->webhook($this->sub('subscription.created', 'active'), id: 'evt-9')->assertJsonPath('duplicate', true);
        $this->assertFalse(User::first()->isPro());
    }

    public function test_checkout_creates_customer_and_returns_url(): void
    {
        Http::fake([
            'sandboxapi.kelviq.com/api/v1/customers/' => Http::response(['customerId' => 'ss_1'], 201),
            'sandboxapi.kelviq.com/api/v1/checkout/' => Http::response(['checkoutUrl' => 'https://www.kelviq.com/checkout/cs_1', 'checkoutSessionId' => 'cs_1']),
        ]);
        $t = $this->token();
        $this->withToken($t)->postJson('/api/v1/billing/checkout', ['period' => 'yearly', 'return' => '/'])
            ->assertOk()->assertJsonPath('url', 'https://www.kelviq.com/checkout/cs_1');
        $this->assertSame('ss_1', User::first()->billing_customer_id);
        Http::assertSent(fn ($r) => str_ends_with($r->url(), '/checkout/')
            && $r['chargePeriod'] === 'YEARLY' && $r['customerId'] === 'ss_1' && $r['planIdentifier'] === 'salahslot-pro'
            && $r['successUrl'] === 'https://app.test/?upgraded=1' && $r->hasHeader('Authorization', 'Bearer kq_test_server'));
    }

    public function test_free_trial_once_without_card_then_expires(): void
    {
        $t = $this->token();
        $this->withToken($t)->getJson('/api/v1/me')->assertJsonPath('user.plan.trial_available', true);
        $this->withToken($t)->postJson('/api/v1/billing/trial')->assertOk()
            ->assertJsonPath('user.plan.name', 'pro')->assertJsonPath('user.plan.trial', true)->assertJsonPath('user.plan.trial_available', false);
        $this->withToken($t)->postJson('/api/v1/billing/trial')->assertStatus(409);

        $this->travel(31)->days();
        $u = User::first();
        $this->assertFalse($u->isPro());
        $this->withToken($t)->postJson('/api/v1/billing/trial')->assertStatus(409); // still only once
        $this->withToken($t)->getJson('/api/v1/me')->assertJsonPath('user.plan.name', 'free')->assertJsonPath('user.plan.trial_available', false);
    }

    public function test_paying_during_trial_switches_to_paid_pro(): void
    {
        $t = $this->token();
        $this->withToken($t)->postJson('/api/v1/billing/trial')->assertOk();
        $this->webhook($this->sub('subscription.created', 'active'), id: 'evt-trial')->assertOk();
        $u = User::first();
        $this->assertTrue($u->isPro());
        $this->assertFalse($u->onTrial());
        $this->assertNull($u->plan_ends_at);
    }
}
