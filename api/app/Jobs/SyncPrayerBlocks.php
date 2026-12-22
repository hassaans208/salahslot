<?php

namespace App\Jobs;

use App\Models\User;
use App\Services\PrayerBlocker;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Throwable;

class SyncPrayerBlocks implements ShouldQueue, ShouldBeUnique
{
    use Queueable;

    public int $tries = 3;

    public int $backoff = 60;

    public function __construct(public int $userId) {}

    public function uniqueId(): string
    {
        return (string) $this->userId;
    }

    public function handle(PrayerBlocker $blocker): void
    {
        $user = User::find($this->userId);
        if (! $user || ! $user->google_refresh_token) {
            return;
        }
        try {
            $blocker->sync($user);
            $user->forceFill(['prayer_synced_at' => now(), 'prayer_error' => null])->save();
        } catch (Throwable $e) {
            $user->forceFill(['prayer_error' => mb_substr($e->getMessage(), 0, 200)])->save();
            throw $e;
        }
    }
}
