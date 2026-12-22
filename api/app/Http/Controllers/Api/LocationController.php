<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Optional user location. Rounded to 2 decimals (~1 km) before it is stored. */
class LocationController extends Controller
{
    public function update(Request $request): JsonResponse
    {
        $v = $request->validate([
            'lat' => ['required', 'numeric', 'between:-90,90'],
            'lng' => ['required', 'numeric', 'between:-180,180'],
            'tz' => ['required', 'timezone:all'],
            'label' => ['nullable', 'string', 'max:80'],
        ]);
        $request->user()->forceFill([
            'location_lat' => round((float) $v['lat'], 2),
            'location_lng' => round((float) $v['lng'], 2),
            'location_tz' => $v['tz'],
            'location_label' => $v['label'] ?? null,
        ])->save();
        $this->resyncPrayers($request);

        return response()->json(['user' => $request->user()->fresh()->toApi()]);
    }

    public function destroy(Request $request): JsonResponse
    {
        $request->user()->forceFill([
            'location_lat' => null, 'location_lng' => null, 'location_tz' => null, 'location_label' => null,
        ])->save();
        $this->resyncPrayers($request); // no location: the blocks are removed

        return response()->json(['user' => $request->user()->fresh()->toApi()]);
    }

    private function resyncPrayers(Request $request): void
    {
        $u = $request->user();
        if ($u->prayer_block && $u->google_refresh_token) {
            \App\Jobs\SyncPrayerBlocks::dispatch($u->id);
        }
    }
}
