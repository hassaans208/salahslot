<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\GeminiClient;
use App\Services\GoogleCalendar;
use App\Support\Plan;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use RuntimeException;

/** "My day": SalahSlot meetings + Google Calendar events, and an optional Gemini overview. */
class DayController extends Controller
{
    public function __construct(private GoogleCalendar $google, private GeminiClient $gemini) {}

    public function show(Request $request): JsonResponse
    {
        [$date, $tz] = $this->dayInput($request);

        return response()->json($this->collect($request->user(), $date, $tz));
    }

    public function overview(Request $request): JsonResponse
    {
        abort_unless($this->gemini->enabled(), 503, 'AI overview is not configured on this server.');
        [$date, $tz] = $this->dayInput($request);
        $request->validate([
            'prayers' => ['nullable', 'array'],
            'prayers.*' => ['regex:/^([01]\d|2[0-3]):[0-5]\d$/'],
        ]);
        $user = $request->user();
        $day = $this->collect($user, $date, $tz);
        $prayers = array_intersect_key((array) $request->input('prayers', []), array_flip(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']));

        // Only names, cities, titles and times go to Gemini: never emails or meeting links.
        $facts = [
            'date' => $date->toDateString(),
            'weekday' => $date->format('l'),
            'timezone' => $tz,
            'location' => $user->location_label,
            'my_prayer_times' => $prayers ?: null,
            'salahslot_meetings' => array_map(fn ($m) => [
                'title' => $m['title'], 'start' => $m['local_start'], 'minutes' => $m['length'],
                'platform' => $m['provider'],
                'people' => array_map(fn ($a) => "{$a['name']} ({$a['city']}, {$a['local']})", $m['attendees']),
            ], $day['meetings']),
        ];
        if (config('salahslot.gemini.include_google_events')) {
            $facts['calendar_events'] = array_map(fn ($e) => [
                'title' => $e['title'], 'start' => $e['local_start'], 'end' => $e['local_end'], 'all_day' => $e['all_day'],
            ], array_values(array_filter($day['events'], fn ($e) => ! $e['from_salahslot'])));
        }

        $key = 'ai:overview:'.$user->id.':'.md5(json_encode($facts));
        $limitKey = "ai:count:{$user->id}:".now()->toDateString();
        // Key = hash of everything Gemini would see. Same schedule → same key → no API call.
        // Any change (new/edited/deleted meeting, Google event, date, prayer times) → new key → fresh summary.
        $cached = Cache::get($key);
        $fromCache = (bool) $cached;
        if (! $cached) {
            $used = (int) Cache::get($limitKey, 0);
            $max = $user->limits()['ai_daily'];
            if ($used >= $max) {
                return $user->isPro()
                    ? response()->json(['message' => 'Daily AI limit reached. Try again tomorrow.'] + $day, 429)
                    : response()->json(Plan::upgrade("Free plan includes $max AI overviews a day. Upgrade to Pro for more.") + $day, 402);
            }
            try {
                $cached = $this->gemini->json($this->systemPrompt(), json_encode($facts, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), $this->schema());
            } catch (RuntimeException $e) {
                return response()->json(['message' => $e->getMessage()] + $day, 502);
            }
            Cache::put($limitKey, $used + 1, now()->endOfDay());
            Cache::put($key, $cached, now()->addDays(7)); // kept until the data changes (max 7 days)
        }

        return response()->json(['overview' => $cached, 'cached' => $fromCache] + $day);
    }

    private function dayInput(Request $request): array
    {
        $v = $request->validate([
            'date' => ['required', 'date_format:Y-m-d'],
            'tz' => ['required', 'timezone:all'],
        ]);

        return [Carbon::parse($v['date'], $v['tz'])->startOfDay(), $v['tz']];
    }

    private function collect(User $user, Carbon $date, string $tz): array
    {
        $from = $date->copy()->utc();
        $to = $date->copy()->addDay()->utc();
        $local = fn (Carbon $c) => $c->copy()->setTimezone($tz)->format('H:i');

        $meetings = $user->meetings()->whereBetween('starts_at', [$from, $to])->orderBy('starts_at')->get()
            ->map(fn ($m) => array_merge($m->toApi(), [
                'local_start' => $local($m->starts_at),
                'attendees' => array_map(fn ($a) => [
                    'name' => $a['name'], 'city' => $a['city'],
                    'local' => $m->starts_at->copy()->setTimezone($a['tz'])->format('D H:i'),
                ], $m->attendees), // replaces toApi()'s attendees: no emails here
            ]))->all();

        $events = [];
        $googleError = null;
        if ($user->google_connected_at) {
            try {
                $events = array_map(function ($e) use ($local, $tz) {
                    $start = $e['start'] ? Carbon::parse($e['start'], $tz) : null;
                    $end = $e['end'] ? Carbon::parse($e['end'], $tz) : null;

                    return $e + [
                        'local_start' => $e['all_day'] || ! $start ? 'all day' : $local($start),
                        'local_end' => $e['all_day'] || ! $end ? '' : $local($end),
                    ];
                }, $this->google->events($user, $from, $to));
            } catch (RuntimeException $e) {
                $googleError = $e->getMessage();
            }
        }

        return [
            'date' => $date->toDateString(),
            'tz' => $tz,
            'meetings' => $meetings,
            'events' => $events,
            'google' => $user->fresh()->google_connected_at ? ['email' => $user->google_email, 'error' => $googleError] : null,
        ];
    }

    private function systemPrompt(): string
    {
        return <<<'TXT'
You are the daily briefing assistant inside SalahSlot, a meeting planner for remote teams.
Write a short, practical overview of the user's day from the JSON facts.
Rules:
- Use only the facts given. Never invent meetings, people, links or times.
- All times are already in the user's timezone; keep 24-hour HH:MM.
- Point out overlaps between meetings/events, back-to-back stretches with no break, and any meeting within 15 minutes of one of the user's prayer times if prayer times are given.
- Suggestions: at most 3, concrete (e.g. "Leave 13:00-13:30 free for lunch"), no generic productivity advice.
- Plain, friendly English. No emojis. If the day is empty, say so briefly and suggest it is a good focus day.
TXT;
    }

    private function schema(): array
    {
        return [
            'type' => 'OBJECT',
            'properties' => [
                'headline' => ['type' => 'STRING', 'description' => 'One line, max 12 words'],
                'summary' => ['type' => 'STRING', 'description' => '2-3 sentences'],
                'timeline' => ['type' => 'ARRAY', 'items' => [
                    'type' => 'OBJECT',
                    'properties' => [
                        'time' => ['type' => 'STRING'],
                        'title' => ['type' => 'STRING'],
                        'note' => ['type' => 'STRING'],
                    ],
                    'required' => ['time', 'title'],
                ]],
                'conflicts' => ['type' => 'ARRAY', 'items' => ['type' => 'STRING']],
                'suggestions' => ['type' => 'ARRAY', 'items' => ['type' => 'STRING']],
            ],
            'required' => ['headline', 'summary', 'timeline', 'conflicts', 'suggestions'],
        ];
    }
}
