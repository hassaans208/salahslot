<?php

namespace App\Console\Commands;

use App\Jobs\SyncPrayerBlocks;
use App\Models\User;
use Illuminate\Console\Command;

/** Run hourly from cron: refreshes each user's prayer blocks about once a day (rolling 7 days). */
class SyncPrayerBlocksCommand extends Command
{
    protected $signature = 'prayers:sync {--all : Ignore the once-a-day spacing}';

    protected $description = 'Queue Google Calendar prayer-block syncs for users who turned it on';

    public function handle(): int
    {
        $n = 0;
        User::query()
            ->where('prayer_block', true)->whereNotNull('google_refresh_token')->whereNotNull('location_tz')
            ->when(! $this->option('all'), fn ($q) => $q->where(fn ($q) => $q->whereNull('prayer_synced_at')->orWhere('prayer_synced_at', '<', now()->subHours(20))))
            ->select('id')->chunkById(200, function ($users) use (&$n) {
                foreach ($users as $u) {
                    SyncPrayerBlocks::dispatch($u->id);
                    $n++;
                }
            });
        $this->info("Queued $n prayer-block syncs.");

        return self::SUCCESS;
    }
}
