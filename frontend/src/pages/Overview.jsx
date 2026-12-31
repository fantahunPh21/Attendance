import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import {
  formatDate,
  formatDayMonth,
  formatMinutes,
  formatShortDay,
  formatTime,
  todayISO,
} from '../lib/format';
import { StatusPill } from '../components/StatusPill';

export function Overview({ user, notify, onNavigate }) {
  const [date, setDate] = useState(todayISO());
  const [dash, setDash] = useState(null);
  const [depts, setDepts] = useState([]);
  const [exceptions, setExceptions] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [loading, setLoading] = useState(true);

  const canManage = user.role === 'admin' || user.role === 'hr';

  const load = useCallback(async (targetDate) => {
    setLoading(true);
    try {
      const [d, dep, att] = await Promise.all([
        api(`/api/dashboard?date=${targetDate}`),
        api('/api/departments'),
        api(`/api/attendance?from=${targetDate}&to=${targetDate}&limit=50`),
      ]);
      setDash(d);
      setDepts(dep.departments || []);
      const rows = (att.records || []).filter((r) =>
        ['late', 'absent', 'leave'].includes(r.status)
      );
      setExceptions(rows.slice(0, 8));
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load(date);
  }, [date, load]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await api('/api/device/sync', { method: 'POST' });
      const added = res.sync?.imported ?? res.sync?.punches_imported ?? 0;
      notify(`Synced from ${res.source}. Imported ${added} new punches.`);
      load(date);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const totalActive = dash?.total_active || 0;
  const counts = dash?.today || {};
  const present = counts.present || 0;
  const late = counts.late || 0;
  const absent = counts.absent || 0;
  const leave = counts.leave || 0;
  const accounted = present + late + absent + leave;
  const denom = Math.max(totalActive, accounted, 1);

  const pct = (n) => `${((n / denom) * 100).toFixed(1)}%`;

  // Build 7-day trend array ending on selected date
  const trendDays = [];
  for (let i = 6; i >= 0; i -= 1) {
    const dt = new Date(`${date}T00:00:00`);
    dt.setDate(dt.getDate() - i);
    const key = dt.toISOString().slice(0, 10);
    trendDays.push({
      date: key,
      counts: dash?.trend_7d?.[key] || {},
    });
  }

  const maxDayTotal = Math.max(
    1,
    ...trendDays.map((d) =>
      Object.values(d.counts).reduce((a, b) => a + (Number(b) || 0), 0)
    )
  );

  const maxDeptCount = Math.max(1, ...depts.map((d) => d.employee_count || 0));

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Overview</h1>
          <p className="page-desc">
            Daily attendance posture for {formatDate(date)} and the preceding week.
          </p>
        </div>
        <div className="header-actions">
          <input
            type="date"
            className="input"
            aria-label="Overview date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          {canManage && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSync}
              disabled={syncing}
            >
              <RefreshCw size={15} />
              <span>{syncing ? 'Syncing...' : 'Sync terminal'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Signature proportional attendance bar */}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2 className="panel-title">Today's roll call</h2>
            <div className="panel-sub">
              {loading
                ? 'Loading attendance counts...'
                : `${accounted} of ${totalActive} active employees recorded`}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigate('attendance')}
          >
            Open attendance ledger
          </button>
        </div>

        <div className="panel-body">
          <div className="pulse-bar" role="img" aria-label="Proportional attendance distribution">
            <div
              className="pulse-seg"
              style={{ width: pct(present), background: 'var(--status-present)' }}
              title={`Present: ${present}`}
            />
            <div
              className="pulse-seg"
              style={{ width: pct(late), background: 'var(--status-late)' }}
              title={`Late: ${late}`}
            />
            <div
              className="pulse-seg"
              style={{ width: pct(leave), background: 'var(--status-leave)' }}
              title={`On leave: ${leave}`}
            />
            <div
              className="pulse-seg"
              style={{ width: pct(absent), background: 'var(--status-absent)' }}
              title={`Absent: ${absent}`}
            />
          </div>

          <div className="pulse-strip">
            <div className="pulse-metric">
              <div className="pulse-label">
                <span className="dot" style={{ background: 'var(--status-present)' }} />
                Present
              </div>
              <div className="pulse-value tabular">{present}</div>
              <div className="pulse-note tabular">{Math.round((present / denom) * 100)}% on time</div>
            </div>
            <div className="pulse-metric">
              <div className="pulse-label">
                <span className="dot" style={{ background: 'var(--status-late)' }} />
                Late
              </div>
              <div className="pulse-value tabular">{late}</div>
              <div className="pulse-note">Past grace period</div>
            </div>
            <div className="pulse-metric">
              <div className="pulse-label">
                <span className="dot" style={{ background: 'var(--status-absent)' }} />
                Absent
              </div>
              <div className="pulse-value tabular">{absent}</div>
              <div className="pulse-note">No punch recorded</div>
            </div>
            <div className="pulse-metric">
              <div className="pulse-label">
                <span className="dot" style={{ background: 'var(--status-leave)' }} />
                On leave
              </div>
              <div className="pulse-value tabular">{leave}</div>
              <div className="pulse-note">Approved requests</div>
            </div>
            <div className="pulse-metric">
              <div className="pulse-label">Active headcount</div>
              <div className="pulse-value tabular">{totalActive}</div>
              <div className="pulse-note">{Math.max(0, totalActive - accounted)} unrecorded</div>
            </div>
          </div>
        </div>
      </section>

      <div className="split-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">7-day attendance rhythm</h2>
              <div className="panel-sub">Select a day to inspect its breakdown above.</div>
            </div>
          </div>
          <div className="panel-body">
            <div className="rhythm-chart">
              {trendDays.map((d) => {
                const p = d.counts.present || 0;
                const l = d.counts.late || 0;
                const lv = d.counts.leave || 0;
                const a = d.counts.absent || 0;
                const segH = (val) => `${Math.round((val / maxDayTotal) * 100)}%`;
                const selected = d.date === date;
                return (
                  <button
                    key={d.date}
                    type="button"
                    className={`rhythm-col ${selected ? 'selected' : ''}`}
                    onClick={() => setDate(d.date)}
                    title={`${formatDate(d.date)} — Present: ${p}, Late: ${l}, Leave: ${lv}, Absent: ${a}`}
                  >
                    <div className="rhythm-stack">
                      {a > 0 && (
                        <div
                          className="rhythm-seg"
                          style={{ height: segH(a), background: 'var(--status-absent)' }}
                        />
                      )}
                      {lv > 0 && (
                        <div
                          className="rhythm-seg"
                          style={{ height: segH(lv), background: 'var(--status-leave)' }}
                        />
                      )}
                      {l > 0 && (
                        <div
                          className="rhythm-seg"
                          style={{ height: segH(l), background: 'var(--status-late)' }}
                        />
                      )}
                      {p > 0 && (
                        <div
                          className="rhythm-seg"
                          style={{ height: segH(p), background: 'var(--status-present)' }}
                        />
                      )}
                    </div>
                    <span className="rhythm-day">{formatShortDay(d.date)}</span>
                    <span className="row-secondary tabular" style={{ fontSize: 11 }}>
                      {formatDayMonth(d.date)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <section className="panel" style={{ marginTop: 0 }}>
          <div className="panel-head">
            <h2 className="panel-title">Departments</h2>
            <span className="panel-sub tabular">{depts.length} groups</span>
          </div>
          <div className="panel-body">
            {depts.length === 0 ? (
              <div className="empty-state" style={{ padding: '20px 0' }}>
                No departments configured yet.
              </div>
            ) : (
              <div className="dept-list">
                {depts.map((dep) => (
                  <div key={dep.id} className="dept-row">
                    <div className="dept-meta">
                      <span>{dep.name}</span>
                      <span className="tabular row-secondary">
                        {dep.employee_count} staff
                      </span>
                    </div>
                    <div className="dept-track">
                      <div
                        className="dept-fill"
                        style={{ width: `${(dep.employee_count / maxDeptCount) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 16 }}>
        <div className="panel-head">
          <div>
            <h2 className="panel-title">Exceptions on {formatDate(date)}</h2>
            <div className="panel-sub">Late arrivals, absences, and approved leave.</div>
          </div>
          {canManage && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate('corrections')}
            >
              Manage corrections
            </button>
          )}
        </div>
        {exceptions.length === 0 ? (
          <div className="empty-state">
            <div className="empty-title">No exceptions recorded</div>
            Every recorded employee checked in on time for this date.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Department</th>
                  <th>Check in</th>
                  <th>Check out</th>
                  <th className="num">Late</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {exceptions.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <div className="row-primary">{row.name}</div>
                      {row.employee_no && (
                        <div className="row-secondary mono">{row.employee_no}</div>
                      )}
                    </td>
                    <td>{row.department_name || '—'}</td>
                    <td className="tabular">{formatTime(row.check_in)}</td>
                    <td className="tabular">{formatTime(row.check_out)}</td>
                    <td className="num">
                      {row.late_minutes > 0 ? formatMinutes(row.late_minutes) : '—'}
                    </td>
                    <td>
                      <StatusPill status={row.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
