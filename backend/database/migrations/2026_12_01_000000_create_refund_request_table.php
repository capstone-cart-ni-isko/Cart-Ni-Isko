<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Customer refund requests (policy: product defects validated upon release).
 * The production schema is kept by hand in Supabase; the same SQL is:
 *
 *   CREATE TABLE IF NOT EXISTS refund_request (
 *     refund_id      bigserial PRIMARY KEY,
 *     ord_id         bigint NOT NULL,
 *     cust_id        bigint NOT NULL,
 *     refund_reason  varchar(40) NOT NULL DEFAULT 'defect',
 *     refund_details text NOT NULL,
 *     refund_amount  numeric(10,2) NOT NULL DEFAULT 0,
 *     refund_status  varchar(20) NOT NULL DEFAULT 'pending',
 *     refund_note    text,
 *     refund_ref     varchar(120),
 *     emp_id         bigint,
 *     refund_created timestamp NOT NULL DEFAULT now(),
 *     refund_decided timestamp
 *   );
 *   CREATE INDEX IF NOT EXISTS refund_request_ord_id_idx ON refund_request (ord_id);
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('refund_request')) {
            return;
        }
        Schema::create('refund_request', function (Blueprint $table) {
            $table->bigIncrements('refund_id');
            $table->unsignedBigInteger('ord_id')->index();
            $table->unsignedBigInteger('cust_id');
            $table->string('refund_reason', 40)->default('defect');
            $table->text('refund_details');
            $table->decimal('refund_amount', 10, 2)->default(0);
            $table->string('refund_status', 20)->default('pending');
            $table->text('refund_note')->nullable();
            $table->string('refund_ref', 120)->nullable();
            $table->unsignedBigInteger('emp_id')->nullable();
            $table->timestamp('refund_created')->useCurrent();
            $table->timestamp('refund_decided')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('refund_request');
    }
};
