# ZKTeco iFace990 Plus → Attendance + Payroll (PHP)

Pulls enrolled users and attendance punches from a ZKTeco iFace990 Plus
directly over the network (no ZKTeco SDK, ODBC, or Windows COM needed), stores
them in MySQL, computes daily attendance summaries, and runs payroll from
those summaries.

Your iFace990 Plus supports **3,000 face / 4,000 fingerprint / 10,000 card**
templates and 100,000 stored logs — so a single device covers a headcount up
to ~3,000–4,000 (fingerprint mode) comfortably.

## Architecture

```
[ iFace990 Plus ] --TCP 4370--> [ sync_attendance.php ]  -> employees, attendance_logs
                                                                            |
                                            (every 15 min)                  |
                                     [ process_daily_attendance.php ]  ----> daily_attendance
                                                                            |
                                                     (pay period)           |
                                        [ run_payroll.php ]  -------------> payroll_runs, payroll_lines
```

- `sync_attendance.php` — raw sync from the device (cron).
- `realtime_listener.php` — optional live alternative to the cron sync.
- `process_daily_attendance.php` — computes per-employee/per-day summaries.
- `run_payroll.php` — aggregates summaries into payroll lines.

## 1. Prerequisites

- PHP 7.4+ with the **sockets** extension enabled (`php -m | grep sockets`)
- MySQL 5.7+ / MariaDB
- Composer
- The device and this server on the **same network**, TCP 4370 open between them
- On the device: Menu → Comm → Ethernet, static/reserved IP

## 2. Install

```bash
composer install
mysql -u root -p < schema.sql
```

Edit `config.php` with your device IP and database credentials.

## 3. First-time setup

1. Run the raw sync once manually:

   ```bash
   php sync_attendance.php
   ```

   This fills `employees` and `attendance_logs`.

2. Create at least one shift (company default = shift id 1):

   ```sql
   INSERT INTO shifts (id, name, start_time, end_time, grace_period)
   VALUES (1, 'Default 9-5', '09:00:00', '17:00:00', 5);
   ```

3. (Optional) Fill in pay settings and department for each employee:

   ```sql
   UPDATE employees SET department_id = 1, pay_type = 'salary', salary = 150000.00 WHERE id = 123;
   ```

4. Process daily attendance for a date range:

   ```bash
   php process_daily_attendance.php 2026-09-01 2026-09-30
   ```

5. Run payroll for a month:

   ```bash
   php run_payroll.php 2026-09-01 2026-09-30 "September salary"
   ```

## 4. Automation

| Task | Command / cron |
|------|----------------|
| Raw device sync | `*/5 * * * * php /path/to/sync_attendance.php >> sync.log` |
| Compute daily attendance | `*/15 * * * * php /path/to/process_daily_attendance.php >> daily.log` |
| Payroll | run manually at month end: `php run_payroll.php ...` |

Process daily attendance every 15 minutes so `daily_attendance`/dashboard
data stays fresh within a quarter hour.

For instant punches without polling delay, run `realtime_listener.php` as a
persistent process (systemd) instead of the sync cron. Note it only captures
punches live from that moment; use `sync_attendance.php` for backfill/history.

## 5. The data model

- `employees` — user + HR/pay data (department, pay_type, hourly_rate, salary).
- `attendance_logs` — raw device punches, deduped by `(zk_uid, punch_time)`.
- `sync_state` — tracks the last-synced punch per device so re-runs skip it.
- `shifts` / `employee_shifts` — scheduled start/end, breaks, grace, OT grace.
- `calendar_days` — workdays vs weekends/holidays.
- `leave_requests` — approved leave (excluded from absence).
- `daily_attendance` — the compute engine output; what payroll reads.
  Columns: `check_in`, `check_out`, `status` (present/absent/late/leave/
  holiday/weekend), `late_minutes`, `early_leave_minutes`, `worked_minutes`,
  `overtime_minutes`, `absent_days`.
- `payroll_runs` / `payroll_lines` — monthly payroll output.

## 6. REST API (for the React frontend)

A small dependency-free PHP API in `api/` serves all tables to your frontend
(JSON with CORS enabled).

```bash
php -S 127.0.0.1:8000 api/index.php     # dev server
```

For production, point Apache/nginx at the project directory; the API lives
under `/api/...` (routes are defined in `api/index.php`, no `.htaccess`
mod_rewrite required).

| Method | Endpoint | Notes |
|--------|----------|-------|
| GET | `/api/health` | liveness check |
| GET | `/api/dashboard?date=YYYY-MM-DD` | today's present/absent/late/leave counts, 7-day trend |
| GET | `/api/departments` | depts + employee counts |
| GET | `/api/employees?q=&department_id=&active=` | list/search |
| GET | `/api/employees/{id}` | detail |
| PATCH | `/api/employees/{id}` | update pay fields (`pay_type`, `salary`, `hourly_rate`, `department_id`, `active`, ...) |
| GET | `/api/shifts` | active shifts |
| POST | `/api/shifts` | create shift |
| GET | `/api/attendance?from=&to=&employee_id=&status=&department_id=&limit=&offset=` | daily attendance summaries |
| GET | `/api/attendance/logs?from=&to=&employee_id=` | raw device punches |
| GET | `/api/employees/{id}/attendance?from=&to=` | one employee's summaries |
| GET | `/api/leave?status=&employee_id=` | leave requests |
| POST | `/api/leave` | submit leave `{employee_id, date_from, date_to, type, hours}` |
| GET | `/api/payroll/runs` | payroll runs (with totals) |
| GET | `/api/payroll/runs/{id}` | run + per-employee lines |
| POST | `/api/payroll/runs` | run aggregation `{start, end, description}` |

The API is read-only for attendance/payroll data except for deliberate write
actions (employee pay fields, shift creation, leave submission, triggering a
payroll run). `POST /api/payroll/runs` is backed by the same
`App\PayrollService` used by the `run_payroll.php` CLI.

## 7. Pay logic (configurable in `config.php` → `payroll`)

- **Hourly**: `regular_hours × rate` + `overtime_hours × rate × OT multiplier`;
  unpaid absence deducted at the hourly rate.
- **Salary**: paid on actually-worked hours at an hourly-equivalent rate,
  plus OT at the multiplier. Absence deductions for salaried staff are left
  to your HR rules (set `deductions` manually in the run if needed).

## 8. Capacity & scaling notes

- **Log overflow**: at 4,000 users × 2 punches, the device's 100,000-log
  buffer holds ~21 days. `sync_state` lets you clear the device's log once
  your MySQL import is confirmed reliable:
  uncomment `$zk->clearAttendance()` in `sync_attendance.php`. Until then the
  `INSERT IGNORE` + `last_punch_time` skip makes re-imports cheap anyway.
- **Faces vs fingerprints**: face cap is 3,000; fingerprint/card cap is 4,000.
  Pick auth mode to match headcount.
- **More devices later**: run one sync per device (own IP) into the same
  tables; `sync_state` keys by device IP so they don't clash.

## 9. Optional: pulling from BioTime 8.5 instead of the device

`http://192.168.0.16:81` runs **ZKTeco BioTime 8.5** (Django/Apache) with its
REST API enabled. BioTime is the *server* software, not a terminal — it already
aggregates every device it manages and keeps its own connection to them.

Two reasons to prefer it as the source once you're ready:

- **No contention.** `SyncService` calls `disableDevice()`, which locks the
  terminal for the duration of each sync while BioTime is also talking to it.
- **No log-buffer race.** The §8 suggestion to uncomment `clearAttendance()`
  would delete punches BioTime has not yet pulled. Don't do that while BioTime
  is running.

### This is additive — nothing existing changed

`sync_attendance.php`, `realtime_listener.php` and `App\SyncService` are
untouched and still the default. The BioTime path is separate code
(`App\BioTimeClient`, `App\BioTimeSyncService`, `sync_biotime.php`) that writes
the *same rows to the same tables*:

- `attendance_logs` is `UNIQUE (zk_uid, punch_time)`, so punches already
  imported from the device are skipped, not duplicated. Overlap is a no-op.
- BioTime's cursor is its own `sync_state` row (`device_ip` = the BioTime host,
  `key_name = 'biotime_attendance'`). The device cursor is never read or written.
- It never deletes, and never clears a terminal's logs.

### Setup

Fill in `config.php` → `biotime`:

```php
'biotime' => [
    'base_url' => 'http://192.168.0.16:81',
    'username' => 'your_biotime_login',
    'password' => '...',
    'timeout'  => 30,
],
```

### Verified against the live server (2026-09-09)

Confirmed by querying `192.168.0.16:81` directly:

| | |
|---|---|
| Employees | 472 |
| Transactions (all time) | 67,389, oldest 2024-09-14 |
| Transactions since 2026-09-01 | 842, from 84 distinct people |
| List key | `data` (with `count` / `next`) |
| `start_time` filter | works |
| Orphan punches | **0** — every transaction `emp_code` exists in the employee list |

Field mapping in use:

| BioTime | here |
|---|---|
| `emp_code` | `employees.zk_userid` (→ that row's `zk_uid`) |
| `punch_time` | `attendance_logs.punch_time` |
| `punch_state` | `attendance_logs.status` |
| `verify_type` | `attendance_logs.verify_mode` (15 = face) |

Three things worth knowing:

- **`emp_code` must be matched exactly — do not strip leading zeros.** Codes are
  a mix of zero-padded (`0023`), plain (`855`) and non-numeric (`0308/2013`);
  205 of 472 are non-numeric. Stripping leading zeros creates 6 real collisions
  (`177`, `365`, `433`, `534`, `75`, `935`), which would attribute punches to the
  wrong person. The code matches exactly, by string.
- **BioTime reports every punch as `punch_state = "0"` (check-in).** Harmless
  here: `AttendanceService::derivePunches()` takes the first and last punch of
  the day within the shift window and ignores `status` entirely.
- **~23% of punches are exact `(emp_code, punch_time)` duplicates** (198 of 842
  in the sample window). These collapse into one row, both in-batch and via the
  unique key; `sync_biotime.php` reports how many it collapsed.

The write path was verified end-to-end inside a rolled-back transaction: real
identities matched, punches landed on the right `zk_uid`, the BioTime cursor was
written to its own `sync_state` row, and an immediate re-run imported **0** rows
(idempotent). Counts come from `INSERT IGNORE`'s affected-row count, so
"imported" means rows genuinely added, not rows attempted.

### Verify against YOUR database before switching (read-only)

```bash
php sync_biotime.php --dry-run --since=2026-09-01
```

This writes **nothing**. The number that matters is `skipped_unmatched`.

BioTime identifies people by `emp_code`; here that must equal
`employees.zk_userid`. Punches whose `emp_code` matches no `zk_userid` are
reported and skipped — never auto-created, since inventing a `zk_uid` could
collide with a real terminal record. So a mapping problem can't fork your
employee list, but it does mean those punches are silently missing until fixed:

```sql
-- see who BioTime knows that you don't
SELECT zk_uid, zk_userid, name FROM employees ORDER BY zk_userid;
UPDATE employees SET zk_userid = '0308/2013' WHERE id = <id>;
```

Re-run the dry run until `skipped_unmatched` is 0, then run it for real:

```bash
php sync_biotime.php --since=2024-09-14   # full backfill (67k punches)
php sync_biotime.php                      # incremental from then on
```

### Cutting over

| | Cron line | `config.php` `'source'` |
|---|---|---|
| Now (device) | `*/5 * * * * php /path/sync_attendance.php` | `'device'` |
| BioTime | `*/5 * * * * php /path/sync_biotime.php` | `'biotime'` |

`'source'` only affects `POST /api/device/sync`; it defaults to `'device'`, so
the API behaves exactly as it does today until you change it.

### Rolling back

1. Point cron back at `sync_attendance.php`.
2. Set `'source' => 'device'` in `config.php`.

That's it. No data migration either way — both paths write the same shape, the
unique key prevents duplicates, and the two cursors are independent, so the
device sync resumes from exactly where it left off. Already-imported BioTime
punches stay valid and need no cleanup.


## 10. Notes / caveats

- `daily_attendance` is recomputed on every run (idempotent upsert), so
  fixing punch data or shifts then re-running the engine repairs history.
- Real-time events from this library only expose
  `uid` / `timestamp` / `state`; `verify_mode` is not available live.
- Keep `config.php` out of version control (commit `config.example.php`).
- Do **not** run the device sync and BioTime against the same terminal at
  once, and never enable `clearAttendance()` while BioTime is running (§9).