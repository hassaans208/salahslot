<?php

namespace Tests\Feature;

use App\Mail\MeetingInvite;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class MeetingTest extends TestCase
{
    use RefreshDatabase;

    private function token(string $email = 'org@test.com'): string
    {
        return $this->postJson('/api/v1/auth/register', [
            'name' => 'Organizer', 'email' => $email, 'password' => 'secret123', 'device_name' => 'test',
        ])->json('token');
    }

    private function meeting(array $over = []): array
    {
        return array_merge([
            'title' => 'Sprint sync',
            'starts_at' => now()->addDay()->setTime(9, 30)->toIso8601ZuluString(),
            'length' => 30,
            'link' => 'https://meet.google.com/abc-defg-hij',
            'view_tz' => 'Asia/Karachi',
            'attendees' => [
                ['name' => 'Organizer', 'email' => 'org@test.com', 'city' => 'Lahore, Pakistan', 'tz' => 'Asia/Karachi'],
                ['name' => 'Faisal', 'email' => 'faisal@test.com', 'city' => 'Riyadh, Saudi Arabia', 'tz' => 'Asia/Riyadh'],
                ['name' => 'Emma', 'email' => 'emma@test.com', 'city' => 'London, United Kingdom', 'tz' => 'Europe/London'],
                ['name' => 'NoEmail', 'email' => null, 'city' => 'Dubai, UAE', 'tz' => 'Asia/Dubai'],
            ],
            'send' => true,
        ], $over);
    }

    public function test_create_meeting_sends_invites_except_organizer_and_blank(): void
    {
        Mail::fake();
        $res = $this->withToken($this->token())->postJson('/api/v1/meetings', $this->meeting())
            ->assertCreated()
            ->assertJsonPath('emails_sent', 2)
            ->assertJsonPath('data.provider', 'Google Meet');

        $this->assertNotNull($res->json('data.invites_sent_at'));
        Mail::assertQueued(MeetingInvite::class, 2);
        Mail::assertQueued(MeetingInvite::class, fn ($m) => $m->hasTo('faisal@test.com') && str_contains($m->localTime(), '12:30'));
    }

    public function test_invite_renders_with_ics(): void
    {
        $t = $this->token();
        $id = $this->withToken($t)->postJson('/api/v1/meetings', $this->meeting(['send' => false]))->json('data.id');
        $meeting = \App\Models\Meeting::find($id);
        $mail = new MeetingInvite($meeting, $meeting->user, $meeting->attendees[1]);
        $mail->assertSeeInHtml('Join Google Meet');
        $this->assertCount(1, $mail->attachments());
        $ics = \App\Support\Ics::invite($meeting, 'Organizer', 'org@test.com', 'faisal@test.com');
        $this->assertStringContainsString('ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:faisal@test.com', $ics);
        $this->assertStringContainsString('URL:https://meet.google.com/abc-defg-hij', $ics);
    }

    public function test_teams_link_detected_and_http_rejected(): void
    {
        $t = $this->token();
        $this->withToken($t)->postJson('/api/v1/meetings', $this->meeting(['send' => false, 'link' => 'https://teams.microsoft.com/l/meetup-join/xyz']))
            ->assertCreated()->assertJsonPath('data.provider', 'Microsoft Teams');
        $this->withToken($t)->postJson('/api/v1/meetings', $this->meeting(['link' => 'http://evil.test']))->assertStatus(422);
    }

    public function test_other_user_cannot_see_or_send(): void
    {
        Mail::fake();
        $id = $this->withToken($this->token())->postJson('/api/v1/meetings', $this->meeting(['send' => false]))->json('data.id');
        $other = $this->token('x@test.com');
        $this->app['auth']->forgetGuards(); // throttle middleware cached user 1
        $this->withToken($other)->getJson("/api/v1/meetings/$id")->assertNotFound();
        $this->withToken($other)->postJson("/api/v1/meetings/$id/send")->assertNotFound();
        Mail::assertNothingOutgoing();
    }

    public function test_list_returns_upcoming(): void
    {
        $t = $this->token();
        $this->withToken($t)->postJson('/api/v1/meetings', $this->meeting(['send' => false]));
        $this->withToken($t)->getJson('/api/v1/meetings')->assertOk()->assertJsonCount(1, 'data');
    }
}
