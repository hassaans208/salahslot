<?php

namespace App\Support;

use App\Models\Meeting;

/** Builds an RFC 5545 invite that Gmail, Outlook and Apple Calendar accept. */
class Ics
{
    public static function invite(Meeting $m, string $organizerName, string $organizerEmail, ?string $attendeeEmail): string
    {
        $fmt = fn ($dt) => $dt->copy()->utc()->format('Ymd\THis\Z');
        $esc = fn (string $s) => addcslashes(str_replace(["\r\n", "\n"], '\n', $s), ',;\\');
        $end = $m->starts_at->copy()->addMinutes($m->length);
        $desc = 'Planned around prayer times with SalahSlot.'.($m->link ? '\nJoin: '.$m->link : '');

        $lines = [
            'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SalahSlot//EN', 'CALSCALE:GREGORIAN', 'METHOD:REQUEST',
            'BEGIN:VEVENT',
            'UID:meeting-'.$m->id.'@salahslot',
            'SEQUENCE:0',
            'DTSTAMP:'.$fmt(now()),
            'DTSTART:'.$fmt($m->starts_at),
            'DTEND:'.$fmt($end),
            'SUMMARY:'.$esc($m->title),
            'DESCRIPTION:'.$esc($desc),
            'ORGANIZER;CN='.$esc($organizerName).':mailto:'.$organizerEmail,
        ];
        if ($attendeeEmail) {
            $lines[] = 'ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:'.$attendeeEmail;
        }
        if ($m->link) {
            $lines[] = 'LOCATION:'.$esc($m->link);
            $lines[] = 'URL:'.$m->link;
        }
        array_push($lines, 'END:VEVENT', 'END:VCALENDAR');

        return implode("\r\n", $lines)."\r\n";
    }
}
