<?php
/**
 * run_payroll.php
 *
 * CLI wrapper around App\PayrollService. Aggregates `daily_attendance` over
 * a pay period and writes one `payroll_lines` row per employee into a
 * `payroll_runs` record.
 *
 * Pay logic (configurable in config.php 'payroll' section):
 *   - hourly : regular_hours * hourly_rate   + overtime_hours * rate * OT multiplier
 *   - salary : prorated monthly salary by worked-day ratio, minus absence deduction
 *
 * Usage:
 *   php run_payroll.php [start] [end] [description]
 *
 *   - No args  : pay the current calendar month.
 *   - 2 args   : explicit start/end (YYYY-MM-DD).
 *   - 3rd arg  : optional description label for the run.
 */

require __DIR__ . '/vendor/autoload.php';
require __DIR__ . '/Database.php';

use App\PayrollService;

$config = require __DIR__ . '/config.php';

function logMsg(string $msg): void
{
    echo '[' . date('Y-m-d H:i:s') . "] $msg\n";
}

$args = [];
foreach (array_slice($argv, 1) as $arg) {
    $args[] = $arg;
}

if (count($args) >= 2) {
    $start = date('Y-m-d', strtotime($args[0]));
    $end   = date('Y-m-d', strtotime($args[1]));
    $desc  = $args[2] ?? "Payroll $start -> $end";
} else {
    $start = date('Y-m-01');
    $end   = date('Y-m-t');
    $desc  = "Payroll $start -> $end";
}

logMsg("Running payroll for $start to $end ...");

try {
    $db = Database::connect($config['database']);
    $result = PayrollService::run($db, $config['payroll'] ?? [], $start, $end, $desc);
} catch (Throwable $e) {
    logMsg('ERROR: ' . $e->getMessage());
    exit(1);
}

if (($result['run_id'] ?? null) === null) {
    logMsg('No worked days found in range. No payroll run created.');
    exit(0);
}

logMsg("Wrote {$result['lines']} payroll lines for run #{$result['run_id']}.");
logMsg("Review at: SELECT * FROM payroll_lines WHERE run_id = {$result['run_id']};");