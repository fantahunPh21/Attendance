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
     * @param array $payCfg config()['payroll']  (overtime_multiplier, monthly_standard_hours)
     * @return array{run_id: ?int, lines: int, description: string, emptied?: bool}
     */
    public static function run(PDO $db, array $payCfg, string $start, string $end, string $desc = 'Payroll'): array
    {
        $start = date('Y-m-d', strtotime($start));
        $end   = date('Y-m-d', strtotime($end));

        if ($start > $end) {
            throw new \InvalidArgumentException('Start date is after end date.');
        }

        $otMul     = (float) ($payCfg['overtime_multiplier'] ?? 1.5);
        $stdHours  = (float) ($payCfg['monthly_standard_hours'] ?? 173.33);

        $db->beginTransaction();
        try {
            $db->prepare(
                'INSERT INTO payroll_runs (period_start, period_end, description, status)
                 VALUES (:start, :end, :desc, :status)'
            )->execute([
                'start'  => $start,
                'end'    => $end,
                'desc'   => $desc,
                'status' => 'draft',
            ]);
            $runId = (int) $db->lastInsertId();

            $stmt = $db->prepare(
                "SELECT
                    e.id          AS employee_id,
                    e.pay_type,
                    e.hourly_rate,
                    e.salary,
                    SUM(da.worked_minutes)   / 60.0 AS regular_hours,
                    SUM(da.overtime_minutes) / 60.0 AS overtime_hours,
                    SUM(da.late_minutes)            AS late_minutes_total,
                    SUM(da.absent_days)             AS absent_days_total,
                    SUM(CASE WHEN da.status = 'leave' THEN 1 ELSE 0 END) AS leave_days
                 FROM daily_attendance da
                 JOIN employees e ON e.id = da.employee_id
                 WHERE da.work_date BETWEEN :start AND :end
                   AND da.is_workday = 1
                   AND da.status = 'present'
                 GROUP BY e.id, e.pay_type, e.hourly_rate, e.salary
                 HAVING regular_hours > 0 OR overtime_hours > 0"
            );
            $stmt->execute(['start' => $start, 'end' => $end]);
            $rows = $stmt->fetchAll();

            if (!$rows) {
                // Nothing worked in the period: roll back the empty run.
                $db->exec("DELETE FROM payroll_runs WHERE id = $runId");
                $db->commit();
                return ['run_id' => null, 'lines' => 0, 'description' => $desc, 'emptied' => true];
            }

            $insertLine = $db->prepare(
                'INSERT INTO payroll_lines
                    (run_id, employee_id, regular_hours, overtime_hours, late_minutes_total,
                     absent_days_total, leave_days, gross_pay, deductions, net_pay)
                 VALUES
                    (:run_id, :employee_id, :regular_hours, :overtime_hours, :late_minutes_total,
                     :absent_days_total, :leave_days, :gross_pay, :deductions, :net_pay)'
            );

            $count = 0;
            foreach ($rows as $r) {
                $regularHours  = (float) $r['regular_hours'];
                $overtimeHours = (float) $r['overtime_hours'];
                $absentDays    = (float) $r['absent_days_total'];

                $gross      = 0.0;
                $deductions = 0.0;

                if ($r['pay_type'] === 'hourly') {
                    $rate = (float) $r['hourly_rate'];
                    $gross = ($regularHours * $rate) + ($overtimeHours * $rate * $otMul);
                    $standardPerDay = $stdHours / 30;
                    $deductions = $absentDays * $standardPerDay * $rate;
                } else {
                    $salary      = (float) $r['salary'];
                    $hourlyEquiv = $stdHours > 0 ? $salary / $stdHours : 0.0;
                    $gross = ($regularHours * $hourlyEquiv) + ($overtimeHours * $hourlyEquiv * $otMul);
                }

                $net = max(0.0, round($gross - $deductions, 2));

                $insertLine->execute([
                    'run_id'              => $runId,
                    'employee_id'         => $r['employee_id'],
                    'regular_hours'       => round($regularHours, 2),
                    'overtime_hours'      => round($overtimeHours, 2),
                    'late_minutes_total'  => (int) $r['late_minutes_total'],
                    'absent_days_total'   => $absentDays,
                    'leave_days'          => (int) $r['leave_days'],
                    'gross_pay'           => round($gross, 2),
                    'deductions'          => round($deductions, 2),
                    'net_pay'             => $net,
                ]);
                $count++;
            }

            $db->commit();
            return ['run_id' => $runId, 'lines' => $count, 'description' => $desc];
        } catch (\Throwable $e) {
            $db->rollBack();
            throw $e;
        }
    }
}