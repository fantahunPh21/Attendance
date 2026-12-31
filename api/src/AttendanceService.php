<?php

declare(strict_types=1);

namespace App;

use DateInterval;
use DatePeriod;
use DateTimeImmutable;
use PDO;

/**
 * Computes per-employee/per-day attendance summaries from raw punches.
 * Used by both the CLI (process_daily_attendance.php) and the REST API
 * (corrections endpoints recompute a single day after a change).
 */
class AttendanceService
{
    /**
     * Process a date range and upsert daily_attendance rows for all active
     * employees. Idempotent - safe to re-run.
     *
     * @return array{rows_written:int, employees:int}
     */
    public static function processRange(PDO $db, array $config, string $from, string $to): array
    {
        $from = date('Y-m-d', strtotime($from));
        $to   = date('Y-m-d', strtotime($to));
        if ($from > $to) {
            throw new \InvalidArgumentException('Start date is after end date.');
        }

        // Never summarise days that have not happened yet: they would be
        // recorded as absences.
        $to = min($to, date('Y-m-d'));
        if ($from > $to) {
            return ['rows_written' => 0, 'employees' => 0];
        }

        $defaultShiftId = (int) ($config['attendance']['default_shift_id'] ?? 1);

        $employees = $db->query(
            'SELECT e.id AS employee_id, e.zk_uid, e.active
             FROM employees e
             WHERE e.active = 1'
        )->fetchAll(PDO::FETCH_ASSOC);

        if (!$employees) {
            return ['rows_written' => 0, 'employees' => 0];
        }

        $shifts = [];
        foreach ($db->query('SELECT * FROM shifts WHERE active = 1')->fetchAll() as $s) {
            $shifts[(int) $s['id']] = $s;
        }

        $empShiftRows = $db->prepare(
            'SELECT employee_id, shift_id
             FROM employee_shifts
             WHERE start_date <= :day AND (end_date IS NULL OR end_date >= :day)'
        );

        $calendar = [];
        foreach ($db->query(
            'SELECT day, is_workday, is_holiday FROM calendar_days WHERE day BETWEEN ' .
            $db->quote($from) . ' AND ' . $db->quote($to)
        )->fetchAll() as $c) {
            $calendar[$c['day']] = $c;
        }

        $leaveMap = [];
        $leaveStmt = $db->prepare(
            "SELECT employee_id, date_from, date_to FROM leave_requests
             WHERE status = 'approved' AND date_from <= :to_d AND date_to >= :from_d"
        );
        $leaveStmt->execute(['to_d' => $to, 'from_d' => $from]);
        foreach ($leaveStmt->fetchAll(PDO::FETCH_ASSOC) as $l) {
            $leaveMap[(int) $l['employee_id']][] = ['from' => $l['date_from'], 'to' => $l['date_to']];
        }

        $corrections = [];
        $corrStmt = $db->prepare(
            'SELECT employee_id, work_date, check_in, check_out
             FROM attendance_corrections WHERE work_date BETWEEN :from AND :to'
        );
        $corrStmt->execute(['from' => $from, 'to' => $to]);
        foreach ($corrStmt->fetchAll(PDO::FETCH_ASSOC) as $c) {
            $corrections[(int) $c['employee_id']][$c['work_date']] = $c;
        }

        $upsert = $db->prepare(
            'INSERT INTO daily_attendance
                (employee_id, work_date, shift_id, check_in, check_out,
                 is_workday, is_holiday, status, late_minutes, early_leave_minutes,
                 worked_minutes, overtime_minutes, absent_days)
             VALUES
                (:employee_id, :work_date, :shift_id, :check_in, :check_out,
                 :is_workday, :is_holiday, :status, :late_minutes, :early_leave_minutes,
                 :worked_minutes, :overtime_minutes, :absent_days)
             ON DUPLICATE KEY UPDATE
                shift_id = VALUES(shift_id),
                check_in = VALUES(check_in),
                check_out = VALUES(check_out),
                is_workday = VALUES(is_workday),
                is_holiday = VALUES(is_holiday),
                status = VALUES(status),
                late_minutes = VALUES(late_minutes),
                early_leave_minutes = VALUES(early_leave_minutes),
                worked_minutes = VALUES(worked_minutes),
                overtime_minutes = VALUES(overtime_minutes),
                absent_days = VALUES(absent_days)'
        );

        $getPunches = $db->prepare(
            'SELECT punch_time, status
             FROM attendance_logs
             WHERE employee_id = :employee_id
               AND punch_time >= :day_start AND punch_time <= :day_end
             ORDER BY punch_time ASC'
        );

        $period = new DatePeriod(
            new DateTimeImmutable($from),
            new DateInterval('P1D'),
            (new DateTimeImmutable($to))->modify('+1 day')
        );

        $rowsWritten = 0;

        foreach ($period as $day) {
            $workDate = $day->format('Y-m-d');

            $cal = $calendar[$workDate] ?? null;
            $isHoliday = (int) ($cal['is_holiday'] ?? 0);
            $isWorkday = $cal === null
                ? self::weekdayIsWorkday($day)
                : (int) $cal['is_workday'];

            $empShiftRows->execute(['day' => $workDate]);
            $effectiveShifts = [];
            foreach ($empShiftRows->fetchAll() as $row) {
                $effectiveShifts[(int) $row['employee_id']] = (int) $row['shift_id'];
            }

            foreach ($employees as $emp) {
                $employeeId = (int) $emp['employee_id'];
                $shiftId    = $effectiveShifts[$employeeId] ?? $defaultShiftId;
                $shift      = $shifts[$shiftId] ?? null;

                // A night shift ends on the next calendar day.
                $dayStart = $workDate . ' 00:00:00';
                $dayEnd   = $workDate . ' 23:59:59';
                if (self::isOvernight($shift)) {
                    $dayStart = self::dailyTime($workDate, $shift['start_time'])->modify('-2 hours')->format('Y-m-d H:i:s');
                    $dayEnd   = self::shiftEnd($workDate, $shift)->modify('+2 hours')->format('Y-m-d H:i:s');
                }
                $getPunches->execute([
                    'employee_id' => $employeeId,
                    'day_start'   => $dayStart,
                    'day_end'     => $dayEnd,
                ]);
                $punches = $getPunches->fetchAll();

                [$checkIn, $checkOut] = self::derivePunches($punches, $workDate, $shift);
                $onLeave = self::dateInLeave($leaveMap, $employeeId, $workDate);

                // Apply a manual correction if one exists for this day.
                if (isset($corrections[$employeeId][$workDate])) {
                    $c = $corrections[$employeeId][$workDate];
                    if (!empty($c['check_in'])) {
                        $checkIn = new DateTimeImmutable($c['check_in']);
                    }
                    if (!empty($c['check_out'])) {
                        $checkOut = new DateTimeImmutable($c['check_out']);
                    }
                    if ($checkIn !== null && $checkOut === null && $shift !== null && !empty($shift['end_time'])) {
                        $checkOut = self::shiftEnd($workDate, $shift);
                    }
                    // Night shift entered with both times on the work date.
                    if ($checkIn !== null && $checkOut !== null && $checkOut <= $checkIn && self::isOvernight($shift)) {
                        $checkOut = $checkOut->modify('+1 day');
                    }
                }

                $summary = self::summarizeDay(
                    $checkIn,
                    $checkOut,
                    $shift,
                    $workDate,
                    (bool) $isWorkday,
                    (bool) $isHoliday,
                    $onLeave
                );

                $upsert->execute([
                    'employee_id'          => $employeeId,
                    'work_date'            => $workDate,
                    'shift_id'             => $shiftId,
                    'check_in'             => $checkIn ? $checkIn->format('Y-m-d H:i:s') : null,
                    'check_out'            => $checkOut ? $checkOut->format('Y-m-d H:i:s') : null,
                    'is_workday'           => (int) $isWorkday,
                    'is_holiday'           => (int) $isHoliday,
                    'status'               => $summary['status'],
                    'late_minutes'         => $summary['late_minutes'],
                    'early_leave_minutes'  => $summary['early_leave_minutes'],
                    'worked_minutes'       => $summary['worked_minutes'],
                    'overtime_minutes'     => $summary['overtime_minutes'],
                    'absent_days'          => $summary['absent_days'],
                ]);
                $rowsWritten++;
            }
        }

        return ['rows_written' => $rowsWritten, 'employees' => count($employees)];
    }

    /**
     * Turn a day's punches into check-in/check-out, honoring the shift window.
     *
     * @return array{0:?DateTimeImmutable,1:?DateTimeImmutable} [check_in, check_out]
     */
    private static function derivePunches(array $punches, ?string $workDate, ?array $shift): array
    {
        if (!$punches) {
            return [null, null];
        }

        $startCut = null;
        $endCut   = null;
        if ($shift !== null && $workDate !== null) {
            $startCut = self::dailyTime($workDate, $shift['start_time'] ?? null);
            $endCut   = self::shiftEnd($workDate, $shift);
            if ($startCut) {
                $startCut = $startCut->modify('-2 hours');
            }
            if ($endCut) {
                $endCut = $endCut->modify('+2 hours');
            }
        }

        $inPunch  = null;
        $outPunch = null;
        foreach ($punches as $p) {
            $t = new DateTimeImmutable($p['punch_time']);
            if ($startCut !== null && $t < $startCut) {
                continue;
            }
            if ($endCut !== null && $t > $endCut) {
                continue;
            }
            if ($inPunch === null || $t < $inPunch) {
                $inPunch = $t;
            }
            if ($outPunch === null || $t > $outPunch) {
                $outPunch = $t;
            }
        }

        return [$inPunch, $outPunch];
    }

    /**
     * Compute status + minutes from a (possibly corrected) check-in/check-out.
     */
    public static function summarizeDay(
        ?DateTimeImmutable $checkIn,
        ?DateTimeImmutable $checkOut,
        ?array $shift,
        string $workDate,
        bool $isWorkday,
        bool $isHoliday,
        bool $onLeave
    ): array {
        $lateMinutes = $earlyLeaveMinutes = $workedMinutes = $overtimeMinutes = 0;
        $absentDays  = 0;

        $scheduledStart = $shift !== null && !empty($shift['start_time'])
            ? self::dailyTime($workDate, $shift['start_time'])
            : null;
        $scheduledEnd = self::shiftEnd($workDate, $shift);

        if (!$isWorkday) {
            // off day: nothing to compute
        } elseif ($checkIn !== null && $checkOut !== null && $checkOut > $checkIn) {
            if ($scheduledStart !== null && $checkIn > $scheduledStart) {
                $lateMinutes = (int) round(($checkIn->getTimestamp() - $scheduledStart->getTimestamp()) / 60);
                $lateMinutes = max(0, $lateMinutes - (int) ($shift['grace_period'] ?? 0));
            }

            if ($scheduledEnd !== null && $checkOut < $scheduledEnd) {
                $earlyLeaveMinutes = (int) round(($scheduledEnd->getTimestamp() - $checkOut->getTimestamp()) / 60);
            }

            $totalMinutes = (int) round(($checkOut->getTimestamp() - $checkIn->getTimestamp()) / 60)
                - self::breakOverlap($checkIn, $checkOut, $shift, $workDate);

            if ($scheduledStart !== null && $scheduledEnd !== null) {
                $schedMinutes = self::scheduledMinutes($shift, $workDate);
                $overtimeMinutes = max(0, $totalMinutes - $schedMinutes - (int) ($shift['overtime_grace'] ?? 0));
                $workedMinutes = max(0, $totalMinutes - $overtimeMinutes);
            } else {
                $workedMinutes = $totalMinutes;
            }
        } elseif ($checkIn === null && !$onLeave && !($isHoliday && $isWorkday)) {
            $absentDays = 1;
        }

        if ($isHoliday) {
            $status = $onLeave ? 'leave' : 'holiday';
        } elseif ($onLeave) {
            $status = 'leave';
        } elseif (!$isWorkday) {
            $status = 'weekend';
        } elseif ($checkIn === null) {
            $status = 'absent';
        } elseif ($lateMinutes > 0) {
            $status = 'late';
        } else {
            $status = 'present';
        }

        if ($onLeave) {
            $absentDays = 0;
        }

        return [
            'status'                => $status,
            'late_minutes'          => $lateMinutes,
            'early_leave_minutes'   => $earlyLeaveMinutes,
            'worked_minutes'        => $workedMinutes,
            'overtime_minutes'      => $overtimeMinutes,
            'absent_days'           => $absentDays,
        ];
    }

    private static function dailyTime(string $date, ?string $time): ?DateTimeImmutable
    {
        if ($time === null || $time === '') {
            return null;
        }
        return new DateTimeImmutable($date . ' ' . $time);
    }

    /** Paid minutes in a shift: its length minus the (unpaid) break. */
    public static function scheduledMinutes(?array $shift, string $workDate): int
    {
        $start = self::dailyTime($workDate, $shift['start_time'] ?? null);
        $end   = self::shiftEnd($workDate, $shift);
        if (!$start || !$end) {
            return 0;
        }
        $minutes = (int) round(($end->getTimestamp() - $start->getTimestamp()) / 60);
        return $minutes - self::breakOverlap($start, $end, $shift, $workDate);
    }

    private static function isOvernight(?array $shift): bool
    {
        return !empty($shift['start_time']) && !empty($shift['end_time'])
            && $shift['end_time'] <= $shift['start_time'];
    }

    private static function shiftEnd(string $date, ?array $shift): ?DateTimeImmutable
    {
        $end = self::dailyTime($date, $shift['end_time'] ?? null);
        return $end && self::isOvernight($shift) ? $end->modify('+1 day') : $end;
    }

    private static function breakOverlap(DateTimeImmutable $from, DateTimeImmutable $to, ?array $shift, string $date): int
    {
        $start = self::dailyTime($date, $shift['break_start'] ?? null);
        $end   = self::dailyTime($date, $shift['break_end'] ?? null);
        if (!$start || !$end) {
            return 0;
        }
        // Night shift: a break after midnight belongs to the next day.
        if (self::isOvernight($shift) && $shift['break_start'] < $shift['start_time']) {
            $start = $start->modify('+1 day');
            $end   = $end->modify('+1 day');
        }
        if ($end <= $start) {
            $end = $end->modify('+1 day');
        }
        $seconds = min($to->getTimestamp(), $end->getTimestamp()) - max($from->getTimestamp(), $start->getTimestamp());
        return max(0, (int) round($seconds / 60));
    }

    private static function weekdayIsWorkday(DateTimeImmutable $day): int
    {
        return ((int) $day->format('N')) <= 5 ? 1 : 0;
    }

    private static function dateInLeave(array $leaveMap, int $employeeId, string $date): bool
    {
        if (!isset($leaveMap[$employeeId])) {
            return false;
        }
        foreach ($leaveMap[$employeeId] as $range) {
            if ($date >= $range['from'] && $date <= $range['to']) {
                return true;
            }
        }
        return false;
    }
}