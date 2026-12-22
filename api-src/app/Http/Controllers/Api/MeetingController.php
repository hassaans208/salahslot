<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\MeetingRequest;
use App\Mail\MeetingInvite;
use App\Models\Meeting;
use App\Services\GoogleCalendar;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Mail;

class MeetingController extends Controller
{
    private const DAILY_EMAIL_CAP = 100;

    public function index(Request $request): JsonResponse
    {
        $meetings = $request->user()->meetings()
            ->where('starts_at', '>=', now()->subDay())
            ->orderBy('starts_at')->limit(100)->get();

        return response()->json(['data' => $meetings->map->toApi()]);
    }

    public function store(MeetingRequest $request): JsonResponse
    {
        $v = $request->validated();
        $user = $request->user();

        if (! empty($v['team_id']) && ! $user->teams()->whereKey($v['team_id'])->exists()) {
            return response()->json(['message' => 'Team not found.'], 422);
        }

        $meeting = $user->meetings()->create([
            'team_id' => $v['team_id'] ?? null,
            'title' => $v['title'],
            'starts_at' => Carbon::parse($v['starts_at'])->utc(),
            'length' => $v['length'],
            'link' => $v['link'] ?? null,
            'view_tz' => $v['view_tz'],
            'attendees' => array_map(fn ($a) => [
                'name' => $a['name'], 'email' => isset($a['email']) ? strtolower($a['email']) : null,
                'city' => $a['city'], 'tz' => $a['tz'],
            ], $v['attendees']),
        ]);

        $sent = ($v['send'] ?? false) ? $this->sendInvites($request, $meeting) : 0;

        // Add to the organizer's Google Calendar if connected. Never fail the meeting because of Google.
        $googleError = null;
        if ($user->google_connected_at) {
            try {
                app(GoogleCalendar::class)->push($user, $meeting);
            } catch (\RuntimeException $e) {
                $googleError = $e->getMessage();
            }
        }

        return response()->json(['data' => $meeting->fresh()->toApi(), 'emails_sent' => $sent, 'google_error' => $googleError], 201);
    }

    public function show(Request $request, Meeting $meeting): JsonResponse
    {
        $this->owner($request, $meeting);

        return response()->json(['data' => $meeting->toApi()]);
    }

    public function destroy(Request $request, Meeting $meeting): JsonResponse
    {
        $this->owner($request, $meeting);
        if ($meeting->google_event_id && $request->user()->google_connected_at) {
            rescue(fn () => app(GoogleCalendar::class)->remove($request->user(), $meeting), report: false);
        }
        $meeting->delete();

        return response()->json(['ok' => true]);
    }

    public function send(Request $request, Meeting $meeting): JsonResponse
    {
        $this->owner($request, $meeting);
        $sent = $this->sendInvites($request, $meeting);

        return response()->json(['data' => $meeting->fresh()->toApi(), 'emails_sent' => $sent]);
    }

    private function sendInvites(Request $request, Meeting $meeting): int
    {
        $user = $request->user();
        $recipients = array_values(array_filter(
            $meeting->attendees,
            fn ($a) => ! empty($a['email']) && strcasecmp($a['email'], $user->email) !== 0,
        ));
        if (! $recipients) {
            return 0;
        }

        // Anti-abuse: cap invites per user per day.
        $key = "invites:{$user->id}:".now()->toDateString();
        $used = (int) Cache::get($key, 0);
        abort_if($used + count($recipients) > self::DAILY_EMAIL_CAP, 429, 'Daily invite limit reached. Try again tomorrow.');

        foreach ($recipients as $a) {
            Mail::to($a['email'], $a['name'])->queue(new MeetingInvite($meeting, $user, $a)); // sent by the queue worker
        }
        Cache::put($key, $used + count($recipients), now()->endOfDay());
        $meeting->update(['invites_sent_at' => now()]);

        return count($recipients);
    }

    private function owner(Request $request, Meeting $meeting): void
    {
        abort_unless($meeting->user_id === $request->user()->id, 404);
    }
}
