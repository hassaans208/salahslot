<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            // Location is optional and rounded to ~1 km before saving
            $table->decimal('location_lat', 6, 2)->nullable();
            $table->decimal('location_lng', 6, 2)->nullable();
            $table->string('location_tz', 64)->nullable();
            $table->string('location_label', 80)->nullable();
            // Google Calendar connection (refresh token stored encrypted)
            $table->string('google_email', 190)->nullable();
            $table->text('google_refresh_token')->nullable();
            $table->timestamp('google_connected_at')->nullable();
        });
        Schema::table('meetings', function (Blueprint $table) {
            $table->string('google_event_id', 128)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('meetings', fn (Blueprint $t) => $t->dropColumn('google_event_id'));
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn([
            'location_lat', 'location_lng', 'location_tz', 'location_label',
            'google_email', 'google_refresh_token', 'google_connected_at',
        ]));
    }
};
