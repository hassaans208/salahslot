<?php

namespace App\Services;

use Illuminate\Support\Facades\Process;
use RuntimeException;

/** Prayer times from the shared adhan engine (mcp/bin/prayer-times.mjs), so server, web and app agree. */
class PrayerTimes
{
    public const METHODS = ['MuslimWorldLeague', 'Egyptian', 'Karachi', 'UmmAlQura', 'Dubai', 'MoonsightingCommittee', 'NorthAmerica', 'Kuwait', 'Qatar', 'Singapore', 'Tehran', 'Turkey'];

    public const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

    /** @return array<int, array{date: string, prayer: string, at: int}> epoch ms */
    public function forDays(float $lat, float $lng, string $method, string $madhab, string $from, int $days): array
    {
        $res = Process::timeout(20)->run([
            config('salahslot.prayer.node'), config('salahslot.prayer.script'),
            json_encode(compact('lat', 'lng', 'method', 'madhab', 'from', 'days')),
        ]);
        if ($res->failed()) {
            throw new RuntimeException('Prayer time engine failed: '.trim($res->errorOutput()));
        }
        $rows = json_decode($res->output(), true);
        if (! is_array($rows)) {
            throw new RuntimeException('Prayer time engine returned no data.');
        }

        return $rows;
    }

    /** Sensible defaults from the user's time zone (they can change both). */
    public static function defaultsFor(?string $tz): array
    {
        $tz = (string) $tz;
        $method = match (true) {
            in_array($tz, ['Asia/Karachi', 'Asia/Kolkata', 'Asia/Calcutta', 'Asia/Dhaka', 'Asia/Kabul', 'Asia/Kathmandu', 'Asia/Colombo'], true) => 'Karachi',
            in_array($tz, ['Asia/Riyadh', 'Asia/Aden'], true) => 'UmmAlQura',
            in_array($tz, ['Asia/Dubai', 'Asia/Muscat', 'Asia/Bahrain'], true) => 'Dubai',
            $tz === 'Asia/Kuwait' => 'Kuwait',
            $tz === 'Asia/Qatar' => 'Qatar',
            $tz === 'Africa/Cairo' => 'Egyptian',
            $tz === 'Europe/Istanbul' => 'Turkey',
            $tz === 'Asia/Tehran' => 'Tehran',
            in_array($tz, ['Asia/Singapore', 'Asia/Kuala_Lumpur', 'Asia/Jakarta', 'Asia/Brunei'], true) => 'Singapore',
            str_starts_with($tz, 'America/') => 'NorthAmerica',
            default => 'MuslimWorldLeague',
        };
        $hanafi = in_array($tz, ['Asia/Karachi', 'Asia/Kolkata', 'Asia/Calcutta', 'Asia/Dhaka', 'Asia/Kabul', 'Europe/Istanbul'], true);

        return ['method' => $method, 'madhab' => $hanafi ? 'Hanafi' : 'Shafi'];
    }
}
