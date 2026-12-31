import { useCallback, useEffect, useState } from 'react';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { Modal } from '../components/Modal';
import { StatusPill } from '../components/StatusPill';

export function Users({ user, notify }) {
  const [users, setUsers] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : '';
      const [uRes, eRes] = await Promise.all([
        api(`/api/users${qs}`),
        api('/api/employees?active=1'),
      ]);
      setUsers(uRes.users || []);
      setEmployees(eRes.employees || []);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const pendingCount = users.filter((u) => u.status === 'pending').length;

  const handleCreate = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSaving(true);
    try {
      await api('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          username: String(f.get('username')).trim(),
          name: String(f.get('name') || '').trim(),
          password: String(f.get('password')),
          role: String(f.get('role')),
          status: String(f.get('status')),
          employee_id: f.get('employee_id') ? Number(f.get('employee_id')) : null,
        }),
      });
      notify('User account created.');
      setCreating(false);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const quickPatch = async (target, patch, message) => {
    try {
      await api(`/api/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      notify(message);
      load();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editing) return;
    const f = new FormData(e.currentTarget);
    const payload = {
      name: String(f.get('name') || '').trim(),
      role: String(f.get('role')),
      status: String(f.get('status')),
      employee_id: f.get('employee_id') ? Number(f.get('employee_id')) : null,
    };
    const nextPass = String(f.get('password') || '');
    if (nextPass) payload.password = nextPass;

    setSaving(true);
    try {
      await api(`/api/users/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      notify(`Updated ${editing.username}.`);
      setEditing(null);
      load();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (target) => {
    if (!window.confirm(`Delete account "${target.username}"? This cannot be undone.`)) return;
    try {
      await api(`/api/users/${target.id}`, { method: 'DELETE' });
      notify(`Deleted ${target.username}.`);
      load();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Access &amp; users</h1>
          <p className="page-desc">
            Approve pending access requests, assign roles, link logins to employees, and revoke sessions immediately.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setCreating(true)}
        >
          <Plus size={16} />
          <span>Add user</span>
        </button>
      </div>

      {pendingCount > 0 && statusFilter === '' && (
        <div className="sync-banner" style={{ background: 'var(--status-late-bg)', borderColor: '#f3d2a2', color: 'var(--status-late)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={17} />
            <span>
              <strong>{pendingCount}</strong> account{pendingCount === 1 ? '' : 's'} waiting for approval before signing in.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setStatusFilter('pending')}
          >
            Show pending
          </button>
        </div>
      )}

      <section className="panel">
        <div className="panel-head">
          <div className="toolbar">
            <select
              className="select"
              aria-label="Filter by account status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All accounts</option>
              <option value="pending">Pending approval</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </div>
          <div className="panel-sub tabular">{users.length} accounts</div>
        </div>

        {loading ? (
          <div className="empty-state">Loading user accounts...</div>
        ) : users.length === 0 ? (
          <div className="empty-state">
            <div className="empty-title">No accounts match this filter</div>
            Clear the filter or create a new user account above.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Linked employee</th>
                  <th>Last sign-in</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = u.id === user.id;
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="row-primary">
                          {u.name || u.username}
                          {isSelf && <span className="row-secondary"> (you)</span>}
                        </div>
                        <div className="row-secondary mono">{u.username}</div>
                      </td>
                      <td style={{ textTransform: 'capitalize' }}>{u.role}</td>
                      <td>{u.employee_name || '—'}</td>
                      <td className="row-secondary tabular">{u.last_login_at || 'Never'}</td>
                      <td>
                        <StatusPill
                          status={u.status === 'disabled' ? 'rejected' : u.status}
                          label={u.status === 'pending' ? 'Pending' : u.status === 'active' ? 'Active' : 'Disabled'}
                        />
                      </td>
                      <td className="num">
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          {u.status === 'pending' && (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() =>
                                quickPatch(u, { status: 'active' }, `Approved ${u.username}.`)
                              }
                            >
                              Approve
                            </button>
                          )}
                          {u.status === 'active' && !isSelf && (
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() =>
                                quickPatch(u, { status: 'disabled' }, `Disabled ${u.username} and revoked session.`)
                              }
                            >
                              Disable
                            </button>
                          )}
                          {u.status === 'disabled' && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                quickPatch(u, { status: 'active' }, `Re-enabled ${u.username}.`)
                              }
                            >
                              Enable
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditing(u)}
                          >
                            Edit
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              className="icon-btn"
                              title="Delete account"
                              onClick={() => handleDelete(u)}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {creating && (
        <Modal title="Add user account" onClose={() => setCreating(false)}>
          <form onSubmit={handleCreate}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="nu-user">Username</label>
                <input id="nu-user" name="username" className="input mono" required />
              </div>
              <div className="field">
                <label htmlFor="nu-name">Display name</label>
                <input id="nu-name" name="name" className="input" />
              </div>
              <div className="field full">
                <label htmlFor="nu-pass">Password (min 8 characters)</label>
                <input id="nu-pass" name="password" type="password" minLength={8} className="input" required />
              </div>
              <div className="field">
                <label htmlFor="nu-role">Role</label>
                <select id="nu-role" name="role" className="select" defaultValue="user">
                  <option value="user">User (read-only + request leave)</option>
                  <option value="hr">HR (attendance, employees, payroll drafts)</option>
                  <option value="admin">Admin (full access + approve payroll + users)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="nu-status">Status</label>
                <select id="nu-status" name="status" className="select" defaultValue="active">
                  <option value="active">Active</option>
                  <option value="pending">Pending approval</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>
              <div className="field full">
                <label htmlFor="nu-emp">Link to employee (optional)</label>
                <select id="nu-emp" name="employee_id" className="select" defaultValue="">
                  <option value="">Not linked</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} {e.zk_userid ? `(${e.zk_userid})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setCreating(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Creating...' : 'Create account'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editing && (
        <Modal title={`Edit account — ${editing.username}`} drawer onClose={() => setEditing(null)}>
          <form onSubmit={handleUpdate}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="eu-name">Display name</label>
                <input id="eu-name" name="name" className="input" defaultValue={editing.name || ''} />
              </div>
              <div className="field">
                <label htmlFor="eu-role">Role</label>
                <select
                  id="eu-role"
                  name="role"
                  className="select"
                  defaultValue={editing.role}
                  disabled={editing.id === user.id}
                >
                  <option value="user">User</option>
                  <option value="hr">HR</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="eu-status">Status</label>
                <select
                  id="eu-status"
                  name="status"
                  className="select"
                  defaultValue={editing.status}
                  disabled={editing.id === user.id}
                >
                  <option value="active">Active</option>
                  <option value="pending">Pending approval</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>
              <div className="field full">
                <label htmlFor="eu-emp">Linked employee</label>
                <select
                  id="eu-emp"
                  name="employee_id"
                  className="select"
                  defaultValue={editing.employee_id ? String(editing.employee_id) : ''}
                >
                  <option value="">Not linked</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} {e.zk_userid ? `(${e.zk_userid})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label htmlFor="eu-pass">Reset password (leave blank to keep current)</label>
                <input id="eu-pass" name="password" type="password" minLength={8} className="input" />
              </div>
            </div>
            {editing.id === user.id && (
              <div className="row-secondary" style={{ marginTop: 12 }}>
                You cannot demote or disable your own account.
              </div>
            )}
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
