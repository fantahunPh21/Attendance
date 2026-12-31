import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Plus } from 'lucide-react';
import { api } from '../lib/api';
import { formatCurrency, formatDate, todayISO } from '../lib/format';
import { StatusPill } from '../components/StatusPill';
import { Modal } from '../components/Modal';

export function Payroll({ user, notify }) {
  const [runs, setRuns] = useState([]);
  const [selected, setSelected] = useState(null);
  const [lines, setLines] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const isAdmin = user.role === 'admin';

  const loadRuns = useCallback(async () => {
    try {
      const res = await api('/api/payroll/runs');
      setRuns(res.runs || []);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  const openRun = async (id) => {
    try {
      const res = await api(`/api/payroll/runs/${id}`);
      setSelected(res.run);
      setLines(res.lines || []);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleRunPayroll = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setModalError('');
    setSaving(true);
    try {
      const res = await api('/api/payroll/runs', {
        method: 'POST',
        body: JSON.stringify({
          start: f.get('start'),
          end: f.get('end'),
          description: String(f.get('description') || '').trim() || 'Payroll run',
        }),
      });
      if (res.message === 'no_worked_days_in_period') {
        const msg = 'No payable lines found in that period. Check employee pay rates and attendance.';
        setModalError(msg);
        notify(msg, 'error');
      } else {
        notify('Payroll run created.');
        setModalOpen(false);
        setModalError('');
        await loadRuns();
        if (res.run?.run_id) {
          openRun(res.run.run_id);
        }
      }
    } catch (err) {
      setModalError(err.message);
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (id) => {
    if (!window.confirm('Approve this payroll run? Its period cannot be run again.')) return;
    try {
      await api(`/api/payroll/runs/${id}/approve`, { method: 'POST' });
      notify('Payroll run approved.');
      await loadRuns();
      if (selected && selected.id === id) {
        setSelected({ ...selected, status: 'approved' });
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const firstOfMonth = `${todayISO().slice(0, 8)}01`;

  if (selected) {
    const totalGross = lines.reduce((s, l) => s + l.gross_pay, 0);
    const totalDed = lines.reduce((s, l) => s + l.deductions, 0);
    const totalNet = lines.reduce((s, l) => s + l.net_pay, 0);
    const totalOT = lines.reduce((s, l) => s + l.overtime_hours, 0);

    return (
      <>
        <div className="page-header">
          <div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ paddingLeft: 0, marginBottom: 6 }}
              onClick={() => setSelected(null)}
            >
              <ArrowLeft size={15} />
              <span>All payroll runs</span>
            </button>
            <h1 className="page-title">{selected.description || `Payroll #${selected.id}`}</h1>
            <p className="page-desc tabular">
              Period {formatDate(selected.period_start)} – {formatDate(selected.period_end)}
            </p>
          </div>
          <div className="header-actions">
            <StatusPill status={selected.status} />
            {isAdmin && selected.status !== 'approved' && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleApprove(selected.id)}
              >
                <CheckCircle2 size={15} />
                <span>Approve run</span>
              </button>
            )}
          </div>
        </div>

        <div className="summary-bar">
          <div className="stat-tile">
            <div className="stat-label">Employees</div>
            <div className="stat-value tabular">{lines.length}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Gross total</div>
            <div className="stat-value tabular">{formatCurrency(totalGross)}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Deductions</div>
            <div className="stat-value tabular">{formatCurrency(totalDed)}</div>
          </div>
          <div className="stat-tile">
            <div className="stat-label">Net total ({totalOT.toFixed(1)}h OT)</div>
            <div className="stat-value tabular">{formatCurrency(totalNet)}</div>
          </div>
        </div>

        <section className="panel">
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Department</th>
                  <th className="num">Regular hrs</th>
                  <th className="num">OT hrs</th>
                  <th className="num">Late min</th>
                  <th className="num">Absent</th>
                  <th className="num">Leave</th>
                  <th className="num">Gross</th>
                  <th className="num">Deductions</th>
                  <th className="num">Net pay</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <div className="row-primary">{l.employee_name}</div>
                      {l.employee_no && <div className="row-secondary mono">{l.employee_no}</div>}
                    </td>
                    <td>{l.department_name || '—'}</td>
                    <td className="num">{l.regular_hours.toFixed(2)}</td>
                    <td className="num">{l.overtime_hours.toFixed(2)}</td>
                    <td className="num">{l.late_minutes_total}</td>
                    <td className="num">{l.absent_days_total}</td>
                    <td className="num">{l.leave_days}</td>
                    <td className="num">{formatCurrency(l.gross_pay)}</td>
                    <td className="num">{formatCurrency(l.deductions)}</td>
                    <td className="num row-primary">{formatCurrency(l.net_pay)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Payroll</h1>
          <p className="page-desc">
            Aggregate daily attendance into draft payroll runs, inspect lines, and approve final totals.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setModalError('');
            setModalOpen(true);
          }}
        >
          <Plus size={16} />
          <span>Run payroll</span>
        </button>
      </div>

      <section className="panel">
        {loading ? (
          <div className="empty-state">Loading...</div>
        ) : runs.length === 0 ? (
          <div className="empty-state">
            <div className="empty-title">No payroll runs yet</div>
            Run payroll for a date range to generate employee lines.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Period</th>
                  <th className="num">Lines</th>
                  <th className="num">Total net</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td className="row-primary">{r.description || `Run #${r.id}`}</td>
                    <td className="tabular">
                      {formatDate(r.period_start)} – {formatDate(r.period_end)}
                    </td>
                    <td className="num">{r.line_count}</td>
                    <td className="num row-primary">{formatCurrency(r.total_net)}</td>
                    <td>
                      <StatusPill status={r.status} />
                    </td>
                    <td className="num">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => openRun(r.id)}
                      >
                        View lines
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalOpen && (
        <Modal
          title="Run payroll"
          onClose={() => {
            setModalError('');
            setModalOpen(false);
          }}
        >
          {modalError && (
            <div className="alert-error" role="alert">
              {modalError}
            </div>
          )}
          <form onSubmit={handleRunPayroll}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="pr-desc">Description</label>
                <input
                  id="pr-desc"
                  name="description"
                  className="input"
                  placeholder="Monthly salary"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="pr-start">Period start</label>
                <input id="pr-start" name="start" type="date" className="input" defaultValue={firstOfMonth} required />
              </div>
              <div className="field">
                <label htmlFor="pr-end">Period end</label>
                <input id="pr-end" name="end" type="date" className="input" defaultValue={todayISO()} required />
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Running...' : 'Run payroll'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
