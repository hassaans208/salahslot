<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\GoogleCalendar;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use RuntimeException;

class GoogleController extends Controller
{
    public function __construct(private GoogleCalendar $google) {}

    public function connect(Request $request): JsonResponse
    {
        abort_unless($this->google->enabled(), 503, 'Google Calendar is not configured on this server.');

        return response()->json(['url' => $this->google->authUrl($request->user())]);
    }

    /** Google redirects the browser here. Public route; the encrypted state identifies the user. */
    public function callback(Request $request): RedirectResponse
    {
        $front = rtrim(config('salahslot.frontend_url'), '/');
        if ($request->filled('error')) {
            return redirect()->away("$front/?google=denied");
        }
        try {
            $user = $this->google->userFromState((string) $request->query('state'));
            $this->google->connect($user, (string) $request->query('code'));
            // Push the user's upcoming meetings right away
            foreach ($user->meetings()->where('starts_at', '>=', now())->whereNull('google_event_id')->limit(50)->get() as $m) {
                rescue(fn () => $this->google->push($user, $m), report: false);
            }
        } catch (RuntimeException $e) {
            return redirect()->away("$front/?google=error&message=".rawurlencode($e->getMessage()));
        }

        return redirect()->away("$front/?google=connected");
    }

    public function disconnect(Request $request): JsonResponse
    {
        $this->google->disconnect($request->user());

        return response()->json(['user' => $request->user()->fresh()->toApi()]);
    }

    /** Push all upcoming meetings that aren't in Google Calendar yet. */
    public function sync(Request $request): JsonResponse
    {
        $user = $request->user();
        $synced = 0;
        try {
            foreach ($user->meetings()->where('starts_at', '>=', now())->limit(100)->get() as $m) {
                $this->google->push($user, $m);
                $synced++;
            }
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage(), 'synced' => $synced], 502);
        }

        return response()->json(['synced' => $synced]);
    }
}
