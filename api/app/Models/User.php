<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    protected $fillable = ['name', 'email', 'password'];

    protected $hidden = ['password', 'remember_token', 'google_refresh_token', 'clerk_id', 'billing_customer_id'];

    protected function casts(): array
    {
        return [
            'plan_renews_at' => 'datetime',
            'plan_ends_at' => 'datetime',
            'trial_used_at' => 'datetime',
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'google_refresh_token' => 'encrypted',
            'google_connected_at' => 'datetime',
            'location_lat' => 'float',
            'location_lng' => 'float',
        ];
    }

    /** Public profile for the API: never exposes tokens. */
    public function toApi(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'location' => $this->location_tz ? [
                'lat' => $this->location_lat, 'lng' => $this->location_lng,
                'tz' => $this->location_tz, 'label' => $this->location_label,
            ] : null,
            'google' => $this->google_connected_at ? ['email' => $this->google_email] : null,
            'plan' => [
                'name' => $this->isPro() ? 'pro' : 'free',
                'period' => $this->plan_period,
                'renews_at' => $this->plan_renews_at?->toIso8601String(),
                'ends_at' => $this->plan_ends_at?->toIso8601String(),
                'trial' => $this->onTrial(),
                'trial_available' => $this->trial_used_at === null && ! $this->isPro(),
                'trial_days' => (int) config('salahslot.billing.trial_days'),
                'limits' => $this->limits(),
            ],
        ];
    }

    /** Pro while the subscription is active/trialing and not past a scheduled end. */
    public function isPro(): bool
    {
        return $this->plan === 'pro' && (! $this->plan_ends_at || $this->plan_ends_at->isFuture());
    }

    /** Our own no-card trial (Kelviq trials use status "trialing" and come via the webhook). */
    public function onTrial(): bool
    {
        return $this->isPro() && $this->plan_status === 'trial';
    }

    public function limits(): array
    {
        return \App\Support\Plan::limits($this->isPro());
    }

    public function teams(): HasMany
    {
        return $this->hasMany(Team::class);
    }

    public function meetings(): HasMany
    {
        return $this->hasMany(Meeting::class);
    }
}
