<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Meeting extends Model
{
    protected $fillable = ['team_id', 'title', 'starts_at', 'length', 'link', 'view_tz', 'attendees', 'invites_sent_at', 'google_event_id'];

    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'attendees' => 'array', 'invites_sent_at' => 'datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** "Google Meet", "Microsoft Teams", "Zoom" or null, from the pasted link. */
    public function provider(): ?string
    {
        $host = $this->link ? strtolower((string) parse_url($this->link, PHP_URL_HOST)) : '';

        return match (true) {
            $host === '' => null,
            str_ends_with($host, 'meet.google.com') => 'Google Meet',
            str_contains($host, 'teams.microsoft.com') || str_contains($host, 'teams.live.com') => 'Microsoft Teams',
            str_contains($host, 'zoom.us') => 'Zoom',
            default => 'Online meeting',
        };
    }

    public function toApi(): array
    {
        return [
            'id' => $this->id,
            'team_id' => $this->team_id,
            'title' => $this->title,
            'starts_at' => $this->starts_at->toIso8601ZuluString(),
            'length' => $this->length,
            'link' => $this->link,
            'provider' => $this->provider(),
            'view_tz' => $this->view_tz,
            'attendees' => $this->attendees,
            'invites_sent_at' => $this->invites_sent_at?->toIso8601ZuluString(),
            'in_google_calendar' => $this->google_event_id !== null,
        ];
    }
}
