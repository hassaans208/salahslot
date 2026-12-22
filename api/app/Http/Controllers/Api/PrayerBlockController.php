<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Jobs\SyncPrayerBlocks;
use App\Services\PrayerTimes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Auto prayer blocker settings. Free for everyone. */
class PrayerBlockController extends Controller
{
    public function update(Request $request): JsonResponse
    {
        $v = $request->validate([
            'enabled' => ['required', 'boolean'],
            'method' => ['nullable', Rule::in(PrayerTimes::METHODS)],
            'madhab' => ['nullable', Rule::in(['Hanafi', 'Shafi'])],
            'minutes' => ['nullable', 'integer', 'between:5,60'],
            'prayers' => ['nullable', 'array', 'min:1'],
            'prayers.*' => [Rule::in(PrayerTimes::PRAYERS)],
        ]);
        $user = $request->user();
        if ($v['enabled'] && ! $user->location_tz) {
            return response()->json(['message' => 'Set your location first, so we know your prayer times.'], 422);
        }
        if ($v['enabled'] && ! $user->google_refresh_token) {
            return response()->json(['message' => 'Connect Google Calendar first.'], 422);
        }
        $user->forceFill([
            'prayer_block' => $v['enabled'],
            'prayer_method' => $v['method'] ?? $user->prayer_method,
            'prayer_madhab' => $v['madhab'] ?? $user->prayer_madhab,
            'prayer_minutes' => $v['minutes'] ?? $user->prayer_minutes,
            'prayer_list' => isset($v['prayers']) ? array_values(array_unique($v['prayers'])) : $user->prayer_list,
            'prayer_error' => null,
        ])->save();
        if ($user->google_refresh_token) {
            SyncPrayerBlocks::dispatch($user->id); // adds the blocks, or removes them when turned off
        }

        return response()->json(['user' => $user->fresh()->toApi()]);
    }
}
