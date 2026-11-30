<?php

namespace App\Support;

use App\Models\Schedule;
use Carbon\Carbon;
use Illuminate\Support\Collection;

/**
 * REQ-AB-03 / REQ-SS-03: one day's staffing, loaded once and reused for every
 * slot of the schedule calendar.
 *
 * A slot's headcount only counts the employees whose duty block spans it, so a
 * day with one officer in the morning and two in the afternoon reports a
 * different number for each block. Scheduled shifts are the only basis for
 * future days: a future day with no shifts has nobody on duty. Only today,
 * when nothing is scheduled, falls back to the employees clocked in right now.
 */
class DayRoster
{
    private function __construct(
        private readonly Collection $blocks,
        private readonly bool $rostered,
        private readonly int $dayWide,
    ) {
    }

    public static function for(Carbon $day): self
    {
        return new self(
            Schedule::scheduledFor($day),
            Schedule::hasRosterFor($day),
            $day->isSameDay(now()) ? Schedule::availableEmployeeIds()->count() : 0,
        );
    }

    /** How many in-store employees cover this block of the calendar. */
    public function headcount(Carbon $start, Carbon $end): int
    {
        if (! $this->rostered) return $this->dayWide;

        return $this->blocks
            ->filter(fn (Schedule $block) => $block->covers($start, $end))
            ->count();
    }
}
