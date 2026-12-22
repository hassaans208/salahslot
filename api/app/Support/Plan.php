<?php

namespace App\Support;

/** Plan limits in one place. Prayer blocking and Ramadan mode are free for everyone. */
class Plan
{
    public static function limits(bool $pro): array
    {
        $key = $pro ? 'pro' : 'free';

        return [
            'teams' => (int) config("salahslot.billing.limits.$key.teams"),
            'members' => (int) config("salahslot.billing.limits.$key.members"),
            'ai_daily' => (int) config("salahslot.billing.limits.$key.ai_daily"),
        ];
    }

    /** 402 payload the apps turn into an "Upgrade to Pro" prompt. */
    public static function upgrade(string $message): array
    {
        return ['message' => $message, 'code' => 'upgrade_required'];
    }
}
