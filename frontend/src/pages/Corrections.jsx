import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, formatTime, todayISO } from '../lib/format';
import { Modal } from '../components/Modal';

export function Corrections({ user, notify }) {
  const [rows, setRows] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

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

  const handleDelete = async (id) => {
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
        {rows.length === 0 ? (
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
                        <button
                          type="button"
                          className="icon-btn"
                          title="Delete correction"
                          onClick={() => handleDelete(r.id)}
                        >
                          <Trash2 size={15} />
                        </button>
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
                <select id="co-emp" name="employee_id" className="select" required>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label htmlFor="co-date">Work date</label>
                <input id="co-date" name="work_date" type="date" className="input" defaultValue={todayISO()} required />
              </div>
              <div className="field">
                <label htmlFor="co-in">Check in</label>
                <input id="co-in" name="check_in" type="time" className="input" defaultValue="08:30" />
              </div>
              <div className="field">
                <label htmlFor="co-out">Check out</label>
                <input id="co-out" name="check_out" type="time" className="input" defaultValue="17:00" />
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
    </>
  );
}
