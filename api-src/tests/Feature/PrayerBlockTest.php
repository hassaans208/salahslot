<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\PrayerBlocker;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class PrayerBlockTest extends TestCase
{
    use RefreshDatabase;

    private function token(): string
    {
        return $this->postJson('/api/v1/auth/register', [
            'name' => 'H', 'email' => 'h@test.com', 'password' => 'secret123', 'device_name' => 'test',
        ])->assertCreated()->json('token');
    }

    /** 2026-12-25 is a Friday in Lahore. */
    private function fakeEngine(): void
    {
        $rows = [
            ['date' => '2026-12-25', 'prayer' => 'fajr', 'at' => strtotime('2026-12-25 00:33:00 UTC') * 1000],
            ['date' => '2026-12-25', 'prayer' => 'dhuhr', 'at' => strtotime('2026-12-25 07:04:00 UTC') * 1000],
            ['date' => '2026-12-25', 'prayer' => 'asr', 'at' => strtotime('2026-12-25 10:28:00 UTC') * 1000],
        ];
        Process::fake(['*' => Process::result(json_encode($rows))]);
    }

    private function readyUser(): User
    {
        $u = User::first();
        $u->forceFill([
            'location_lat' => 31.52, 'location_lng' => 74.36, 'location_tz' => 'Asia/Karachi',
            'google_refresh_token' => 'rt', 'google_email' => 'h@gmail.com', 'google_connected_at' => now(),
        ])->save();

        return $u;
    }

    public function test_needs_location_and_google(): void
    {
        $t = $this->token();
        $this->withToken($t)->putJson('/api/v1/me/prayer-block', ['enabled' => true])->assertStatus(422)->assertJsonPath('message', 'Set your location first, so we know your prayer times.');
        User::first()->forceFill(['location_lat' => 31.5, 'location_lng' => 74.3, 'location_tz' => 'Asia/Karachi'])->save();
        $this->app['auth']->forgetGuards(); // don't reuse the user loaded by the first request
        $this->withToken($t)->putJson('/api/v1/me/prayer-block', ['enabled' => true])->assertStatus(422)->assertJsonPath('message', 'Connect Google Calendar first.');
    }

    public function test_enabling_saves_settings_and_queues_sync(): void
    {
        Queue::fake();
        $t = $this->token();
        $this->readyUser();
        $this->withToken($t)->putJson('/api/v1/me/prayer-block', ['enabled' => true, 'minutes' => 15, 'prayers' => ['dhuhr', 'asr']])
            ->assertOk()->assertJsonPath('user.prayer_block.enabled', true)->assertJsonPath('user.prayer_block.minutes', 15)
            ->assertJsonPath('user.prayer_block.method', 'Karachi')->assertJsonPath('user.prayer_block.madhab', 'Hanafi');
        Queue::assertPushed(\App\Jobs\SyncPrayerBlocks::class);
    }

    public function test_desired_blocks_use_friday_jumuah_and_selected_prayers(): void
    {
        $this->travelTo(\Illuminate\Support\Carbon::parse('2026-12-25 03:00', 'Asia/Karachi'));
        $this->fakeEngine();
        $this->token();
        $u = $this->readyUser();
        $u->forceFill(['prayer_block' => true, 'prayer_minutes' => 20, 'prayer_list' => ['dhuhr', 'asr']])->save();

        $want = app(PrayerBlocker::class)->desired($u->fresh());
        $this->assertSame(['2026-12-25_dhuhr', '2026-12-25_asr'], array_keys($want));
        [$s, $e, $title] = $want['2026-12-25_dhuhr'];
        $this->assertSame("Jumu'ah", $title);
        $this->assertSame(60, (int) $s->diffInMinutes($e));
        $this->assertSame(20, (int) $want['2026-12-25_asr'][0]->diffInMinutes($want['2026-12-25_asr'][1]));
        Process::assertRan(fn ($p) => str_contains(implode(' ', (array) $p->command), '"method":"Karachi"'));
    }

    public function test_sync_creates_missing_updates_moved_and_deletes_unwanted(): void
    {
        $this->travelTo(\Illuminate\Support\Carbon::parse('2026-12-25 03:00', 'Asia/Karachi'));
        $this->fakeEngine();
        $this->token();
        $u = $this->readyUser();
        $u->forceFill(['prayer_block' => true, 'prayer_list' => ['fajr', 'dhuhr', 'asr']])->save();

        $ev = fn ($id, $key, $title, $start, $end) => ['id' => $id, 'status' => 'confirmed', 'summary' => $title,
            'start' => ['dateTime' => $start], 'end' => ['dateTime' => $end],
            'extendedProperties' => ['private' => ['salahslot_kind' => 'prayer', 'salahslot_prayer' => $key]]];
        Http::fake([
            'oauth2.googleapis.com/token' => Http::response(['access_token' => 'at', 'expires_in' => 3600]),
            'www.googleapis.com/calendar/v3/calendars/primary/events?*' => Http::response(['items' => [
                $ev('e-fajr', '2026-12-25_fajr', 'Fajr', '2026-12-25T00:33:00Z', '2026-12-25T00:53:00Z'),   // unchanged
                $ev('e-dhuhr', '2026-12-25_dhuhr', 'Dhuhr', '2026-12-25T07:00:00Z', '2026-12-25T07:20:00Z'), // moved + now Jumu'ah
                $ev('e-isha', '2026-12-25_isha', 'Isha', '2026-12-25T13:00:00Z', '2026-12-25T13:20:00Z'),    // no longer wanted
            ]]),
            'www.googleapis.com/calendar/v3/calendars/primary/events*' => Http::response(['id' => 'new'], 200),
        ]);

        $stats = app(PrayerBlocker::class)->sync($u->fresh());
        $this->assertSame(['created' => 1, 'updated' => 1, 'deleted' => 1], $stats);
        Http::assertSent(fn ($r) => $r->method() === 'POST' && str_contains($r->url(), '/events?sendUpdates=none')
            && $r['summary'] === 'Asr' && $r['transparency'] === 'opaque' && $r['extendedProperties']['private']['salahslot_prayer'] === '2026-12-25_asr');
        Http::assertSent(fn ($r) => $r->method() === 'PATCH' && str_contains($r->url(), '/events/e-dhuhr') && $r['summary'] === "Jumu'ah");
        Http::assertSent(fn ($r) => $r->method() === 'DELETE' && str_contains($r->url(), '/events/e-isha'));
        Http::assertNotSent(fn ($r) => str_contains($r->url(), '/events/e-fajr'));
        Http::assertSent(fn ($r) => $r->method() === 'GET' && str_contains(urldecode($r->url()), 'privateExtendedProperty=salahslot_kind=prayer'));
    }

    public function test_command_queues_only_due_users(): void
    {
        Queue::fake();
        $this->token();
        $this->readyUser()->forceFill(['prayer_block' => true, 'prayer_synced_at' => now()->subHours(2)])->save();
        $this->artisan('prayers:sync')->expectsOutput('Queued 0 prayer-block syncs.')->assertSuccessful();
        User::first()->forceFill(['prayer_synced_at' => now()->subDay()])->save();
        $this->artisan('prayers:sync')->expectsOutput('Queued 1 prayer-block syncs.')->assertSuccessful();
        Queue::assertPushed(\App\Jobs\SyncPrayerBlocks::class, 1);
    }
}
