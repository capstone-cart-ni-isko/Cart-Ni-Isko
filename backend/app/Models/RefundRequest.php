<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * A customer's refund request for one order. Policy: only product defects
 * validated upon release qualify; staff approve (PayMongo refund) or reject.
 */
class RefundRequest extends Model
{
    protected $table = 'refund_request';
    protected $primaryKey = 'refund_id';
    public $timestamps = false;

    protected $fillable = [
        'ord_id',
        'cust_id',
        'refund_reason',
        'refund_details',
        'refund_amount',
        'refund_status',
        'refund_note',
        'refund_ref',
        'emp_id',
        'refund_created',
        'refund_decided',
    ];

    protected $casts = [
        'refund_amount'  => 'float',
        'refund_created' => 'datetime',
        'refund_decided' => 'datetime',
    ];
}
