<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Kelviq;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use RuntimeException;

/** SalahSlot Pro via Kelviq: hosted checkout, customer portal and the subscription webhook. */
class BillingController extends Controller
{
    public function __construct(private Kelviq $kelviq) {}

    public function checkout(Request $request): JsonResponse
    {
        abort_unless($this->kelviq->enabled(), 503, 'Payments are not set up yet.');
        $v = $request->validate(['period' => ['required', 'in:monthly,yearly'], 'return' => ['nullable', 'string', 'max:200']]);
        $user = $request->user();
        if ($user->isPro() && ! $user->onTrial()) { // trial users can subscribe early
            return response()->json(['message' => 'You already have Pro.'], 409);
        }
        $front = rtrim(config('salahslot.frontend_url'), '/');
        $path = str_starts_with($v['return'] ?? '', '/') && ! str_starts_with($v['return'], '//') ? $v['return'] : '/';
        try {
            $url = $this->kelviq->checkout($user, strtoupper($v['period']), $front.'/?upgraded=1', $front.$path);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 502);
        }

        return response()->json(['url' => $url]);
    }

    /** One free month of Pro per account, no card. Falls back to free when it ends. */
    public function trial(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user->trial_used_at || $user->isPro()) {
            return response()->json(['message' => $user->isPro() ? 'You already have Pro.' : 'Your free trial has already been used.'], 409);
        }
        $days = (int) config('salahslot.billing.trial_days');
        $user->forceFill([
            'plan' => 'pro', 'plan_status' => 'trial', 'plan_period' => null,
            'plan_renews_at' => null, 'plan_ends_at' => now()->addDays($days), 'trial_used_at' => now(),
        ])->save();

        return response()->json(['user' => $user->toApi()]);
    }

    public function portal(Request $request): JsonResponse
    {
        abort_unless($this->kelviq->enabled(), 503, 'Payments are not set up yet.');
        try {
            return response()->json(['url' => $this->kelviq->portal($request->user())]);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 502);
        }
    }

    public function webhook(Request $request): JsonResponse
    {
        $body = $request->getContent();
        $id = $request->header('webhook-id');
        if (! $this->kelviq->validSignature($id, $request->header('webhook-timestamp'), $request->header('webhook-signature'), $body)) {
            return response()->json(['message' => 'Invalid signature'], 401);
        }
        // Retries carry the same webhook-id: process each event once.
        if (! Cache::add('kelviq:wh:'.$id, 1, now()->addDays(3))) {
            return response()->json(['ok' => true, 'duplicate' => true]);
        }

        $event = json_decode($body, true) ?: [];
        $type = (string) ($event['type'] ?? '');
        $sub = $event['data']['object'] ?? [];
        if (! str_starts_with($type, 'subscription.') || ($sub['plan']['identifier'] ?? null) !== config('salahslot.billing.kelviq.plan')) {
            return response()->json(['ok' => true, 'ignored' => true]);
        }

        $customerId = $sub['customer']['customer_id'] ?? null;
        $user = $customerId ? User::where('billing_customer_id', $customerId)->first() : null;
        if (! $user && preg_match('/^ss_(\d+)$/', (string) $customerId, $m)) {
            $user = User::find($m[1]);
        }
        if (! $user) {
            report(new RuntimeException("Kelviq webhook for unknown customer: $customerId"));

            return response()->json(['ok' => true, 'unknown_customer' => true]);
        }

        $status = strtolower((string) ($sub['status'] ?? ''));
        $time = fn ($v) => $v ? Carbon::parse($v) : null;
        $user->forceFill([
            'billing_customer_id' => $customerId,
            'plan' => in_array($status, ['active', 'trialing'], true) ? 'pro' : 'free',
            'plan_status' => $status ?: null,
            'plan_period' => $sub['recurrence'] ?? $user->plan_period,
            'plan_renews_at' => $time($sub['billing_period_end_time'] ?? null),
            'plan_ends_at' => $time($sub['end_date'] ?? null),
        ])->save();

        return response()->json(['ok' => true]);
    }
}
