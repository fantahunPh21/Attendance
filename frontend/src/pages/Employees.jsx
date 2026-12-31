import { useCallback, useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { api } from '../lib/api';
import { daysAgoISO, formatCurrency, formatDate, formatMinutes, formatTime, todayISO } from '../lib/format';
import { StatusPill } from '../components/StatusPill';
import { Modal } from '../components/Modal';

export function Employees({ user, notify }) {
  const [employees, setEmployees] = useState([]);
  const [depts, setDepts] = useState([]);
  const [q, setQ] = useState('');
  const [deptId, setDeptId] = useState('');
  const [activeFilter, setActiveFilter] = useState('1');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [historyEmp, setHistoryEmp] = useState(null);
  const [historyDetail, setHistoryDetail] = useState(null);
  const [historyRows, setHistoryRows] = useState([]);
  const [historyFrom, setHistoryFrom] = useState(daysAgoISO(29));
  const [historyTo, setHistoryTo] = useState(todayISO());
  const [historyLoading, setHistoryLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadHistory = useCallback(async (emp, fromDate, toDate) => {
    setHistoryLoading(true);
    try {
      const [detailRes, attRes] = await Promise.all([
        api(`/api/employees/${emp.id}`),
        api(`/api/employees/${emp.id}/attendance?from=${fromDate}&to=${toDate}`),
      ]);
      setHistoryDetail(detailRes.employee || emp);
      setHistoryRows(attRes.records || []);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setHistoryLoading(false);
    }
  }, [notify]);

  const openHistory = (emp) => {
    setHistoryEmp(emp);
    loadHistory(emp, historyFrom, historyTo);
  };

  const canManage = user.role === 'admin' || user.role === 'hr';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (deptId) qs.set('department_id', deptId);
      if (activeFilter !== '') qs.set('active', activeFilter);
      const [empRes, depRes] = await Promise.all([
        api(`/api/employees?${qs.toString()}`),
        api('/api/departments'),
      ]);
      setEmployees(empRes.employees || []);
      setDepts(depRes.departments || []);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [q, deptId, activeFilter, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setSaving(true);
    try {
      await api('/api/employees', {
        method: 'POST',
        body: JSON.stringify({
          zk_uid: Number(form.get('zk_uid')),
          zk_userid: String(form.get('zk_userid') || '').trim() || null,
          name: String(form.get('name')).trim(),
          employee_no: String(form.get('employee_no') || '').trim() || null,
          department_id: form.get('department_id') ? Number(form.get('department_id')) : null,
          pay_type: form.get('pay_type'),
          salary: form.get('pay_type') === 'salary' ? Number(form.get('salary') || 0) : null,
          hourly_rate:
            form.get('pay_type') === 'hourly' ? Number(form.get('hourly_rate') || 0) : null,
        }),
      });
      notify('Employee added.');
      setCreating(false);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const payType = form.get('pay_type');
    setSaving(true);
    try {
      await api(`/api/employees/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: String(form.get('name')).trim(),
          zk_userid: String(form.get('zk_userid') || '').trim() || null,
          employee_no: String(form.get('employee_no') || '').trim() || null,
          department_id: form.get('department_id') ? Number(form.get('department_id')) : null,
          pay_type: payType,
          salary: payType === 'salary' ? Number(form.get('salary') || 0) : null,
          hourly_rate: payType === 'hourly' ? Number(form.get('hourly_rate') || 0) : null,
          active: Number(form.get('active')),
        }),
      });
      notify('Saved changes.');
      setEditing(null);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async () => {
    if (!editing) return;
    if (!window.confirm(`Deactivate ${editing.name}? They will be left out of attendance and payroll.`)) return;
    setSaving(true);
    try {
      await api(`/api/employees/${editing.id}`, { method: 'DELETE' });
      notify(`${editing.name} deactivated.`);
      setEditing(null);
      load();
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
          <h1 className="page-title">Employees</h1>
          <p className="page-desc">
            Directory mirrored from the biometric terminal, with department and pay settings.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setCreating(true)}
          >
            <Plus size={16} />
            <span>Add employee</span>
          </button>
        )}
      </div>

      <section className="panel">
        <div className="panel-head">
          <div className="toolbar">
            <div className="search-wrap">
              <Search size={15} />
              <input
                type="search"
                className="input"
                placeholder="Search name, HR no, or badge code"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <select
              className="select"
              aria-label="Filter by department"
              value={deptId}
              onChange={(e) => setDeptId(e.target.value)}
            >
              <option value="">All departments</option>
              {depts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              className="select"
              aria-label="Filter by status"
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value)}
            >
              <option value="1">Active only</option>
              <option value="0">Inactive only</option>
              <option value="">All employees</option>
            </select>
          </div>
          <div className="panel-sub tabular">{employees.length} shown</div>
        </div>

        {loading ? (
          <div className="empty-state">Loading employees...</div>
        ) : employees.length === 0 ? (
          <div className="empty-state">
            <div className="empty-title">No matching employees</div>
            Clear your filters or run a terminal sync to import enrolled users.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Badge code</th>
                  <th>Department</th>
                  <th>Pay type</th>
                  {canManage && <th className="num">Rate / salary</th>}
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {employees.map((emp) => (
                  <tr key={emp.id}>
                    <td>
                      <div className="row-primary">{emp.name}</div>
                      {emp.employee_no && (
                        <div className="row-secondary mono">{emp.employee_no}</div>
                      )}
                    </td>
                    <td className="mono">{emp.zk_userid || '—'}</td>
                    <td>{emp.department_name || 'Unassigned'}</td>
                    <td style={{ textTransform: 'capitalize' }}>{emp.pay_type}</td>
                    {canManage && (
                      <td className="num">
                        {emp.pay_type === 'hourly'
                          ? emp.hourly_rate != null
                            ? `${formatCurrency(emp.hourly_rate)}/hr`
                            : '—'
                          : emp.salary != null
                            ? formatCurrency(emp.salary)
                            : '—'}
                      </td>
                    )}
                    <td>
                      <StatusPill
                        status={emp.active ? 'active' : 'inactive'}
                        label={emp.active ? 'Active' : 'Inactive'}
                      />
                    </td>
                    <td className="num">
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openHistory(emp)}
                        >
                          History
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditing(emp)}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {creating && (
        <Modal title="Add employee" onClose={() => setCreating(false)}>
          <form onSubmit={handleCreate}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="new-name">Full name</label>
                <input id="new-name" name="name" className="input" required />
              </div>
              <div className="field">
                <label htmlFor="new-zkuid">Device UID (zk_uid)</label>
                <input id="new-zkuid" name="zk_uid" type="number" className="input mono" required />
              </div>
              <div className="field">
                <label htmlFor="new-userid">Badge code (exact match)</label>
                <input id="new-userid" name="zk_userid" className="input mono" placeholder="0023" />
              </div>
              <div className="field">
                <label htmlFor="new-empno">HR employee number</label>
                <input id="new-empno" name="employee_no" className="input mono" />
              </div>
              <div className="field">
                <label htmlFor="new-dept">Department</label>
                <select id="new-dept" name="department_id" className="select" defaultValue="">
                  <option value="">Unassigned</option>
                  {depts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="new-paytype">Pay type</label>
                <select id="new-paytype" name="pay_type" className="select" defaultValue="salary">
                  <option value="salary">Salary (monthly)</option>
                  <option value="hourly">Hourly</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="new-salary">Monthly salary</label>
                <input id="new-salary" name="salary" type="number" step="0.01" className="input tabular" />
              </div>
              <div className="field">
                <label htmlFor="new-rate">Hourly rate</label>
                <input id="new-rate" name="hourly_rate" type="number" step="0.01" className="input tabular" />
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setCreating(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Adding...' : 'Add employee'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editing && (
        <Modal
          title={`Edit ${editing.name}`}
          drawer
          onClose={() => setEditing(null)}
        >
          <form onSubmit={handleUpdate}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="edit-name">Full name</label>
                <input
                  id="edit-name"
                  name="name"
                  className="input"
                  defaultValue={editing.name}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="edit-userid">Badge code (zk_userid)</label>
                <input
                  id="edit-userid"
                  name="zk_userid"
                  className="input mono"
                  defaultValue={editing.zk_userid || ''}
                />
              </div>
              <div className="field">
                <label htmlFor="edit-empno">HR employee number</label>
                <input
                  id="edit-empno"
                  name="employee_no"
                  className="input mono"
                  defaultValue={editing.employee_no || ''}
                />
              </div>
              <div className="field">
                <label htmlFor="edit-dept">Department</label>
                <select
                  id="edit-dept"
                  name="department_id"
                  className="select"
                  defaultValue={editing.department_id || ''}
                >
                  <option value="">Unassigned</option>
                  {depts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="edit-active">Status</label>
                <select
                  id="edit-active"
                  name="active"
                  className="select"
                  defaultValue={String(editing.active)}
                >
                  <option value="1">Active</option>
                  <option value="0">Inactive</option>
                </select>
              </div>
              <div className="field full">
                <label htmlFor="edit-paytype">Pay type</label>
                <select
                  id="edit-paytype"
                  name="pay_type"
                  className="select"
                  defaultValue={editing.pay_type}
                >
                  <option value="salary">Salary (monthly)</option>
                  <option value="hourly">Hourly</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="edit-salary">Monthly salary</label>
                <input
                  id="edit-salary"
                  name="salary"
                  type="number"
                  step="0.01"
                  className="input tabular"
                  defaultValue={editing.salary ?? ''}
                />
              </div>
              <div className="field">
                <label htmlFor="edit-rate">Hourly rate</label>
                <input
                  id="edit-rate"
                  name="hourly_rate"
                  type="number"
                  step="0.01"
                  className="input tabular"
                  defaultValue={editing.hourly_rate ?? ''}
                />
              </div>
            </div>

            <div className="row-secondary" style={{ marginTop: 14 }}>
              Terminal internal UID: <span className="mono">{editing.zk_uid}</span>. Keep badge
              codes exact (leading zeros matter for BioTime matching).
            </div>

            <div className="form-actions" style={{ justifyContent: 'space-between' }}>
              {editing.active ? (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleDeactivate}
                  disabled={saving}
                >
                  Deactivate
                </button>
              ) : (
                <span />
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setEditing(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </div>
          </form>
        </Modal>
      )}
      {historyEmp && (
        <Modal
          title={`${historyDetail?.name || historyEmp.name} — attendance`}
          drawer
          onClose={() => setHistoryEmp(null)}
        >
          <div className="row-secondary" style={{ marginBottom: 14 }}>
            Badge <span className="mono">{historyDetail?.zk_userid || '—'}</span>
            {historyDetail?.department_name ? ` · ${historyDetail.department_name}` : ''}
            {historyDetail?.zk_uid ? ` · UID ${historyDetail.zk_uid}` : ''}
          </div>
          <div className="toolbar" style={{ marginBottom: 14 }}>
            <input
              type="date"
              className="input"
              aria-label="History from"
              value={historyFrom}
              onChange={(e) => {
                setHistoryFrom(e.target.value);
                loadHistory(historyEmp, e.target.value, historyTo);
              }}
            />
            <span className="row-secondary">to</span>
            <input
              type="date"
              className="input"
              aria-label="History to"
              value={historyTo}
              onChange={(e) => {
                setHistoryTo(e.target.value);
                loadHistory(historyEmp, historyFrom, e.target.value);
              }}
            />
          </div>
          {historyLoading ? (
            <div className="empty-state">Loading attendance history...</div>
          ) : historyRows.length === 0 ? (
            <div className="empty-state">No attendance records in this date range.</div>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>In</th>
                    <th>Out</th>
                    <th className="num">Worked</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {[...historyRows].reverse().map((r) => (
                    <tr key={r.id}>
                      <td className="tabular">{formatDate(r.work_date)}</td>
                      <td className="tabular">{formatTime(r.check_in)}</td>
                      <td className="tabular">{formatTime(r.check_out)}</td>
                      <td className="num">{formatMinutes(r.worked_minutes)}</td>
                      <td>
                        <StatusPill status={r.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
