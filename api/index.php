<?php

declare(strict_types=1);

/**
 * api/index.php — REST API for the React frontend.
 *
 * Run:
 *   php -S 127.0.0.1:8000 api/index.php
 *   (or point Apache/nginx at the project dir, API lives at /api/...)
 *
 * Auth: everything except /api/health and /api/auth/login requires
 *   Authorization: Bearer <token>   (token from POST /api/auth/login).
 * Role-gated writes (employees, shifts, calendar, corrections, device,
 * payroll) require admin/hr roles. See index.php routes.
 *
 * Endpoints (see README section "REST API" for the full table):
 *   POST   /api/auth/login
 *   POST   /api/auth/logout
 *   GET    /api/departments, /api/shifts, /api/health
 *   CRUD   /api/employees, /api/employees/{id}
 *   ...    /api/shifts/{id}, /api/employee-shifts, /api/calendar,
 *          /api/leave, /api/leave/{id}, /api/corrections,
 *          /api/attendance, /api/attendance/logs,
 *          /api/employees/{id}/attendance,
 *          /api/payroll/runs, /api/payroll/runs/{id},
 *          /api/payroll/runs/{id}/approve,
 *          /api/device/* (enrollment + sync),
 *          /api/dashboard
 */

require __DIR__ . '/../vendor/autoload.php';
require __DIR__ . '/../Database.php';

use Jmrashed\Zkteco\Lib\ZKTeco;
use App\AttendanceService;
use App\BioTimeSyncService;
use App\Auth;
use App\Device;
use App\DeviceService;
use App\Json;
use App\PayrollService;
use App\SyncService;

Json::cors();
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

try {
    $config = require __DIR__ . '/../config.php';
    $db     = Database::connect($config['database']);
} catch (Throwable $e) {
    error_log('bootstrap failed: ' . $e->getMessage());
    Json::out(['error' => 'bootstrap_failed', 'message' => 'The server could not reach its database. See the server log.'], 500);
}

$method = $_SERVER['REQUEST_METHOD'];
$path   = rtrim((string) parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH), '/');
if ($path === '') {
    $path = '/';
}

// ---------------------------------------------------------------------------
// Auth guard. Only these paths are public.
// ---------------------------------------------------------------------------
$PUBLIC_PATHS = ['/api/health', '/api/auth/login'];
$GLOBALS['_auth_user'] = null;

if (!in_array($path, $PUBLIC_PATHS, true)) {
    $user = Auth::authenticate($db);
    if (!$user) {
        Json::out(['error' => 'unauthorized'], 401);
    }
    $GLOBALS['_auth_user'] = $user;
}

function currentUser(): ?array
{
    return $GLOBALS['_auth_user'];
}

function requireRole(array $roles): void
{
    $u = currentUser();
    if (!$u || !in_array($u['role'], $roles, true)) {
        Json::out(['error' => 'forbidden', 'required_roles' => $roles], 403);
    }
}

// ---------------------------------------------------------------------------
// Response helpers.
// ---------------------------------------------------------------------------
function castEmployee(array $r): array
{
    foreach (['id', 'zk_uid', 'department_id', 'role', 'active'] as $f) {
        if (array_key_exists($f, $r)) {
            $r[$f] = (int) $r[$f];
        }
    }
    foreach (['hourly_rate', 'salary'] as $f) {
        if (array_key_exists($f, $r) && $r[$f] !== null) {
            $r[$f] = (float) $r[$f];
        }
    }
    return $r;
}

/** Pay settings are visible to admin/hr only. */
function visibleEmployee(array $r): array
{
    $r = castEmployee($r);
    if (!in_array(currentUser()['role'] ?? '', ['admin', 'hr'], true)) {
        unset($r['salary'], $r['hourly_rate']);
    }
    return $r;
}

function castDaily(array $r): array
{
    foreach (['id', 'employee_id', 'shift_id', 'is_workday', 'is_holiday',
              'late_minutes', 'early_leave_minutes', 'worked_minutes', 'overtime_minutes'] as $f) {
        if (array_key_exists($f, $r)) {
            $r[$f] = (int) $r[$f];
        }
    }
    if (array_key_exists('absent_days', $r) && $r['absent_days'] !== null) {
        $r['absent_days'] = (float) $r['absent_days'];
    }
    return $r;
}

function findEmployee(PDO $db, int $id): ?array
{
    $stmt = $db->prepare(
        'SELECT e.*, d.name AS department_name
         FROM employees e
         LEFT JOIN departments d ON d.id = e.department_id
         WHERE e.id = :id'
    );
    $stmt->execute(['id' => $id]);
    $row = $stmt->fetch();
    return $row ? castEmployee($row) : null;
}

// ---------------------------------------------------------------------------
// Device helpers.
// ---------------------------------------------------------------------------
function deviceConnect(array $config): ZKTeco
{
    return Device::connect($config);
}

/**
 * Run $fn against the terminal, then always re-enable and disconnect it.
 * $fn must return [payload, status]; calling Json::out() inside it would exit
 * before the cleanup runs.
 */
function withDevice(array $config, callable $fn): void
{
    $zk = deviceConnect($config);
    try {
        [$payload, $code] = $fn($zk);
    } finally {
        $zk->enableDevice();
        $zk->disconnect();
    }
    Json::out($payload, $code);
}

function deviceError(Throwable $e): void
{
    Json::out(['error' => 'device_error', 'message' => $e->getMessage()], 503);
}

/**
 * Resolve the config for the requested ?device_id= (falling back to config.php).
 * Refuses BioTime servers on TCP-only endpoints so BioTime IDs can never hit
 * a physical terminal by accident.
 */
function resolveTcpDeviceConfig(PDO $db, array $config): array
{
    $devCfg = $config;
    $devId = $_GET['device_id'] ?? null;
    if ($devId !== null && $devId !== '') {
        DeviceService::ensureTable($db);
        $dev = DeviceService::find($db, (int) $devId);
        if (!$dev) {
            Json::out(['error' => 'device_not_found', 'message' => 'Selected machine was not found.'], 404);
        }
        if ($dev['source_type'] === 'biotime') {
            Json::out([
                'error'   => 'biotime_read_only',
                'message' => 'This action only applies to direct ZKTeco TCP terminals, not BioTime servers.',
            ], 400);
        }
        $devCfg = DeviceService::configFor($config, $dev);
    } elseif (($config['source'] ?? 'device') === 'biotime') {
        // When no device_id is passed, refuse accidental BioTime -> default TCP
        // confusion? Leave legacy default TCP behavior intact for callers using
        // config['device'].
    }
    return $devCfg;
}

/**
 * For 'user'-role logins, restrict visibility strictly to their linked
 * employee_id (0 if none is linked, so queries match nothing).
 * Returns null for admin/hr (unrestricted).
 */
function scopedEmployeeId(): ?int
{
    $u = currentUser();
    if (!$u || in_array($u['role'], ['admin', 'hr'], true)) {
        return null;
    }
    return isset($u['employee_id']) && $u['employee_id'] !== null ? (int) $u['employee_id'] : 0;
}

// ---------------------------------------------------------------------------
// Routes.
// ---------------------------------------------------------------------------
$routes = [

    // ------------------------------------------------------------------ health
    ['GET', '#^/api/health$#', function () {
        Json::out(['status' => 'ok', 'time' => date('Y-m-d H:i:s')]);
    }],

    // ------------------------------------------------------------------ auth
    ['POST', '#^/api/auth/login$#', function () use ($db) {
        $b = Json::body();
        $res = Auth::attemptLogin($db, trim((string) ($b['username'] ?? '')), (string) ($b['password'] ?? ''));
        if (isset($res['error'])) {
            $payload = ['error' => $res['error']];
            if (isset($res['message'])) {
                $payload['message'] = $res['message'];
            }
            Json::out($payload, (int) ($res['status'] ?? 401));
        }
        Json::out(['user' => $res['user']]);
    }],

    ['GET', '#^/api/auth/me$#', function () {
        Json::out(['user' => currentUser()]);
    }],

    ['POST', '#^/api/auth/password$#', function () use ($db) {
        $u = currentUser();
        $b = Json::body();
        $current = (string) ($b['current_password'] ?? '');
        $next    = (string) ($b['new_password'] ?? '');
        if (strlen($next) < 8) {
            Json::out(['error' => 'password_too_short', 'message' => 'New password must be at least 8 characters.'], 422);
        }
        $stmt = $db->prepare('SELECT password_hash FROM admin_users WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $u['id']]);
        $hash = $stmt->fetchColumn();
        if (!$hash || !password_verify($current, (string) $hash)) {
            Json::out(['error' => 'invalid_current_password', 'message' => 'Current password is incorrect.'], 403);
        }
        $db->prepare('UPDATE admin_users SET password_hash = :h WHERE id = :id')
           ->execute(['h' => password_hash($next, PASSWORD_DEFAULT), 'id' => $u['id']]);
        Json::out(['status' => 'updated']);
    }],

    ['POST', '#^/api/auth/logout$#', function () use ($db) {
        $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        $token = preg_match('/^Bearer\s+(\S+)$/i', $header, $m) ? $m[1] : null;
        if ($token) {
            Auth::logout($db, $token);
        }
        Json::out(['status' => 'ok']);
    }],

    // ------------------------------------------------------------- users (admin-only gated auth)
    ['GET', '#^/api/users$#', function () use ($db) {
        requireRole(['admin']);
        $where = [];
        $params = [];
        if (isset($_GET['status']) && in_array($_GET['status'], ['pending', 'active', 'disabled'], true)) {
            $where[] = 'au.status = :status';
            $params['status'] = $_GET['status'];
        }
        $sql = 'SELECT au.id, au.username, au.name, au.role, au.status, au.employee_id,
                       au.last_login_at, au.created_at, e.name AS employee_name
                FROM admin_users au
                LEFT JOIN employees e ON e.id = au.employee_id';
        if ($where) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }
        $sql .= " ORDER BY FIELD(au.status, 'pending', 'active', 'disabled'), au.username ASC";
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        Json::out(['users' => array_map([Auth::class, 'presentAdmin'], $stmt->fetchAll())]);
    }],

    ['POST', '#^/api/users$#', function () use ($db) {
        requireRole(['admin']);
        $b = Json::body();
        $username = trim((string) ($b['username'] ?? ''));
        $password = (string) ($b['password'] ?? '');
        $role     = (string) ($b['role'] ?? 'user');
        $status   = (string) ($b['status'] ?? 'active');
        $name     = trim((string) ($b['name'] ?? ''));
        $empId    = isset($b['employee_id']) && $b['employee_id'] !== '' ? (int) $b['employee_id'] : null;

        if ($username === '' || !preg_match('/^[a-zA-Z0-9._-]{3,50}$/', $username)) {
            Json::out(['error' => 'invalid_username', 'message' => 'Username must be 3–50 characters.'], 422);
        }
        if (strlen($password) < 8) {
            Json::out(['error' => 'password_too_short', 'message' => 'Password must be at least 8 characters.'], 422);
        }
        if (!in_array($role, ['admin', 'hr', 'user'], true)) {
            Json::out(['error' => 'invalid_role'], 422);
        }
        if (!in_array($status, ['pending', 'active', 'disabled'], true)) {
            Json::out(['error' => 'invalid_status'], 422);
        }

        $db->prepare(
            'INSERT INTO admin_users (username, password_hash, name, role, status, employee_id)
             VALUES (:u, :h, :n, :r, :s, :e)'
        )->execute([
            'u' => $username,
            'h' => password_hash($password, PASSWORD_DEFAULT),
            'n' => $name !== '' ? mb_substr($name, 0, 100) : $username,
            'r' => $role,
            's' => $status,
            'e' => $empId,
        ]);

        $stmt = $db->prepare(
            'SELECT au.*, e.name AS employee_name
             FROM admin_users au LEFT JOIN employees e ON e.id = au.employee_id
             WHERE au.id = :id'
        );
        $stmt->execute(['id' => (int) $db->lastInsertId()]);
        Json::out(['user' => Auth::presentAdmin($stmt->fetch())], 201);
    }],

    ['PATCH', '#^/api/users/(\d+)$#', function ($m) use ($db) {
        requireRole(['admin']);
        $id = (int) $m[1];
        $me = currentUser();

        $curStmt = $db->prepare('SELECT * FROM admin_users WHERE id = :id LIMIT 1');
        $curStmt->execute(['id' => $id]);
        $existing = $curStmt->fetch();
        if (!$existing) {
            Json::out(['error' => 'not_found'], 404);
        }

        $b = Json::body();
        $set = [];
        $params = ['id' => $id];

        if (array_key_exists('name', $b)) {
            $set[] = 'name = :name';
            $params['name'] = trim((string) $b['name']) ?: null;
        }
        if (array_key_exists('role', $b)) {
            if (!in_array($b['role'], ['admin', 'hr', 'user'], true)) {
                Json::out(['error' => 'invalid_role'], 422);
            }
            if ($id === (int) $me['id'] && $b['role'] !== 'admin') {
                Json::out(['error' => 'cannot_demote_self', 'message' => 'You cannot remove your own admin role.'], 422);
            }
            $set[] = 'role = :role';
            $params['role'] = $b['role'];
        }
        if (array_key_exists('status', $b)) {
            if (!in_array($b['status'], ['pending', 'active', 'disabled'], true)) {
                Json::out(['error' => 'invalid_status'], 422);
            }
            if ($id === (int) $me['id'] && $b['status'] !== 'active') {
                Json::out(['error' => 'cannot_disable_self', 'message' => 'You cannot disable your own account.'], 422);
            }
            $set[] = 'status = :status';
            $params['status'] = $b['status'];
            if ($b['status'] !== 'active') {
                $set[] = 'token = NULL, token_expires_at = NULL';
            }
        }
        if (array_key_exists('employee_id', $b)) {
            $set[] = 'employee_id = :employee_id';
            $params['employee_id'] = ($b['employee_id'] === '' || $b['employee_id'] === null) ? null : (int) $b['employee_id'];
        }
        if (array_key_exists('password', $b) && (string) $b['password'] !== '') {
            if (strlen((string) $b['password']) < 8) {
                Json::out(['error' => 'password_too_short', 'message' => 'Password must be at least 8 characters.'], 422);
            }
            $set[] = 'password_hash = :hash';
            $params['hash'] = password_hash((string) $b['password'], PASSWORD_DEFAULT);
            // Force re-login on password reset by another admin
            if ($id !== (int) $me['id']) {
                $set[] = 'token = NULL, token_expires_at = NULL';
            }
        }

        if (!$set) {
            Json::out(['error' => 'no_fields_provided'], 422);
        }

        $db->prepare('UPDATE admin_users SET ' . implode(', ', $set) . ' WHERE id = :id')
           ->execute($params);

        $stmt = $db->prepare(
            'SELECT au.*, e.name AS employee_name
             FROM admin_users au LEFT JOIN employees e ON e.id = au.employee_id
             WHERE au.id = :id'
        );
        $stmt->execute(['id' => $id]);
        Json::out(['user' => Auth::presentAdmin($stmt->fetch())]);
    }],

    ['DELETE', '#^/api/users/(\d+)$#', function ($m) use ($db) {
        requireRole(['admin']);
        $id = (int) $m[1];
        if ($id === (int) currentUser()['id']) {
            Json::out(['error' => 'cannot_delete_self', 'message' => 'You cannot delete your own account.'], 422);
        }
        $db->prepare('DELETE FROM admin_users WHERE id = :id')->execute(['id' => $id]);
        Json::out(['status' => 'deleted']);
    }],

    // ------------------------------------------------------------- departments
    ['GET', '#^/api/departments$#', function () use ($db) {
        $rows = $db->query(
            'SELECT d.id, d.name,
                (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id) AS employee_count
             FROM departments d ORDER BY d.name'
        )->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int) $r['id'];
            $r['employee_count'] = (int) $r['employee_count'];
        }
        Json::out(['departments' => $rows]);
    }],

    // -------------------------------------------------------------- employees
    ['GET', '#^/api/employees$#', function () use ($db) {
        requireRole(['admin', 'hr', 'user']);
        $where  = [];
        $params = [];
        $q      = $_GET['q'] ?? null;
        $dept   = $_GET['department_id'] ?? null;
        $active = $_GET['active'] ?? null;

        if ($q !== null && $q !== '') {
            $where[] = '(e.name LIKE :q OR e.employee_no LIKE :q OR e.zk_userid LIKE :q)';
            $params['q'] = '%' . substr($q, 0, 50) . '%';
        }
        if ($dept !== null && $dept !== '') {
            $where[] = 'e.department_id = :dept';
            $params['dept'] = (int) $dept;
        }
        if ($active !== null && $active !== '') {
            $where[] = 'e.active = :active';
            $params['active'] = ($active === '1' || $active === 'true') ? 1 : 0;
        }

        $scoped = scopedEmployeeId();
        if ($scoped !== null) {
            $where[] = 'e.id = :scoped_emp';
            $params['scoped_emp'] = $scoped;
        }

        $sql = 'SELECT e.*, d.name AS department_name
                FROM employees e
                LEFT JOIN departments d ON d.id = e.department_id';
        if ($where) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }
        $sql .= ' ORDER BY e.name ASC';

        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        Json::out(['employees' => array_map('visibleEmployee', $stmt->fetchAll())]);
    }],

    ['POST', '#^/api/employees$#', function () use ($db) {
        requireRole(['admin', 'hr']);
        $b = Json::body();
        $name = trim((string) ($b['name'] ?? ''));
        if ($name === '') {
            Json::out(['error' => 'name_required'], 422);
        }
        $zkUid = isset($b['zk_uid']) ? (int) $b['zk_uid'] : null;
        $zkUserid = $b['zk_userid'] ?? null;

        $stmt = $db->prepare(
            'INSERT INTO employees (zk_uid, zk_userid, name, card_no, employee_no, department_id,
                                    employment_date, pay_type, hourly_rate, salary, active)
             VALUES (:zk_uid, :zk_userid, :name, :card_no, :employee_no, :department_id,
                     :employment_date, :pay_type, :hourly_rate, :salary, :active)'
        );
        try {
            $stmt->execute([
                'zk_uid'          => $zkUid,
                'zk_userid'       => $zkUserid,
                'name'            => $name,
                'card_no'         => $b['card_no'] ?? null,
                'employee_no'     => $b['employee_no'] ?? null,
                'department_id'   => $b['department_id'] ?? null,
                'employment_date' => $b['employment_date'] ?? null,
                'pay_type'        => $b['pay_type'] ?? 'salary',
                'hourly_rate'     => $b['hourly_rate'] ?? null,
                'salary'          => $b['salary'] ?? null,
                'active'          => array_key_exists('active', $b) ? (int) $b['active'] : 1,
            ]);
        } catch (PDOException $e) {
            if (strpos($e->getMessage(), 'Duplicate') !== false) {
                Json::out(['error' => 'duplicate_zk_uid_or_userid'], 409);
            }
            throw $e;
        }
        Json::out(['employee' => findEmployee($db, (int) $db->lastInsertId())], 201);
    }],

    ['GET', '#^/api/employees/(\d+)$#', function ($m) use ($db) {
        $scoped = scopedEmployeeId();
        if ($scoped !== null && $scoped !== (int) $m[1]) {
            Json::out(['error' => 'forbidden', 'message' => 'You can only view your own employee record.'], 403);
        }
        $emp = findEmployee($db, (int) $m[1]);
        if (!$emp) {
            Json::out(['error' => 'not_found'], 404);
        }
        Json::out(['employee' => visibleEmployee($emp)]);
    }],

    ['PATCH', '#^/api/employees/(\d+)$#', function ($m) use ($db) {
        requireRole(['admin', 'hr']);
        $emp = findEmployee($db, (int) $m[1]);
        if (!$emp) {
            Json::out(['error' => 'not_found'], 404);
        }

        $body = Json::body();
        $allowed = ['zk_userid', 'employee_no', 'department_id', 'employment_date',
                    'pay_type', 'hourly_rate', 'salary', 'active'];
        $set = [];
        $params = [];
        foreach ($allowed as $f) {
            if (!array_key_exists($f, $body)) {
                continue;
            }
            if ($f === 'pay_type' && !in_array($body[$f], ['hourly', 'salary'], true)) {
                Json::out(['error' => 'invalid_pay_type'], 422);
            }
            $set[]    = "$f = :$f";
            $params[$f] = $body[$f];
        }
        if (array_key_exists('name', $body) && trim((string) $body['name']) !== '') {
            $set[] = 'name = :emp_name';
            $params['emp_name'] = trim((string) $body['name']);
        }

        if (!$set) {
            Json::out(['error' => 'no_fields_provided'], 422);
        }
        $db->prepare('UPDATE employees SET ' . implode(', ', $set) . ' WHERE id = :id')
           ->execute($params + ['id' => (int) $m[1]]);

        Json::out(['employee' => findEmployee($db, (int) $m[1])]);
    }],

    // Soft delete (deactivate) - keeps FK references intact.
    ['DELETE', '#^/api/employees/(\d+)$#', function ($m) use ($db) {
        requireRole(['admin', 'hr']);
        if (!findEmployee($db, (int) $m[1])) {
            Json::out(['error' => 'not_found'], 404);
        }
        $db->prepare('UPDATE employees SET active = 0 WHERE id = :id')->execute(['id' => (int) $m[1]]);
        Json::out(['status' => 'deactivated']);
    }],

    // ---------------------------------------------------------------- shifts
    ['GET', '#^/api/shifts$#', function () use ($db) {
        $rows = $db->query(
            'SELECT s.*,
                (SELECT COUNT(*) FROM employee_shifts es WHERE es.shift_id = s.id) AS assigned_count
             FROM shifts s
             ORDER BY s.start_time'
        )->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int) $r['id'];
            $r['grace_period'] = (int) $r['grace_period'];
            $r['overtime_grace'] = (int) $r['overtime_grace'];
            $r['active'] = (int) $r['active'];
            $r['assigned_count'] = (int) $r['assigned_count'];
        }
        Json::out(['shifts' => $rows]);
    }],

    ['POST', '#^/api/shifts$#', function () use ($db) {
        requireRole(['admin', 'hr']);
        $b = Json::body();
        $name = trim((string) ($b['name'] ?? ''));
        $start = $b['start_time'] ?? null;
        $end   = $b['end_time'] ?? null;
        if ($name === '' || $start === null || $end === null) {
            Json::out(['error' => 'name_start_end_required'], 422);
        }
        $stmt = $db->prepare(
            'INSERT INTO shifts (name, start_time, end_time, break_start, break_end, grace_period, overtime_grace)
             VALUES (:name, :start, :end, :bstart, :bend, :grace, :otgrace)'
        );
        $stmt->execute([
            'name'    => $name,
            'start'   => $start,
            'end'     => $end,
            'bstart'  => $b['break_start'] ?? null,
            'bend'    => $b['break_end'] ?? null,
            'grace'   => (int) ($b['grace_period'] ?? 0),
            'otgrace' => (int) ($b['overtime_grace'] ?? 0),
        ]);
        Json::out(['id' => (int) $db->lastInsertId()], 201);
    }],

    ['PATCH', '#^/api/shifts/(\d+)$#', function ($m) use ($db) {
        requireRole(['admin', 'hr']);
        $id = (int) $m[1];
        $body = Json::body();
        $allowed = ['name', 'start_time', 'end_time', 'break_start', 'break_end', 'grace_period', 'overtime_grace', 'active'];
        $set = [];
        $params = [];
        foreach ($allowed as $f) {
            if (array_key_exists($f, $body)) {
                $set[] = "$f = :$f";
                $params[$f] = $body[$f];
            }
        }
        if (!$set) {
            Json::out(['error' => 'no_fields_provided'], 422);
        }
        $db->prepare('UPDATE shifts SET ' . implode(', ', $set) . ' WHERE id = :id')
           ->execute($params + ['id' => $id]);
        $found = $db->prepare('SELECT COUNT(*) FROM shifts WHERE id = :id');
        $found->execute(['id' => $id]);
        if ($found->fetchColumn() == 0) {
            Json::out(['error' => 'not_found'], 404);
        }
        Json::out(['status' => 'updated']);
    }],

    ['DELETE', '#^/api/shifts/(\d+)$#', function ($m) use ($db, $config) {
        requireRole(['admin', 'hr']);
        $id = (int) $m[1];
        if ($id === (int) ($config['attendance']['default_shift_id'] ?? 1)) {
            Json::out(['error' => 'default_shift', 'message' => 'This is the default shift and cannot be deleted.'], 409);
        }
        $used = $db->prepare('SELECT COUNT(*) FROM employee_shifts WHERE shift_id = :id');
        $used->execute(['id' => $id]);
        if ($used->fetchColumn() > 0) {
            Json::out(['error' => 'shift_in_use', 'message' => 'Remove this shift\'s assignments before deleting it.'], 409);
        }
        $db->prepare('DELETE FROM shifts WHERE id = :id')->execute(['id' => $id]);
        Json::out(['status' => 'deleted']);
    }],

    // ---------------------------------------------------------- employee-shifts
    ['GET', '#^/api/employee-shifts$#', function () use ($db) {
        $where  = [];
        $params = [];
        if (isset($_GET['employee_id']) && $_GET['employee_id'] !== '') {
            $where[] = 'es.employee_id = :emp';
            $params['emp'] = (int) $_GET['employee_id'];
        }
        if (isset($_GET['shift_id']) && $_GET['shift_id'] !== '') {
            $where[] = 'es.shift_id = :shift';
            $params['shift'] = (int) $_GET['shift_id'];
        }
        if (isset($_GET['date']) && $_GET['date'] !== '') {
            $where[] = 'es.start_date <= :d AND (es.end_date IS NULL OR es.end_date >= :d)';
            $params['d'] = $_GET['date'];
        }
        $sql = 'SELECT es.*, e.name AS employee_name, s.name AS shift_name, s.start_time, s.end_time
                FROM employee_shifts es
                JOIN employees e ON e.id = es.employee_id
                JOIN shifts s ON s.id = es.shift_id';
        if ($where) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }
        $sql .= ' ORDER BY es.start_date DESC';
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int) $r['id'];
            $r['employee_id'] = (int) $r['employee_id'];
            $r['shift_id'] = (int) $r['shift_id'];
        }
        Json::out(['employee_shifts' => $rows]);
    }],

    ['POST', '#^/api/employee-shifts$#', function () use ($db) {
        requireRole(['admin', 'hr']);
        $b = Json::body();
        $emp  = (int) ($b['employee_id'] ?? 0);
        $shft = (int) ($b['shift_id'] ?? 0);
        $startDate = $b['start_date'] ?? date('Y-m-d');
        if ($emp <= 0 || $shft <= 0) {
            Json::out(['error' => 'employee_id_and_shift_id_required'], 422);
        }
        if (!findEmployee($db, $emp)) {
            Json::out(['error' => 'employee_not_found'], 422);
        }
        $db->prepare(
            'INSERT INTO employee_shifts (employee_id, shift_id, start_date, end_date)
             VALUES (:emp, :shift, :start, :end)'
        )->execute([
            'emp'   => $emp,
            'shift' => $shft,
            'start' => $startDate,
            'end'   => $b['end_date'] ?? null,
        ]);
        Json::out(['id' => (int) $db->lastInsertId()], 201);
    }],

    ['PATCH', '#^/api/employee-shifts/(\d+)$#', function ($m) use ($db) {
        requireRole(['admin', 'hr']);
        $id = (int) $m[1];
        $body = Json::body();
        $set = [];
        $params = [];
        foreach (['shift_id', 'start_date', 'end_date'] as $f) {
            if (array_key_exists($f, $body)) {
                $set[] = "$f = :$f";
                $params[$f] = $body[$f];
            }
        }
        if (!$set) {
            Json::out(['error' => 'no_fields_provided'], 422);
        }
        $db->prepare('UPDATE employee_shifts SET ' . implode(', ', $set) . ' WHERE id = :id')
           ->execute($params + ['id' => $id]);
        Json::out(['status' => 'updated']);
    }],

    ['DELETE', '#^/api/employee-shifts/(\d+)$#', function ($m) use ($db) {
        requireRole(['admin', 'hr']);
        $db->prepare('DELETE FROM employee_shifts WHERE id = :id')->execute(['id' => (int) $m[1]]);
        Json::out(['status' => 'deleted']);
    }],

    // --------------------------------------------------------------- calendar
    ['GET', '#^/api/calendar$#', function () use ($db) {
        $from = $_GET['from'] ?? date('Y-m-d', strtotime('-30 days'));
        $to   = $_GET['to'] ?? date('Y-m-d', strtotime('+30 days'));
        $stmt = $db->prepare(
            'SELECT * FROM calendar_days WHERE day BETWEEN :from AND :to ORDER BY day'
        );
        $stmt->execute(['from' => $from, 'to' => $to]);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['is_workday'] = (int) $r['is_workday'];
            $r['is_holiday'] = (int) $r['is_holiday'];
        }
        Json::out(['days' => $rows]);
    }],

    ['POST', '#^/api/calendar$#', function () use ($db) {
        requireRole(['admin', 'hr']);
        $b = Json::body();
        $day = $b['day'] ?? null;
        if (!$day) {
            Json::out(['error' => 'day_required'], 422);
        }
        $db->prepare(
            'INSERT INTO calendar_days (day, is_workday, is_holiday, name)
             VALUES (:day, :work, :hol, :name)
             ON DUPLICATE KEY UPDATE is_workday = VALUES(is_workday),
                                     is_holiday = VALUES(is_holiday),
                                     name = VALUES(name)'
        )->execute([
            'day'  => $day,
            'work' => (int) ($b['is_workday'] ?? 1),
            'hol'  => (int) ($b['is_holiday'] ?? 0),
            'name' => $b['name'] ?? null,
        ]);
        Json::out(['status' => 'saved']);
    }],

    ['PATCH', '#^/api/calendar/(\d{4}-\d{2}-\d{2})$#', function ($m) use ($db) {
        requireRole(['admin', 'hr']);
        $b = Json::body();
        $set = [];
        $params = ['day' => $m[1]];
        foreach (['is_workday', 'is_holiday', 'name'] as $f) {
            if (array_key_exists($f, $b)) {
                $set[] = "$f = :$f";
                $params[$f] = $b[$f];
            }
        }
        if (!$set) {
            Json::out(['error' => 'no_fields_provided'], 422);
        }
        $db->prepare('UPDATE calendar_days SET ' . implode(', ', $set) . ' WHERE day = :day')
           ->execute($params);
        Json::out(['status' => 'updated']);
    }],

    ['DELETE', '#^/api/calendar/(\d{4}-\d{2}-\d{2})$#', function ($m) use ($db) {
        requireRole(['admin', 'hr']);
        $db->prepare('DELETE FROM calendar_days WHERE day = :day')->execute(['day' => $m[1]]);
        Json::out(['status' => 'deleted']);
    }],

    // ------------------------------------------------------------ attendance
    ['GET', '#^/api/attendance$#', function () use ($db) {
        $from = $_GET['from'] ?? date('Y-m-d', strtotime('-30 days'));
        $to   = $_GET['to'] ?? date('Y-m-d');

        $where  = ['da.work_date BETWEEN :from AND :to'];
        $params = ['from' => $from, 'to' => $to];

        if (isset($_GET['employee_id']) && $_GET['employee_id'] !== '') {
            $where[] = 'da.employee_id = :emp';
            $params['emp'] = (int) $_GET['employee_id'];
        }
        if (isset($_GET['status']) && $_GET['status'] !== '') {
            $where[] = 'da.status = :status';
            $params['status'] = $_GET['status'];
        }
        if (isset($_GET['department_id']) && $_GET['department_id'] !== '') {
            $where[] = 'e.department_id = :dept';
            $params['dept'] = (int) $_GET['department_id'];
        }

        $scoped = scopedEmployeeId();
        if ($scoped !== null) {
            $where[] = 'da.employee_id = :scoped_emp';
            $params['scoped_emp'] = $scoped;
        }

        $join = 'FROM daily_attendance da
                 JOIN employees e ON e.id = da.employee_id
                 LEFT JOIN departments d ON d.id = e.department_id
                 WHERE ' . implode(' AND ', $where);

        $countStmt = $db->prepare('SELECT COUNT(*) ' . $join);
        $countStmt->execute($params);
        $total = (int) $countStmt->fetchColumn();

        $limit  = max(1, min(1000, (int) ($_GET['limit'] ?? 100)));
        $offset = max(0, (int) ($_GET['offset'] ?? 0));

        $stmt = $db->prepare(
            'SELECT da.*, e.name, e.employee_no, d.name AS department_name ' . $join .
            ' ORDER BY da.work_date DESC, e.name ASC LIMIT ' . $limit . ' OFFSET ' . $offset
        );
        $stmt->execute($params);

        Json::out([
            'total'   => $total,
            'limit'   => $limit,
            'offset'  => $offset,
            'records' => array_map('castDaily', $stmt->fetchAll()),
        ]);
    }],

    ['GET', '#^/api/attendance/logs$#', function () use ($db) {
        $from = $_GET['from'] ?? date('Y-m-d', strtotime('-7 days'));
        $to   = $_GET['to'] ?? date('Y-m-d');

        $where  = ['l.punch_time >= :from AND l.punch_time <= :to_end'];
        $params = ['from' => $from . ' 00:00:00', 'to_end' => $to . ' 23:59:59'];

        if (isset($_GET['employee_id']) && $_GET['employee_id'] !== '') {
            $where[] = 'l.employee_id = :emp';
            $params['emp'] = (int) $_GET['employee_id'];
        }
        $scoped = scopedEmployeeId();
        if ($scoped !== null) {
            $where[] = 'l.employee_id = :scoped_emp';
            $params['scoped_emp'] = $scoped;
        }

        $limit  = max(1, min(2000, (int) ($_GET['limit'] ?? 200)));
        $offset = max(0, (int) ($_GET['offset'] ?? 0));

        $stmt = $db->prepare(
            'SELECT l.*, e.name AS employee_name
             FROM attendance_logs l
             LEFT JOIN employees e ON e.id = l.employee_id
             WHERE ' . implode(' AND ', $where) .
            ' ORDER BY l.punch_time DESC LIMIT ' . $limit . ' OFFSET ' . $offset
        );
        $stmt->execute($params);

        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int) $r['id'];
            $r['zk_uid'] = (int) $r['zk_uid'];
            $r['employee_id'] = $r['employee_id'] === null ? null : (int) $r['employee_id'];
            $r['status'] = $r['status'] === null ? null : (int) $r['status'];
            $r['verify_mode'] = $r['verify_mode'] === null ? null : (int) $r['verify_mode'];
        }
        Json::out(['records' => $rows]);
    }],

    ['GET', '#^/api/employees/(\d+)/attendance$#', function ($m) use ($db) {
        $scoped = scopedEmployeeId();
        if ($scoped !== null && $scoped !== (int) $m[1]) {
            Json::out(['error' => 'forbidden', 'message' => 'You can only view your own attendance history.'], 403);
        }
        $from = $_GET['from'] ?? date('Y-m-d', strtotime('-30 days'));
        $to   = $_GET['to'] ?? date('Y-m-d');

        $stmt = $db->prepare(
            'SELECT da.*, e.name, e.employee_no, d.name AS department_name
             FROM daily_attendance da
             JOIN employees e ON e.id = da.employee_id
             LEFT JOIN departments d ON d.id = e.department_id
             WHERE da.employee_id = :emp AND da.work_date BETWEEN :from AND :to
             ORDER BY da.work_date ASC'
        );
        $stmt->execute(['emp' => (int) $m[1], 'from' => $from, 'to' => $to]);

        Json::out([
            'employee_id' => (int) $m[1],
            'records'     => array_map('castDaily', $stmt->fetchAll()),
        ]);
    }],

    // ------------------------------------------------------------ corrections
    ['GET', '#^/api/corrections$#', function () use ($db) {
        $where  = [];
        $params = [];
        if (isset($_GET['employee_id']) && $_GET['employee_id'] !== '') {
            $where[] = 'ac.employee_id = :emp';
            $params['emp'] = (int) $_GET['employee_id'];
        }
        if (isset($_GET['from']) && $_GET['from'] !== '') {
            $where[] = 'ac.work_date >= :from';
            $params['from'] = $_GET['from'];
        }
        if (isset($_GET['to']) && $_GET['to'] !== '') {
            $where[] = 'ac.work_date <= :to';
            $params['to'] = $_GET['to'];
        }
        $sql = 'SELECT ac.*, e.name AS employee_name
                FROM attendance_corrections ac
                JOIN employees e ON e.id = ac.employee_id';
        if ($where) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }
        $sql .= ' ORDER BY ac.work_date DESC';
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int) $r['id'];
            $r['employee_id'] = (int) $r['employee_id'];
            $r['created_by'] = $r['created_by'] === null ? null : (int) $r['created_by'];
        }
        Json::out(['corrections' => $rows]);
    }],

    ['POST', '#^/api/corrections$#', function () use ($db, $config) {
        requireRole(['admin', 'hr']);
        $b = Json::body();
        $emp = (int) ($b['employee_id'] ?? 0);
        $workDate = $b['work_date'] ?? null;
        if ($emp <= 0 || !$workDate) {
            Json::out(['error' => 'employee_id_and_work_date_required'], 422);
        }
        if (isset($b['check_in']) && strtotime($b['check_in']) === false) {
            Json::out(['error' => 'invalid_check_in'], 422);
        }
        if (isset($b['check_out']) && strtotime($b['check_out']) === false) {
            Json::out(['error' => 'invalid_check_out'], 422);
        }
        if (!findEmployee($db, $emp)) {
            Json::out(['error' => 'employee_not_found'], 422);
        }
        $db->prepare(
            'INSERT INTO attendance_corrections (employee_id, work_date, check_in, check_out, note, created_by)
             VALUES (:emp, :date, :ci, :co, :note, :by)
             ON DUPLICATE KEY UPDATE check_in = VALUES(check_in), check_out = VALUES(check_out),
                                     note = COALESCE(VALUES(note), note)'
        )->execute([
            'emp'  => $emp,
            'date' => $workDate,
            'ci'   => $b['check_in'] ?? null,
            'co'   => $b['check_out'] ?? null,
            'note' => $b['note'] ?? null,
            'by'   => currentUser()['id'] ?? null,
        ]);
        AttendanceService::processRange($db, $config, $workDate, $workDate);
        Json::out(['status' => 'saved'], 201);
    }],

    ['PATCH', '#^/api/corrections/(\d+)$#', function ($m) use ($db, $config) {
        requireRole(['admin', 'hr']);
        $id = (int) $m[1];
        $stmt = $db->prepare('SELECT * FROM attendance_corrections WHERE id = :id');
        $stmt->execute(['id' => $id]);
        $corr = $stmt->fetch();
        if (!$corr) {
            Json::out(['error' => 'not_found'], 404);
        }
        $b = Json::body();
        $set = [];
        $params = [];
        foreach (['check_in', 'check_out', 'note'] as $f) {
            if (array_key_exists($f, $b)) {
                if (($f === 'check_in' || $f === 'check_out') && $b[$f] !== null && strtotime((string) $b[$f]) === false) {
                    Json::out(['error' => "invalid_$f"], 422);
                }
                $set[] = "$f = :$f";
                $params[$f] = $b[$f];
            }
        }
        if (!$set) {
            Json::out(['error' => 'no_fields_provided'], 422);
        }
        $db->prepare('UPDATE attendance_corrections SET ' . implode(', ', $set) . ' WHERE id = :id')
           ->execute($params + ['id' => $id]);
        AttendanceService::processRange($db, $config, $corr['work_date'], $corr['work_date']);
        Json::out(['status' => 'updated']);
    }],

    ['DELETE', '#^/api/corrections/(\d+)$#', function ($m) use ($db, $config) {
        requireRole(['admin', 'hr']);
        $stmt = $db->prepare('SELECT work_date FROM attendance_corrections WHERE id = :id');
        $stmt->execute(['id' => (int) $m[1]]);
        $workDate = $stmt->fetchColumn();
        if ($workDate === false) {
            Json::out(['error' => 'not_found'], 404);
        }
        $db->prepare('DELETE FROM attendance_corrections WHERE id = :id')->execute(['id' => (int) $m[1]]);
        AttendanceService::processRange($db, $config, $workDate, $workDate);
        Json::out(['status' => 'deleted']);
    }],

    // ------------------------------------------------------------------ leave
    ['GET', '#^/api/leave$#', function () use ($db) {
        $where  = [];
        $params = [];
        if (isset($_GET['status']) && $_GET['status'] !== '') {
            $where[] = 'lr.status = :status';
            $params['status'] = $_GET['status'];
        }
        if (isset($_GET['employee_id']) && $_GET['employee_id'] !== '') {
            $where[] = 'lr.employee_id = :emp';
            $params['emp'] = (int) $_GET['employee_id'];
        }
        $sql = 'SELECT lr.*, e.name AS employee_name
                FROM leave_requests lr
                JOIN employees e ON e.id = lr.employee_id';
        if ($where) {
            $sql .= ' WHERE ' . implode(' AND ', $where);
        }
        $sql .= ' ORDER BY lr.date_from DESC';
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int) $r['id'];
            $r['employee_id'] = (int) $r['employee_id'];
            if ($r['hours'] !== null) {
                $r['hours'] = (float) $r['hours'];
            }
        }
        Json::out(['leave_requests' => $rows]);
    }],

    ['POST', '#^/api/leave$#', function () use ($db, $config) {
        $b = Json::body();
        $empId = (int) ($b['employee_id'] ?? 0);
        $from  = $b['date_from'] ?? null;
        $to    = $b['date_to'] ?? null;

        if ($empId <= 0 || !$from || !$to || strtotime($from) > strtotime($to)) {
            Json::out(['error' => 'invalid_leave_range'], 422);
        }
        if (!findEmployee($db, $empId)) {
            Json::out(['error' => 'employee_not_found'], 422);
        }

        $status = 'pending';
        if (in_array(currentUser()['role'], ['admin', 'hr'], true)
            && in_array($b['status'] ?? '', ['approved', 'rejected'], true)) {
            $status = $b['status'];
        }

        $db->prepare(
            'INSERT INTO leave_requests (employee_id, date_from, date_to, type, hours, status)
             VALUES (:emp, :from, :to, :type, :hours, :status)'
        )->execute([
            'emp'    => $empId,
            'from'   => $from,
            'to'     => $to,
            'type'   => $b['type'] ?? 'annual',
            'hours'  => $b['hours'] ?? null,
            // Only admin/hr may create an already-decided request.
            'status' => $status,
        ]);
        $id = (int) $db->lastInsertId();
        if ($status === 'approved') {
            AttendanceService::processRange($db, $config, $from, $to);
        }
        Json::out(['id' => $id], 201);
    }],

    ['PATCH', '#^/api/leave/(\d+)$#', function ($m) use ($db, $config) {
        requireRole(['admin', 'hr']);
        $id = (int) $m[1];
        $b = Json::body();
        $dates = $db->prepare('SELECT date_from, date_to FROM leave_requests WHERE id = :id');
        $dates->execute(['id' => $id]);
        $d = $dates->fetch();
        if (!$d) {
            Json::out(['error' => 'not_found'], 404);
        }
        if (isset($b['status']) && !in_array($b['status'], ['pending', 'approved', 'rejected'], true)) {
            Json::out(['error' => 'invalid_status'], 422);
        }
        $set = [];
        $params = [];
        foreach (['status', 'date_from', 'date_to', 'type', 'hours'] as $f) {
            if (array_key_exists($f, $b)) {
                $set[] = "$f = :$f";
                $params[$f] = $b[$f];
            }
        }
        if (!$set) {
            Json::out(['error' => 'no_fields_provided'], 422);
        }
        $db->prepare('UPDATE leave_requests SET ' . implode(', ', $set) . ' WHERE id = :id')
           ->execute($params + ['id' => $id]);

        // Recompute affected days so leave/absence reflects the new state.
        $ranges = [];
        if (isset($b['date_from']) || isset($b['date_to'])) {
            $nf = $b['date_from'] ?? $d['date_from'];
            $nt = $b['date_to'] ?? $d['date_to'];
            if ($nf !== $d['date_from'] || $nt !== $d['date_to']) {
                $ranges[] = [$nf, $nt];
            }
        }
        $ranges[] = [$d['date_from'], $d['date_to']];
        foreach ($ranges as [$rf, $rt]) {
            AttendanceService::processRange($db, $config, $rf, $rt);
        }

        Json::out(['status' => 'updated']);
    }],

    ['DELETE', '#^/api/leave/(\d+)$#', function ($m) use ($db, $config) {
        requireRole(['admin', 'hr']);
        $stmt = $db->prepare('SELECT date_from, date_to, status FROM leave_requests WHERE id = :id');
        $stmt->execute(['id' => (int) $m[1]]);
        $leave = $stmt->fetch();
        if (!$leave) {
            Json::out(['error' => 'not_found'], 404);
        }
        $db->prepare('DELETE FROM leave_requests WHERE id = :id')->execute(['id' => (int) $m[1]]);
        if ($leave['status'] === 'approved') {
            AttendanceService::processRange($db, $config, $leave['date_from'], $leave['date_to']);
        }
        Json::out(['status' => 'deleted']);
    }],

    // ---------------------------------------------------------------- payroll
    ['GET', '#^/api/payroll/runs$#', function () use ($db) {
        requireRole(['admin', 'hr']);
        $rows = $db->query(
            'SELECT pr.*,
                (SELECT COUNT(*) FROM payroll_lines pl WHERE pl.run_id = pr.id) AS line_count,
                (SELECT COALESCE(SUM(pl.net_pay), 0) FROM payroll_lines pl WHERE pl.run_id = pr.id) AS total_net
             FROM payroll_runs pr
             ORDER BY pr.period_end DESC, pr.id DESC'
        )->fetchAll();
        foreach ($rows as &$r) {
            $r['id'] = (int) $r['id'];
            $r['line_count'] = (int) $r['line_count'];
            $r['total_net'] = (float) $r['total_net'];
        }
        Json::out(['runs' => $rows]);
    }],

    ['GET', '#^/api/payroll/runs/(\d+)$#', function ($m) use ($db) {
        requireRole(['admin', 'hr']);
        $stmt = $db->prepare('SELECT * FROM payroll_runs WHERE id = :id');
        $stmt->execute(['id' => (int) $m[1]]);
        $run = $stmt->fetch();
        if (!$run) {
            Json::out(['error' => 'not_found'], 404);
        }
        $run['id'] = (int) $run['id'];

        $lines = $db->prepare(
            'SELECT pl.*, e.name AS employee_name, e.employee_no, d.name AS department_name
             FROM payroll_lines pl
             JOIN employees e ON e.id = pl.employee_id
             LEFT JOIN departments d ON d.id = e.department_id
             WHERE pl.run_id = :id
             ORDER BY e.name'
        );
        $lines->execute(['id' => (int) $m[1]]);
        $ls = $lines->fetchAll();
        foreach ($ls as &$l) {
            foreach (['id', 'run_id', 'employee_id', 'late_minutes_total'] as $f) {
                $l[$f] = (int) $l[$f];
            }
            foreach (['regular_hours', 'overtime_hours', 'absent_days_total', 'leave_days',
                      'gross_pay', 'deductions', 'net_pay'] as $f) {
                $l[$f] = (float) $l[$f];
            }
        }

        Json::out(['run' => $run, 'lines' => $ls]);
    }],

    ['POST', '#^/api/payroll/runs$#', function () use ($db, $config) {
        requireRole(['admin', 'hr']);
        $b = Json::body();
        $start = $b['start'] ?? null;
        $end   = $b['end'] ?? null;
        $desc  = $b['description'] ?? 'Payroll';

        if (!$start || !$end) {
            Json::out(['error' => 'start_and_end_required'], 422);
        }

        try {
            @set_time_limit(0);
            $result = PayrollService::run($db, $config['payroll'] ?? [], $start, $end, $desc, $config);
        } catch (Throwable $e) {
            Json::out(['error' => 'payroll_failed', 'message' => $e->getMessage()], 400);
        }

        if (($result['run_id'] ?? null) === null) {
            Json::out(['message' => 'no_worked_days_in_period', 'run' => $result], 200);
        }
        Json::out(['message' => 'created', 'run' => $result], 201);
    }],

    ['POST', '#^/api/payroll/runs/(\d+)/approve$#', function ($m) use ($db) {
        requireRole(['admin']);
        $stmt = $db->prepare('SELECT id FROM payroll_runs WHERE id = :id');
        $stmt->execute(['id' => (int) $m[1]]);
        if (!$stmt->fetch()) {
            Json::out(['error' => 'not_found'], 404);
        }
        $db->prepare("UPDATE payroll_runs SET status = 'approved' WHERE id = :id")
           ->execute(['id' => (int) $m[1]]);
        Json::out(['status' => 'approved']);
    }],

    // -------------------------------------------------------------- dashboard
    ['GET', '#^/api/dashboard$#', function () use ($db) {
        $date = $_GET['date'] ?? date('Y-m-d');
        $todayStart = date('Y-m-d', strtotime($date));
        $trendFrom  = date('Y-m-d', strtotime($todayStart . ' -6 days'));

        $totalActive = (int) $db->query('SELECT COUNT(*) FROM employees WHERE active = 1')->fetchColumn();

        $countsStmt = $db->prepare(
            'SELECT da.status, COUNT(*) AS c
             FROM daily_attendance da
             JOIN employees e ON e.id = da.employee_id
             WHERE da.work_date = :date AND e.active = 1
             GROUP BY da.status'
        );
        $countsStmt->execute(['date' => $todayStart]);
        $counts = [];
        foreach ($countsStmt->fetchAll() as $r) {
            $counts[$r['status']] = (int) $r['c'];
        }

        $trendStmt = $db->prepare(
            'SELECT da.work_date, da.status, COUNT(*) AS c
             FROM daily_attendance da
             JOIN employees e ON e.id = da.employee_id
             WHERE e.active = 1 AND da.work_date BETWEEN :from AND :to
             GROUP BY da.work_date, da.status
             ORDER BY da.work_date'
        );
        $trendStmt->execute(['from' => $trendFrom, 'to' => $todayStart]);
        $trend = [];
        foreach ($trendStmt->fetchAll() as $r) {
            $trend[$r['work_date']][$r['status']] = (int) $r['c'];
        }

        Json::out([
            'date'         => $todayStart,
            'total_active' => $totalActive,
            'today'        => $counts,
            'trend_7d'     => $trend,
        ]);
    }],

    // ------------------------------------------------------------------ devices (multi-machine)
    ['GET', '#^/api/devices$#', function () use ($db) {
        requireRole(['admin', 'hr']);
        DeviceService::ensureTable($db);
        $rows = $db->query('SELECT * FROM devices ORDER BY active DESC, name ASC')->fetchAll();
        Json::out(['devices' => array_map([DeviceService::class, 'present'], $rows)]);
    }],

    ['POST', '#^/api/devices$#', function () use ($db, $config) {
        requireRole(['admin', 'hr']);
        DeviceService::ensureTable($db);
        $b = Json::body();
        $name = trim((string) ($b['name'] ?? ''));
        $host = trim((string) ($b['host'] ?? ''));
        $type = (string) ($b['source_type'] ?? 'device');
        if ($name === '' || $host === '') {
            Json::out(['error' => 'name_and_host_required'], 422);
        }
        if (!in_array($type, ['device', 'biotime'], true)) {
            Json::out(['error' => 'invalid_source_type'], 422);
        }
        $port = isset($b['port']) && $b['port'] !== ''
            ? (int) $b['port']
            : ($type === 'biotime' ? 81 : 4370);
        $timeout = max(5, min(60, (int) ($b['timeout'] ?? 30)));
        $stmt = $db->prepare(
            'INSERT INTO devices (name, source_type, host, port, timeout, username, password, location, active)
             VALUES (:name, :type, :host, :port, :timeout, :username, :password, :location, :active)'
        );
        $stmt->execute([
            'name'     => $name,
            'type'     => $type,
            'host'     => $host,
            'port'     => $port,
            'timeout'  => $timeout,
            'username' => ($b['username'] ?? '') !== '' ? (string) $b['username'] : null,
            'password' => ($b['password'] ?? '') !== '' ? DeviceService::encryptSecret($config, (string) $b['password']) : null,
            'location' => trim((string) ($b['location'] ?? '')) ?: null,
            'active'   => array_key_exists('active', $b) ? (int) $b['active'] : 1,
        ]);
        $row = DeviceService::find($db, (int) $db->lastInsertId());
        Json::out(['device' => DeviceService::present($row)], 201);
    }],

    ['PATCH', '#^/api/devices/(\d+)$#', function ($m) use ($db, $config) {
        requireRole(['admin', 'hr']);
        DeviceService::ensureTable($db);
        $id = (int) $m[1];
        $existing = DeviceService::find($db, $id);
        if (!$existing) {
            Json::out(['error' => 'not_found'], 404);
        }
        $b = Json::body();
        $set = [];
        $params = ['id' => $id];
        foreach (['name', 'source_type', 'host', 'port', 'timeout', 'username', 'location', 'active'] as $f) {
            if (!array_key_exists($f, $b)) {
                continue;
            }
            if ($f === 'source_type' && !in_array($b[$f], ['device', 'biotime'], true)) {
                Json::out(['error' => 'invalid_source_type'], 422);
            }
            $set[] = "$f = :$f";
            $params[$f] = ($b[$f] === '' && in_array($f, ['username', 'location'], true)) ? null : $b[$f];
        }
        if (array_key_exists('password', $b) && $b['password'] !== '' && $b['password'] !== null) {
            $set[] = 'password = :password';
            $params['password'] = DeviceService::encryptSecret($config, (string) $b['password']);
        }
        if (!$set) {
            Json::out(['error' => 'no_fields_provided'], 422);
        }
        $db->prepare('UPDATE devices SET ' . implode(', ', $set) . ' WHERE id = :id')->execute($params);
        Json::out(['device' => DeviceService::present(DeviceService::find($db, $id))]);
    }],

    ['DELETE', '#^/api/devices/(\d+)$#', function ($m) use ($db) {
        requireRole(['admin', 'hr']);
        DeviceService::ensureTable($db);
        $db->prepare('DELETE FROM devices WHERE id = :id')->execute(['id' => (int) $m[1]]);
        Json::out(['status' => 'deleted']);
    }],

    ['POST', '#^/api/devices/(\d+)/test$#', function ($m) use ($db, $config) {
        requireRole(['admin', 'hr']);
        DeviceService::ensureTable($db);
        $dev = DeviceService::find($db, (int) $m[1]);
        if (!$dev) {
            Json::out(['error' => 'not_found'], 404);
        }
        try {
            $result = DeviceService::testConnection($config, $dev);
            Json::out($result, $result['reachable'] ? 200 : 503);
        } catch (Throwable $e) {
            Json::out(['reachable' => false, 'source' => $dev['source_type'], 'message' => $e->getMessage()], 503);
        }
    }],

    ['POST', '#^/api/devices/(\d+)/sync$#', function ($m) use ($db, $config) {
        requireRole(['admin', 'hr']);
        DeviceService::ensureTable($db);
        $dev = DeviceService::find($db, (int) $m[1]);
        if (!$dev) {
            Json::out(['error' => 'not_found'], 404);
        }
        $cfg = DeviceService::configFor($config, $dev);
        $source = $cfg['source'];
        try {
            @set_time_limit(0);
            $result = $source === 'biotime'
                ? BioTimeSyncService::sync($db, $cfg)
                : SyncService::sync($db, $cfg);
            DeviceService::markSynced($db, (int) $dev['id']);
            Json::out([
                'device_id' => (int) $dev['id'],
                'device'    => DeviceService::present(DeviceService::find($db, (int) $dev['id'])),
                'source'    => $source,
                'sync'      => $result,
            ]);
        } catch (Throwable $e) {
            deviceError($e);
        }
    }],

    // ------------------------------------------------------------------ device
    ['GET', '#^/api/device/users$#', function () use ($config, $db) {
        requireRole(['admin', 'hr']);
        $devCfg = $config;
        if (!empty($_GET['device_id'])) {
            DeviceService::ensureTable($db);
            $dev = DeviceService::find($db, (int) $_GET['device_id']);
            if ($dev) {
                $devCfg = DeviceService::configFor($config, $dev);
            }
        }
        $source = $devCfg['source'] ?? 'device';
        try {
            if ($source === 'biotime') {
                $client = new \App\BioTimeClient($devCfg['biotime'] ?? []);
                $list = [];
                foreach ($client->paginate('/personnel/api/employees/', [], 500) as $u) {
                    $first = trim((string) ($u['first_name'] ?? ''));
                    $last  = trim((string) ($u['last_name'] ?? ''));
                    $full  = trim($first . ' ' . $last);
                    $list[] = [
                        'uid'    => (int) ($u['id'] ?? 0),
                        'userid' => isset($u['emp_code']) ? (string) $u['emp_code'] : null,
                        'name'   => $full !== '' ? $full : (string) ($u['emp_code'] ?? ''),
                        'role'   => 0,
                        'cardno' => isset($u['card_no']) && $u['card_no'] !== '' ? trim((string) $u['card_no']) : null,
                    ];
                }
                Json::out(['source' => 'biotime', 'users' => $list]);
            }
            withDevice($devCfg, function (ZKTeco $zk) {
                $users = $zk->getUser();
                $list = [];
                foreach ($users as $u) {
                    $list[] = [
                        'uid'    => (int) ($u['uid'] ?? $u['id'] ?? 0),
                        'userid' => $u['userid'] ?? null,
                        'name'   => $u['name'] ?? null,
                        'role'   => (int) ($u['role'] ?? 0),
                        'cardno' => isset($u['cardno']) ? trim((string) $u['cardno']) : null,
                    ];
                }
                return [['source' => 'device', 'users' => $list], 200];
            });
        } catch (Throwable $e) {
            deviceError($e);
        }
    }],

    ['GET', '#^/api/device/users/(\d+)/fingerprints$#', function ($m) use ($config, $db) {
        requireRole(['admin', 'hr']);
        $devCfg = resolveTcpDeviceConfig($db, $config);
        try {
            withDevice($devCfg, function (ZKTeco $zk) use ($m) {
                $fingerprints = $zk->getFingerprint((int) $m[1]);
                $out = [];
                foreach ($fingerprints as $finger => $tpl) {
                    $out[(int) $finger] = base64_encode($tpl);
                }
                return [['uid' => (int) $m[1], 'fingerprints' => $out], 200];
            });
        } catch (Throwable $e) {
            deviceError($e);
        }
    }],

    ['POST', '#^/api/device/users/(\d+)/fingerprints$#', function ($m) use ($config, $db) {
        requireRole(['admin', 'hr']);
        $devCfg = resolveTcpDeviceConfig($db, $config);
        $b = Json::body();
        $finger = (int) ($b['finger'] ?? -1);
        $tpl = base64_decode((string) ($b['template_base64'] ?? ''));
        if ($finger < 0 || $finger > 9 || $tpl === false || $tpl === '') {
            Json::out(['error' => 'valid_finger_and_template_base64_required'], 422);
        }
        try {
            withDevice($devCfg, function (ZKTeco $zk) use ($m, $finger, $tpl) {
                $ok = $zk->enrollFingerprint((int) $m[1], $finger, $tpl);
                return [['uid' => (int) $m[1], 'finger' => $finger, 'enrolled' => (bool) $ok], 200];
            });
        } catch (Throwable $e) {
            deviceError($e);
        }
    }],

    ['DELETE', '#^/api/device/users/(\d+)/fingerprints$#', function ($m) use ($config, $db) {
        requireRole(['admin', 'hr']);
        $devCfg = resolveTcpDeviceConfig($db, $config);
        $b = Json::body();
        $fingers = array_map('intval', (array) ($b['fingers'] ?? []));
        if (!$fingers) {
            Json::out(['error' => 'fingers_required'], 422);
        }
        try {
            withDevice($devCfg, function (ZKTeco $zk) use ($m, $fingers) {
                $removed = $zk->removeFingerprint((int) $m[1], $fingers);
                return [['uid' => (int) $m[1], 'removed' => $removed], 200];
            });
        } catch (Throwable $e) {
            deviceError($e);
        }
    }],

    ['GET', '#^/api/device/users/(\d+)/faces$#', function ($m) use ($config, $db) {
        requireRole(['admin', 'hr']);
        $devCfg = resolveTcpDeviceConfig($db, $config);
        try {
            withDevice($devCfg, function (ZKTeco $zk) use ($m) {
                $faces = $zk->getFaceData((int) $m[1]);
                $out = [];
                foreach ($faces as $faceId => $info) {
                    $out[(int) $faceId] = [
                        'template' => base64_encode($info['template'] ?? ''),
                        'size'    => (int) ($info['size'] ?? 0),
                        'quality' => (int) ($info['quality'] ?? 0),
                    ];
                }
                return [['uid' => (int) $m[1], 'faces' => $out], 200];
            });
        } catch (Throwable $e) {
            deviceError($e);
        }
    }],

    ['POST', '#^/api/device/users/(\d+)/faces$#', function ($m) use ($config, $db) {
        requireRole(['admin', 'hr']);
        $devCfg = resolveTcpDeviceConfig($db, $config);
        $b = Json::body();
        $tpl = base64_decode((string) ($b['template_base64'] ?? ''));
        if ($tpl === false || $tpl === '') {
            Json::out(['error' => 'template_base64_required'], 422);
        }
        try {
            withDevice($devCfg, function (ZKTeco $zk) use ($m, $tpl) {
                $ok = $zk->enrollFaceTemplate((int) $m[1], $tpl);
                return [['uid' => (int) $m[1], 'enrolled' => (bool) $ok], 200];
            });
        } catch (Throwable $e) {
            deviceError($e);
        }
    }],

    ['GET', '#^/api/device/users/(\d+)$#', function ($m) use ($config, $db) {
        requireRole(['admin', 'hr']);
        $devCfg = resolveTcpDeviceConfig($db, $config);
        try {
            withDevice($devCfg, function (ZKTeco $zk) use ($m, $db) {
                $users = $zk->getUser();
                $detail = null;
                foreach ($users as $u) {
                    if ((int) ($u['uid'] ?? -1) === (int) $m[1]) {
                        $detail = [
                            'uid'    => (int) $u['uid'],
                            'userid' => $u['userid'] ?? null,
                            'name'   => $u['name'] ?? null,
                            'role'   => (int) ($u['role'] ?? 0),
                            'cardno' => isset($u['cardno']) ? trim((string) $u['cardno']) : null,
                        ];
                        break;
                    }
                }
                if (!$detail) {
                    return [['error' => 'device_user_not_found'], 404];
                }
                $fingerprints = $zk->getFingerprint((int) $m[1]);
                $detail['fingerprint_count'] = count($fingerprints);
                return [['user' => $detail], 200];
            });
        } catch (Throwable $e) {
            deviceError($e);
        }
    }],

    ['POST', '#^/api/device/users$#', function () use ($config, $db) {
        requireRole(['admin', 'hr']);
        $devCfg = resolveTcpDeviceConfig($db, $config);
        $b = Json::body();
        $zkUid = (int) ($b['zk_uid'] ?? 0);
        $zkUserid = (string) ($b['zk_userid'] ?? '');
        $name = trim((string) ($b['name'] ?? ''));
        if ($zkUid <= 0 || $zkUserid === '' || $name === '') {
            Json::out(['error' => 'zk_uid_userid_name_required'], 422);
        }
        if (strlen($name) > 24 || strlen($zkUserid) > 9) {
            Json::out(['error' => 'device_limits_name_24_userid_9'], 422);
        }
        try {
            withDevice($devCfg, function (ZKTeco $zk) use ($b, $zkUid, $zkUserid, $name, $db) {
                $ok = $zk->setUser(
                    $zkUid,
                    $zkUserid,
                    $name,
                    (string) ($b['password'] ?? ''),
                    (int) ($b['role'] ?? 0),
                    (int) ($b['cardno'] ?? 0)
                );
                if (!$ok) {
                    return [['error' => 'device_set_user_failed'], 400];
                }
                // Mirror into the local DB.
                $db->prepare(
                    'INSERT INTO employees (zk_uid, zk_userid, name, role, active)
                     VALUES (:uid, :userid, :name, :role, 1)
                     ON DUPLICATE KEY UPDATE name = VALUES(name), role = VALUES(role)'
                )->execute([
                    'uid'    => $zkUid,
                    'userid' => $zkUserid,
                    'name'   => mb_substr($name, 0, 100),
                    'role'   => (int) ($b['role'] ?? 0),
                ]);
                return [['uid' => $zkUid, 'created' => true], 201];
            });
        } catch (Throwable $e) {
            deviceError($e);
        }
    }],

    ['DELETE', '#^/api/device/users/(\d+)$#', function ($m) use ($config, $db) {
        requireRole(['admin', 'hr']);
        $devCfg = resolveTcpDeviceConfig($db, $config);
        try {
            withDevice($devCfg, function (ZKTeco $zk) use ($m, $db) {
                $ok = $zk->removeUser((int) $m[1]);
                if (!$ok) {
                    return [['error' => 'device_remove_user_failed'], 400];
                }
                $db->prepare('UPDATE employees SET active = 0 WHERE zk_uid = :uid')
                   ->execute(['uid' => (int) $m[1]]);
                return [['uid' => (int) $m[1], 'removed' => true], 200];
            });
        } catch (Throwable $e) {
            deviceError($e);
        }
    }],

    ['POST', '#^/api/device/sync$#', function () use ($db, $config) {
        requireRole(['admin', 'hr']);
        // Source is config-driven and defaults to 'device', so this route
        // behaves exactly as before until config.php's 'source' is flipped.
        $source = $config['source'] ?? 'device';
        try {
            $result = $source === 'biotime'
                ? BioTimeSyncService::sync($db, $config)
                : SyncService::sync($db, $config);
            Json::out(['source' => $source, 'sync' => $result]);
        } catch (Throwable $e) {
            deviceError($e);
        }
    }],

];

// ---------------------------------------------------------------------------
// Route matching
// ---------------------------------------------------------------------------
$pathMatched = false;
foreach ($routes as [$rm, $pattern, $handler]) {
    if (preg_match($pattern, $path, $m)) {
        $pathMatched = true;
        if ($rm === $method) {
            try {
                $handler($m);
            } catch (InvalidArgumentException $e) {
                Json::out(['error' => 'invalid_request', 'message' => $e->getMessage()], 422);
            } catch (PDOException $e) {
                error_log((string) $e);
                $driverCode = (int) ($e->errorInfo[1] ?? 0);
                if ($driverCode === 1062) {
                    Json::out(['error' => 'duplicate', 'message' => 'A record with that value already exists.'], 409);
                }
                if (in_array($driverCode, [1048, 1265, 1292, 1366, 1406, 1452], true)) {
                    Json::out(['error' => 'invalid_value', 'message' => 'One of the values is missing or not valid.'], 422);
                }
                Json::out(['error' => 'server_error', 'message' => 'Database error. See the server log.'], 500);
            } catch (Throwable $e) {
                error_log((string) $e);
                Json::out(['error' => 'server_error', 'message' => 'Unexpected server error. See the server log.'], 500);
            }
        }
    }
}

if ($pathMatched) {
    Json::out(['error' => 'method_not_allowed'], 405);
}
Json::out(['error' => 'not_found', 'path' => $path], 404);