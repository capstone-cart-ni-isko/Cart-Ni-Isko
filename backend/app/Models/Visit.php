<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;

class Visit extends Model
{
    protected static function booted(): void
    {
        static::updating(function (Visit $visit) {
            $old = $visit->getOriginal('appoint_qr');
            if ($visit->isDirty('appoint_qr') && $old && $visit->appoint_qr && $visit->appoint_qr !== $old) {
                \App\Support\ReplacedQr::remember($old);
            }
        });
    }

    protected $table = 'appointments';
    protected $primaryKey = 'appoint_id';
    public $timestamps = false;

    protected $fillable = [
        'appoint_id',
        'cust_id',
        'emp_id',
        'appoint_type',
        'appoint_status',
        'appoint_qr',
        'appoint_start',
        'appoint_end',
        'appoint_created',
        'appoint_closed',
    ];

    protected $casts = [
        'appoint_start' => 'datetime',
        'appoint_end' => 'datetime',
        'appoint_created' => 'datetime',
        'appoint_closed' => 'datetime',
    ];

    public function customer()
    {
        return $this->belongsTo(Customer::class, 'cust_id', 'cust_id');
    }

    public function employee()
    {
        return $this->belongsTo(Employee::class, 'emp_id', 'emp_id');
    }

    public function isOpen(): bool
    {
        return $this->appoint_status === 'upcoming' && $this->appoint_closed === null;
    }
}
