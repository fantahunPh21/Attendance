import { createDemoStore } from './demoData';
import { todayISO } from './format';

const TOKEN_KEY = 'rollcall_token';
const USER_KEY = 'rollcall_user';
const MODE_KEY = 'rollcall_mode';
const BASE_KEY = 'rollcall_api_base';

let demoStore = null;

function ensureDemo() {
  if (!demoStore) {
    demoStore = createDemoStore();
  }
  return demoStore;
}

export function getApiBase() {
  return localStorage.getItem(BASE_KEY) || '';
}

export function setApiBase(url) {
  const clean = (url || '').trim().replace(/\/+$/, '');
  if (clean) {
    localStorage.setItem(BASE_KEY, clean);
  } else {
    localStorage.removeItem(BASE_KEY);
  }
}

export function getSession() {
  const mode = localStorage.getItem(MODE_KEY) || 'live';
  const rawUser = localStorage.getItem(USER_KEY);
  const token = localStorage.getItem(TOKEN_KEY);
  if (!rawUser) return null;
  try {
    const user = JSON.parse(rawUser);
    return { user, token, mode };
  } catch {
    return null;
  }
}

export function saveSession(user, token, mode = 'live') {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  localStorage.setItem(MODE_KEY, mode);
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function clearSession() {
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(MODE_KEY);
  demoStore = null;
}

export function isDemoMode() {
  return localStorage.getItem(MODE_KEY) === 'demo';
}

export function startDemoSession() {
  ensureDemo();
  const user = {
    id: 1,
    username: 'demo.admin',
    name: 'Tigist Wolde',
    role: 'admin',
  };
  saveSession(user, 'demo-token', 'demo');
  return user;
}

async function liveRequest(path, options = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const base = getApiBase();
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }

  if (!res.ok) {
    const msg = data.message || data.error || `Request failed (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    err.code = data.error;
    throw err;
  }
  return data;
}

function parseUrl(path) {
  const [pathname, search = ''] = path.split('?');
  return { pathname, params: new URLSearchParams(search) };
}

async function demoRequest(path, options = {}) {
  const db = ensureDemo();
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? JSON.parse(options.body) : {};
  const { pathname, params } = parseUrl(path);

  await new Promise((r) => setTimeout(r, 90));

  if (pathname === '/api/health') {
    return { status: 'ok', time: new Date().toISOString() };
  }

  if (pathname === '/api/auth/logout') {
    return { status: 'ok' };
  }

  if (pathname === '/api/dashboard') {
    const date = params.get('date') || todayISO();
    const todayRows = db.attendance.filter((r) => r.work_date === date);
    const today = {};
    todayRows.forEach((r) => {
      today[r.status] = (today[r.status] || 0) + 1;
    });
    const trend_7d = {};
    db.attendance.forEach((r) => {
      if (!trend_7d[r.work_date]) trend_7d[r.work_date] = {};
      trend_7d[r.work_date][r.status] = (trend_7d[r.work_date][r.status] || 0) + 1;
    });
    return {
      date,
      total_active: db.employees.filter((e) => e.active === 1).length,
      today,
      trend_7d,
    };
  }

  if (pathname === '/api/departments') {
    return {
      departments: db.departments.map((d) => ({
        ...d,
        employee_count: db.employees.filter((e) => e.department_id === d.id).length,
      })),
    };
  }

  if (pathname === '/api/employees' && method === 'GET') {
    const q = (params.get('q') || '').toLowerCase();
    const dept = params.get('department_id');
    const active = params.get('active');
    const rows = db.employees.filter((e) => {
      if (q && !`${e.name} ${e.employee_no || ''} ${e.zk_userid || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      if (dept && String(e.department_id) !== dept) return false;
      if (active !== null && active !== '') {
        const want = active === '1' || active === 'true' ? 1 : 0;
        if (e.active !== want) return false;
      }
      return true;
    });
    return { employees: rows };
  }

  if (pathname === '/api/employees' && method === 'POST') {
    const dept = db.departments.find((d) => d.id === Number(body.department_id));
    const emp = {
      id: db.nextIds.employee++,
      zk_uid: Number(body.zk_uid || 200 + db.nextIds.employee),
      zk_userid: body.zk_userid || null,
      name: body.name,
      card_no: body.card_no || null,
      role: 0,
      employee_no: body.employee_no || null,
      department_id: body.department_id ? Number(body.department_id) : null,
      department_name: dept ? dept.name : null,
      employment_date: body.employment_date || null,
      pay_type: body.pay_type || 'salary',
      hourly_rate: body.hourly_rate ? Number(body.hourly_rate) : null,
      salary: body.salary ? Number(body.salary) : null,
      active: body.active === undefined ? 1 : Number(body.active),
    };
    db.employees.push(emp);
    return { employee: emp };
  }

  const empMatch = pathname.match(/^\/api\/employees\/(\d+)$/);
  if (empMatch) {
    const id = Number(empMatch[1]);
    const idx = db.employees.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error('Employee not found');
    if (method === 'GET') return { employee: db.employees[idx] };
    if (method === 'PATCH') {
      const dept =
        body.department_id !== undefined
          ? db.departments.find((d) => d.id === Number(body.department_id))
          : null;
      db.employees[idx] = {
        ...db.employees[idx],
        ...body,
        department_id:
          body.department_id !== undefined
            ? body.department_id === '' || body.department_id === null
              ? null
              : Number(body.department_id)
            : db.employees[idx].department_id,
        department_name:
          body.department_id !== undefined
            ? dept
              ? dept.name
              : null
            : db.employees[idx].department_name,
        salary:
          body.salary !== undefined
            ? body.salary === '' || body.salary === null
              ? null
              : Number(body.salary)
            : db.employees[idx].salary,
        hourly_rate:
          body.hourly_rate !== undefined
            ? body.hourly_rate === '' || body.hourly_rate === null
              ? null
              : Number(body.hourly_rate)
            : db.employees[idx].hourly_rate,
        active: body.active !== undefined ? Number(body.active) : db.employees[idx].active,
      };
      return { employee: db.employees[idx] };
    }
    if (method === 'DELETE') {
      db.employees[idx].active = 0;
      return { status: 'deactivated' };
    }
  }

  if (pathname === '/api/shifts' && method === 'GET') {
    return { shifts: db.shifts };
  }
  if (pathname === '/api/shifts' && method === 'POST') {
    const shift = {
      id: db.nextIds.shift++,
      name: body.name,
      start_time: body.start_time,
      end_time: body.end_time,
      break_start: body.break_start || null,
      break_end: body.break_end || null,
      grace_period: Number(body.grace_period || 0),
      overtime_grace: Number(body.overtime_grace || 0),
      active: 1,
      assigned_count: 0,
    };
    db.shifts.push(shift);
    return { id: shift.id };
  }
  const shiftMatch = pathname.match(/^\/api\/shifts\/(\d+)$/);
  if (shiftMatch && method === 'DELETE') {
    const id = Number(shiftMatch[1]);
    db.shifts = db.shifts.filter((s) => s.id !== id);
    return { status: 'deleted' };
  }

  if (pathname === '/api/employee-shifts' && method === 'GET') {
    return { employee_shifts: db.employeeShifts };
  }
  if (pathname === '/api/employee-shifts' && method === 'POST') {
    const emp = db.employees.find((e) => e.id === Number(body.employee_id));
    const shift = db.shifts.find((s) => s.id === Number(body.shift_id));
    const row = {
      id: db.nextIds.employeeShift++,
      employee_id: Number(body.employee_id),
      employee_name: emp ? emp.name : 'Unknown',
      shift_id: Number(body.shift_id),
      shift_name: shift ? shift.name : 'Shift',
      start_time: shift ? shift.start_time : '08:30:00',
      end_time: shift ? shift.end_time : '17:00:00',
      start_date: body.start_date || todayISO(),
      end_date: body.end_date || null,
    };
    db.employeeShifts.unshift(row);
    return { id: row.id };
  }
  const esMatch = pathname.match(/^\/api\/employee-shifts\/(\d+)$/);
  if (esMatch && method === 'DELETE') {
    const id = Number(esMatch[1]);
    db.employeeShifts = db.employeeShifts.filter((x) => x.id !== id);
    return { status: 'deleted' };
  }

  if (pathname === '/api/calendar' && method === 'GET') {
    return { days: [...db.calendarDays].sort((a, b) => a.day.localeCompare(b.day)) };
  }
  if (pathname === '/api/calendar' && method === 'POST') {
    const existing = db.calendarDays.findIndex((d) => d.day === body.day);
    const entry = {
      day: body.day,
      is_workday: Number(body.is_workday ?? 0),
      is_holiday: Number(body.is_holiday ?? 1),
      name: body.name || null,
    };
    if (existing >= 0) db.calendarDays[existing] = entry;
    else db.calendarDays.push(entry);
    return { status: 'saved' };
  }
  const calMatch = pathname.match(/^\/api\/calendar\/(\d{4}-\d{2}-\d{2})$/);
  if (calMatch && method === 'DELETE') {
    db.calendarDays = db.calendarDays.filter((d) => d.day !== calMatch[1]);
    return { status: 'deleted' };
  }

  if (pathname === '/api/attendance' && method === 'GET') {
    const from = params.get('from');
    const to = params.get('to');
    const status = params.get('status');
    const dept = params.get('department_id');
    const empId = params.get('employee_id');
    const filtered = db.attendance.filter((r) => {
      if (from && r.work_date < from) return false;
      if (to && r.work_date > to) return false;
      if (status && r.status !== status) return false;
      if (dept && String(r.department_id) !== dept) return false;
      if (empId && String(r.employee_id) !== empId) return false;
      return true;
    });
    filtered.sort((a, b) => (a.work_date === b.work_date ? a.name.localeCompare(b.name) : b.work_date.localeCompare(a.work_date)));
    const limit = Number(params.get('limit') || 100);
    const offset = Number(params.get('offset') || 0);
    return {
      total: filtered.length,
      limit,
      offset,
      records: filtered.slice(offset, offset + limit),
    };
  }

  if (pathname === '/api/attendance/logs' && method === 'GET') {
    const from = params.get('from');
    const to = params.get('to');
    const empId = params.get('employee_id');
    const records = db.rawLogs.filter((l) => {
      const day = l.punch_time.slice(0, 10);
      if (from && day < from) return false;
      if (to && day > to) return false;
      if (empId && String(l.employee_id) !== empId) return false;
      return true;
    });
    return { records: records.slice(0, 200) };
  }

  if (pathname === '/api/corrections' && method === 'GET') {
    return { corrections: db.corrections };
  }
  if (pathname === '/api/corrections' && method === 'POST') {
    const emp = db.employees.find((e) => e.id === Number(body.employee_id));
    const entry = {
      id: db.nextIds.correction++,
      employee_id: Number(body.employee_id),
      employee_name: emp ? emp.name : 'Employee',
      work_date: body.work_date,
      check_in: body.check_in || null,
      check_out: body.check_out || null,
      note: body.note || null,
      created_by: 1,
      created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
    };
    const existing = db.corrections.findIndex(
      (c) => c.employee_id === entry.employee_id && c.work_date === entry.work_date
    );
    if (existing >= 0) db.corrections[existing] = { ...db.corrections[existing], ...entry };
    else db.corrections.unshift(entry);
    return { status: 'saved' };
  }
  const corrMatch = pathname.match(/^\/api\/corrections\/(\d+)$/);
  if (corrMatch && method === 'DELETE') {
    const id = Number(corrMatch[1]);
    db.corrections = db.corrections.filter((c) => c.id !== id);
    return { status: 'deleted' };
  }

  if (pathname === '/api/leave' && method === 'GET') {
    const status = params.get('status');
    const rows = db.leaveRequests.filter((r) => (!status ? true : r.status === status));
    return { leave_requests: rows };
  }
  if (pathname === '/api/leave' && method === 'POST') {
    const emp = db.employees.find((e) => e.id === Number(body.employee_id));
    const row = {
      id: db.nextIds.leave++,
      employee_id: Number(body.employee_id),
      employee_name: emp ? emp.name : 'Employee',
      date_from: body.date_from,
      date_to: body.date_to,
      type: body.type || 'annual',
      hours: body.hours ? Number(body.hours) : null,
      status: body.status || 'pending',
      created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
    };
    db.leaveRequests.unshift(row);
    return { id: row.id };
  }
  const leaveMatch = pathname.match(/^\/api\/leave\/(\d+)$/);
  if (leaveMatch && method === 'PATCH') {
    const id = Number(leaveMatch[1]);
    const idx = db.leaveRequests.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error('Leave request not found');
    db.leaveRequests[idx] = { ...db.leaveRequests[idx], ...body };
    return { status: 'updated' };
  }
  if (leaveMatch && method === 'DELETE') {
    const id = Number(leaveMatch[1]);
    db.leaveRequests = db.leaveRequests.filter((r) => r.id !== id);
    return { status: 'deleted' };
  }

  if (pathname === '/api/payroll/runs' && method === 'GET') {
    return { runs: db.payrollRuns };
  }
  if (pathname === '/api/payroll/runs' && method === 'POST') {
    const id = db.nextIds.payroll++;
    const active = db.employees.filter((e) => e.active === 1);
    const lines = active.map((emp) => {
      const reg = emp.pay_type === 'salary' ? 173.33 : 168;
      const rate = emp.pay_type === 'salary' ? emp.salary / 173.33 : emp.hourly_rate;
      const gross = reg * rate;
      return {
        id: id * 100 + emp.id,
        run_id: id,
        employee_id: emp.id,
        employee_name: emp.name,
        employee_no: emp.employee_no,
        department_name: emp.department_name,
        regular_hours: reg,
        overtime_hours: 0,
        late_minutes_total: 0,
        absent_days_total: 0,
        leave_days: 0,
        gross_pay: Number(gross.toFixed(2)),
        deductions: 0,
        net_pay: Number(gross.toFixed(2)),
      };
    });
    const totalNet = lines.reduce((sum, l) => sum + l.net_pay, 0);
    const run = {
      id,
      period_start: body.start,
      period_end: body.end,
      description: body.description || 'Payroll',
      status: 'draft',
      line_count: lines.length,
      total_net: Number(totalNet.toFixed(2)),
      created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
    };
    db.payrollRuns.unshift(run);
    db.payrollLines[id] = lines;
    return { message: 'created', run: { run_id: id } };
  }
  const runMatch = pathname.match(/^\/api\/payroll\/runs\/(\d+)$/);
  if (runMatch && method === 'GET') {
    const id = Number(runMatch[1]);
    const run = db.payrollRuns.find((r) => r.id === id);
    if (!run) throw new Error('Payroll run not found');
    return { run, lines: db.payrollLines[id] || [] };
  }
  const approveMatch = pathname.match(/^\/api\/payroll\/runs\/(\d+)\/approve$/);
  if (approveMatch && method === 'POST') {
    const id = Number(approveMatch[1]);
    const run = db.payrollRuns.find((r) => r.id === id);
    if (run) run.status = 'approved';
    return { status: 'approved' };
  }

  if (pathname === '/api/device/users' && method === 'GET') {
    return { users: db.deviceUsers };
  }
  if (pathname === '/api/device/users' && method === 'POST') {
    db.deviceUsers.push({
      uid: Number(body.zk_uid),
      userid: String(body.zk_userid),
      name: body.name,
      role: Number(body.role || 0),
      cardno: body.cardno ? String(body.cardno) : null,
      fingerprint_count: 0,
      face_count: 0,
    });
    return { uid: Number(body.zk_uid), created: true };
  }
  const devUserMatch = pathname.match(/^\/api\/device\/users\/(\d+)$/);
  if (devUserMatch && method === 'GET') {
    const uid = Number(devUserMatch[1]);
    const u = db.deviceUsers.find((x) => x.uid === uid);
    if (!u) throw new Error('Device user not found');
    return { user: u };
  }
  if (devUserMatch && method === 'DELETE') {
    const uid = Number(devUserMatch[1]);
    db.deviceUsers = db.deviceUsers.filter((x) => x.uid !== uid);
    return { uid, removed: true };
  }
  if (pathname === '/api/device/sync' && method === 'POST') {
    return {
      source: 'biotime',
      sync: {
        employees_seen: 12,
        punches_fetched: 24,
        imported: 3,
        duplicates_skipped: 21,
        skipped_unmatched: 0,
      },
    };
  }

  throw new Error(`Demo endpoint not implemented: ${method} ${pathname}`);
}

export function api(path, options = {}) {
  return isDemoMode() ? demoRequest(path, options) : liveRequest(path, options);
}

export async function login(username, password) {
  const res = await liveRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  saveSession(res.user, res.user.token, 'live');
  return res.user;
}

export async function logout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch {
    // Ignore logout failures on expired tokens
  }
  clearSession();
}
