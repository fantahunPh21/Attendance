<?php
/**
 * realtime_listener.php
 *
 * Optional alternative to the cron-based sync_attendance.php: keeps a
 * persistent connection open and reacts to punches the instant they happen,
 * instead of polling on a schedule.
 *
 * Run this as a long-lived background process (e.g. under supervisord,
 * systemd, or `screen`/`tmux`), not as a one-off script or cron job.
 *
 * Usage: php realtime_listener.php
 */

require __DIR__ . '/vendor/autoload.php';
require __DIR__ . '/Database.php';

use Jmrashed\Zkteco\Lib\ZKTeco;

$config = require __DIR__ . '/config.php';
$db     = Database::connect($config['database']);

$lookupStmt = $db->prepare('SELECT id FROM employees WHERE zk_uid = :zk_uid');
$insertStmt = $db->prepare(
    'INSERT IGNORE INTO attendance_logs (zk_uid, employee_id, punch_time, status, verify_mode)
     VALUES (:zk_uid, :employee_id, :punch_time, :status, :verify_mode)'
);

$zk = new ZKTeco($config['device']['ip'], $config['device']['port']);

if (!$zk->connect()) {
    fwrite(STDERR, "Could not connect to device.\n");
    exit(1);
}

echo "Listening for punches on {$config['device']['ip']}... (Ctrl+C to stop)\n";

$monitor = $zk->getEventMonitor();

$monitor->on('attendance', function ($event) use ($lookupStmt, $insertStmt, $zk) {
    $zkUid = $event['uid'] ?? null;
    if ($zkUid === null) {
        return;
    }

    $lookupStmt->execute(['zk_uid' => $zkUid]);
    $employee = $lookupStmt->fetch();

    $insertStmt->execute([
        'zk_uid'      => $zkUid,
        'employee_id' => $employee['id'] ?? null,
        'punch_time'  => $event['timestamp'] ?? date('Y-m-d H:i:s'),
        'status'      => $event['state'] ?? null,
        'verify_mode' => null,
    ]);

    echo '[' . date('Y-m-d H:i:s') . "] Punch recorded: uid=$zkUid\n";

    // Optional: greet the employee on the device screen.
    if (method_exists($zk, 'displayCustomMessage') && $employee) {
        $zk->displayCustomMessage('Welcome!', 1, 3);
    }
});

$monitor->start();
