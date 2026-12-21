<?php

namespace App\Mail;

use App\Models\Meeting;
use App\Models\User;
use App\Support\Ics;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Attachment;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class MeetingInvite extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(public Meeting $meeting, public User $organizer, public array $attendee) {}

    public function localTime(): string
    {
        return $this->meeting->starts_at->copy()->setTimezone($this->attendee['tz'])->format('D j M Y, H:i');
    }

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "Invitation: {$this->meeting->title} · {$this->localTime()}",
            replyTo: [new Address($this->organizer->email, $this->organizer->name)],
        );
    }

    public function content(): Content
    {
        return new Content(view: 'mail.meeting-invite', with: [
            'm' => $this->meeting,
            'organizer' => $this->organizer,
            'attendee' => $this->attendee,
            'local' => $this->localTime(),
            'provider' => $this->meeting->provider(),
        ]);
    }

    public function attachments(): array
    {
        $ics = Ics::invite($this->meeting, $this->organizer->name, $this->organizer->email, $this->attendee['email'] ?? null);

        return [Attachment::fromData(fn () => $ics, 'invite.ics')->withMime('text/calendar; charset=UTF-8; method=REQUEST')];
    }
}
