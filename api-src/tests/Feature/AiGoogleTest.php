<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class AiGoogleTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'salahslot.gemini.key' => 'test-key',
            'salahslot.google.client_id' => 'cid',
            'salahslot.google.client_secret' => 'secret',
            'salahslot.frontend_url' => 'https://app.test',
        ]);
    }

    private function token(string $email = 'h@test.com'): string
    {
        return $this->postJson('/api/v1/auth/register', [
            'name' => 'Hassaan', 'email' => $email, 'password' => 'secret123', 'device_name' => 'test',
        ])->json('token');
    }

    private function meeting(string $t, array $over = []): int
    {
        return $this->withToken($t)->postJson('/api/v1/meetings', array_merge([
            'title' => 'Sprint sync', 'starts_at' => '2027-01-05T09:30:00Z', 'length' => 30,
            'link' => 'https://meet.google.com/abc-defg-hij', 'view_tz' => 'Asia/Karachi',
            'attendees' => [
                ['name' => 'Faisal', 'email' => 'faisal@test.com', 'city' => 'Riyadh, Saudi Arabia', 'tz' => 'Asia/Riyadh'],
            ],
        ], $over))->assertCreated()->json('data.id');
    }

    public function test_location_is_rounded_and_returned(): void
    {
        $t = $this->token();
        $this->withToken($t)->putJson('/api/v1/me/location', ['lat' => 31.520412, 'lng' => 74.358749, 'tz' => 'Asia/Karachi', 'label' => 'Lahore'])
            ->assertOk()->assertJsonPath('user.location.lat', 31.52)->assertJsonPath('user.location.label', 'Lahore');
        $this->withToken($t)->deleteJson('/api/v1/me/location')->assertOk()->assertJsonPath('user.location', null);
    }

    public function test_ai_overview_sends_no_emails_or_links_to_gemini(): void
    {
        Http::fake(['generativelanguage.googleapis.com/*' => Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode([
            'headline' => 'One call today', 'summary' => 'Light day.', 'timeline' => [['time' => '14:30', 'title' => 'Sprint sync']],
            'conflicts' => [], 'suggestions' => ['Keep the afternoon for focus work'],
        ])]]]]]])]);

        $t = $this->token();
        $this->meeting($t);
        $res = $this->withToken($t)->postJson('/api/v1/ai/overview', [
            'date' => '2027-01-05', 'tz' => 'Asia/Karachi', 'prayers' => ['dhuhr' => '12:10', 'asr' => '15:30'],
        ])->assertOk()->assertJsonPath('overview.headline', 'One call today')->assertJsonPath('meetings.0.local_start', '14:30');

        $this->assertArrayNotHasKey('email', $res->json('meetings.0.attendees.0'));
        Http::assertSent(function ($req) {
            $body = json_encode($req->data());

            return str_contains($req->url(), 'generateContent')
                && $req->hasHeader('x-goog-api-key', 'test-key')
                && ! str_contains($body, 'faisal@test.com')
                && ! str_contains($body, 'meet.google.com')
                && str_contains($body, 'Sprint sync');
        });
    }

    public function test_google_calendar_events_are_never_sent_to_gemini(): void
    {
        $t = $this->token();
        User::first()->forceFill(['google_email' => 'h@gmail.com', 'google_refresh_token' => 'rt', 'google_connected_at' => now()])->save();
        Http::fake([
            'oauth2.googleapis.com/token' => Http::response(['access_token' => 'at', 'expires_in' => 3600]),
            'www.googleapis.com/*' => Http::response(['items' => [
                ['id' => 'e1', 'summary' => 'Private doctor visit', 'start' => ['dateTime' => '2027-01-05T11:00:00Z'], 'end' => ['dateTime' => '2027-01-05T12:00:00Z']],
            ]]),
            'generativelanguage.googleapis.com/*' => Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode([
                'headline' => 'x', 'summary' => 'y', 'timeline' => [], 'conflicts' => [], 'suggestions' => [],
            ])]]]]]]),
        ]);
        $this->withToken($t)->postJson('/api/v1/ai/overview', ['date' => '2027-01-05', 'tz' => 'Asia/Karachi'])
            ->assertOk()->assertJsonPath('events.0.title', 'Private doctor visit'); // shown to the user
        Http::assertNotSent(fn ($r) => str_contains($r->url(), 'generateContent') && str_contains(json_encode($r->data()), 'Private doctor visit'));
    }

    public function test_ai_overview_is_cached(): void
    {
        Http::fake(['generativelanguage.googleapis.com/*' => Http::response(['candidates' => [['content' => ['parts' => [['text' => json_encode([
            'headline' => 'x', 'summary' => 'y', 'timeline' => [], 'conflicts' => [], 'suggestions' => [],
        ])]]]]]])]);
        $t = $this->token();
        $this->withToken($t)->postJson('/api/v1/ai/overview', ['date' => '2027-01-05', 'tz' => 'Asia/Karachi'])->assertOk()->assertJsonPath('cached', false);
        $this->travel(2)->hours(); // still cached hours later: nothing changed
        $this->withToken($t)->postJson('/api/v1/ai/overview', ['date' => '2027-01-05', 'tz' => 'Asia/Karachi'])->assertOk()->assertJsonPath('cached', true);
        Http::assertSentCount(1);

        // A new meeting changes the data → Gemini is called again
        $this->meeting($t);
        $this->withToken($t)->postJson('/api/v1/ai/overview', ['date' => '2027-01-05', 'tz' => 'Asia/Karachi'])->assertOk()->assertJsonPath('cached', false);
        Http::assertSentCount(2);
    }

    public function test_ai_disabled_without_key(): void
    {
        config(['salahslot.gemini.key' => null]);
        $this->withToken($this->token())->postJson('/api/v1/ai/overview', ['date' => '2027-01-05', 'tz' => 'Asia/Karachi'])->assertStatus(503);
    }

    public function test_google_connect_flow_and_meeting_push(): void
    {
        Mail::fake();
        Http::fake([
            'oauth2.googleapis.com/token' => Http::response(['access_token' => 'at', 'refresh_token' => 'rt', 'expires_in' => 3600, 'scope' => 'openid email https://www.googleapis.com/auth/calendar.events']),
            'openidconnect.googleapis.com/*' => Http::response(['email' => 'h@gmail.com']),
            'www.googleapis.com/calendar/v3/calendars/primary/events*' => Http::response(['id' => 'gev1', 'items' => []]),
        ]);
        $t = $this->token();
        $url = $this->withToken($t)->postJson('/api/v1/google/connect')->assertOk()->json('url');
        $this->assertStringContainsString('calendar.events', urldecode($url));
        parse_str(parse_url($url, PHP_URL_QUERY), $q);

        $this->get('/api/v1/google/callback?code=abc&state='.urlencode($q['state']))->assertRedirect('https://app.test/?google=connected');
        $user = User::first();
        $this->assertSame('h@gmail.com', $user->google_email);
        $this->assertSame('rt', $user->google_refresh_token); // decrypted by the cast
        $this->assertNotSame('rt', \DB::table('users')->value('google_refresh_token')); // encrypted at rest

        $this->app['auth']->forgetGuards();
        $id = $this->meeting($t);
        $this->assertSame('gev1', \App\Models\Meeting::find($id)->google_event_id);
        Http::assertSent(fn ($r) => str_contains($r->url(), 'sendUpdates=none') && $r->method() === 'POST');
    }

    public function test_forged_state_is_rejected(): void
    {
        $this->token();
        $this->get('/api/v1/google/callback?code=x&state=nonsense')->assertRedirect();
        $this->assertNull(User::first()->google_email);
        $expired = Crypt::encryptString(json_encode(['uid' => 1, 'exp' => now()->subMinute()->timestamp]));
        $this->get('/api/v1/google/callback?code=x&state='.urlencode($expired));
        $this->assertNull(User::first()->google_email);
    }

    public function test_day_lists_google_events(): void
    {
        $t = $this->token();
        User::first()->forceFill(['google_email' => 'h@gmail.com', 'google_refresh_token' => 'rt', 'google_connected_at' => now()])->save();
        Http::fake([
            'oauth2.googleapis.com/token' => Http::response(['access_token' => 'at', 'expires_in' => 3600]),
            'www.googleapis.com/*' => Http::response(['items' => [
                ['id' => 'e1', 'summary' => 'Dentist', 'start' => ['dateTime' => '2027-01-05T11:00:00Z'], 'end' => ['dateTime' => '2027-01-05T12:00:00Z']],
            ]]),
        ]);
        $this->withToken($t)->getJson('/api/v1/day?date=2027-01-05&tz=Asia/Karachi')
            ->assertOk()->assertJsonPath('events.0.title', 'Dentist')->assertJsonPath('events.0.local_start', '16:00');
    }
}
