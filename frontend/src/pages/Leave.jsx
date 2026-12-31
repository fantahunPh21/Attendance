import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, todayISO } from '../lib/format';
import { StatusPill } from '../components/StatusPill';
import { EmployeeSelect } from '../components/EmployeeSelect';
import { Modal } from '../components/Modal';

export function Leave({ user, notify }) {
  const [requests, setRequests] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const canManage = user.role === 'admin' || user.role === 'hr';

  const load = useCallback(async () => {
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : '';
      const [lrRes, empRes] = await Promise.all([
        api(`/api/leave${qs}`),
        api('/api/employees?active=1'),
      ]);
      setRequests(lrRes.leave_requests || []);
      setEmployees(empRes.employees || []);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSaving(true);
    try {
      await api('/api/leave', {
        method: 'POST',
        body: JSON.stringify({
          employee_id: Number(f.get('employee_id')),
          date_from: f.get('date_from'),
          date_to: f.get('date_to'),
          type: f.get('type'),
          hours: f.get('hours') ? Number(f.get('hours')) : null,
        }),
      });
      notify('Leave request submitted.');
      setModalOpen(false);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (id, status) => {
    try {
      await api(`/api/leave/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify(`Leave request ${status}.`);
      load();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this leave request?')) return;
    try {
      await api(`/api/leave/${id}`, { method: 'DELETE' });
      notify('Leave request deleted.');
      load();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Leave</h1>
          <p className="page-desc">
            Approved leave requests are excluded from absence deductions and trigger recomputation.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setModalOpen(true)}
        >
          <Plus size={16} />
          <span>Request leave</span>
        </button>
      </div>

      <section className="panel">
        <div className="panel-head">
          <div className="toolbar">
            <select
              className="select"
              aria-label="Filter leave requests by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All requests</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          <div className="panel-sub tabular">{requests.length} requests</div>
        </div>

        {loading ? (
          <div className="empty-state">Loading...</div>
        ) : requests.length === 0 ? (
          <div className="empty-state">
            <div className="empty-title">No leave requests</div>
            Submit a new leave request using the button above.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Dates</th>
                  <th>Type</th>
                  <th className="num">Hours</th>
                  <th>Status</th>
                  {canManage && <th />}
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="row-primary">{r.employee_name}</td>
                    <td className="tabular">
                      {formatDate(r.date_from)}
                      {r.date_to !== r.date_from ? ` – ${formatDate(r.date_to)}` : ''}
                    </td>
                    <td style={{ textTransform: 'capitalize' }}>{r.type}</td>
                    <td className="num">{r.hours != null ? `${r.hours}h` : 'Full day'}</td>
                    <td>
                      <StatusPill status={r.status} />
                    </td>
                    {canManage && (
                      <td className="num">
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          {r.status !== 'approved' && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setStatus(r.id, 'approved')}
                            >
                              Approve
                            </button>
                          )}
                          {r.status !== 'rejected' && (
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => setStatus(r.id, 'rejected')}
                            >
                              Reject
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-btn"
                            title="Delete request"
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
        <Modal title="Request leave" onClose={() => setModalOpen(false)}>
          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="lv-emp">Employee</label>
                <EmployeeSelect id="lv-emp" employees={employees} />
              </div>
              <div className="field">
                <label htmlFor="lv-from">Start date</label>
                <input id="lv-from" name="date_from" type="date" className="input" defaultValue={todayISO()} required />
              </div>
              <div className="field">
                <label htmlFor="lv-to">End date</label>
                <input id="lv-to" name="date_to" type="date" className="input" defaultValue={todayISO()} required />
              </div>
              <div className="field">
                <label htmlFor="lv-type">Type</label>
                <select id="lv-type" name="type" className="select" defaultValue="annual">
                  <option value="annual">Annual</option>
                  <option value="sick">Sick</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="lv-hours">Hours (blank for full days)</label>
                <input id="lv-hours" name="hours" type="number" step="0.5" className="input tabular" placeholder="8" />
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                Submit request
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
