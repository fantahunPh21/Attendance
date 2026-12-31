<?php

declare(strict_types=1);

namespace App;

use PDO;

/**
 * Shared payroll aggregation. Used both by the CLI (run_payroll.php) and the
 * REST API (POST /api/payroll/runs).
 */
class PayrollService
{
    /**
     * Pay rules:
     *  - salary: the fixed monthly amount (prorated for part months and new
     *    hires by paid days), plus overtime, minus absences and unpaid leave.
     *  - hourly: hours worked, plus overtime, plus scheduled hours for paid
     *    leave and weekday holidays. Absent days simply earn nothing.
     *  - Paid days are workdays plus weekday holidays.
     *
     * A draft run for the same period is replaced. Any other overlap is refused.
     *
     * @param array $payCfg config()['payroll']  (overtime_multiplier, monthly_standard_hours)
     * @param array $config full config, used to bring daily_attendance up to date
     * @return array{run_id: ?int, lines: int, description: string, emptied?: bool}
     */
    public static function run(PDO $db, array $payCfg, string $start, string $end, string $desc = 'Payroll', array $config = []): array
    {
        if (strtotime($start) === false || strtotime($end) === false) {
            throw new \InvalidArgumentException('Invalid date.');
        }
        $start = date('Y-m-d', strtotime($start));
        $end   = date('Y-m-d', strtotime($end));

        if ($start > $end) {
            throw new \InvalidArgumentException('Start date is after end date.');
        }

        $otMul    = (float) ($payCfg['overtime_multiplier'] ?? 1.5);
        $stdHours = (float) ($payCfg['monthly_standard_hours'] ?? 173.33);
        $today    = date('Y-m-d');

        $overlap = $db->prepare(
            'SELECT id, period_start, period_end, status FROM payroll_runs
             WHERE period_start <= :end AND period_end >= :start'
        );
        $overlap->execute(['start' => $start, 'end' => $end]);
        $replace = [];
        foreach ($overlap->fetchAll() as $o) {
            if ($o['status'] === 'draft' && $o['period_start'] === $start && $o['period_end'] === $end) {
                $replace[] = (int) $o['id'];
                continue;
            }
            throw new \InvalidArgumentException(
                "Payroll run #{$o['id']} ({$o['period_start']} to {$o['period_end']}, {$o['status']}) already covers part of this period."
            );
        }

        // Fail fast if no active employee has a pay rate configured yet.
        $paidCount = (int) $db->query(
            "SELECT COUNT(*) FROM employees
             WHERE active = 1 AND ((pay_type = 'hourly' AND hourly_rate > 0) OR (pay_type <> 'hourly' AND salary > 0))"
        )->fetchColumn();
        if ($paidCount === 0) {
            throw new \InvalidArgumentException(
                'No active employees have a salary or hourly rate set. Configure pay rates on the Employees page first.'
            );
        }

        // Recompute any day in the range that is missing from daily_attendance
        // OR has attendance_logs synced after that day was last processed, so
        // late-synced punches are never skipped or underpaid.
        $processTo = min($end, date('Y-m-d', strtotime('-1 day')));
        if ($start <= $processTo) {
            $haveStmt = $db->prepare(
                'SELECT work_date, MIN(processed_at) AS min_processed
                 FROM daily_attendance
                 WHERE work_date BETWEEN :s AND :e
                 GROUP BY work_date'
            );
            $haveStmt->execute(['s' => $start, 'e' => $processTo]);
            $processedByDay = [];
            foreach ($haveStmt->fetchAll() as $row) {
                $processedByDay[(string) $row['work_date']] = (string) $row['min_processed'];
            }

            $logStmt = $db->prepare(
                'SELECT DATE(punch_time) AS d, MAX(synced_at) AS max_synced
                 FROM attendance_logs
                 WHERE punch_time >= :s AND punch_time <= :e
                 GROUP BY DATE(punch_time)'
            );
            $logStmt->execute(['s' => $start . ' 00:00:00', 'e' => $processTo . ' 23:59:59']);
            $lastLogByDay = [];
            foreach ($logStmt->fetchAll() as $row) {
                $lastLogByDay[(string) $row['d']] = (string) $row['max_synced'];
            }

            $dirtyDays = [];
            for ($d = $start; $d <= $processTo; $d = date('Y-m-d', strtotime($d . ' +1 day'))) {
                if (!isset($processedByDay[$d])) {
                    $dirtyDays[] = $d;
                } elseif (isset($lastLogByDay[$d]) && $lastLogByDay[$d] >= $processedByDay[$d]) {
                    $dirtyDays[] = $d;
                }
            }
            if ($dirtyDays) {
                AttendanceService::processRange($db, $config, min($dirtyDays), max($dirtyDays));
            }
        }

        // Calendar for every month the period touches.
        $from = date('Y-m-01', strtotime($start));
        $to   = date('Y-m-t', strtotime($end));
        $cal  = $db->prepare('SELECT day, is_workday, is_holiday FROM calendar_days WHERE day BETWEEN :f AND :t');
        $cal->execute(['f' => $from, 't' => $to]);
        $calendar = [];
        foreach ($cal->fetchAll() as $c) {
            $calendar[$c['day']] = $c;
        }
        $days = [];       // date => [paid, holiday]
        $perMonth = [];   // YYYY-MM => number of paid days
        for ($t = strtotime($from . ' 12:00'); date('Y-m-d', $t) <= $to; $t = strtotime('+1 day', $t)) {
            $d       = date('Y-m-d', $t);
            $weekday = (int) date('N', $t) <= 5;
            $c       = $calendar[$d] ?? null;
            $holiday = $weekday && $c && (int) $c['is_holiday'] === 1;
            $paid    = $holiday || ($c ? (int) $c['is_workday'] === 1 : $weekday);
            $days[$d] = [$paid, $holiday];
            $month = substr($d, 0, 7);
            $perMonth[$month] = ($perMonth[$month] ?? 0) + ($paid ? 1 : 0);
        }

        $defaultShift = (int) ($config['attendance']['default_shift_id'] ?? 1);
        $shifts = [];
        foreach ($db->query('SELECT * FROM shifts')->fetchAll() as $s) {
            $shifts[(int) $s['id']] = $s;
        }

        $attendance = [];
        $att = $db->prepare('SELECT * FROM daily_attendance WHERE work_date BETWEEN :s AND :e');
        $att->execute(['s' => $start, 'e' => $end]);
        foreach ($att->fetchAll() as $a) {
            $attendance[(int) $a['employee_id']][$a['work_date']] = $a;
        }

        $leave = [];
        $lv = $db->prepare(
            "SELECT employee_id, date_from, date_to, type, hours FROM leave_requests
             WHERE status = 'approved' AND date_from <= :e AND date_to >= :s"
        );
        $lv->execute(['s' => $start, 'e' => $end]);
        foreach ($lv->fetchAll() as $l) {
            $leave[(int) $l['employee_id']][] = $l;
        }

        $db->beginTransaction();
        try {
            foreach ($replace as $id) {
                $db->exec("DELETE FROM payroll_runs WHERE id = $id");
            }
            $db->prepare(
                "INSERT INTO payroll_runs (period_start, period_end, description, status)
                 VALUES (:start, :end, :desc, 'draft')"
            )->execute(['start' => $start, 'end' => $end, 'desc' => $desc]);
            $runId = (int) $db->lastInsertId();

            $insertLine = $db->prepare(
                'INSERT INTO payroll_lines
                    (run_id, employee_id, regular_hours, overtime_hours, late_minutes_total,
                     absent_days_total, leave_days, gross_pay, deductions, net_pay)
                 VALUES
                    (:run_id, :employee_id, :regular_hours, :overtime_hours, :late_minutes_total,
                     :absent_days_total, :leave_days, :gross_pay, :deductions, :net_pay)'
            );

            $count = 0;
            foreach ($db->query('SELECT * FROM employees WHERE active = 1')->fetchAll() as $e) {
                $empId  = (int) $e['id'];
                $hourly = $e['pay_type'] === 'hourly';
                $rate   = $hourly ? (float) $e['hourly_rate']
                    : ($stdHours > 0 ? (float) $e['salary'] / $stdHours : 0.0);
                if ($rate <= 0) {
                    continue; // no pay configured
                }

                $regular = $overtime = $paidOff = 0;   // minutes
                $late = 0;
                $absentDays = $leaveDays = 0.0;
                $base = $deductions = 0.0;             // salaried only

                foreach ($days as $d => [$paid, $holiday]) {
                    if ($d < $start || $d > $end) {
                        continue;
                    }
                    if ($e['employment_date'] !== null && $d < $e['employment_date']) {
                        continue;
                    }
                    $a = $attendance[$empId][$d] ?? null;
                    $dayRate = 0.0;
                    if ($paid && !$hourly) {
                        $dayRate = (float) $e['salary'] / $perMonth[substr($d, 0, 7)];
                        $base += $dayRate;
                    }
                    if ($a) {
                        $regular  += (int) $a['worked_minutes'];
                        $overtime += (int) $a['overtime_minutes'];
                        $late     += (int) $a['late_minutes'];
                    }
                    if (!$paid) {
                        continue;
                    }

                    $shift = $shifts[(int) ($a['shift_id'] ?? $defaultShift)] ?? null;
                    $sched = AttendanceService::scheduledMinutes($shift, $d);

                    if ($holiday) {
                        $paidOff += $sched;
                        continue;
                    }

                    $onLeave = null;
                    foreach ($leave[$empId] ?? [] as $l) {
                        if ($d >= $l['date_from'] && $d <= $l['date_to']) {
                            $onLeave = $l;
                            break;
                        }
                    }

                    if ($onLeave) {
                        $minutes = $onLeave['hours'] !== null
                            ? min($sched, (int) round((float) $onLeave['hours'] * 60))
                            : $sched;
                        $fraction = $sched > 0 ? $minutes / $sched : 1.0;
                        $leaveDays += $fraction;
                        if ($onLeave['type'] === 'unpaid') {
                            $deductions += $dayRate * $fraction;
                        } else {
                            $paidOff += $minutes;
                        }
                    } elseif ($a && $a['status'] === 'absent' && $d < $today) {
                        $absentDays += 1;
                        $deductions += $dayRate;
                    }
                }

                $otPay = ($overtime / 60) * $rate * $otMul;
                $gross = $hourly ? (($regular + $paidOff) / 60) * $rate + $otPay : $base + $otPay;
                $gross = round($gross, 2);
                $deductions = round($deductions, 2);
                if ($gross <= 0) {
                    continue;
                }

                $insertLine->execute([
                    'run_id'             => $runId,
                    'employee_id'        => $empId,
                    'regular_hours'      => round($regular / 60, 2),
                    'overtime_hours'     => round($overtime / 60, 2),
                    'late_minutes_total' => $late,
                    'absent_days_total'  => $absentDays,
                    'leave_days'         => round($leaveDays, 1),
                    'gross_pay'          => $gross,
                    'deductions'         => $deductions,
                    'net_pay'            => max(0.0, round($gross - $deductions, 2)),
                ]);
                $count++;
            }

            if ($count === 0) {
                // Nothing to pay: keep any earlier draft.
                $db->rollBack();
                return ['run_id' => null, 'lines' => 0, 'description' => $desc, 'emptied' => true];
            }

            $db->commit();
            return ['run_id' => $runId, 'lines' => $count, 'description' => $desc];
        } catch (\Throwable $e) {
            $db->rollBack();
            throw $e;
        }
    }
}
