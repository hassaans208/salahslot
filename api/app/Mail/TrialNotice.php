<?php

namespace App\Mail;

use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/** Free Pro trial emails: 3 days before the end, on the last day, and after it ends. */
class TrialNotice extends Mailable
{
    use Queueable, SerializesModels;

    public const KINDS = ['3d', 'last', 'ended'];

    public function __construct(public User $user, public string $kind) {}

    public function envelope(): Envelope
    {
        $ends = $this->user->plan_ends_at?->copy()->setTimezone($this->user->location_tz ?: 'UTC')->format('D j M');

        return new Envelope(subject: match ($this->kind) {
            '3d' => "Your SalahSlot Pro trial ends on $ends",
            'last' => 'Last day of your SalahSlot Pro trial',
            default => "You're back on SalahSlot Free",
        });
    }

    public function content(): Content
    {
        $front = rtrim(config('salahslot.frontend_url'), '/');
        $free = \App\Support\Plan::limits(false);

        return new Content(view: 'mail.trial-notice', with: [
            'u' => $this->user,
            'kind' => $this->kind,
            'ends' => $this->user->plan_ends_at?->copy()->setTimezone($this->user->location_tz ?: 'UTC')->format('l j F'),
            'free' => $free,
            'proUrl' => $front.'/?pro=1',
            'prefsUrl' => $front.'/?prefs=1',
        ]);
    }
}
