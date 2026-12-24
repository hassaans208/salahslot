<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('promo_opt_out')->default(false); // "don't promote": no upsell links in Claude, no trial emails
            $table->json('trial_notices')->nullable();         // which trial emails were sent: 3d, last, ended
        });
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn(['promo_opt_out', 'trial_notices']));
    }
};
