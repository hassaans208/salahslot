<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * Keeps "busy" prayer blocks in the user's Google Calendar for the next 7 days.
 * Only touches events it created (tagged salahslot_kind=prayer). Free for everyone.
 */
class PrayerBlocker
{
    public const DAYS = 7;

    private const LABEL = ['fajr' => 'Fajr', 'dhuhr' => 'Dhuhr', 'asr' => 'Asr', 'maghrib' => 'Maghrib', 'isha' => 'Isha'];

    public function __construct(private GoogleCalendar $google, private PrayerTimes $times) {}

    /** Desired blocks keyed by "YYYY-MM-DD_prayer" => [start Carbon, end Carbon, title]. */
    public function desired(User $user): array
    {
        $tz = $user->location_tz;
        $def = PrayerTimes::defaultsFor($tz);
        $method = $user->prayer_method ?: $def['method'];
        $madhab = $user->prayer_madhab ?: $def['madhab'];
        $minutes = max(5, min(60, (int) $user->prayer_minutes ?: 20));
        $list = $user->prayer_list ?: PrayerTimes::PRAYERS;
        $from = now($tz)->toDateString();

        $out = [];
        foreach ($this->times->forDays((float) $user->location_lat, (float) $user->location_lng, $method, $madhab, $from, self::DAYS) as $row) {
            if (! in_array($row['prayer'], $list, true)) {
                continue;
            }
            $start = Carbon::createFromTimestampMs($row['at'])->utc();
            $friday = $row['prayer'] === 'dhuhr' && $start->copy()->setTimezone($tz)->isFriday();
            $len = $friday ? max($minutes, 60) : $minutes;
            $out[$row['date'].'_'.$row['prayer']] = [$start, $start->copy()->addMinutes($len), $friday ? "Jumu'ah" : self::LABEL[$row['prayer']]];
        }

        return $out;
    }

    /** @return array{created:int, updated:int, deleted:int} */
    public function sync(User $user): array
    {
        $stats = ['created' => 0, 'updated' => 0, 'deleted' => 0];
        $existing = $this->google->prayerEvents($user, now()->subDay(), now()->addDays(self::DAYS + 1));
        $want = $user->prayer_block && $user->location_tz ? $this->desired($user) : [];

        foreach ($want as $key => [$start, $end, $title]) {
            $ev = $existing[$key] ?? null;
            unset($existing[$key]);
            if (! $ev) {
                $this->google->savePrayerEvent($user, null, $key, $title, $start, $end);
                $stats['created']++;
            } elseif (abs($ev['start']->diffInSeconds($start)) > 59 || abs($ev['end']->diffInSeconds($end)) > 59 || $ev['title'] !== $title) {
                $this->google->savePrayerEvent($user, $ev['id'], $key, $title, $start, $end);
                $stats['updated']++;
            }
        }
        // Anything left is no longer wanted (prayer unticked, turned off, moved). Keep past ones as history.
        foreach ($existing as $ev) {
            if ($ev['end']->isFuture()) {
                $this->google->deleteEvent($user, $ev['id']);
                $stats['deleted']++;
            }
        }

        return $stats;
    }
}
