<?php

declare(strict_types=1);

namespace App;

use PDO;

/**
 * Pulls users and attendance punches from the ZKTeco device into MySQL.
 * Used by both the CLI (sync_attendance.php) and the REST API
 * (POST /api/device/sync).
 */
class SyncService
{
    /**
     * @return array{employees:int, attendance:int, last_punch:?string}
     */
    public static function sync(PDO $db, array $config): array
    {
        $ip   = $config['device']['ip'];

        $zk = Device::connect($config);

        $zk->disableDevice();

        try {
            $users = $zk->getUser();

            $userCount = 0;
            $batch = [];
            $flush = function () use ($db, &$batch) {
                if (!$batch) {
                    return;
                }
                $values = implode(',', $batch);
                $db->exec(
                    "INSERT INTO employees (zk_uid, zk_userid, name, card_no, role)
                     VALUES $values
                     ON DUPLICATE KEY UPDATE
                        zk_userid = VALUES(zk_userid),
                        name      = VALUES(name),
                        card_no   = VALUES(card_no),
                        role      = VALUES(role)"
                );
                $batch = [];
            };

            foreach ($users as $u) {
                $zkUid    = $u['uid'] ?? $u['id'] ?? null;
                $zkUserid = $u['userid'] ?? null;
                $name     = $u['name'] ?? 'Unknown';
                $cardno   = $u['cardno'] ?? null;
                $role     = (int) ($u['role'] ?? 0);

                if ($zkUid === null) {
                    continue;
                }

                $batch[] = '('
                    . (int) $zkUid . ','
                    . $db->quote($zkUserid) . ','
                    . $db->quote(mb_substr($name, 0, 100)) . ','
                    . $db->quote($cardno) . ','
                    . $role
                    . ')';

                $userCount++;
                if (count($batch) >= 500) {
                    $flush();
                }
            }
            $flush();

            // ---- attendance ------------------------------------------------
            $db->prepare(
                'INSERT INTO sync_state (device_ip, key_name, last_punch_time)
                 VALUES (:ip, :key, NULL)
                 ON DUPLICATE KEY UPDATE device_ip = device_ip'
            )->execute(['ip' => $ip, 'key' => 'attendance']);

            $state = $db->prepare('SELECT last_punch_time FROM sync_state WHERE device_ip = :ip AND key_name = :key');
            $state->execute(['ip' => $ip, 'key' => 'attendance']);
            $lastPunchTs = ($ts = $state->fetchColumn()) ? strtotime($ts) : 0;
            $maxPunchTs  = 0;

            $idMap = [];
            foreach ($db->query('SELECT zk_uid, id FROM employees')->fetchAll() as $emp) {
                $idMap[(int) $emp['zk_uid']] = (int) $emp['id'];
            }

            $attendance = $zk->getAttendance();

            $newLogs = 0;
            $insertBatch = [];
            $flushLogs = function () use ($db, &$insertBatch) {
                if (!$insertBatch) {
                    return;
                }
                $values = implode(',', $insertBatch);
                $db->exec(
                    'INSERT IGNORE INTO attendance_logs
                        (zk_uid, employee_id, punch_time, status, verify_mode)
                     VALUES ' . $values
                );
                $insertBatch = [];
            };

            foreach ($attendance as $record) {
                $zkUid    = $record['uid'] ?? $record['id'] ?? null;
                $punchRaw = $record['timestamp'] ?? $record['time'] ?? null;
                if ($zkUid === null || $punchRaw === null) {
                    continue;
                }

                $punchTs = strtotime($punchRaw);
                if ($punchTs === false || $punchTs <= $lastPunchTs) {
                    continue;
                }

                if ($punchTs > $maxPunchTs) {
                    $maxPunchTs = $punchTs;
                }

                $employeeId = $idMap[$zkUid] ?? null;
                $insertBatch[] = '('
                    . (int) $zkUid . ','
                    . ($employeeId === null ? 'NULL' : $employeeId) . ','
                    . $db->quote(date('Y-m-d H:i:s', $punchTs)) . ','
                    . (int) ($record['state'] ?? $record['status'] ?? 0) . ','
                    . (int) ($record['type'] ?? $record['verified'] ?? 0)
                    . ')';

                $newLogs++;

                if (count($insertBatch) >= 1000) {
                    $flushLogs();
                }
            }
            $flushLogs();

            if ($newLogs > 0) {
                $db->prepare(
                    'UPDATE sync_state SET last_punch_time = :last
                     WHERE device_ip = :ip AND key_name = :key'
                )->execute([
                    'last' => date('Y-m-d H:i:s', $maxPunchTs),
                    'ip'   => $ip,
                    'key'  => 'attendance',
                ]);
            }

            return [
                'employees'  => $userCount,
                'attendance' => $newLogs,
                'last_punch' => $newLogs > 0 ? date('Y-m-d H:i:s', $maxPunchTs) : null,
            ];
        } finally {
            $zk->enableDevice();
            $zk->disconnect();
        }
    }
}