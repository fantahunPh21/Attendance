import { useCallback, useEffect, useState } from 'react';
import { Fingerprint, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { Modal } from '../components/Modal';

export function Terminal({ notify }) {
  const [users, setUsers] = useState([]);
  const [syncResult, setSyncResult] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api('/api/device/users');
      setUsers(res.users || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await api('/api/device/sync', { method: 'POST' });
      setSyncResult(res);
      notify(`Sync completed from ${res.source}.`);
      loadUsers();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleEnroll = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSaving(true);
    try {
      await api('/api/device/users', {
        method: 'POST',
        body: JSON.stringify({
          zk_uid: Number(f.get('zk_uid')),
          zk_userid: String(f.get('zk_userid')).trim(),
          name: String(f.get('name')).trim(),
          role: Number(f.get('role') || 0),
          cardno: f.get('cardno') ? Number(f.get('cardno')) : 0,
        }),
      });
      notify('User enrolled on terminal.');
      setModalOpen(false);
      loadUsers();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (uid, name) => {
    try {
      await api(`/api/device/users/${uid}`, { method: 'DELETE' });
      notify(`Removed ${name || `UID ${uid}`} from terminal.`);
      loadUsers();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Terminal</h1>
          <p className="page-desc">
            Pull punches from your configured ZKTeco iFace990 Plus or BioTime 8.5 source and manage enrolled users.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn" onClick={() => setModalOpen(true)}>
            <Plus size={16} />
            <span>Enroll user</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSync}
            disabled={syncing}
          >
            <RefreshCw size={15} />
            <span>{syncing ? 'Syncing...' : 'Sync now'}</span>
          </button>
        </div>
      </div>

      {syncResult && (
        <div className="sync-banner">
          <div>
            <strong>Last sync ({syncResult.source}):</strong>{' '}
            {Object.entries(syncResult.sync || {})
              .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
              .join(' | ')}
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setSyncResult(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="alert-error" role="alert">
          Could not reach the terminal: {error}
        </div>
      )}

      <section className="panel">
        <div className="panel-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Fingerprint size={17} color="var(--forest)" />
            <h2 className="panel-title">Enrolled users</h2>
          </div>
          <span className="panel-sub tabular">{users.length} on device</span>
        </div>

        {loading ? (
          <div className="empty-state">Reading enrolled users from terminal...</div>
        ) : users.length === 0 ? (
          <div className="empty-state">
            <div className="empty-title">No enrolled users returned</div>
            Check that the terminal is reachable on TCP 4370 and enroll a user to begin.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>UID</th>
                  <th>Badge code</th>
                  <th>Name</th>
                  <th>Card no</th>
                  <th>Role</th>
                  <th className="num">Templates</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.uid}>
                    <td className="mono">{u.uid}</td>
                    <td className="mono">{u.userid || '—'}</td>
                    <td className="row-primary">{u.name || '—'}</td>
                    <td className="mono">{u.cardno || '—'}</td>
                    <td>{u.role === 14 ? 'Device admin' : 'User'}</td>
                    <td className="num">
                      {u.fingerprint_count != null
                        ? `${u.fingerprint_count} FP${u.face_count ? ` / ${u.face_count} Face` : ''}`
                        : '—'}
                    </td>
                    <td className="num">
                      <button
                        type="button"
                        className="icon-btn"
                        title="Remove from terminal"
                        onClick={() => handleRemove(u.uid, u.name)}
                      >
                        <Trash2 size={15} />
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
        <Modal title="Enroll user on terminal" onClose={() => setModalOpen(false)}>
          <p className="panel-sub" style={{ marginTop: 0, marginBottom: 14 }}>
            ZKTeco limits: display name up to 24 characters, badge code up to 9 characters.
          </p>
          <form onSubmit={handleEnroll}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="t-uid">Device UID</label>
                <input id="t-uid" name="zk_uid" type="number" className="input mono" required />
              </div>
              <div className="field">
                <label htmlFor="t-userid">Badge code (max 9)</label>
                <input id="t-userid" name="zk_userid" className="input mono" maxLength={9} required />
              </div>
              <div className="field full">
                <label htmlFor="t-name">Name (max 24)</label>
                <input id="t-name" name="name" className="input" maxLength={24} required />
              </div>
              <div className="field">
                <label htmlFor="t-card">Card number</label>
                <input id="t-card" name="cardno" type="number" className="input mono" defaultValue="0" />
              </div>
              <div className="field">
                <label htmlFor="t-role">Device role</label>
                <select id="t-role" name="role" className="select" defaultValue="0">
                  <option value="0">Normal user</option>
                  <option value="14">Admin</option>
                </select>
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                Enroll user
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
