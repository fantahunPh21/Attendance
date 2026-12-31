import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import {
  daysAgoISO,
  formatDate,
  formatMinutes,
  formatPunchState,
  formatTime,
  formatVerifyMode,
  todayISO,
} from '../lib/format';
import { StatusPill } from '../components/StatusPill';
import { Modal } from '../components/Modal';

const PAGE_SIZE = 200;

export function Attendance({ user, notify }) {
  const [tab, setTab] = useState('daily');
  const [from, setFrom] = useState(daysAgoISO(6));
  const [to, setTo] = useState(todayISO());
  const [statusFilter, setStatusFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [depts, setDepts] = useState([]);
  const [daily, setDaily] = useState([]);
  const [dailyTotal, setDailyTotal] = useState(0);
  const [logs, setLogs] = useState([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [corrRow, setCorrRow] = useState(null);
  const [corrForm, setCorrForm] = useState({ check_in: '', check_out: '', note: '' });
  const [saving, setSaving] = useState(false);

  const canManage = user.role === 'admin' || user.role === 'hr';

  useEffect(() => {
    api('/api/departments')
      .then((res) => setDepts(res.departments || []))
      .catch(() => {});
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'daily') {
        const qs = new URLSearchParams({ from, to, limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
        if (statusFilter) qs.set('status', statusFilter);
        if (deptFilter) qs.set('department_id', deptFilter);
        const res = await api(`/api/attendance?${qs.toString()}`);
        setDaily(res.records || []);
        setDailyTotal(res.total || 0);
      } else {
        const qs = new URLSearchParams({ from, to, limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
        const res = await api(`/api/attendance/logs?${qs.toString()}`);
        setLogs(res.records || []);
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [tab, page, from, to, statusFilter, deptFilter, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCorrection = (row) => {
    setCorrRow(row);
    setCorrForm({
      check_in: row.check_in ? row.check_in.slice(11, 16) : '',
      check_out: row.check_out ? row.check_out.slice(11, 16) : '',
      note: '',
    });
  };

  const submitCorrection = async (e) => {
    e.preventDefault();
    if (!corrRow) return;
    if (!corrForm.check_in && !corrForm.check_out) {
      notify('Enter a check-in or check-out time.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api('/api/corrections', {
        method: 'POST',
        body: JSON.stringify({
          employee_id: corrRow.employee_id,
          work_date: corrRow.work_date,
          check_in: corrForm.check_in ? `${corrRow.work_date} ${corrForm.check_in}:00` : null,
          check_out: corrForm.check_out ? `${corrRow.work_date} ${corrForm.check_out}:00` : null,
          note: corrForm.note.trim() || null,
        }),
      });
      notify('Correction saved and day recomputed.');
      setCorrRow(null);
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Attendance</h1>
          <p className="page-desc">
            Inspect computed daily summaries and raw biometric punches pulled from the terminal.
          </p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'daily'}
          className={`tab-btn ${tab === 'daily' ? 'active' : ''}`}
          onClick={() => {
            setTab('daily');
            setPage(0);
          }}
        >
          Daily summaries
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'logs'}
          className={`tab-btn ${tab === 'logs' ? 'active' : ''}`}
          onClick={() => {
            setTab('logs');
            setPage(0);
          }}
        >
          Raw device punches
        </button>
      </div>

      <section className="panel">
        <div className="panel-head">
          <div className="toolbar">
            <input
              type="date"
              className="input"
              aria-label="From date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(0);
              }}
            />
            <span className="row-secondary">to</span>
            <input
              type="date"
              className="input"
              aria-label="To date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(0);
              }}
            />
            {tab === 'daily' && (
              <>
                <select
                  className="select"
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(0);
              }}
                >
                  <option value="">All statuses</option>
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="absent">Absent</option>
                  <option value="leave">Leave</option>
                  <option value="holiday">Holiday</option>
                  <option value="weekend">Weekend</option>
                </select>
                <select
                  className="select"
                  aria-label="Filter by department"
                  value={deptFilter}
                  onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(0);
              }}
                >
                  <option value="">All departments</option>
                  {depts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
          <div className="panel-sub tabular">
            {tab === 'daily' ? `${dailyTotal} records` : `${logs.length} punches shown`}
          </div>
        </div>

        {loading ? (
          <div className="empty-state">Loading records...</div>
        ) : tab === 'daily' ? (
          daily.length === 0 ? (
            <div className="empty-state">
              <div className="empty-title">No attendance rows found</div>
              Adjust the date range or run process_daily_attendance.php to compute summaries.
            </div>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Check in</th>
                    <th>Check out</th>
                    <th className="num">Worked</th>
                    <th className="num">Late</th>
                    <th className="num">Overtime</th>
                    <th>Status</th>
                    {canManage && <th />}
                  </tr>
                </thead>
                <tbody>
                  {daily.map((row) => (
                    <tr key={row.id}>
                      <td className="tabular">{formatDate(row.work_date)}</td>
                      <td>
                        <div className="row-primary">{row.name}</div>
                        {row.employee_no && (
                          <div className="row-secondary mono">{row.employee_no}</div>
                        )}
                      </td>
                      <td>{row.department_name || '—'}</td>
                      <td className="tabular">{formatTime(row.check_in)}</td>
                      <td className="tabular">{formatTime(row.check_out)}</td>
                      <td className="num">{formatMinutes(row.worked_minutes)}</td>
                      <td className="num">
                        {row.late_minutes > 0 ? formatMinutes(row.late_minutes) : '—'}
                      </td>
                      <td className="num">
                        {row.overtime_minutes > 0 ? formatMinutes(row.overtime_minutes) : '—'}
                      </td>
                      <td>
                        <StatusPill status={row.status} />
                      </td>
                      {canManage && (
                        <td className="num">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => openCorrection(row)}
                          >
                            Correct
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : logs.length === 0 ? (
          <div className="empty-state">
            <div className="empty-title">No raw punches in this range</div>
            Sync the terminal or widen the date filter.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Punch time</th>
                  <th>Employee</th>
                  <th>Device UID</th>
                  <th>Direction</th>
                  <th>Verify method</th>
                  <th>Synced</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="tabular">{l.punch_time}</td>
                    <td className="row-primary">{l.employee_name || 'Unmatched user'}</td>
                    <td className="mono">{l.zk_uid}</td>
                    <td>{formatPunchState(l.status)}</td>
                    <td>{formatVerifyMode(l.verify_mode)}</td>
                    <td className="row-secondary tabular">{l.synced_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(page > 0 || (tab === 'daily' ? dailyTotal > PAGE_SIZE : logs.length === PAGE_SIZE)) && (
          <div className="pager">
            <button type="button" className="btn btn-sm" disabled={page === 0 || loading} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <span className="row-secondary tabular">
              Page {page + 1}
              {tab === 'daily' && ` of ${Math.max(1, Math.ceil(dailyTotal / PAGE_SIZE))}`}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={loading || (tab === 'daily' ? (page + 1) * PAGE_SIZE >= dailyTotal : logs.length < PAGE_SIZE)}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        )}
      </section>

      {corrRow && (
        <Modal
          title={`Correct attendance for ${corrRow.name}`}
          onClose={() => setCorrRow(null)}
        >
          <p className="panel-sub" style={{ marginTop: 0, marginBottom: 16 }}>
            Overrides automatically derived times for {formatDate(corrRow.work_date)} and
            recomputes the day immediately.
          </p>
          <form onSubmit={submitCorrection}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="corr-in">Check in time</label>
                <input
                  id="corr-in"
                  className="input tabular"
                  type="time"
                  value={corrForm.check_in}
                  onChange={(e) => setCorrForm((f) => ({ ...f, check_in: e.target.value }))}
                />
              </div>
              <div className="field">
                <label htmlFor="corr-out">Check out time</label>
                <input
                  id="corr-out"
                  className="input tabular"
                  type="time"
                  value={corrForm.check_out}
                  onChange={(e) => setCorrForm((f) => ({ ...f, check_out: e.target.value }))}
                />
              </div>
              <div className="field full">
                <label htmlFor="corr-note">Reason</label>
                <textarea
                  id="corr-note"
                  className="textarea"
                  value={corrForm.note}
                  onChange={(e) => setCorrForm((f) => ({ ...f, note: e.target.value }))}
                  placeholder="Badge reader offline, approved offsite work, etc."
                />
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setCorrRow(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save correction'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
