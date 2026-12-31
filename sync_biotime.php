<?php
/**
 * sync_biotime.php
 *
 * Pulls employees + punches from the BioTime 8.5 server into the same MySQL
 * tables as sync_attendance.php. Parallel to the device sync, not a
 * replacement for it: this script is what you point cron at *instead of*
 * sync_attendance.php once you're satisfied. Reverting = point cron back.
 *
 * Usage:
 *   php sync_biotime.php --dry-run              # read-only; writes nothing
 *   php sync_biotime.php --create-missing       # also create employees/departments
 *   php sync_biotime.php --dry-run --since=2026-09-01
 *   php sync_biotime.php                        # real run (incremental)
 *   php sync_biotime.php --since=2026-09-01     # backfill from a date
 *
 * --dry-run reports exactly what a real run would import and, crucially, how
 * many punches carry an emp_code with no matching employees.zk_userid. Run it
 * first: a high unmatched count means the identity mapping needs fixing before
 * you trust a live import.
 */

require __DIR__ . '/vendor/autoload.php';
require __DIR__ . '/Database.php';

use App\BioTimeSyncService;

$config = require __DIR__ . '/config.php';

$opts = ['dry_run' => false, 'since' => null, 'create_missing' => false];
foreach (array_slice($argv, 1) as $arg) {
    if ($arg === '--dry-run') {
        $opts['dry_run'] = true;
    } elseif ($arg === '--create-missing') {
        $opts['create_missing'] = true;
    } elseif (strncmp($arg, '--since=', 8) === 0) {
        $opts['since'] = substr($arg, 8);
    } else {
        fwrite(STDERR, "Unknown argument: $arg\n");
        exit(1);
    }
}

function logMsg(string $msg): void
{
    echo '[' . date('Y-m-d H:i:s') . "] $msg\n";
}

$startedAt = microtime(true);
logMsg($opts['dry_run']
    ? 'Starting BioTime sync (DRY RUN - nothing will be written)...'
    : 'Starting BioTime sync...');

try {
    $db     = Database::connect($config['database']);
    $result = BioTimeSyncService::sync($db, $config, $opts);
} catch (PDOException $e) {
    logMsg('ERROR: database connection failed: ' . $e->getMessage());
    exit(1);
} catch (Throwable $e) {
    logMsg('ERROR during sync: ' . $e->getMessage());
    exit(1);
}

logMsg("Employees seen in BioTime: {$result['employees']}");
if ($opts['create_missing']) {
    logMsg(($opts['dry_run'] ? 'Would create ' : 'Created ')
        . "{$result['created_employees']} employees, {$result['created_departments']} departments.");
}
logMsg("Transactions fetched: {$result['fetched']}");
logMsg($opts['dry_run']
    ? "Would attempt {$result['candidates']} punches (those already in attendance_logs are skipped by the unique key)."
    : "Imported {$result['attendance']} new punches from {$result['candidates']} candidates "
      . '(' . ($result['candidates'] - $result['attendance']) . ' already present).');

if ($result['collapsed_dupes'] > 0) {
    logMsg("Collapsed {$result['collapsed_dupes']} duplicate punches (same employee + same timestamp).");
}

if ($result['skipped_unmatched'] > 0) {
    logMsg("WARNING: skipped {$result['skipped_unmatched']} punches with no matching employee.");
    logMsg('  Unmatched emp_codes (sample): ' . implode(', ', $result['unmatched_samples']));
    logMsg('  Fix by setting employees.zk_userid to the BioTime emp_code for those people.');
}

if ($result['last_punch'] !== null) {
    logMsg("Latest punch: {$result['last_punch']}");
}

$elapsed = round(microtime(true) - $startedAt, 2);
logMsg('Done in ' . $elapsed . 's.');
