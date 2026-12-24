<?php

namespace Tests\Feature;

use App\Mail\TrialNotice;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class TrialNoticeTest extends TestCase
{
    use RefreshDatabase;

    private function trialUser(): array
    {
        $t = $this->postJson('/api/v1/auth/register', ['name' => 'H', 'email' => 'h@test.com', 'password' => 'secret123', 'device_name' => 't'])->json('token');
        $this->withToken($t)->postJson('/api/v1/billing/trial')->assertOk();

        return [$t, User::first()];
    }

    public function test_sends_each_notice_once_at_the_right_time(): void
    {
        Mail::fake();
        $this->trialUser();

        $this->artisan('trials:notify')->expectsOutput('Queued 0 trial emails.');   // day 0: nothing
        $this->travel(28)->days();
        $this->artisan('trials:notify')->expectsOutput('Queued 1 trial emails.');   // 2 days left: 3d
        $this->artisan('trials:notify')->expectsOutput('Queued 0 trial emails.');   // not twice
        $this->travel(36)->hours();
        $this->artisan('trials:notify')->expectsOutput('Queued 1 trial emails.');   // last day
        $this->travel(1)->days();
        $this->artisan('trials:notify')->expectsOutput('Queued 1 trial emails.');   // ended
        $this->artisan('trials:notify')->expectsOutput('Queued 0 trial emails.');

        Mail::assertQueued(TrialNotice::class, 3);
        Mail::assertQueued(TrialNotice::class, fn ($m) => $m->kind === 'ended' && $m->hasTo('h@test.com'));
        $this->assertSame(['3d', 'last', 'ended'], User::first()->trial_notices);
    }

    public function test_no_emails_after_opt_out_or_after_subscribing(): void
    {
        Mail::fake();
        [$t] = $this->trialUser();
        $this->withToken($t)->putJson('/api/v1/me/preferences', ['promo_opt_out' => true])->assertOk()->assertJsonPath('user.promo_opt_out', true);
        $this->travel(28)->days();
        $this->artisan('trials:notify')->expectsOutput('Queued 0 trial emails.');

        User::first()->forceFill(['promo_opt_out' => false, 'plan_status' => 'active', 'plan_ends_at' => null])->save();
        $this->artisan('trials:notify')->expectsOutput('Queued 0 trial emails.');
        Mail::assertNothingQueued();
    }

    public function test_email_renders(): void
    {
        [, $u] = $this->trialUser();
        $html = (new TrialNotice($u->fresh(), '3d'))->render();
        $this->assertStringContainsString('Keep Pro, $3/month', $html);
        $this->assertStringContainsString('/?pro=1', $html);
        $this->assertStringContainsString('Stop offers and trial emails', $html);
    }
}
