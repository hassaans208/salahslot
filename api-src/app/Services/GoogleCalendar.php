<?php

namespace App\Services;

use App\Models\Meeting;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/** Google OAuth (web server flow) + Calendar v3, using plain HTTP. */
class GoogleCalendar
{
    private const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
    private const TOKEN = 'https://oauth2.googleapis.com/token';
    private const REVOKE = 'https://oauth2.googleapis.com/revoke';
    private const USERINFO = 'https://openidconnect.googleapis.com/v1/userinfo';
    private const EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

    public function enabled(): bool
    {
        return (bool) (config('salahslot.google.client_id') && config('salahslot.google.client_secret'));
    }

    /** Consent URL. `state` is encrypted (user id + expiry) so the callback can't be forged. */
    public function authUrl(User $user): string
    {
        $state = Crypt::encryptString(json_encode(['uid' => $user->id, 'exp' => now()->addMinutes(10)->timestamp]));

        return self::AUTH.'?'.http_build_query([
            'client_id' => config('salahslot.google.client_id'),
            'redirect_uri' => config('salahslot.google.redirect'),
            'response_type' => 'code',
            'scope' => implode(' ', config('salahslot.google.scopes')),
            'access_type' => 'offline',
            'prompt' => 'consent',
            'include_granted_scopes' => 'true',
            'login_hint' => $user->email,
            'state' => $state,
        ]);
    }

    public function userFromState(string $state): User
    {
        try {
            $data = json_decode(Crypt::decryptString($state), true, flags: JSON_THROW_ON_ERROR);
        } catch (\Throwable) {
            throw new RuntimeException('Invalid sign-in request.');
        }
        if (($data['exp'] ?? 0) < now()->timestamp) {
            throw new RuntimeException('The Google sign-in link expired. Try again.');
        }

        return User::findOrFail($data['uid']);
    }

    public function connect(User $user, string $code): void
    {
        $tok = Http::asForm()->timeout(15)->post(self::TOKEN, [
            'code' => $code,
            'client_id' => config('salahslot.google.client_id'),
            'client_secret' => config('salahslot.google.client_secret'),
            'redirect_uri' => config('salahslot.google.redirect'),
            'grant_type' => 'authorization_code',
        ]);
        if ($tok->failed() || ! $tok->json('refresh_token')) {
            throw new RuntimeException('Google did not grant calendar access.');
        }
        if (! str_contains((string) $tok->json('scope'), 'calendar.events')) {
            throw new RuntimeException('Calendar permission was not granted. Please tick the calendar box.');
        }

        $email = Http::withToken($tok->json('access_token'))->timeout(10)->get(self::USERINFO)->json('email');
        $user->forceFill([
            'google_email' => $email,
            'google_refresh_token' => $tok->json('refresh_token'),
            'google_connected_at' => now(),
        ])->save();
        Cache::put($this->cacheKey($user), $tok->json('access_token'), now()->addSeconds(max(60, (int) $tok->json('expires_in') - 120)));
    }

    public function disconnect(User $user): void
    {
        if ($user->google_refresh_token) {
            Http::asForm()->timeout(10)->post(self::REVOKE, ['token' => $user->google_refresh_token]);
        }
        Cache::forget($this->cacheKey($user));
        $user->forceFill(['google_email' => null, 'google_refresh_token' => null, 'google_connected_at' => null, 'prayer_block' => false])->save();
        $user->meetings()->update(['google_event_id' => null]);
    }

    /** Events on the user's primary calendar between two instants. */
    public function events(User $user, Carbon $from, Carbon $to): array
    {
        $res = Http::withToken($this->accessToken($user))->timeout(15)->get(self::EVENTS, [
            'timeMin' => $from->toIso8601ZuluString(),
            'timeMax' => $to->toIso8601ZuluString(),
            'singleEvents' => 'true',
            'orderBy' => 'startTime',
            'maxResults' => 50,
        ]);
        $this->check($res, $user);

        return collect($res->json('items', []))
            ->filter(fn ($e) => ($e['status'] ?? '') !== 'cancelled')
            ->map(fn ($e) => [
                'id' => $e['id'],
                'title' => mb_substr($e['summary'] ?? '(busy)', 0, 120),
                'start' => $e['start']['dateTime'] ?? $e['start']['date'] ?? null,
                'end' => $e['end']['dateTime'] ?? $e['end']['date'] ?? null,
                'all_day' => isset($e['start']['date']),
                // our meetings and our prayer blocks (both already known to SalahSlot)
                'from_salahslot' => isset($e['extendedProperties']['private']['salahslot_meeting']) || isset($e['extendedProperties']['private']['salahslot_kind']),
            ])->values()->all();
    }

    /** Create (or update) the Google event for a SalahSlot meeting. Google sends no emails (we already do). */
    public function push(User $user, Meeting $m): void
    {
        $body = [
            'summary' => $m->title,
            'description' => trim(($m->link ? "Join: {$m->link}\n\n" : '').'Planned around prayer times with SalahSlot.'),
            'location' => $m->link,
            'start' => ['dateTime' => $m->starts_at->toIso8601ZuluString(), 'timeZone' => 'UTC'],
            'end' => ['dateTime' => $m->starts_at->copy()->addMinutes($m->length)->toIso8601ZuluString(), 'timeZone' => 'UTC'],
            'source' => ['title' => 'SalahSlot', 'url' => config('salahslot.frontend_url')],
            'extendedProperties' => ['private' => ['salahslot_meeting' => (string) $m->id]],
        ];
        $req = Http::withToken($this->accessToken($user))->timeout(15);
        $res = $m->google_event_id
            ? $req->patch(self::EVENTS.'/'.$m->google_event_id.'?sendUpdates=none', $body)
            : $req->post(self::EVENTS.'?sendUpdates=none', $body);
        $this->check($res, $user);
        $m->forceFill(['google_event_id' => $res->json('id')])->save();
    }

    public function remove(User $user, Meeting $m): void
    {
        if (! $m->google_event_id) {
            return;
        }
        $res = Http::withToken($this->accessToken($user))->timeout(15)
            ->delete(self::EVENTS.'/'.$m->google_event_id.'?sendUpdates=none');
        if ($res->failed() && ! in_array($res->status(), [404, 410], true)) {
            $this->check($res, $user);
        }
    }

    /** Prayer blocks we created, keyed by "YYYY-MM-DD_prayer". Never reads other events. */
    public function prayerEvents(User $user, Carbon $from, Carbon $to): array
    {
        $out = [];
        $page = null;
        do {
            $res = Http::withToken($this->accessToken($user))->timeout(15)->get(self::EVENTS, array_filter([
                'timeMin' => $from->toIso8601ZuluString(),
                'timeMax' => $to->toIso8601ZuluString(),
                'privateExtendedProperty' => 'salahslot_kind=prayer',
                'singleEvents' => 'true',
                'maxResults' => 250,
                'pageToken' => $page,
            ]));
            $this->check($res, $user);
            foreach ($res->json('items', []) as $e) {
                $key = $e['extendedProperties']['private']['salahslot_prayer'] ?? null;
                if (! $key || ($e['status'] ?? '') === 'cancelled' || ! isset($e['start']['dateTime'])) {
                    continue;
                }
                if (isset($out[$key])) { // stray duplicate from an interrupted run
                    $this->deleteEvent($user, $e['id']);

                    continue;
                }
                $out[$key] = [
                    'id' => $e['id'],
                    'title' => $e['summary'] ?? '',
                    'start' => Carbon::parse($e['start']['dateTime'])->utc(),
                    'end' => Carbon::parse($e['end']['dateTime'])->utc(),
                ];
            }
            $page = $res->json('nextPageToken');
        } while ($page);

        return $out;
    }

    public function savePrayerEvent(User $user, ?string $eventId, string $key, string $title, Carbon $start, Carbon $end): void
    {
        $body = [
            'summary' => $title,
            'description' => 'Prayer time, blocked automatically by SalahSlot. Turn it off in SalahSlot → My day.',
            'start' => ['dateTime' => $start->toIso8601ZuluString(), 'timeZone' => 'UTC'],
            'end' => ['dateTime' => $end->toIso8601ZuluString(), 'timeZone' => 'UTC'],
            'transparency' => 'opaque', // shows as busy
            'reminders' => ['useDefault' => false],
            'source' => ['title' => 'SalahSlot', 'url' => config('salahslot.frontend_url')],
            'extendedProperties' => ['private' => ['salahslot_kind' => 'prayer', 'salahslot_prayer' => $key]],
        ];
        $req = Http::withToken($this->accessToken($user))->timeout(15);
        $res = $eventId ? $req->patch(self::EVENTS.'/'.$eventId.'?sendUpdates=none', $body) : $req->post(self::EVENTS.'?sendUpdates=none', $body);
        $this->check($res, $user);
    }

    public function deleteEvent(User $user, string $eventId): void
    {
        $res = Http::withToken($this->accessToken($user))->timeout(15)->delete(self::EVENTS.'/'.$eventId.'?sendUpdates=none');
        if ($res->failed() && ! in_array($res->status(), [404, 410], true)) {
            $this->check($res, $user);
        }
    }

    private function accessToken(User $user): string
    {
        if (! $user->google_refresh_token) {
            throw new RuntimeException('Google Calendar is not connected.');
        }

        return Cache::remember($this->cacheKey($user), now()->addMinutes(50), function () use ($user) {
            $res = Http::asForm()->timeout(15)->post(self::TOKEN, [
                'client_id' => config('salahslot.google.client_id'),
                'client_secret' => config('salahslot.google.client_secret'),
                'refresh_token' => $user->google_refresh_token,
                'grant_type' => 'refresh_token',
            ]);
            if ($res->json('error') === 'invalid_grant') {
                // User revoked access in their Google account
                $user->forceFill(['google_email' => null, 'google_refresh_token' => null, 'google_connected_at' => null])->save();
                throw new RuntimeException('Google access was removed. Please connect Google Calendar again.');
            }
            if ($res->failed()) {
                throw new RuntimeException('Could not refresh Google access.');
            }

            return $res->json('access_token');
        });
    }

    private function check($res, User $user): void
    {
        if ($res->status() === 401) {
            Cache::forget($this->cacheKey($user));
        }
        if ($res->failed()) {
            throw new RuntimeException('Google Calendar request failed ('.$res->status().').');
        }
    }

    private function cacheKey(User $user): string
    {
        return "google:access:{$user->id}";
    }
}
