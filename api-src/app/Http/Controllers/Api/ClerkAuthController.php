<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\ClerkVerifier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Clerk (Google / GitHub / Microsoft) sign-in, exchanged for a normal SalahSlot token.
 * Existing email+password accounts are linked when Clerk says the email is verified.
 * Plus a one-time "handoff" code so the mobile app and the Claude connector can reuse the web sign-in.
 */
class ClerkAuthController extends Controller
{
    public function __construct(private ClerkVerifier $clerk) {}

    public function login(Request $request): JsonResponse
    {
        abort_unless($this->clerk->enabled(), 503, 'Social sign-in is not configured on this server.');
        $v = $request->validate([
            'token' => ['required', 'string', 'max:8000'],
            'device_name' => ['required', 'string', 'max:60'],
        ]);
        try {
            $claims = $this->clerk->verify($v['token']);
            // Returning user: already registered locally, so skip the Clerk Backend API round trip.
            if ($known = User::where('clerk_id', $claims['sub'])->first()) {
                return response()->json($this->tokenPayload($known, $v['device_name']));
            }
            $info = $this->clerk->user($claims['sub']);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 401);
        } catch (\Throwable $e) {
            report($e);

            return response()->json(['message' => 'Could not verify your sign-in. Try again.'], 502);
        }

        $user = User::where('clerk_id', $info['id'])->first();
        if (! $user && $info['email']) {
            $existing = User::where('email', $info['email'])->first();
            if ($existing && ! $info['verified']) {
                return response()->json(['message' => 'Verify your email with your sign-in provider, or sign in with your password.'], 409);
            }
            $user = $existing;
        }
        if (! $user) {
            if (! $info['email']) {
                return response()->json(['message' => 'Your account has no email address. Add one with your sign-in provider.'], 422);
            }
            $user = User::create(['name' => $info['name'], 'email' => $info['email'], 'password' => Str::random(48)]);
        }
        if ($user->clerk_id !== $info['id']) {
            $user->forceFill(['clerk_id' => $info['id']])->save();
        }

        return response()->json($this->tokenPayload($user, $v['device_name']));
    }

    /** Signed-in web session → short-lived one-time code for an allowed redirect (app deep link / connector). */
    public function handoffCode(Request $request): JsonResponse
    {
        $v = $request->validate(['redirect_uri' => ['required', 'string', 'max:500']]);
        $redirect = $v['redirect_uri'];
        $allowed = collect(config('salahslot.handoff_redirects'))->contains(
            fn ($base) => $redirect === $base || str_starts_with($redirect, $base.'?') || str_starts_with($redirect, $base.'/?')
        );
        abort_unless($allowed, 422, 'This redirect is not allowed.');

        $code = Str::random(48);
        Cache::put('handoff:'.hash('sha256', $code), ['user_id' => $request->user()->id, 'redirect' => $redirect], now()->addMinutes(2));
        $sep = str_contains($redirect, '?') ? '&' : '?';

        return response()->json(['code' => $code, 'redirect' => $redirect.$sep.'code='.rawurlencode($code)]);
    }

    /** One-time code → SalahSlot token (single use, 2 minutes). */
    public function handoffExchange(Request $request): JsonResponse
    {
        $v = $request->validate([
            'code' => ['required', 'string', 'max:100'],
            'device_name' => ['required', 'string', 'max:60'],
        ]);
        $data = Cache::pull('handoff:'.hash('sha256', $v['code']));
        abort_unless($data, 422, 'This sign-in link expired. Please try again.');
        $user = User::findOrFail($data['user_id']);

        return response()->json($this->tokenPayload($user, $v['device_name']));
    }

    private function tokenPayload(User $user, string $device): array
    {
        return ['token' => $user->createToken($device)->plainTextToken, 'user' => $user->toApi()];
    }
}
