<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Pre-order pickups choose their slot once the order is ready, so a pickup row
 * can exist before it has an appointment; and an order may change its pickup
 * slot a limited number of times (OrdersAPI::pickupRebookLimit).
 *
 * The live Supabase schema was changed by hand with the same two statements:
 *   ALTER TABLE pickup ALTER COLUMN appoint_id DROP NOT NULL;
 *   ALTER TABLE pickup ADD COLUMN IF NOT EXISTS pickup_rebooks smallint NOT NULL DEFAULT 0;
 * so this migration only does what is still missing.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('pickup')) {
            return;
        }

        if (! Schema::hasColumn('pickup', 'pickup_rebooks')) {
            Schema::table('pickup', static function (Blueprint $table) {
                $table->smallInteger('pickup_rebooks')->default(0);
            });
        }

        // appoint_id is already nullable in the create_store_tables migration.
    }

    public function down(): void
    {
        // Pickups without a slot may exist by now: never made required again.
    }
};
