<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('prayer_block')->default(false);
            $table->string('prayer_method', 32)->nullable();
            $table->string('prayer_madhab', 10)->nullable();
            $table->unsignedSmallInteger('prayer_minutes')->default(20);
            $table->json('prayer_list')->nullable();
            $table->timestamp('prayer_synced_at')->nullable();
            $table->string('prayer_error', 200)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn(['prayer_block', 'prayer_method', 'prayer_madhab', 'prayer_minutes', 'prayer_list', 'prayer_synced_at', 'prayer_error']));
    }
};
