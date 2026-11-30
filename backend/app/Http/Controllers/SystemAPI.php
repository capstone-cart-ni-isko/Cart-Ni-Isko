<?php

namespace App\Http\Controllers;

use App\Models\CustLog;
use App\Models\CustNotif;
use App\Models\Customer;
use App\Models\EmpLog;
use App\Models\EmpNotif;
use App\Models\Employee;
use App\Models\Schedule;
use App\Services\ReportBuilder;
use App\Support\EmployeePassword;
use App\Support\SystemSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;

class SystemAPI extends Controller
{

    private const configKeys = [
        'store_name' => 'string',
        'store_location' => 'string',
        'store_contact' => 'string',
        'operating_hours' => 'string',
    ];

    private const bicolDomain = '@bicol-u.edu.ph';

    public function status()
    {
        try {
            return $this->performStatus();
        } catch (\Throwable $e) {
            report($e);

            return $this->fail('Could not read the setup status. Please try again.', 500);
        }
    }

    private function performStatus()
    {
        $missing = SystemSettings::missingCritical();

        return response()->json([
            'success' => true,
            'message' => 'Setup status retrieved successfully.',
            'data'    => [
                'setup_complete' => count($missing) === 0,
                'missing_critical' => $missing,
                'needs_initial_super_admin' => $this->rosterEmpty(),
                'bicol_domain' => self::bicolDomain,
                'store' => [
                    'store_name'      => (string) SystemSettings::get('store_name', ''),
                    'store_location'  => (string) SystemSettings::get('store_location', ''),
                    'store_contact'   => (string) SystemSettings::get('store_contact', ''),
                    'operating_hours' => (string) SystemSettings::get('operating_hours', ''),
                ],
            ],
        ], 200);
    }

    public function initialize(Request $json)
    {
        if (! $this->rosterEmpty()) {
            return response()->json([
                'success' => false,
                'code'    => 'ALREADY_INITIALIZED',
                'message' => 'The store already has employees. Ask an admin to enroll you instead.',
            ], 409);
        }

        $email = strtolower(trim((string) $json->input('email', '')));
        $surname = trim((string) $json->input('surname', ''));
        $givname = trim((string) $json->input('givname', ''));
        $phone = trim((string) $json->input('phone', ''));

        if ($email === '' || $surname === '' || $givname === '' || $phone === '') {
            return response()->json([
                'success' => false,
                'message' => 'Email, surname, given name and phone are required.',
            ], 422);
        }

        if (! str_ends_with($email, self::bicolDomain)) {
            return response()->json([
                'success' => false,
                'message' => 'The super admin email must be a Bicol University address (' . self::bicolDomain . ').',
            ], 422);
        }

        if (Employee::where('emp_email', $email)->exists()) {
            return response()->json([
                'success' => false,
                'message' => 'Email already exists',
            ], 409);
        }

        $generated = false;
        $password = (string) $json->input('password', '');

        if ($password === '') {
            $password = EmployeePassword::generateTemporary(20);
            $generated = true;
        } elseif (! EmployeePassword::meetsStandard($password)) {
            return response()->json([
                'success' => false,
                'code'    => 'WEAK_PASSWORD',
                'message' => EmployeePassword::STANDARD_MESSAGE,
            ], 422);
        }

        $config = [];
        foreach (self::configKeys as $key => $type) {
            if ($json->has($key)) {
                $config[$key] = trim((string) $json->input($key));
            }
        }

        $configuring = count($config) > 0;
        if ($configuring) {
            foreach ($config as $value) {
                if ($value === '') {
                    return response()->json([
                        'success' => false,
                        'code'    => 'INCOMPLETE_CONFIG',
                        'message' => 'Critical configuration fields may not be left empty.',
                    ], 422);
                }
            }
        }

        try {
            $employee = Employee::forceCreate($this->existingColumns('employee', [
                'emp_created'  => now(),
                'emp_password' => EmployeePassword::make($password),
                'emp_surname'  => $surname,
                'emp_givname'  => $givname,
                'emp_midname'  => '',
                'emp_suffix'   => '',
                'emp_pronoun'  => 'they/them',
                'emp_callcode' => '+63',
                'emp_phone'    => $phone,
                'emp_email'    => $email,
                'emp_categ'    => 'super admin',
                'emp_type'     => 'SUPER ADMIN',
                'emp_instore'  => false,
                'emp_present'  => false,
                'emp_suspended' => null,
                'emp_deleted'   => null,
            ]));

            if ($configuring) {
                SystemSettings::putMany($config);
            }

            $this->logEmployee((int) $employee->emp_id, 'edit',
                'POST /api/setup/initialize - initial super admin created'
                . ($configuring ? ' and configuration saved' : ''));

            return response()->json([
                'success' => true,
                'message' => $generated
                    ? 'Setup complete. Your super admin account is ready - copy the generated password now, it is shown once.'
                    : 'Setup complete. Your super admin account is ready.',
                'data'    => array_merge($employee->toArray(), [
                    'setup_complete' => count(SystemSettings::missingCritical()) === 0,
                    'generated_password' => $generated ? $password : null,
                    'must_change_password' => $generated,
                ]),
            ], 201);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Setup failed',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    private function rosterEmpty(): bool
    {
        try {
            return ! Employee::query()->exists();
        } catch (\Throwable $e) {
            return false;
        }
    }

    public function systemSettingsPayload(): array
    {
        $settings = SystemSettings::all();

        $missing = SystemSettings::missingCritical();
        $settings['setup_complete'] = count($missing) === 0;
        $settings['missing_critical'] = $missing;

        return $settings;
    }

    public function applySystemSettings(array $system)
    {
        if (empty($system)) {
            return null;
        }

        if (isset($system['closed_dates']) && is_array($system['closed_dates'])) {
            $already = array_column(SystemSettings::closedDates(), 'date');
            foreach ($system['closed_dates'] as $row) {
                $date = is_array($row) ? (string) ($row['date'] ?? '') : (string) $row;
                if ($date === '' || in_array($date, $already, true)) continue;
                $booked = \App\Models\Visit::whereNull('appoint_closed')
                    ->where('appoint_status', 'upcoming')
                    ->whereDate('appoint_start', $date)
                    ->count();
                if ($booked > 0) {
                    return response()->json([
                        'success' => false,
                        'code'    => 'DAY_HAS_BOOKINGS',
                        'message' => $date . ' has ' . $booked . ' booking' . ($booked === 1 ? '' : 's')
                            . '. Use "Close day & move bookings" in Appointments to move them first.',
                        'data'    => ['date' => $date, 'bookings' => $booked],
                    ], 409);
                }
            }
        }

        foreach ($system as $key => $value) {
            $problem = SystemSettings::invalid((string) $key, $value);
            if ($problem !== null) {
                return response()->json([
                    'success' => false,
                    'message' => $problem,
                ], 422);
            }
        }

        if (! SystemSettings::putMany($system)) {
            return response()->json([
                'success' => false,
                'message' => 'System settings could not be written to storage. Nothing was saved.',
            ], 500);
        }

        return null;
    }

    const shiftFields = ['emp_id', 'shift_date', 'shift_start', 'shift_end', 'unavailable'];

    const shiftUnavailableField = 'unavailable';

    public function displayShifts(Request $json)
    {
        try {
            return $this->performDisplayShifts($json);
        } catch (\Throwable $e) {
            report($e);

            return $this->fail('Could not retrieve the duty shifts. Please try again.', 500);
        }
    }

    private function performDisplayShifts(Request $json)
    {
        $shifts = $this->filteredShifts($json)
            ->with('employee')
            ->get()
            ->map(fn (Schedule $shift) => $this->shiftPayload($shift));

        $status = strtoupper((string) $json->query('status'));
        if ($status !== '') {
            $shifts = $shifts->where('status', $status)->values();
        }

        return response()->json([
            'success' => true,
            'message' => 'Duty shifts retrieved successfully',
            'data'    => $shifts,
        ], 200);
    }

    public function createShift(Request $json)
    {
        $validator = (new DatabaseAPI())->createShift($json);
        if ($validator) return $validator;

        $start = $this->windowStart($json);
        $end   = $this->windowEnd($json);
        if ($start === null || $end === null) {
            return $this->fail('A schedule block needs both a start and an end time.');
        }

        $blocked = $this->shiftWindowBlocked(
            $json,
            (int) $json->input('emp_id'),
            $start,
            $end
        );
        if ($blocked) return $blocked;

        try {
            $this->logActor($json, 'edit', 'POST /api/shifts');

            $start = $this->windowStart($json);
            $end   = $this->windowEnd($json);

            $shift = Schedule::create([
                'sched_id'         => $this->nextId('schedules', 'sched_id'),
                'emp_id'         => (int) $json->input('emp_id'),
                'sched_time_start' => $start,
                'sched_time_end'   => $end,
                'sched_created'  => now(),
                'sched_disabled' => null,
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Duty shift created successfully',
                'data'    => $this->shiftPayload($shift->load('employee')),
            ], 201);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to create duty shift.',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    public function updateShift(Request $json, $shiftId)
    {
        $shift = Schedule::with('employee')->find($shiftId);
        if (! $shift) {
            return response()->json(['success' => false, 'message' => 'Duty shift not found'], 404);
        }

        $actor = $json->user('api');
        $isAdmin = $actor instanceof Employee && ($this->isSuperAdmin($actor) || $actor->isAdmin());

        if (! $isAdmin) {
            if (! $actor instanceof Employee || (int) $actor->getKey() !== (int) $shift->emp_id) {
                return response()->json([
                    'success' => false,
                    'message' => 'You may only modify your own duty schedule.',
                ], 403);
            }

            $adminOnly = [
                'emp_id', 'shift_date', 'shift_start', 'shift_end',
                'emp_instore', 'shift_type', 'shift_location', 'status',
            ];
            $attempted = array_values(array_filter(
                array_keys($json->all()),
                fn ($key) => in_array($key, $adminOnly, true)
            ));

            if ($attempted !== []) {
                return response()->json([
                    'success' => false,
                    'message' => 'Only your own availability exception can be changed here. '
                        . 'An admin preschedules and amends duty blocks.',
                ], 403);
            }
        }

        $wasStaffed = $shift->isStaffed();

        $validator = (new DatabaseAPI())->updateShift($json, $shift);
        if ($validator) return $validator;

        $start = $this->windowStart($json, $shift);
        $end   = $this->windowEnd($json, $shift);

        $storedStart = $shift->sched_time_start;
        $storedEnd   = $shift->sched_time_end;

        $windowChanged = ($start !== null && (! $storedStart || ! $start->equalTo($storedStart)))
            || ($end !== null && (! $storedEnd || ! $end->equalTo($storedEnd)));

        $resultingStart = $start ?? $storedStart;
        $resultingEnd   = $end ?? $storedEnd;

        if ($windowChanged && $resultingStart && $resultingEnd) {
            $empId = (int) ($json->input('emp_id') ?: $shift->emp_id);
            $blocked = $this->shiftWindowBlocked(
                $json,
                $empId,
                $resultingStart,
                $resultingEnd,
                (int) $shift->sched_id
            );
            if ($blocked) return $blocked;
        }

        try {
            if ($json->has('emp_instore')) {
                $blocked = $this->availabilityDeadlineBlocked($json, (int) $shift->emp_id);
                if ($blocked) return $blocked;
                $this->changeAvailability($shift, $json->boolean('emp_instore'));
            }

            if ($json->has(self::shiftUnavailableField)) {
                $unavailable = $json->boolean(self::shiftUnavailableField);

                $blocked = $this->availabilityDeadlineBlocked($json, (int) $shift->emp_id);
                if ($blocked) return $blocked;

                if ($unavailable && $shift->sched_disabled === null) {
                    $weekMinutes = $this->weekMinutes(
                        (int) $shift->emp_id,
                        $shift->sched_time_start,
                        $shift->sched_time_end,
                        (int) $shift->sched_id
                    ) - $shift->minutes();

                    $floor = $this->weeklyFloorProblem($weekMinutes);
                    if ($floor !== null) return $floor;

                    $shift->sched_disabled = now();
                } elseif (! $unavailable && $shift->sched_disabled !== null) {
                    $weekMinutes = $this->weekMinutes(
                        (int) $shift->emp_id,
                        $shift->sched_time_start,
                        $shift->sched_time_end,
                        (int) $shift->sched_id
                    ) + $shift->minutes();

                    $floor = $this->weeklyFloorProblem($weekMinutes);
                    if ($floor !== null) return $floor;

                    $shift->sched_disabled = null;
                }
            }

            $justUnavailable = $json->boolean(self::shiftUnavailableField)
                && $shift->sched_disabled !== null
                && ! $shift->isStaffed()
                && $wasStaffed;

            if ($json->has('emp_id')) $shift->emp_id = (int) $json->input('emp_id');

            if ($start !== null) $shift->sched_time_start = $start;
            if ($end !== null) $shift->sched_time_end = $end;

            $shift->save();

            if ($justUnavailable) {
                $this->announceBlockUnavailable($shift);
            }

            if ($shift->wasChanged()) {
                $this->logActor($json, 'edit', 'PUT /api/shifts/' . $shift->sched_id);
            }

            return response()->json([
                'success' => true,
                'message' => 'Duty shift updated successfully',
                'data'    => $this->shiftPayload($shift->fresh('employee')),
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to update duty shift.',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    public function cancelShift(Request $json, $shiftId)
    {
        try {
            return $this->performCancelShift($json, $shiftId);
        } catch (\Throwable $e) {
            report($e);

            return $this->fail('Could not cancel the duty shift. Please try again.', 500);
        }
    }

    private function performCancelShift(Request $json, $shiftId)
    {
        $shift = Schedule::with('employee')->find($shiftId);
        if (! $shift) {
            return response()->json(['success' => false, 'message' => 'Duty shift not found'], 404);
        }

        if (! $this->isAdmin($json->user('api')) && $shift->isStaffed()) {
            $weekAfter = $this->weekMinutes(
                (int) $shift->emp_id,
                $shift->sched_time_start,
                $shift->sched_time_end,
                (int) $shift->sched_id
            ) - $shift->minutes();

            $floor = $this->weeklyFloorProblem($weekAfter);
            if ($floor !== null) return $floor;
        }

        $cancelled = $this->shiftPayload($shift);
        $shift->delete();

        $this->logActor($json, 'delete', 'DELETE /api/shifts/' . $shiftId);

        return response()->json([
            'success' => true,
            'message' => 'Duty shift cancelled successfully',
            'data'    => $cancelled,
        ], 200);
    }

    private function windowStart(Request $json, ?Schedule $shift = null)
    {
        if ($json->has('shift_date') && $json->has('shift_start')) {
            return Carbon::parse($json->input('shift_date') . ' ' . $json->input('shift_start'));
        }
        if ($json->has('shift_date') && $shift) {
            return Carbon::parse($json->input('shift_date') . ' ' . $shift->sched_time_start->format('H:i'));
        }
        if ($json->has('shift_start') && $shift) {
            return Carbon::parse($shift->sched_time_start->toDateString() . ' ' . $json->input('shift_start'));
        }

        return null;
    }

    private function windowEnd(Request $json, ?Schedule $shift = null)
    {
        if ($json->has('shift_end')) {
            $date = $json->input('shift_date')
                ?: ($shift && $shift->sched_time_end
                    ? $shift->sched_time_end->toDateString()
                    : optional($shift->sched_time_start)->toDateString());
            if ($date !== null) {
                return Carbon::parse($date . ' ' . $json->input('shift_end'));
            }
        }

        return $shift ? $shift->sched_time_end : null;
    }

    private function shiftWindowBlocked(
        Request $json,
        int $empId,
        Carbon $start,
        Carbon $end,
        ?int $ignoreShiftId = null
    ) {
        $grid = $this->shiftOffGrid($start) ?? $this->shiftOffGrid($end);
        if ($grid !== null) return $grid;

        $past = $this->shiftTooFarInPast($json, $start);
        if ($past !== null) return $past;

        $clash = $this->overlappingShift($empId, $start, $end, $ignoreShiftId);
        if ($clash !== null) {
            return $this->fail(
                'That time block overlaps with an existing shift ('
                . $clash->sched_time_start->format('H:i') . ' to '
                . $clash->sched_time_end->format('H:i')
                . ') for the same employee. Overlapping duty blocks are not allowed. Please choose a different timeslot.'
            );
        }

        return $this->weeklyFloorProblem(
            $this->weekMinutes($empId, $start, $end, $ignoreShiftId)
        );
    }

    private function shiftOffGrid(Carbon $time)
    {
        if ((int) $time->minute % 10 === 0 && (int) $time->second === 0) {
            return null;
        }

        return $this->fail(
            'Duty shifts must be set in 10-minute intervals (for example: 08:00, 08:10, or 08:20).'
        );
    }

    private function shiftTooFarInPast(Request $json, Carbon $start)
    {
        if ($this->isAdmin($json->user('api'))) {
            return null;
        }

        if (! $start->copy()->addDay()->isPast()) {
            return null;
        }

        return $this->fail(
            'Schedule blocks that start more than 24 hours in the past cannot be scheduled.'
        );
    }

    private function overlappingShift(int $empId, Carbon $start, Carbon $end, ?int $ignoreShiftId = null): ?Schedule
    {
        $crossing = Schedule::where('emp_id', $empId)
            ->whereNull('sched_disabled')
            ->where('sched_time_start', '<', $end)
            ->where('sched_time_end', '>', $start)
            ->when($ignoreShiftId !== null, fn ($query) => $query->where('sched_id', '!=', $ignoreShiftId))
            ->get()
            ->first(function (Schedule $block) use ($start, $end) {
                return ! ($block->sched_time_start->lte($start) && $block->sched_time_end->gte($end));
            });

        return $crossing;
    }

    private function weekMinutes(int $empId, Carbon $start, Carbon $end, ?int $ignoreShiftId = null): int
    {
        $weekStart = $start->copy()->startOfWeek();
        $weekEnd   = $weekStart->copy()->addWeek();

        $minutes = Schedule::where('emp_id', $empId)
            ->whereNull('sched_disabled')
            ->where('sched_time_start', '>=', $weekStart)
            ->where('sched_time_start', '<', $weekEnd)
            ->when($ignoreShiftId !== null, fn ($query) => $query->where('sched_id', '!=', $ignoreShiftId))
            ->get()
            ->sum(fn (Schedule $block) => $block->minutes());

        return (int) $minutes + max(0, (int) $start->diffInMinutes($end));
    }

    private function weeklyFloorProblem(int $minutes)
    {
        $floor = (int) SystemSettings::get('min_weekly_minutes', 180);
        if ($floor <= 0 || $minutes >= $floor) {
            return null;
        }

        return $this->fail(
            'That change would leave the employee with ' . $minutes . ' scheduled minutes that week, below the '
            . $floor . '-minute weekly minimum. Please add more duty hours to satisfy the weekly requirement.'
        );
    }

    private function filteredShifts(Request $json)    {
        $query = Schedule::query();
        $employeeId = $json->query('emp_id');
        $date = $json->query('date');
        $dateFrom = $json->query('date_from');
        $dateTo = $json->query('date_to');

        if ($employeeId !== null) $query->where('emp_id', (int) $employeeId);
        if ($date !== null) $query->whereDate('sched_time_start', $date);
        if ($dateFrom !== null) $query->whereDate('sched_time_start', '>=', $dateFrom);
        if ($dateTo !== null) $query->whereDate('sched_time_start', '<=', $dateTo);

        return $query->orderBy('sched_time_start')->orderBy('sched_id');
    }

    private function shiftPayload(Schedule $shift): array
    {
        $employee = $shift->employee;
        $start = $shift->sched_time_start;
        $end = $shift->sched_time_end;

        return [
            'shift_id'       => (int) $shift->sched_id,
            'emp_id'         => (int) $shift->emp_id,
            'employee_name'  => $employee
                ? trim($employee->emp_givname . ' ' . $employee->emp_surname)
                : null,
            'shift_date'     => $start ? $start->toDateString() : null,
            'shift_start'    => $start ? $start->format('H:i') : null,
            'shift_end'      => $end ? $end->format('H:i') : null,
            'shift_type'     => null,
            'shift_location' => null,
            'unavailable'    => $shift->sched_disabled !== null,
            'unavailable_at' => optional($shift->sched_disabled)->toDateTimeString(),
            'status'         => $this->shiftStatus($shift),
            'shift_created'  => optional($shift->sched_created)->toDateTimeString(),
            'created_by'     => null,
        ];
    }

    private function shiftStatus(Schedule $shift): string
    {
        if (! $shift->isStaffed()) {
            return 'PENDING REPLACEMENT';
        }

        if (! $shift->sched_time_start || ! $shift->sched_time_end) {
            return 'SCHEDULED';
        }

        if (now()->greaterThan($shift->sched_time_end)) return 'COMPLETED';
        if (now()->lessThan($shift->sched_time_start)) return 'SCHEDULED';
        if ($shift->employee === null || ! $shift->employee->inStore()) {
            return 'PENDING REPLACEMENT';
        }

        return 'ACTIVE';
    }

    private function changeAvailability(Schedule $shift, bool $inStore): void
    {
        $employee = $shift->employee;
        if ($employee === null || $employee->inStore() === $inStore) return;

        $employee->setInStore($inStore);

        if ($inStore) return;

        $this->notifyStaffShortage();
        $this->announceBlocksPendingReplacement(
            $this->staffBlocksNeedingCover($employee)
        );
    }

    private function announceBlockUnavailable(Schedule $shift): void
    {
        $this->notifyStaffShortage();
        $this->announceBlocksPendingReplacement([$shift]);
    }

        private function notifType(Request $json): string
        {
            $type = strtolower((string) $json->input('notif_type', $json->input('type', 'priority')));

            return in_array($type, ['priority', 'regular'], true) ? $type : 'priority';
        }

        public function createNotification(Request $json)
        {
            $validator = (new DatabaseAPI())->createNotification($json);
            if ($validator) return $validator;

            try {
                $recipientType = strtolower($json->input('recipient_type'));
                $recipientId   = $json->input('recipient_id');
                $notifMsg      = $json->input('notif_msg');
                $notifType     = $this->notifType($json);

                if ($recipientType === 'customer') {
                    $recipient = Customer::where('cust_id', $recipientId)->first();
                    if (!$recipient) {
                        return response()->json(['success' => false, 'message' => 'Customer not found'], 404);
                    }

                    $notif = CustNotif::create([
                        'custnotif_id'      => $this->nextId('custnotif', 'custnotif_id'),
                        'cust_id'           => $recipientId,
                        'custnotif_created' => now(),
                        'custnotif_read'    => null,
                        'custnotif_type'    => $notifType,
                        'custnotif_msg'     => $notifMsg,
                    ]);
                } else {
                    $recipient = Employee::where('emp_id', $recipientId)->first();
                    if (!$recipient) {
                        return response()->json(['success' => false, 'message' => 'Employee not found'], 404);
                    }

                    $notif = EmpNotif::create([
                        'empnotif_id'       => $this->nextId('empnotif', 'empnotif_id'),
                        'emp_id'           => $recipientId,
                        'empnotif_created' => now(),
                        'empnotif_read'    => null,
                        'empnotif_type'    => $notifType,
                        'empnotif_msg'     => $notifMsg,
                    ]);
                }

                $this->logActor($json, 'edit', 'POST /api/notif/create');

                return response()->json([
                    'success' => true,
                    'message' => 'Notification created successfully',
                    'data'    => $notif
                ], 201);

            } catch (\Exception $e) {
                return response()->json([
                    'success' => false,
                    'message' => 'Failed to create notification.',
                    'error'   => $e->getMessage()
                ], 500);
            }
        }

        public function distributeNotifications(Request $json)
        {
            $validator = (new DatabaseAPI())->distributeNotifications($json);
            if ($validator) return $validator;

            try {
                $recipientType = strtolower($json->input('recipient_type'));
                $notifMsg      = $json->input('notif_msg');
                $recipientIds  = $json->input('recipient_ids');
                $notifType     = $this->notifType($json);

                $sentCount = 0;
                $now = now();

                if ($recipientType === 'customer') {
                    $query = Customer::whereNull('cust_deleted')->whereNull('cust_suspended');
                    if (!empty($recipientIds) && is_array($recipientIds)) {
                        $query->whereIn('cust_id', $recipientIds);
                    }
                    $customers = $query->get();

                    $sentCount = 0;
                    foreach ($customers as $customer) {
                        CustNotif::create([
                            'custnotif_id'      => $this->nextId('custnotif', 'custnotif_id'),
                            'cust_id'           => $customer->cust_id,
                            'custnotif_created' => $now,
                            'custnotif_read'    => null,
                            'custnotif_type'    => $notifType,
                            'custnotif_msg'     => $notifMsg,
                        ]);
                        $sentCount++;
                    }
                } else {
                    $query = Employee::whereNull('emp_deleted')->whereNull('emp_suspended');
                    if (!empty($recipientIds) && is_array($recipientIds)) {
                        $query->whereIn('emp_id', $recipientIds);
                    }
                    $employees = $query->get();

                    foreach ($employees as $employee) {
                        EmpNotif::create([
                            'empnotif_id'       => $this->nextId('empnotif', 'empnotif_id'),
                            'emp_id'           => $employee->emp_id,
                            'empnotif_created' => $now,
                            'empnotif_read'    => null,
                            'empnotif_type'    => $notifType,
                            'empnotif_msg'     => $notifMsg,
                        ]);
                        $sentCount++;
                    }
                }

                $this->logActor($json, 'edit', 'POST /api/notif/distribute');

                return response()->json([
                    'success' => true,
                    'message' => 'Notifications distributed successfully',
                    'data' => [
                        'recipient_type' => $recipientType,
                        'notif_type'     => $notifType,
                        'sent_count'     => $sentCount,
                    ]
                ], 201);

            } catch (\Exception $e) {
                return response()->json([
                    'success' => false,
                    'message' => 'Failed to distribute notifications.',
                    'error'   => $e->getMessage()
                ], 500);
            }
        }

    private ReportBuilder $builder;

    public function __construct()
    {
        $this->builder = new ReportBuilder();
    }

    public function index(Request $json)
    {
        try {
            $user = $json->user();

            if (! $user instanceof Employee || ! $user->isAdmin()) {
                return response()->json(['success' => false, 'message' => 'Unauthorized'], 403);
            }

            $reports = DB::table('reports')
                ->where('emp_id', $user->emp_id)
                ->orderBy('report_created', 'desc')
                ->get();

            return response()->json([
                'success' => true,
                'message' => 'Reports retrieved successfully',
                'data' => $reports,
            ], 200);
        } catch (\Throwable $e) {
            Log::error('SystemAPI index error', ['error' => $e->getMessage()]);
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve reports.',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    public function show(Request $json, $id)
    {
        try {
            $user = $json->user();

            if (! $user instanceof Employee || ! $user->isAdmin()) {
                return response()->json(['success' => false, 'message' => 'Unauthorized'], 403);
            }

            $report = DB::table('reports')
                ->where('report_id', $id)
                ->where('emp_id', $user->emp_id)
                ->first();

            if (! $report) {
                return response()->json(['success' => false, 'message' => 'Report not found'], 404);
            }

            return response()->json([
                'success' => true,
                'message' => 'Report retrieved successfully',
                'data' => $report,
            ], 200);
        } catch (\Throwable $e) {
            Log::error('SystemAPI show error', ['error' => $e->getMessage()]);
            return response()->json([
                'success' => false,
                'message' => 'Failed to retrieve report',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    public function store(Request $json)
    {
        try {
            $user = $json->user();

            if (! $user instanceof Employee || ! $user->isAdmin()) {
                return response()->json(['success' => false, 'message' => 'Unauthorized'], 403);
            }

            $reportType = $json->input('report_type');
            $filters = $json->input('filters', []);
            $saveTemplate = $json->input('save_template', false);
            $templateName = $json->input('template_name');

            $reportData = match ($reportType) {
                'sales' => $this->builder->buildSalesReport($filters),
                'inventory' => $this->builder->buildInventoryReport($filters),
                'appointments' => $this->builder->buildAppointmentsReport($filters),
                'staffing' => $this->builder->buildStaffingReport($filters),
                default => throw new \InvalidArgumentException('Invalid report type'),
            };

            $report = null;
            if ($saveTemplate && $templateName) {
                $reportId = DB::table('reports')->insertGetId([
                    'emp_id' => $user->emp_id,
                    'report_created' => now(),
                    'report_title' => $templateName,
                    'report_text' => json_encode([
                        'type' => $reportType,
                        'filters' => $filters,
                    ]),
                    'report_file' => null,
                ], 'report_id');

                $report = DB::table('reports')->where('report_id', $reportId)->first();
            }

            return response()->json([
                'success' => true,
                'message' => 'Report generated successfully',
                'data' => [
                    'report' => $report,
                    'report_data' => $reportData,
                ],
            ], 201);
        } catch (\Throwable $e) {
            Log::error('SystemAPI store error', ['error' => $e->getMessage()]);
            return response()->json([
                'success' => false,
                'message' => 'Failed to generate report',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    public function update(Request $json, $id)
    {
        try {
            $user = $json->user();

            if (! $user instanceof Employee || ! $user->isAdmin()) {
                return response()->json(['success' => false, 'message' => 'Unauthorized'], 403);
            }

            $report = DB::table('reports')
                ->where('report_id', $id)
                ->where('emp_id', $user->emp_id)
                ->first();

            if (! $report) {
                return response()->json(['success' => false, 'message' => 'Report not found'], 404);
            }

            DB::table('reports')->where('report_id', $report->report_id)->update([
                'report_title' => $json->input('report_title', $report->report_title),
                'report_text' => $json->input('report_text', $report->report_text),
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Report template updated successfully',
                'data' => DB::table('reports')->where('report_id', $report->report_id)->first(),
            ], 200);
        } catch (\Throwable $e) {
            Log::error('SystemAPI update error', ['error' => $e->getMessage()]);
            return response()->json([
                'success' => false,
                'message' => 'Failed to update report',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    public function destroy(Request $json, $id)
    {
        try {
            $user = $json->user();

            if (! $user instanceof Employee || ! $user->isAdmin()) {
                return response()->json(['success' => false, 'message' => 'Unauthorized'], 403);
            }

            $report = DB::table('reports')
                ->where('report_id', $id)
                ->where('emp_id', $user->emp_id)
                ->first();

            if (! $report) {
                return response()->json(['success' => false, 'message' => 'Report not found'], 404);
            }

            DB::table('reports')->where('report_id', $report->report_id)->delete();

            return response()->json([
                'success' => true,
                'message' => 'Report template deleted successfully',
            ], 200);
        } catch (\Throwable $e) {
            Log::error('SystemAPI destroy error', ['error' => $e->getMessage()]);
            return response()->json([
                'success' => false,
                'message' => 'Failed to delete report',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    const staleMinutes = 120;

    public function schedulerHealth(Request $json)
    {
        try {
            return $this->performSchedulerHealth($json);
        } catch (\Throwable $e) {
            report($e);

            return $this->fail('Could not read the scheduler heartbeat. Please try again.', 500);
        }
    }

    private function performSchedulerHealth(Request $json)
    {
        $lastRun = trim((string) @file_get_contents(storage_path('framework/scheduler-heartbeat')));
        $ageSeconds = $lastRun === ''
            ? null
            : (int) Carbon::parse($lastRun)->diffInSeconds(now(), true);
        $isRunning = $ageSeconds !== null && $ageSeconds <= self::staleMinutes * 60;

        return response()->json([
            'success'             => true,
            'status'              => $isRunning ? 'RUNNING' : 'STALLED',
            'job'                 => 'priority-notification-follow-ups',
            'last_heartbeat'      => $lastRun === '' ? null : $lastRun,
            'age_seconds'         => $ageSeconds,
            'stale_after_minutes' => self::staleMinutes,
        ], $isRunning ? 200 : 503);
    }

    private function denyUnlessEmployee(Request $json)
    {
        if (! $json->user('api') instanceof Employee) {
            return response()->json([
                'success' => false,
                'message' => 'Access denied. Employee accounts only.',
            ], 403);
        }

        return null;
    }

    /** Store-management actions: Admin and Super Admin accounts. */
    private function denyUnlessStoreManager(Request $json)
    {
        if (! $this->isAdmin($json->user('api'))) {
            return response()->json([
                'success' => false,
                'message' => 'Only admin or super admin employees may perform this action',
            ], 403);
        }

        return null;
    }

    public function changeAccountType(Request $json)
    {
        $validator = (new DatabaseAPI())->changeAccountType($json);
        if ($validator) return $validator;

        $denied = $this->denyUnlessStoreManager($json);
        if ($denied) return $denied;

        try {
            $userId = $json->input('user_id');
            $accountType = strtolower($json->input('account_type'));
            $newType = strtolower(trim($json->input('new_type')));

            if ($accountType === 'customer') {
                return response()->json([
                    'success' => false,
                    'message' => 'Customer and employee accounts cannot be converted.',
                ], 422);
            }
            if (! in_array($newType, ['staff', 'admin', 'super admin'], true)) {
                return response()->json(['success' => false, 'message' => 'Invalid employee role.'], 422);
            }

            $user = Employee::find($userId);
            if (! $user) {
                return response()->json(['success' => false, 'message' => 'Employee account not found'], 404);
            }

            // Super-admin safety rail: only a Super Admin may touch a Super
            // Admin account or hand the rank out. An Admin may promote staff
            // to Admin, and nothing beyond that.
            $actor = $json->user('api');
            if (! $this->isSuperAdmin($actor)) {
                if ($user->isSuperAdmin()) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Only a super admin may change a super admin account.',
                    ], 403);
                }
                if ($newType === 'super admin') {
                    return response()->json([
                        'success' => false,
                        'message' => 'Only a super admin may promote an account to super admin.',
                    ], 403);
                }
            }

            $previousType = strtoupper((string) $user->emp_categ);
            $user->update(['emp_categ' => $newType]);

            $this->logEmployee(
                (int) $user->emp_id,
                'edit',
                'PUT /api/accounts/type - role changed from ' . $previousType . ' to '
                    . strtoupper($newType) . ' by ' . strtoupper((string) ($actor->emp_categ ?: 'employee')) . ' #' . $actor->emp_id
            );

            $fresh = $user->fresh();

            return response()->json([
                'success' => true,
                'message' => 'Account type updated successfully',
                'data' => array_merge($fresh->toArray(), $this->employeeAliases($fresh)),
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to change account type',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    public function enrollEmployee(Request $json)
    {
        return (new UserAPI())->employeeSignup($json);
    }

    public function deleteAccount(Request $json)
    {
        $validator = (new DatabaseAPI())->deleteAccount($json);
        if ($validator) return $validator;

        $denied = $this->denyUnlessStoreManager($json);
        if ($denied) return $denied;

        try {
            $userId = $json->input('user_id');
            $accountType = strtolower($json->input('account_type'));
            $hardDelete = (bool) $json->input('hard_delete', false);
            $adminId = (int) $json->user('api')->emp_id;
            $actorRole = strtolower($json->user('api')->category());

            if ($accountType === 'employee' && (int) $userId === $adminId) {
                return response()->json([
                    'success' => false,
                    'message' => 'You cannot delete your own account.',
                ], 409);
            }

            if ($accountType === 'customer') {
                $user = Customer::where('cust_id', $userId)->first();
                if (! $user) return response()->json(['success' => false, 'message' => 'Customer not found'], 404);

                if ($hardDelete) {
                    Log::warning('Customer account permanently deleted', [
                        'customer_id' => $userId,
                        'actor_id' => $adminId,
                    ]);
                    try {
                        $user->delete();
                    } catch (\Illuminate\Database\QueryException $e) {
                        if ((string) ($e->errorInfo[0] ?? '') !== '23503') {
                            throw $e;
                        }
                        $user->update([
                            'cust_deleted' => now(),
                            'cust_login_active' => null,
                        ]);
                    }
                    $this->logEmployee(
                        $adminId,
                        'edit',
                        'DELETE /api/accounts/delete - customer #' . $userId . ' purged by ' . $actorRole . ' #' . $adminId
                    );
                } else {
                    $user->update([
                        'cust_deleted' => now(),
                        'cust_login_active' => null,
                    ]);
                    $this->logCustomer(
                        (int) $userId,
                        'edit',
                        'DELETE /api/accounts/delete - soft-deleted by ' . $actorRole . ' #' . $adminId
                    );
                }
            } else {
                $user = Employee::where('emp_id', $userId)->first();
                if (! $user) return response()->json(['success' => false, 'message' => 'Employee not found'], 404);

                $deniedTarget = $this->requireSuperAdminTarget($json, $user, 'delete');
                if ($deniedTarget) return $deniedTarget;

                if ($hardDelete) {
                    Log::warning('Employee account permanently deleted', [
                        'employee_id' => $userId,
                        'actor_id' => $adminId,
                    ]);
                    try {
                        $user->delete();
                    } catch (\Illuminate\Database\QueryException $e) {
                        if ((string) ($e->errorInfo[0] ?? '') !== '23503') {
                            throw $e;
                        }
                        $user->update([
                            'emp_deleted' => now(),
                            'emp_login_active' => null,
                        ]);
                    }
                } else {
                    $user->update([
                        'emp_deleted' => now(),
                        'emp_login_active' => null,
                    ]);
                }

                $this->logEmployee(
                    $adminId,
                    'edit',
                    'DELETE /api/accounts/delete - ' . ($hardDelete ? 'purged' : 'soft-deleted')
                        . ' employee #' . $userId
                );
            }

            return response()->json([
                'success' => true,
                'message' => $hardDelete ? 'Account permanently deleted' : 'Account soft-deleted successfully',
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to delete account',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    public function disableAccount(Request $json)
    {
        $validator = (new DatabaseAPI())->disableAccount($json);
        if ($validator) return $validator;

        $denied = $this->denyUnlessStoreManager($json);
        if ($denied) return $denied;

        try {
            $userId = $json->input('user_id');
            $accountType = strtolower($json->input('account_type'));
            $reason = trim((string) $json->input('reason'));
            $adminId = (int) $json->user('api')->emp_id;
            $actorRole = strtolower($json->user('api')->category());

            if ($accountType === 'customer') {
                $user = Customer::where('cust_id', $userId)->first();
                if (! $user) return response()->json(['success' => false, 'message' => 'Customer not found'], 404);

                $user->update([
                    'cust_suspended' => now(),
                    'cust_login_active' => null,
                ]);

                $this->logCustomer(
                    (int) $userId,
                    'edit',
                    'POST /api/accounts/disable - disabled by ' . $actorRole . ' #' . $adminId
                        . ' at ' . now() . '. Reason: ' . $reason
                );

                $this->notifyCustomer((int) $userId, 'Your account has been disabled. Reason: ' . $reason);
            } else {
                $user = Employee::where('emp_id', $userId)->first();
                if (! $user) return response()->json(['success' => false, 'message' => 'Employee not found'], 404);

                $deniedTarget = $this->requireSuperAdminTarget($json, $user, 'disable');
                if ($deniedTarget) return $deniedTarget;

                $user->update([
                    'emp_suspended' => now(),
                    'emp_login_active' => null,
                ]);

                $this->logEmployee(
                    (int) $userId,
                    'edit',
                    'POST /api/accounts/disable - disabled by ' . $actorRole . ' #' . $adminId
                        . ' at ' . now() . '. Reason: ' . $reason
                );

                $this->notifyEmployee((int) $userId, 'Your account has been disabled. Reason: ' . $reason);
            }

            $fresh = $user->fresh();

            return response()->json([
                'success' => true,
                'message' => 'Account disabled successfully',
                'data' => $accountType === 'customer'
                    ? array_merge($fresh->toArray(), $this->customerAliases($fresh))
                    : array_merge($fresh->toArray(), $this->employeeAliases($fresh)),
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to disable account',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Super Admin accounts own the system; they are not store staff and take
     * no part in day-to-day operations. Every employee list an Admin or Staff
     * account reads (staff directory, roster, appointment and notification
     * pickers) therefore leaves them out. Only a Super Admin sees the complete
     * list (REQ-EMP_LIST-01). Sign-in and access are untouched.
     */
    private function visibleEmployees(Request $json, $employees)
    {
        if ($this->isSuperAdmin($json->user('api'))) {
            return $employees;
        }

        return $employees->reject(fn (Employee $employee) => $employee->isSuperAdmin());
    }

    public function displayAccounts(Request $json)
    {
        $denied = $this->denyUnlessEmployee($json);
        if ($denied) return $denied;

        try {
            $accountType = strtolower($json->input('account_type', 'all'));

            $customers = [];
            $employees = [];

            if (in_array($accountType, ['customer', 'all'])) {
                $customers = Customer::whereNull('cust_deleted')
                    ->orderBy('cust_created', 'desc')
                    ->get()
                    ->map(fn (Customer $customer) => array_merge($customer->toArray(), $this->customerAliases($customer)))
                    ->values();
            }
            if (in_array($accountType, ['employee', 'all'])) {
                $employees = $this->visibleEmployees($json, Employee::whereNull('emp_deleted')
                    ->orderBy('emp_created', 'desc')
                    ->get())
                    ->map(fn (Employee $employee) => array_merge($employee->toArray(), $this->employeeAliases($employee)))
                    ->values();
            }

            $this->logEmployee((int) $json->user('api')->emp_id, 'view', 'GET /api/accounts/display');

            return response()->json([
                'success' => true,
                'message' => 'Accounts retrieved successfully',
                'data' => [
                    'customers' => $customers,
                    'employees' => $employees,
                ],
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to display accounts',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    public function recoverAccount(Request $json)
    {
        $validator = (new DatabaseAPI())->recoverAccount($json);
        if ($validator) return $validator;

        $denied = $this->denyUnlessStoreManager($json);
        if ($denied) return $denied;

        try {
            $userId = $json->input('user_id');
            $accountType = strtolower($json->input('account_type'));
            $reason = trim((string) $json->input('reason', ''));
            $adminId = (int) $json->user('api')->emp_id;
            $actorRole = strtolower($json->user('api')->category());

            if ($accountType === 'customer') {
                $user = Customer::where('cust_id', $userId)->first();
                if (! $user) return response()->json(['success' => false, 'message' => 'Customer not found'], 404);

                $user->update([
                    'cust_suspended' => null,
                    'cust_deleted' => null,
                ]);

                $this->logCustomer(
                    (int) $userId,
                    'edit',
                    'POST /api/accounts/recover - recovered by ' . $actorRole . ' #' . $adminId
                        . ' at ' . now() . ($reason !== '' ? '. Reason: ' . $reason : '.')
                );

                $this->notifyCustomer((int) $userId, 'Your account has been recovered and is active again.');
            } else {
                $user = Employee::where('emp_id', $userId)->first();
                if (! $user) return response()->json(['success' => false, 'message' => 'Employee not found'], 404);

                $deniedTarget = $this->requireSuperAdminTarget($json, $user, 'recover');
                if ($deniedTarget) return $deniedTarget;

                $user->update([
                    'emp_suspended' => null,
                    'emp_deleted' => null,
                ]);

                $this->logEmployee(
                    (int) $userId,
                    'edit',
                    'POST /api/accounts/recover - recovered by ' . $actorRole . ' #' . $adminId
                        . ' at ' . now() . ($reason !== '' ? '. Reason: ' . $reason : '.')
                );

                $this->notifyEmployee((int) $userId, 'Your account has been recovered and is active again.');
            }

            $fresh = $user->fresh();

            return response()->json([
                'success' => true,
                'message' => 'Account recovered successfully',
                'data' => $accountType === 'customer'
                    ? array_merge($fresh->toArray(), $this->customerAliases($fresh))
                    : array_merge($fresh->toArray(), $this->employeeAliases($fresh)),
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to recover account',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    public function searchAccounts(Request $json)
    {
        $denied = $this->denyUnlessEmployee($json);
        if ($denied) return $denied;

        try {
            $query = (string) $json->input('q', '');
            $accountType = strtolower($json->input('account_type', 'all'));

            $customers = [];
            $employees = [];

            if (in_array($accountType, ['customer', 'all'])) {
                $customers = Customer::whereNull('cust_deleted')
                    ->where(function ($builder) use ($query) {
                        $builder->where('cust_givname', 'like', "%{$query}%")
                            ->orWhere('cust_surname', 'like', "%{$query}%")
                            ->orWhere('cust_phone', 'like', "%{$query}%")
                            ->orWhere('cust_email', 'like', "%{$query}%");
                    })
                    ->get()
                    ->map(fn (Customer $customer) => array_merge($customer->toArray(), $this->customerAliases($customer)))
                    ->values();
            }

            if (in_array($accountType, ['employee', 'all'])) {
                $employees = $this->visibleEmployees($json, Employee::whereNull('emp_deleted')
                    ->where(function ($builder) use ($query) {
                        $builder->where('emp_surname', 'like', "%{$query}%")
                            ->orWhere('emp_givname', 'like', "%{$query}%")
                            ->orWhere('emp_email', 'like', "%{$query}%")
                            ->orWhere('emp_phone', 'like', "%{$query}%");
                    })
                    ->get())
                    ->map(fn (Employee $employee) => array_merge($employee->toArray(), $this->employeeAliases($employee)))
                    ->values();
            }

            $this->logEmployee((int) $json->user('api')->emp_id, 'view', 'GET /api/accounts/search');

            return response()->json([
                'success' => true,
                'message' => 'Account search completed',
                'data' => [
                    'customers' => $customers,
                    'employees' => $employees,
                ],
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to search accounts',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    public function sortAccounts(Request $json)
    {
        $denied = $this->denyUnlessEmployee($json);
        if ($denied) return $denied;

        try {
            $sortBy = $json->input('sort_by', 'created');
            $order = strtolower($json->input('order', 'asc')) === 'desc' ? 'desc' : 'asc';
            $accountType = strtolower($json->input('account_type', 'all'));

            $customers = [];
            $employees = [];

            if (in_array($accountType, ['customer', 'all'])) {
                $col = $sortBy === 'name' ? 'cust_surname' : ($sortBy === 'type' ? 'cust_type' : 'cust_created');
                $customers = Customer::whereNull('cust_deleted')->orderBy($col, $order)->get()
                    ->map(fn (Customer $customer) => array_merge($customer->toArray(), $this->customerAliases($customer)))
                    ->values();
            }

            if (in_array($accountType, ['employee', 'all'])) {
                $col = $sortBy === 'name' ? 'emp_surname' : ($sortBy === 'type' ? 'emp_categ' : 'emp_created');
                $employees = $this->visibleEmployees($json, Employee::whereNull('emp_deleted')->orderBy($col, $order)->get())
                    ->map(fn (Employee $employee) => array_merge($employee->toArray(), $this->employeeAliases($employee)))
                    ->values();
            }

            $this->logEmployee((int) $json->user('api')->emp_id, 'view', 'GET /api/accounts/sort');

            return response()->json([
                'success' => true,
                'message' => 'Accounts sorted successfully',
                'data' => [
                    'customers' => $customers,
                    'employees' => $employees,
                ],
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to sort accounts',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    private const maxEndpoint = 250;

    public function flagIrregularity(Request $json)
    {
        $validator = (new DatabaseAPI())->flagIrregularity($json);
        if ($validator) return $validator;

        try {
            $employee = $json->user('api');
            if (! $employee instanceof Employee) {
                return response()->json(['success' => false, 'message' => 'Employee authentication required'], 403);
            }

            EmpLog::create([
                'emplog_id'       => $this->nextId('emplog', 'emplog_id'),
                'emp_id'         => $employee->emp_id,
                'emplog_access'  => $this->accessValue($json->input('access'), 'view'),
                'emplog_endpoint' => $this->short($this->endpointFrom($json, 'FLAG')),
                'emplog_created' => now(),
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Irregularity flagged successfully',
            ], 201);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to flag irregularity',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    public function logAction(Request $json)
    {
        $validator = (new DatabaseAPI())->logAction($json);
        if ($validator) return $validator;

        try {
            $employee = $json->user('api');
            if (! $employee instanceof Employee) {
                return response()->json(['success' => false, 'message' => 'Employee authentication required'], 403);
            }

            EmpLog::create([
                'emplog_id'       => $this->nextId('emplog', 'emplog_id'),
                'emp_id'         => $employee->emp_id,
                'emplog_access'  => $this->accessValue($json->input('access'), 'view'),
                'emplog_endpoint' => $this->short($this->endpointFrom($json, 'LOG')),
                'emplog_created' => now(),
            ]);

            return response()->json([
                'success' => true,
                'message' => 'Action logged successfully',
            ], 201);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to log action',
                'error'   => $e->getMessage(),
            ], 500);
        }
    }

    public function accessLog(Request $json)
    {
        try {
            return $this->performAccessLog($json);
        } catch (\Throwable $e) {
            report($e);

            return $this->fail('Could not retrieve the access log. Please try again.', 500);
        }
    }

    private function performAccessLog(Request $json)
    {
        if (! $this->isSuperAdmin($json->user('api'))) {
            return response()->json([
                'success' => false,
                'message' => 'Only super admin employees may perform this action',
            ], 403);
        }

        $scope = strtolower(trim((string) $json->input('scope', 'all')));
        if (! in_array($scope, ['all', 'customers', 'employees'], true)) {
            $scope = 'all';
        }

        $search = trim((string) $json->input('q', ''));
        $access = strtolower(trim((string) $json->input('access', '')));
        if ($access !== '' && ! in_array($access, ['auth', 'view', 'edit', 'delete'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'Access must be auth, view, edit or delete.',
            ], 422);
        }

        $from = $this->dayStart($json->input('from'));
        $to = $this->dayEnd($json->input('to'));
        $limit = (int) $json->input('limit', 200);
        $limit = max(1, min(500, $limit));

        $rows = [];

        if ($scope !== 'employees') {
            $rows = array_merge($rows, $this->customerLogRows($search, $access, $from, $to, $limit));
        }
        if ($scope !== 'customers') {
            $rows = array_merge($rows, $this->employeeLogRows($search, $access, $from, $to, $limit));
        }

        usort($rows, fn (array $a, array $b) => strcmp($b['created'], $a['created']));
        $rows = array_slice($rows, 0, $limit);

        $actor = $json->user('api');
        if ($actor instanceof Employee) {
            $this->logEmployee((int) $actor->emp_id, 'view', 'GET /api/access/logs');
        }

        return response()->json([
            'success' => true,
            'message' => 'Access log retrieved successfully',
            'data' => $rows,
        ], 200);
    }

    public function purgeAccessLogs(Request $json)
    {
        try {
            return $this->performPurgeAccessLogs($json);
        } catch (\Throwable $e) {
            report($e);

            return $this->fail('Could not purge the access log. Please try again.', 500);
        }
    }

    private function performPurgeAccessLogs(Request $json)
    {
        $actor = $json->user('api');

        if (! $this->isSuperAdmin($actor)) {
            return response()->json([
                'success' => false,
                'message' => 'Only super admin employees may perform this action',
            ], 403);
        }

        $months = DatabaseAPI::accessLogPurgeMonths;
        $purged = (new DatabaseAPI())->purgeAccessLogs($months);
        $total = array_sum($purged);

        if ($actor instanceof Employee) {
            $this->logEmployee(
                (int) $actor->emp_id,
                'delete',
                'DELETE /api/access/logs - ' . $total . ' entries older than ' . $months . ' months'
            );
        }

        return response()->json([
            'success' => true,
            'message' => $total === 0
                ? 'No access log entries are older than ' . $months . ' months.'
                : $total . ' access log entries older than ' . $months . ' months were permanently deleted.',
            'data' => [
                'purged' => $purged,
                'total'  => $total,
            ],
        ], 200);
    }

    private function customerLogRows(string $search, string $access, ?string $from, ?string $to, int $limit): array
    {
        $query = DB::table('custlog')
            ->join('customer', 'customer.cust_id', '=', 'custlog.cust_id')
            ->select(
                'custlog.custlog_id as log_id',
                'custlog.cust_id as actor_id',
                'custlog.custlog_access as access',
                'custlog.custlog_endpoint as endpoint',
                'custlog.custlog_created as created',
                DB::raw("trim(customer.cust_givname || ' ' || customer.cust_surname) as actor_name"),
                DB::raw("coalesce(customer.cust_categ, customer.cust_type, 'customer') as actor_role")
            );

        if ($access !== '') {
            $query->where('custlog.custlog_access', $access);
        }
        if ($from !== null) {
            $query->where('custlog.custlog_created', '>=', $from);
        }
        if ($to !== null) {
            $query->where('custlog.custlog_created', '<=', $to);
        }
        if ($search !== '') {
            $like = '%' . $search . '%';
            $query->where(function ($builder) use ($like) {
                $builder->where('custlog.custlog_endpoint', 'like', $like)
                    ->orWhere('customer.cust_givname', 'like', $like)
                    ->orWhere('customer.cust_surname', 'like', $like)
                    ->orWhere('customer.cust_email', 'like', $like)
                    ->orWhere('customer.cust_phone', 'like', $like);
            });
        }

        return $query
            ->orderBy('custlog.custlog_created', 'desc')
            ->limit($limit)
            ->get()
            ->map(fn ($row) => $this->normalizeRow($row, 'customer'))
            ->all();
    }

    private function employeeLogRows(string $search, string $access, ?string $from, ?string $to, int $limit): array
    {
        $query = DB::table('emplog')
            ->join('employee', 'employee.emp_id', '=', 'emplog.emp_id')
            ->select(
                'emplog.emplog_id as log_id',
                'emplog.emp_id as actor_id',
                'emplog.emplog_access as access',
                'emplog.emplog_endpoint as endpoint',
                'emplog.emplog_created as created',
                DB::raw("trim(employee.emp_givname || ' ' || employee.emp_surname) as actor_name"),
                DB::raw("coalesce(employee.emp_categ, 'employee') as actor_role")
            );

        if ($access !== '') {
            $query->where('emplog.emplog_access', $access);
        }
        if ($from !== null) {
            $query->where('emplog.emplog_created', '>=', $from);
        }
        if ($to !== null) {
            $query->where('emplog.emplog_created', '<=', $to);
        }
        if ($search !== '') {
            $like = '%' . $search . '%';
            $query->where(function ($builder) use ($like) {
                $builder->where('emplog.emplog_endpoint', 'like', $like)
                    ->orWhere('employee.emp_givname', 'like', $like)
                    ->orWhere('employee.emp_surname', 'like', $like)
                    ->orWhere('employee.emp_email', 'like', $like);
            });
        }

        return $query
            ->orderBy('emplog.emplog_created', 'desc')
            ->limit($limit)
            ->get()
            ->map(fn ($row) => $this->normalizeRow($row, 'employee'))
            ->all();
    }

    private function normalizeRow(object $row, string $scope): array
    {
        $role = (string) ($row->actor_role ?? '');
        $created = (string) $row->created;

        return [
            'scope' => $scope,
            'log_id' => (int) $row->log_id,
            'id' => (int) $row->log_id,
            'actor_id' => (int) $row->actor_id,
            'actor_name' => (string) ($row->actor_name ?? ''),
            'actor_type' => $scope,
            'actor_role' => $role,
            'access' => (string) $row->access,
            'endpoint' => (string) ($row->endpoint ?? ''),
            'created' => $created,
            'custlog_id' => $scope === 'customer' ? (int) $row->log_id : null,
            'emplog_id' => $scope === 'employee' ? (int) $row->log_id : null,
            'custlog_access' => $scope === 'customer' ? (string) $row->access : null,
            'emplog_access' => $scope === 'employee' ? (string) $row->access : null,
            'custlog_endpoint' => $scope === 'customer' ? (string) ($row->endpoint ?? '') : null,
            'emplog_endpoint' => $scope === 'employee' ? (string) ($row->endpoint ?? '') : null,
            'custlog_created' => $scope === 'customer' ? $created : null,
            'emplog_created' => $scope === 'employee' ? $created : null,
        ];
    }

    private function accessValue($value, string $default): string
    {
        $value = strtolower(trim((string) $value));

        return in_array($value, ['auth', 'view', 'edit', 'delete'], true) ? $value : $default;
    }

    private function endpointFrom(Request $json, string $fallbackAction): string
    {
        $explicit = trim((string) $json->input('endpoint', ''));
        if ($explicit !== '') {
            return $explicit;
        }

        $action = trim((string) $json->input('action', '')) ?: $fallbackAction;
        $desc = trim((string) $json->input('desc', ''));

        return $desc !== '' ? $action . ' - ' . $desc : $action;
    }

    private function short(string $endpoint): string
    {
        return mb_strlen($endpoint) > self::maxEndpoint
            ? mb_substr($endpoint, 0, self::maxEndpoint)
            : $endpoint;
    }

    private function dayStart($value): ?string
    {
        if (! is_string($value) || trim($value) === '') {
            return null;
        }
        try {
            return \Carbon\Carbon::parse($value)->startOfDay()->toDateTimeString();
        } catch (\Throwable $e) {
            return null;
        }
    }

    private function dayEnd($value): ?string
    {
        if (! is_string($value) || trim($value) === '') {
            return null;
        }
        try {
            return \Carbon\Carbon::parse($value)->endOfDay()->toDateTimeString();
        } catch (\Throwable $e) {
            return null;
        }
    }
}
