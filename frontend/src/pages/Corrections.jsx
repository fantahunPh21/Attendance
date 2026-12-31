import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, formatTime, todayISO } from '../lib/format';
import { EmployeeSelect } from '../components/EmployeeSelect';
import { Modal } from '../components/Modal';

export function Corrections({ user, notify }) {
  const [rows, setRows] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const canManage = user.role === 'admin' || user.role === 'hr';

  const load = useCallback(async () => {
    try {
      const [cRes, eRes] = await Promise.all([
        api('/api/corrections'),
        api('/api/employees?active=1'),
      ]);
      setRows(cRes.corrections || []);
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

  const handleSave = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const workDate = f.get('work_date');
    const ci = f.get('check_in');
    const co = f.get('check_out');
    if (!ci && !co) {
      notify('Enter a check-in or check-out time.', 'error');
      return;
    }
    setSaving(true);
    try {
      await api('/api/corrections', {
        method: 'POST',
        body: JSON.stringify({
          employee_id: Number(f.get('employee_id')),
          work_date: workDate,
          check_in: ci ? `${workDate} ${ci}:00` : null,
          check_out: co ? `${workDate} ${co}:00` : null,
          note: String(f.get('note') || '').trim() || null,
        }),
      });
      notify('Correction saved and day recomputed.');
      setModalOpen(false);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editing) return;
    const f = new FormData(e.currentTarget);
    const ci = f.get('check_in');
    const co = f.get('check_out');
    setSaving(true);
    try {
      await api(`/api/corrections/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          check_in: ci ? `${editing.work_date} ${ci}:00` : null,
          check_out: co ? `${editing.work_date} ${co}:00` : null,
          note: String(f.get('note') || '').trim() || null,
        }),
      });
      notify('Correction updated and day recomputed.');
      setEditing(null);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this correction? The day will be recomputed from terminal punches.')) return;
    try {
      await api(`/api/corrections/${id}`, { method: 'DELETE' });
      notify('Correction removed and day recomputed.');
      load();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Corrections</h1>
          <p className="page-desc">
            Manual check-in and check-out overrides that replace derived terminal punches.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setModalOpen(true)}
          >
            <Plus size={16} />
            <span>Record correction</span>
          </button>
        )}
      </div>

      <section className="panel">
        {loading ? (
          <div className="empty-state">Loading...</div>
        ) : rows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-title">No manual corrections</div>
            Record a correction when a terminal was offline or a punch was missed.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Employee</th>
                  <th>Check in</th>
                  <th>Check out</th>
                  <th>Note</th>
                  {canManage && <th />}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="tabular">{formatDate(r.work_date)}</td>
                    <td className="row-primary">{r.employee_name}</td>
                    <td className="tabular">{formatTime(r.check_in)}</td>
                    <td className="tabular">{formatTime(r.check_out)}</td>
                    <td className="row-secondary">{r.note || '—'}</td>
                    {canManage && (
                      <td className="num">
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditing(r)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Delete correction"
                            onClick={() => handleDelete(r.id)}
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

      {modalOpen && (
        <Modal title="Record correction" onClose={() => setModalOpen(false)}>
          <form onSubmit={handleSave}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="co-emp">Employee</label>
                <EmployeeSelect id="co-emp" employees={employees} />
              </div>
              <div className="field full">
                <label htmlFor="co-date">Work date</label>
                <input id="co-date" name="work_date" type="date" className="input" defaultValue={todayISO()} required />
              </div>
              <div className="field">
                <label htmlFor="co-in">Check in</label>
                <input id="co-in" name="check_in" type="time" className="input" />
              </div>
              <div className="field">
                <label htmlFor="co-out">Check out</label>
                <input id="co-out" name="check_out" type="time" className="input" />
              </div>
              <div className="field full">
                <label htmlFor="co-note">Note</label>
                <textarea id="co-note" name="note" className="textarea" placeholder="Reason for override" />
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                Save correction
              </button>
            </div>
          </form>
        </Modal>
      )}
      {editing && (
        <Modal
          title={`Edit correction for ${editing.employee_name}`}
          onClose={() => setEditing(null)}
        >
          <p className="panel-sub" style={{ marginTop: 0, marginBottom: 14 }}>
            Work date: {formatDate(editing.work_date)}
          </p>
          <form onSubmit={handleUpdate}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="eco-in">Check in</label>
                <input
                  id="eco-in"
                  name="check_in"
                  type="time"
                  className="input"
                  defaultValue={editing.check_in ? editing.check_in.slice(11, 16) : ''}
                />
              </div>
              <div className="field">
                <label htmlFor="eco-out">Check out</label>
                <input
                  id="eco-out"
                  name="check_out"
                  type="time"
                  className="input"
                  defaultValue={editing.check_out ? editing.check_out.slice(11, 16) : ''}
                />
              </div>
              <div className="field full">
                <label htmlFor="eco-note">Note</label>
                <textarea
                  id="eco-note"
                  name="note"
                  className="textarea"
                  defaultValue={editing.note || ''}
                />
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                Save changes
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
