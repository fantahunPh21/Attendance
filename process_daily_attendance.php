<?php
/**
 * process_daily_attendance.php
 *
 * CLI wrapper around App\AttendanceService. Reads raw punches and writes one
 * summary row per employee per day into `daily_attendance` (applying any
 * attendance_corrections). Payroll reads `daily_attendance`.
 *
 * Usage:
 *   php process_daily_attendance.php [YYYY-MM-DD] [YYYY-MM-DD]
 *
 *   - No args  : process today.
 *   - One arg  : process that single date.
 *   - Two args : process the inclusive date range.
 */

require __DIR__ . '/vendor/autoload.php';
require __DIR__ . '/Database.php';

use App\AttendanceService;

$config = require __DIR__ . '/config.php';

function logMsg(string $msg): void
{
    echo '[' . date('Y-m-d H:i:s') . "] $msg\n";
}

$args = [];
foreach (array_slice($argv, 1) as $arg) {
    if ($arg !== '--verbose') {
        $args[] = $arg;
    }
}

switch (count($args)) {
    case 0:
        $from = $to = date('Y-m-d');
        break;
    case 1:
        $from = $to = $args[0];
        break;
    default:
        $from = $args[0];
        $to   = $args[1];
}

logMsg("Processing daily attendance from $from to $to ...");

try {
    $db = Database::connect($config['database']);
    $result = AttendanceService::processRange($db, $config, $from, $to);
} catch (Throwable $e) {
    logMsg('ERROR: ' . $e->getMessage());
    exit(1);
}

logMsg("Wrote/updated {$result['rows_written']} daily_attendance rows.");