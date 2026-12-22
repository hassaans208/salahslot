<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\TeamRequest;
use App\Models\Team;
use App\Support\Plan;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class TeamController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return response()->json([
            'data' => $request->user()->teams()->latest('updated_at')->get()->map->toApi(),
        ]);
    }

    public function store(TeamRequest $request): JsonResponse
    {
        $limits = $request->user()->limits();
        if ($request->user()->teams()->count() >= $limits['teams']) {
            return response()->json(Plan::upgrade("Your plan allows {$limits['teams']} saved teams. Upgrade to Pro for more."), 402);
        }
        if ($over = $this->membersOver($request)) {
            return $over;
        }
        $team = $request->user()->teams()->create($request->validatedTeam());

        return response()->json(['data' => $team->toApi()], 201);
    }

    public function show(Request $request, Team $team): JsonResponse
    {
        $this->authorizeOwner($request, $team);

        return response()->json(['data' => $team->toApi()]);
    }

    public function update(TeamRequest $request, Team $team): JsonResponse
    {
        $this->authorizeOwner($request, $team);
        if ($over = $this->membersOver($request)) {
            return $over;
        }
        $team->update($request->validatedTeam());

        return response()->json(['data' => $team->fresh()->toApi()]);
    }

    public function destroy(Request $request, Team $team): JsonResponse
    {
        $this->authorizeOwner($request, $team);
        $team->delete();

        return response()->json(['ok' => true]);
    }

    public function share(Request $request, Team $team): JsonResponse
    {
        $this->authorizeOwner($request, $team);
        $team->share_token ??= Str::random(32);
        $team->save();

        return response()->json(['data' => $team->toApi()]);
    }

    public function unshare(Request $request, Team $team): JsonResponse
    {
        $this->authorizeOwner($request, $team);
        $team->update(['share_token' => null]);

        return response()->json(['data' => $team->toApi()]);
    }

    /** Public, read-only view of a shared team. */
    public function shared(string $token): JsonResponse
    {
        $team = Team::where('share_token', $token)->firstOrFail();

        return response()->json(['data' => $team->only('name', 'data')]);
    }

    private function authorizeOwner(Request $request, Team $team): void
    {
        // 404 instead of 403 so team ids can't be probed
        abort_unless($team->user_id === $request->user()->id, 404);
    }

    private function membersOver(TeamRequest $request): ?JsonResponse
    {
        $max = $request->user()->limits()['members'];

        return count($request->input('data.members', [])) > $max
            ? response()->json(Plan::upgrade("Your plan allows $max people per team. Upgrade to Pro for more."), 402)
            : null;
    }
}
