<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('plan', 20)->default('free');            // free | pro
            $table->string('plan_status', 20)->nullable();          // active, trialing, canceled, paused...
            $table->string('plan_period', 10)->nullable();          // MONTHLY | YEARLY
            $table->timestamp('plan_renews_at')->nullable();        // current billing period end
            $table->timestamp('plan_ends_at')->nullable();          // set when a cancellation is scheduled/done
            $table->string('billing_customer_id', 64)->nullable()->unique();
        });
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn(['plan', 'plan_status', 'plan_period', 'plan_renews_at', 'plan_ends_at', 'billing_customer_id']));
    }
};
