import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, formatTime, todayISO } from '../lib/format';
import { StatusPill } from '../components/StatusPill';
import { EmployeeSelect } from '../components/EmployeeSelect';
import { Modal } from '../components/Modal';

export function Shifts({ user, notify }) {
  const [tab, setTab] = useState('shifts');
  const [shifts, setShifts] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [days, setDays] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [modal, setModal] = useState(null);
  const [editItem, setEditItem] = useState(null); // { kind: 'shift'|'assign'|'calendar', data }
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const canManage = user.role === 'admin' || user.role === 'hr';

  const load = useCallback(async () => {
    try {
      const [sRes, aRes, cRes, eRes] = await Promise.all([
        api('/api/shifts'),
        api('/api/employee-shifts'),
        api('/api/calendar'),
        api('/api/employees?active=1'),
      ]);
      setShifts(sRes.shifts || []);
      setAssignments(aRes.employee_shifts || []);
      setDays(cRes.days || []);
      setEmployees(eRes.employees || []);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateShift = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSaving(true);
    try {
      await api('/api/shifts', {
        method: 'POST',
        body: JSON.stringify({
          name: String(f.get('name')).trim(),
          start_time: `${f.get('start_time')}:00`,
          end_time: `${f.get('end_time')}:00`,
          break_start: f.get('break_start') ? `${f.get('break_start')}:00` : null,
          break_end: f.get('break_end') ? `${f.get('break_end')}:00` : null,
          grace_period: Number(f.get('grace_period') || 0),
          overtime_grace: Number(f.get('overtime_grace') || 0),
        }),
      });
      notify('Shift created.');
      setModal(null);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignShift = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSaving(true);
    try {
      await api('/api/employee-shifts', {
        method: 'POST',
        body: JSON.stringify({
          employee_id: Number(f.get('employee_id')),
          shift_id: Number(f.get('shift_id')),
          start_date: f.get('start_date'),
          end_date: f.get('end_date') || null,
        }),
      });
      notify('Shift assigned.');
      setModal(null);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCalendarDay = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSaving(true);
    try {
      await api('/api/calendar', {
        method: 'POST',
        body: JSON.stringify({
          day: f.get('day'),
          is_workday: Number(f.get('is_workday')),
          is_holiday: Number(f.get('is_holiday')),
          name: String(f.get('name') || '').trim() || null,
        }),
      });
      notify('Calendar day saved.');
      setModal(null);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateItem = async (e) => {
    e.preventDefault();
    if (!editItem) return;
    const f = new FormData(e.currentTarget);
    setSaving(true);
    try {
      if (editItem.kind === 'shift') {
        await api(`/api/shifts/${editItem.data.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: String(f.get('name')).trim(),
            start_time: `${f.get('start_time')}:00`,
            end_time: `${f.get('end_time')}:00`,
            break_start: f.get('break_start') ? `${f.get('break_start')}:00` : null,
            break_end: f.get('break_end') ? `${f.get('break_end')}:00` : null,
            grace_period: Number(f.get('grace_period') || 0),
            overtime_grace: Number(f.get('overtime_grace') || 0),
          }),
        });
        notify('Shift updated.');
      } else if (editItem.kind === 'assign') {
        await api(`/api/employee-shifts/${editItem.data.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            shift_id: Number(f.get('shift_id')),
            start_date: f.get('start_date'),
            end_date: f.get('end_date') || null,
          }),
        });
        notify('Assignment updated.');
      } else if (editItem.kind === 'calendar') {
        await api(`/api/calendar/${editItem.data.day}`, {
          method: 'PATCH',
          body: JSON.stringify({
            is_workday: Number(f.get('is_workday')),
            is_holiday: Number(f.get('is_holiday')),
            name: String(f.get('name') || '').trim() || null,
          }),
        });
        notify('Calendar day updated.');
      }
      setEditItem(null);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeItem = async (path, label) => {
    if (!window.confirm(`Delete this ${label.toLowerCase()}?`)) return;
    try {
      await api(path, { method: 'DELETE' });
      notify(`${label} deleted.`);
      load();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Shifts &amp; calendar</h1>
          <p className="page-desc">
            Define work schedules, assign employees to shifts, and mark holidays or non-working days.
          </p>
        </div>
        {canManage && (
          <div className="header-actions">
            {tab === 'shifts' && (
              <button type="button" className="btn btn-primary" onClick={() => setModal('shift')}>
                <Plus size={16} />
                <span>New shift</span>
              </button>
            )}
            {tab === 'assignments' && (
              <button type="button" className="btn btn-primary" onClick={() => setModal('assign')}>
                <Plus size={16} />
                <span>Assign shift</span>
              </button>
            )}
            {tab === 'calendar' && (
              <button type="button" className="btn btn-primary" onClick={() => setModal('calendar')}>
                <Plus size={16} />
                <span>Add calendar day</span>
              </button>
            )}
          </div>
        )}
      </div>

      <div className="tabs" role="tablist">
        <button
          type="button"
          className={`tab-btn ${tab === 'shifts' ? 'active' : ''}`}
          onClick={() => setTab('shifts')}
        >
          Shifts
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'assignments' ? 'active' : ''}`}
          onClick={() => setTab('assignments')}
        >
          Assignments
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'calendar' ? 'active' : ''}`}
          onClick={() => setTab('calendar')}
        >
          Calendar days
        </button>
      </div>

      <section className="panel">
        {loading && <div className="empty-state">Loading...</div>}
        {!loading && tab === 'shifts' && (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Shift</th>
                  <th>Schedule</th>
                  <th>Break</th>
                  <th className="num">Grace</th>
                  <th className="num">OT grace</th>
                  <th className="num">Assigned</th>
                  {canManage && <th />}
                </tr>
              </thead>
              <tbody>
                {shifts.map((s) => (
                  <tr key={s.id}>
                    <td className="row-primary">{s.name}</td>
                    <td className="tabular">
                      {formatTime(s.start_time)} – {formatTime(s.end_time)}
                    </td>
                    <td className="tabular">
                      {s.break_start && s.break_end
                        ? `${formatTime(s.break_start)} – ${formatTime(s.break_end)}`
                        : '—'}
                    </td>
                    <td className="num">{s.grace_period} min</td>
                    <td className="num">{s.overtime_grace} min</td>
                    <td className="num">{s.assigned_count}</td>
                    {canManage && (
                      <td className="num">
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditItem({ kind: 'shift', data: s })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Delete shift"
                            onClick={() => removeItem(`/api/shifts/${s.id}`, 'Shift')}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && tab === 'assignments' && (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Shift</th>
                  <th>Hours</th>
                  <th>Effective from</th>
                  <th>Effective to</th>
                  {canManage && <th />}
                </tr>
              </thead>
              <tbody>
                {assignments.map((a) => (
                  <tr key={a.id}>
                    <td className="row-primary">{a.employee_name}</td>
                    <td>{a.shift_name}</td>
                    <td className="tabular">
                      {formatTime(a.start_time)} – {formatTime(a.end_time)}
                    </td>
                    <td className="tabular">{formatDate(a.start_date)}</td>
                    <td className="tabular">{a.end_date ? formatDate(a.end_date) : 'Ongoing'}</td>
                    {canManage && (
                      <td className="num">
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditItem({ kind: 'assign', data: a })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Remove assignment"
                            onClick={() =>
                              removeItem(`/api/employee-shifts/${a.id}`, 'Assignment')
                            }
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!loading && tab === 'calendar' && (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Label</th>
                  <th>Type</th>
                  {canManage && <th />}
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day}>
                    <td className="tabular row-primary">{formatDate(d.day)}</td>
                    <td>{d.name || '—'}</td>
                    <td>
                      <StatusPill
                        status={d.is_holiday ? 'holiday' : d.is_workday ? 'present' : 'weekend'}
                        label={d.is_holiday ? 'Holiday' : d.is_workday ? 'Workday' : 'Non-working'}
                      />
                    </td>
                    {canManage && (
                      <td className="num">
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditItem({ kind: 'calendar', data: d })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Delete calendar day"
                            onClick={() => removeItem(`/api/calendar/${d.day}`, 'Calendar day')}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modal === 'shift' && (
        <Modal title="New shift" onClose={() => setModal(null)}>
          <form onSubmit={handleCreateShift}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="s-name">Shift name</label>
                <input id="s-name" name="name" className="input" required placeholder="Night shift" />
              </div>
              <div className="field">
                <label htmlFor="s-start">Start time</label>
                <input id="s-start" name="start_time" type="time" className="input" required defaultValue="08:30" />
              </div>
              <div className="field">
                <label htmlFor="s-end">End time</label>
                <input id="s-end" name="end_time" type="time" className="input" required defaultValue="17:00" />
              </div>
              <div className="field">
                <label htmlFor="s-bstart">Break start</label>
                <input id="s-bstart" name="break_start" type="time" className="input" />
              </div>
              <div className="field">
                <label htmlFor="s-bend">Break end</label>
                <input id="s-bend" name="break_end" type="time" className="input" />
              </div>
              <div className="field">
                <label htmlFor="s-grace">Late grace (minutes)</label>
                <input id="s-grace" name="grace_period" type="number" className="input" defaultValue="10" />
              </div>
              <div className="field">
                <label htmlFor="s-otgrace">Overtime grace (minutes)</label>
                <input id="s-otgrace" name="overtime_grace" type="number" className="input" defaultValue="15" />
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                Create shift
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'assign' && (
        <Modal title="Assign shift" onClose={() => setModal(null)}>
          <form onSubmit={handleAssignShift}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="a-emp">Employee</label>
                <EmployeeSelect id="a-emp" employees={employees} />
              </div>
              <div className="field full">
                <label htmlFor="a-shift">Shift</label>
                <select id="a-shift" name="shift_id" className="select" required>
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatTime(s.start_time)} – {formatTime(s.end_time)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="a-start">Effective from</label>
                <input id="a-start" name="start_date" type="date" className="input" defaultValue={todayISO()} required />
              </div>
              <div className="field">
                <label htmlFor="a-end">Effective to (optional)</label>
                <input id="a-end" name="end_date" type="date" className="input" />
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                Assign shift
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'calendar' && (
        <Modal title="Add calendar day" onClose={() => setModal(null)}>
          <form onSubmit={handleSaveCalendarDay}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="c-day">Date</label>
                <input id="c-day" name="day" type="date" className="input" defaultValue={todayISO()} required />
              </div>
              <div className="field">
                <label htmlFor="c-name">Label</label>
                <input id="c-name" name="name" className="input" placeholder="Public holiday" />
              </div>
              <div className="field">
                <label htmlFor="c-work">Workday</label>
                <select id="c-work" name="is_workday" className="select" defaultValue="0">
                  <option value="0">Non-working day</option>
                  <option value="1">Working day</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="c-hol">Holiday</label>
                <select id="c-hol" name="is_holiday" className="select" defaultValue="1">
                  <option value="1">Yes</option>
                  <option value="0">No</option>
                </select>
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                Save day
              </button>
            </div>
          </form>
        </Modal>
      )}
      {editItem?.kind === 'shift' && (
        <Modal title={`Edit shift — ${editItem.data.name}`} onClose={() => setEditItem(null)}>
          <form onSubmit={handleUpdateItem}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="es-name">Shift name</label>
                <input id="es-name" name="name" className="input" defaultValue={editItem.data.name} required />
              </div>
              <div className="field">
                <label htmlFor="es-start">Start time</label>
                <input id="es-start" name="start_time" type="time" className="input" defaultValue={editItem.data.start_time.slice(0, 5)} required />
              </div>
              <div className="field">
                <label htmlFor="es-end">End time</label>
                <input id="es-end" name="end_time" type="time" className="input" defaultValue={editItem.data.end_time.slice(0, 5)} required />
              </div>
              <div className="field">
                <label htmlFor="es-bstart">Break start</label>
                <input id="es-bstart" name="break_start" type="time" className="input" defaultValue={editItem.data.break_start ? editItem.data.break_start.slice(0, 5) : ''} />
              </div>
              <div className="field">
                <label htmlFor="es-bend">Break end</label>
                <input id="es-bend" name="break_end" type="time" className="input" defaultValue={editItem.data.break_end ? editItem.data.break_end.slice(0, 5) : ''} />
              </div>
              <div className="field">
                <label htmlFor="es-grace">Late grace (minutes)</label>
                <input id="es-grace" name="grace_period" type="number" className="input" defaultValue={editItem.data.grace_period} />
              </div>
              <div className="field">
                <label htmlFor="es-otgrace">Overtime grace (minutes)</label>
                <input id="es-otgrace" name="overtime_grace" type="number" className="input" defaultValue={editItem.data.overtime_grace} />
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setEditItem(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>Save changes</button>
            </div>
          </form>
        </Modal>
      )}

      {editItem?.kind === 'assign' && (
        <Modal title={`Edit assignment — ${editItem.data.employee_name}`} onClose={() => setEditItem(null)}>
          <form onSubmit={handleUpdateItem}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="ea-shift">Shift</label>
                <select id="ea-shift" name="shift_id" className="select" defaultValue={String(editItem.data.shift_id)} required>
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatTime(s.start_time)} – {formatTime(s.end_time)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="ea-start">Effective from</label>
                <input id="ea-start" name="start_date" type="date" className="input" defaultValue={editItem.data.start_date} required />
              </div>
              <div className="field">
                <label htmlFor="ea-end">Effective to (optional)</label>
                <input id="ea-end" name="end_date" type="date" className="input" defaultValue={editItem.data.end_date || ''} />
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setEditItem(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>Save changes</button>
            </div>
          </form>
        </Modal>
      )}

      {editItem?.kind === 'calendar' && (
        <Modal title={`Edit calendar day — ${formatDate(editItem.data.day)}`} onClose={() => setEditItem(null)}>
          <form onSubmit={handleUpdateItem}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="ec-name">Label</label>
                <input id="ec-name" name="name" className="input" defaultValue={editItem.data.name || ''} />
              </div>
              <div className="field">
                <label htmlFor="ec-work">Workday</label>
                <select id="ec-work" name="is_workday" className="select" defaultValue={String(editItem.data.is_workday)}>
                  <option value="0">Non-working day</option>
                  <option value="1">Working day</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="ec-hol">Holiday</label>
                <select id="ec-hol" name="is_holiday" className="select" defaultValue={String(editItem.data.is_holiday)}>
                  <option value="1">Yes</option>
                  <option value="0">No</option>
                </select>
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setEditItem(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>Save changes</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
