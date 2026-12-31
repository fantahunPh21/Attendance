<?php

declare(strict_types=1);

namespace App;

use PDO;

/**
 * Pulls employees and attendance punches from BioTime 8.5 into the same
 * MySQL tables the direct-device sync writes to (App\SyncService).
 *
 * Reversibility is the design constraint here:
 *
 *  - It writes the SAME rows, keyed the same way. attendance_logs is unique on
 *    (zk_uid, punch_time), so a punch already imported from the device is
 *    skipped, not duplicated. Running this after the device sync is a no-op
 *    for overlapping history.
 *  - Its cursor lives in its own sync_state row (device_ip = the BioTime host,
 *    key_name = 'biotime_attendance'), so the device sync's cursor is never
 *    read or written. Switching back to the device path resumes untouched.
 *  - It NEVER deletes, and it never clears anything on a terminal.
 *
 * Identity mapping is the one thing to verify before trusting a live run:
 * BioTime transactions identify a person by `emp_code` (the badge / device
 * "User ID"), which corresponds to employees.zk_userid here -- NOT to
 * employees.zk_uid (the terminal's internal record number). Unmatched
 * emp_codes are reported and skipped -- never auto-created, since inventing a
 * zk_uid could collide with a real terminal record -- so a mismatch can never
 * silently fork your employee list. Resolve them by setting employees.zk_userid
 * to the matching BioTime emp_code.
 */
class BioTimeSyncService
{
    /**
     * @param array{dry_run?:bool, since?:?string, create_missing?:bool} $opts
     * @return array{
     *   employees:int, attendance:int, last_punch:?string,
     *   dry_run:bool, skipped_unmatched:int, unmatched_samples:array<int,string>,
     *   fetched:int, collapsed_dupes:int, candidates:int
     * }
     */
    public static function sync(PDO $db, array $config, array $opts = []): array
    {
        $dryRun        = (bool) ($opts['dry_run'] ?? false);
        $createMissing = (bool) ($opts['create_missing'] ?? false);

        $btCfg  = $config['biotime'] ?? [];
        $client = new BioTimeClient($btCfg);

        // Cursor key: the BioTime host, kept distinct from any device IP.
        $host = parse_url((string) ($btCfg['base_url'] ?? ''), PHP_URL_HOST) ?: 'biotime';
        $port = parse_url((string) ($btCfg['base_url'] ?? ''), PHP_URL_PORT);
        $cursorKey = $host . ($port ? ':' . $port : '');

        // ---- employees -----------------------------------------------------
        $employeeCount = 0;
        $createdEmployees = 0;
        $createdDepartments = 0;
        $pendingCreates = [];

        $people = iterator_to_array($client->paginate('/personnel/api/employees/'), false);

        // Existing identities, so we can tell "update" from "create" and refuse
        // to reuse a zk_uid that already belongs to somebody else.
        $byCode = [];   // emp_code => zk_uid
        $usedUid = [];  // zk_uid   => emp_code|null
        foreach ($db->query('SELECT zk_uid, zk_userid FROM employees')->fetchAll() as $r) {
            $usedUid[(int) $r['zk_uid']] = $r['zk_userid'];
            if ($r['zk_userid'] !== null) {
                $byCode[(string) $r['zk_userid']] = (int) $r['zk_uid'];
            }
        }

        if ($createMissing) {
            // BioTime's employee id is stable and unique, so it makes the most
            // natural zk_uid. Refuse the whole run if any of them is already
            // taken by a different person rather than silently misattributing
            // punches -- the caller is told exactly which ids clash.
            $clashes = [];
            foreach ($people as $e) {
                $code = self::str($e['emp_code'] ?? null);
                $uid  = (int) ($e['id'] ?? 0);
                if ($code === null || $uid <= 0 || isset($byCode[$code])) {
                    continue;
                }
                if (array_key_exists($uid, $usedUid) && (string) $usedUid[$uid] !== $code) {
                    $clashes[$uid] = $usedUid[$uid];
                }
            }
            if ($clashes) {
                $shown = [];
                foreach (array_slice($clashes, 0, 10, true) as $uid => $owner) {
                    $shown[] = $uid . ' (held by zk_userid=' . var_export($owner, true) . ')';
                }
                throw new \RuntimeException(
                    'Cannot create employees: ' . count($clashes) . ' BioTime employee id(s) are already '
                    . 'in use as zk_uid by different people: ' . implode(', ', $shown)
                    . '. Resolve those rows first (see README section 9).'
                );
            }

            // Departments, keyed by BioTime's dept_name (departments.name is UNIQUE).
            $deptIds = [];
            foreach ($db->query('SELECT id, name FROM departments')->fetchAll() as $d) {
                $deptIds[(string) $d['name']] = (int) $d['id'];
            }
            $insDept = $db->prepare('INSERT INTO departments (name) VALUES (:name)');
            foreach ($people as $e) {
                $dept = self::str(($e['department'] ?? [])['dept_name'] ?? null);
                if ($dept === null) {
                    continue;
                }
                $dept = mb_substr($dept, 0, 100);
                if (isset($deptIds[$dept])) {
                    continue;
                }
                if (!$dryRun) {
                    $insDept->execute(['name' => $dept]);
                    $deptIds[$dept] = (int) $db->lastInsertId();
                } else {
                    $deptIds[$dept] = -1;
                }
                $createdDepartments++;
            }
        }

        $upd = $db->prepare(
            'UPDATE employees
                SET name = :name,
                    card_no = COALESCE(:card_no, card_no)
              WHERE zk_userid = :emp_code'
        );
        $ins = $db->prepare(
            'INSERT INTO employees
                (zk_uid, zk_userid, name, card_no, role, department_id, employment_date, active)
             VALUES (:zk_uid, :emp_code, :name, :card_no, 0, :department_id, :employment_date, 1)'
        );

        foreach ($people as $e) {
            $empCode = self::str($e['emp_code'] ?? null);
            if ($empCode === null) {
                continue;
            }

            $name = trim(
                (string) self::str($e['first_name'] ?? '') . ' ' . (string) self::str($e['last_name'] ?? '')
            );
            if ($name === '') {
                $name = $empCode;
            }
            $name = mb_substr($name, 0, 100);

            $cardNo = self::str($e['card_no'] ?? null);

            if (isset($byCode[$empCode])) {
                // Known person: refresh descriptive fields only. HR/pay columns,
                // department_id and zk_uid are never overwritten.
                if (!$dryRun) {
                    $upd->execute(['name' => $name, 'card_no' => $cardNo, 'emp_code' => $empCode]);
                }
            } elseif ($createMissing) {
                $uid = (int) ($e['id'] ?? 0);
                if ($uid > 0) {
                    $dept = self::str(($e['department'] ?? [])['dept_name'] ?? null);
                    $hire = self::str($e['hire_date'] ?? null);
                    if (!$dryRun) {
                        $ins->execute([
                            'zk_uid'          => $uid,
                            'emp_code'        => $empCode,
                            'name'            => $name,
                            'card_no'         => $cardNo,
                            'department_id'   => $dept !== null ? ($deptIds[mb_substr($dept, 0, 100)] ?? null) : null,
                            'employment_date' => $hire,
                        ]);
                    }
                    $byCode[$empCode] = $uid;
                    $usedUid[$uid] = $empCode;
                    // A dry run inserts nothing, so remember who *would* have
                    // been created; otherwise the attendance pass below would
                    // report every one of their punches as unmatched.
                    $pendingCreates[$empCode] = $uid;
                    $createdEmployees++;
                }
            }

            $employeeCount++;
        }

        // ---- identity map: emp_code -> (employees.id, employees.zk_uid) ----
        $idMap = [];
        $rows = $db->query('SELECT id, zk_uid, zk_userid FROM employees WHERE zk_userid IS NOT NULL');
        foreach ($rows->fetchAll() as $emp) {
            $idMap[(string) $emp['zk_userid']] = [
                'id'     => (int) $emp['id'],
                'zk_uid' => (int) $emp['zk_uid'],
            ];
        }
        // Dry runs only. A real run has already INSERTed these people, so the
        // query above returns their true employees.id; overlaying the id=0
        // placeholder there would make every punch fail the employee_id foreign
        // key -- and INSERT IGNORE would swallow it silently.
        if ($dryRun) {
            foreach ($pendingCreates as $code => $uid) {
                $idMap[(string) $code] = ['id' => 0, 'zk_uid' => $uid];
            }
        }

        // ---- attendance ----------------------------------------------------
        if (!$dryRun) {
            $db->prepare(
                'INSERT INTO sync_state (device_ip, key_name, last_punch_time)
                 VALUES (:ip, :key, NULL)
                 ON DUPLICATE KEY UPDATE device_ip = device_ip'
            )->execute(['ip' => $cursorKey, 'key' => 'biotime_attendance']);
        }

        $state = $db->prepare(
            'SELECT last_punch_time FROM sync_state WHERE device_ip = :ip AND key_name = :key'
        );
        $state->execute(['ip' => $cursorKey, 'key' => 'biotime_attendance']);
        $storedCursor = $state->fetchColumn() ?: null;

        $since = $opts['since'] ?? $storedCursor;
        $lastPunchTs = $since ? (int) strtotime((string) $since) : 0;

        $query = [];
        if ($since) {
            // BioTime filters inclusively; the unique key absorbs the boundary row.
            $query['start_time'] = date('Y-m-d H:i:s', $lastPunchTs);
        }

        $maxPunchTs = 0;
        $candidates = 0;   // punches we would attempt to insert
        $inserted   = 0;   // rows INSERT IGNORE actually added (real runs only)
        $fetched    = 0;
        $skipped    = 0;
        $collapsed  = 0;
        $unmatched  = [];

        // BioTime can return the same (emp_code, punch_time) more than once
        // (~23% of a sample window did). attendance_logs' unique key collapses
        // them, so track what we've already queued to report a truthful count.
        $seen = [];

        $batch = [];
        // exec() returns the affected-row count, which for INSERT IGNORE is the
        // number of rows genuinely added -- punches already present (imported by
        // the device sync, or by a previous overlapping run) are not counted.
        $flush = function () use ($db, &$batch, &$inserted, $dryRun) {
            if (!$batch || $dryRun) {
                $batch = [];
                return;
            }
            $inserted += (int) $db->exec(
                'INSERT IGNORE INTO attendance_logs
                    (zk_uid, employee_id, punch_time, status, verify_mode)
                 VALUES ' . implode(',', $batch)
            );
            $batch = [];
        };

        foreach ($client->paginate('/iclock/api/transactions/', $query) as $t) {
            $fetched++;

            $empCode  = self::str($t['emp_code'] ?? null);
            $punchRaw = self::str($t['punch_time'] ?? null);
            if ($empCode === null || $punchRaw === null) {
                continue;
            }

            $punchTs = strtotime($punchRaw);
            if ($punchTs === false || $punchTs <= $lastPunchTs) {
                continue;
            }
            if ($punchTs > $maxPunchTs) {
                $maxPunchTs = $punchTs;
            }

            $emp = $idMap[$empCode] ?? null;
            if ($emp === null) {
                $skipped++;
                if (count($unmatched) < 20 && !in_array($empCode, $unmatched, true)) {
                    $unmatched[] = $empCode;
                }
                continue;
            }

            if (!$dryRun && $emp['id'] <= 0) {
                // Unreachable unless the identity map is built wrong; fail loudly
                // rather than let INSERT IGNORE hide a foreign-key violation.
                throw new \RuntimeException(
                    "Refusing to insert punch for emp_code $empCode with invalid employee_id."
                );
            }

            $dedupeKey = $emp['zk_uid'] . '@' . $punchTs;
            if (isset($seen[$dedupeKey])) {
                $collapsed++;
                continue;
            }
            $seen[$dedupeKey] = true;

            $batch[] = '('
                . $emp['zk_uid'] . ','
                . $emp['id'] . ','
                . $db->quote(date('Y-m-d H:i:s', $punchTs)) . ','
                . (int) ($t['punch_state'] ?? 0) . ','
                . (int) ($t['verify_type'] ?? 0)
                . ')';

            $candidates++;
            if (count($batch) >= 1000) {
                $flush();
            }
        }
        $flush();

        // Safe to advance on the newest punch seen: rows that did not insert are
        // duplicates the unique key rejected (already imported, possibly by the
        // device sync), and any other failure now throws above instead of being
        // swallowed by INSERT IGNORE.
        if ($maxPunchTs > 0 && !$dryRun) {
            $db->prepare(
                'UPDATE sync_state SET last_punch_time = :last
                  WHERE device_ip = :ip AND key_name = :key'
            )->execute([
                'last' => date('Y-m-d H:i:s', $maxPunchTs),
                'ip'   => $cursorKey,
                'key'  => 'biotime_attendance',
            ]);
        }

        return [
            'employees'         => $employeeCount,
            // Real runs report rows actually added; a dry run can only report
            // candidates, since it never asks the database what it already has.
            'attendance'        => $dryRun ? $candidates : $inserted,
            'candidates'        => $candidates,
            'last_punch'        => $maxPunchTs > 0 ? date('Y-m-d H:i:s', $maxPunchTs) : null,
            'dry_run'           => $dryRun,
            'fetched'           => $fetched,
            'created_employees'   => $createdEmployees,
            'created_departments' => $createdDepartments,
            'skipped_unmatched' => $skipped,
            'collapsed_dupes'   => $collapsed,
            'unmatched_samples' => $unmatched,
        ];
    }

    private static function str($v): ?string
    {
        if ($v === null) {
            return null;
        }
        $s = trim((string) $v);
        return $s === '' ? null : $s;
    }
}
