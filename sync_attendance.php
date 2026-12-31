<?php
/**
 * sync_attendance.php
 *
 * CLI wrapper around App\SyncService. Connects to the ZKTeco iFace990 Plus,
 * pulls enrolled users + attendance punches, stores them in MySQL.
 *
 * Usage: php sync_attendance.php
 */

require __DIR__ . '/vendor/autoload.php';
require __DIR__ . '/Database.php';

use App\SyncService;

$config = require __DIR__ . '/config.php';

function logMsg(string $msg): void
{
    echo '[' . date('Y-m-d H:i:s') . "] $msg\n";
}

$startedAt = microtime(true);
logMsg('Starting ZKTeco sync...');

try {
    $db = Database::connect($config['database']);
    $result = SyncService::sync($db, $config);
} catch (PDOException $e) {
    logMsg('ERROR: database connection failed: ' . $e->getMessage());
    exit(1);
} catch (Throwable $e) {
    logMsg('ERROR during sync: ' . $e->getMessage());
    exit(1);
}

logMsg("Synced {$result['employees']} employees.");
logMsg("Synced attendance: {$result['attendance']} new punches added (duplicates skipped).");

$elapsed = round(microtime(true) - $startedAt, 2);
logMsg("Sync finished in {$elapsed}s.");