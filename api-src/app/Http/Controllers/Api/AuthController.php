<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:190', 'unique:users,email'],
            'password' => ['required', Password::min(8)],
            'device_name' => ['required', 'string', 'max:60'],
        ]);

        $user = User::create([
            'name' => $data['name'],
            'email' => strtolower($data['email']),
            'password' => $data['password'], // hashed by the model cast
        ]);

        return response()->json($this->tokenPayload($user, $data['device_name']), 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['required', 'string', 'max:60'],
        ]);

        $user = User::where('email', strtolower($data['email']))->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['email' => 'These credentials do not match our records.']);
        }

        return response()->json($this->tokenPayload($user, $data['device_name']));
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json(['user' => $request->user()->toApi()]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json(['ok' => true]);
    }

    /** Delete account and all data (required by Play Store for apps with accounts). */
    public function destroy(Request $request): JsonResponse
    {
        $user = $request->user();
        // Password users confirm with their password; Google/GitHub/Microsoft users (no password they know) type DELETE.
        $ok = ($user->clerk_id && $request->input('confirm') === 'DELETE')
            || ($request->filled('password') && Hash::check($request->input('password'), $user->password));
        if (! $ok) {
            throw ValidationException::withMessages(['password' => $user->clerk_id ? 'Type DELETE or enter your password to confirm.' : 'Wrong password.']);
        }
        if ($user->google_connected_at) {
            rescue(fn () => app(\App\Services\GoogleCalendar::class)->disconnect($user), report: false);
        }
        if ($user->clerk_id && config('salahslot.clerk.secret_key')) {
            rescue(fn () => app(\App\Services\ClerkVerifier::class)->deleteUser($user->clerk_id), report: false);
        }
        $user->tokens()->delete();
        $user->delete(); // teams + meetings cascade

        return response()->json(['ok' => true]);
    }

    private function tokenPayload(User $user, string $device): array
    {
        return [
            'token' => $user->createToken($device)->plainTextToken,
            'user' => $user->toApi(),
        ];
    }
}
