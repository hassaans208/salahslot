<?php

namespace App\Console\Commands;

use App\Mail\TrialNotice;
use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Mail;

/** Hourly from cron. Each trial email goes out once per user; skipped for users who opted out of offers. */
class SendTrialNoticesCommand extends Command
{
    protected $signature = 'trials:notify';

    protected $description = 'Email trial users 3 days before the end, on the last day, and after it ends';

    public function handle(): int
    {
        $sent = 0;
        User::query()
            ->whereNotNull('trial_used_at')->where('plan_status', 'trial')->where('promo_opt_out', false)
            ->where('plan_ends_at', '>', now()->subDays(3))
            ->chunkById(200, function ($users) use (&$sent) {
                foreach ($users as $u) {
                    $kind = $this->dueKind($u);
                    if (! $kind) {
                        continue;
                    }
                    Mail::to($u->email)->queue(new TrialNotice($u, $kind));
                    $u->forceFill(['trial_notices' => array_values(array_unique([...($u->trial_notices ?? []), $kind]))])->save();
                    $sent++;
                }
            });
        $this->info("Queued $sent trial emails.");

        return self::SUCCESS;
    }

    private function dueKind(User $u): ?string
    {
        $done = $u->trial_notices ?? [];
        $left = now()->diffInHours($u->plan_ends_at, false); // negative once ended

        return match (true) {
            $left <= 0 => in_array('ended', $done, true) ? null : 'ended',
            $left <= 24 => in_array('last', $done, true) ? null : 'last',
            $left <= 72 => (in_array('3d', $done, true) || in_array('last', $done, true)) ? null : '3d',
            default => null,
        };
    }
}
