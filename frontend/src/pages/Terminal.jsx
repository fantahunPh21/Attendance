import { useCallback, useEffect, useRef, useState } from 'react';
import { Fingerprint, Plus, RefreshCw, Server, Trash2, Wifi } from 'lucide-react';
import { api } from '../lib/api';
import { Modal } from '../components/Modal';
import { StatusPill } from '../components/StatusPill';

export function Terminal({ notify }) {
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [users, setUsers] = useState([]);
  const [syncResult, setSyncResult] = useState(null);
  const [syncingId, setSyncingId] = useState(null);
  const [testingId, setTestingId] = useState(null);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState('');
  const [usersSource, setUsersSource] = useState('device');
  const [deviceModal, setDeviceModal] = useState(null); // null | 'new' | deviceObj
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const reqSeqRef = useRef(0);

  // Biometric template drawer state
  const [tplUser, setTplUser] = useState(null);
  const [tplDetail, setTplDetail] = useState(null);
  const [fingerprints, setFingerprints] = useState({});
  const [faces, setFaces] = useState({});
  const [tplLoading, setTplLoading] = useState(false);
  const [tplError, setTplError] = useState('');

  const loadDevices = useCallback(async () => {
    try {
      const res = await api('/api/devices');
      const list = res.devices || [];
      setDevices(list);
      setSelectedDeviceId((prev) => {
        if (prev && list.some((d) => String(d.id) === String(prev))) return prev;
        const firstActive = list.find((d) => d.active === 1);
        return firstActive ? String(firstActive.id) : list[0] ? String(list[0].id) : '';
      });
    } catch (err) {
      notify(err.message, 'error');
    }
  }, [notify]);

  const loadUsers = useCallback(async (devId) => {
    const seq = ++reqSeqRef.current;
    if (!devId) {
      setUsers([]);
      setUsersError('');
      setUsersLoading(false);
      return;
    }
    setUsersLoading(true);
    setUsersError('');
    setUsers([]);
    try {
      const res = await api(`/api/device/users?device_id=${devId}`);
      if (seq !== reqSeqRef.current) return;
      setUsersSource(res.source || 'device');
      setUsers(res.users || []);
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setUsers([]);
      setUsersError(err.message);
    } finally {
      if (seq === reqSeqRef.current) {
        setUsersLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  useEffect(() => {
    if (selectedDeviceId) {
      loadUsers(selectedDeviceId);
    }
  }, [selectedDeviceId, loadUsers]);

  const handleSaveDevice = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const isEdit = deviceModal && typeof deviceModal === 'object';
    const type = String(f.get('source_type'));
    const payload = {
      name: String(f.get('name')).trim(),
      source_type: type,
      host: String(f.get('host')).trim(),
      port: Number(f.get('port') || (type === 'biotime' ? 81 : 4370)),
      timeout: Number(f.get('timeout') || 30),
      location: String(f.get('location') || '').trim() || null,
      active: Number(f.get('active') ?? 1),
    };
    const username = String(f.get('username') || '').trim();
    const password = String(f.get('password') || '');
    if (type === 'biotime') {
      payload.username = username || null;
      if (password) payload.password = password;
    }
    setSaving(true);
    try {
      if (isEdit) {
        await api(`/api/devices/${deviceModal.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        notify(`Updated ${payload.name}.`);
      } else {
        await api('/api/devices', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify(`Added ${payload.name}.`);
      }
      setDeviceModal(null);
      loadDevices();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDevice = async (dev) => {
    if (!window.confirm(`Remove machine "${dev.name}"? Existing attendance logs stay intact.`)) return;
    try {
      await api(`/api/devices/${dev.id}`, { method: 'DELETE' });
      notify(`Removed ${dev.name}.`);
      loadDevices();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleTest = async (dev) => {
    setTestingId(dev.id);
    try {
      const res = await api(`/api/devices/${dev.id}/test`, { method: 'POST' });
      notify(`${dev.name}: ${res.message} (${res.latency_ms}ms)`);
    } catch (err) {
      notify(`${dev.name}: ${err.message}`, 'error');
    } finally {
      setTestingId(null);
    }
  };

  const handleSyncOne = async (dev) => {
    setSyncingId(dev.id);
    try {
      const res = await api(`/api/devices/${dev.id}/sync`, { method: 'POST' });
      setSyncResult({ name: dev.name, ...res });
      notify(`Synced ${dev.name} (${res.source}).`);
      loadDevices();
    } catch (err) {
      notify(`${dev.name}: ${err.message}`, 'error');
    } finally {
      setSyncingId(null);
    }
  };

  const handleSyncAll = async () => {
    const active = devices.filter((d) => d.active === 1);
    if (active.length === 0) return;
    setSyncingId('all');
    let ok = 0;
    for (const dev of active) {
      try {
        const res = await api(`/api/devices/${dev.id}/sync`, { method: 'POST' });
        setSyncResult({ name: dev.name, ...res });
        ok += 1;
      } catch (err) {
        notify(`${dev.name}: ${err.message}`, 'error');
      }
    }
    notify(`Finished syncing ${ok} of ${active.length} active machines.`);
    setSyncingId(null);
    loadDevices();
  };

  const handleEnroll = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const qs = selectedDeviceId ? `?device_id=${selectedDeviceId}` : '';
    setSaving(true);
    try {
      await api(`/api/device/users${qs}`, {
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
      setEnrollOpen(false);
      loadUsers(selectedDeviceId);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveUser = async (uid, name) => {
    if (
      !window.confirm(
        `Remove ${name || `UID ${uid}`} from the selected terminal?\n\nThis will permanently delete their fingerprints and face templates from the device and deactivate them locally.`
      )
    ) return;
    const qs = selectedDeviceId ? `?device_id=${selectedDeviceId}` : '';
    try {
      await api(`/api/device/users/${uid}${qs}`, { method: 'DELETE' });
      notify(`Removed ${name || `UID ${uid}`} from terminal.`);
      loadUsers(selectedDeviceId);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const openTemplates = async (u) => {
    setTplUser(u);
    setTplDetail(null);
    setFingerprints({});
    setFaces({});
    setTplError('');
    setTplLoading(true);
    const qs = selectedDeviceId ? `?device_id=${selectedDeviceId}` : '';
    try {
      const [detRes, fpRes, fcRes] = await Promise.all([
        api(`/api/device/users/${u.uid}${qs}`),
        api(`/api/device/users/${u.uid}/fingerprints${qs}`),
        api(`/api/device/users/${u.uid}/faces${qs}`),
      ]);
      setTplDetail(detRes.user || u);
      setFingerprints(fpRes.fingerprints || {});
      setFaces(fcRes.faces || {});
    } catch (err) {
      setTplError(err.message);
    } finally {
      setTplLoading(false);
    }
  };

  const handleDeleteFinger = async (fingerIdx) => {
    if (!tplUser) return;
    const qs = selectedDeviceId ? `?device_id=${selectedDeviceId}` : '';
    try {
      await api(`/api/device/users/${tplUser.uid}/fingerprints${qs}`, {
        method: 'DELETE',
        body: JSON.stringify({ fingers: [Number(fingerIdx)] }),
      });
      notify(`Removed finger #${fingerIdx} template.`);
      openTemplates(tplUser);
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleAddFinger = async (e) => {
    e.preventDefault();
    if (!tplUser) return;
    const f = new FormData(e.currentTarget);
    const qs = selectedDeviceId ? `?device_id=${selectedDeviceId}` : '';
    setSaving(true);
    try {
      await api(`/api/device/users/${tplUser.uid}/fingerprints${qs}`, {
        method: 'POST',
        body: JSON.stringify({
          finger: Number(f.get('finger')),
          template_base64: String(f.get('template_base64')).trim(),
        }),
      });
      notify('Fingerprint template uploaded.');
      e.currentTarget.reset();
      openTemplates(tplUser);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddFace = async (e) => {
    e.preventDefault();
    if (!tplUser) return;
    const f = new FormData(e.currentTarget);
    const qs = selectedDeviceId ? `?device_id=${selectedDeviceId}` : '';
    setSaving(true);
    try {
      await api(`/api/device/users/${tplUser.uid}/faces${qs}`, {
        method: 'POST',
        body: JSON.stringify({
          template_base64: String(f.get('template_base64')).trim(),
        }),
      });
      notify('Face template uploaded.');
      e.currentTarget.reset();
      openTemplates(tplUser);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const isEditDevice = deviceModal && typeof deviceModal === 'object';

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Machines</h1>
          <p className="page-desc">
            Register multiple ZKTeco terminals or BioTime 8.5 servers, test reachability, sync punches, and inspect enrolled biometric templates.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn" onClick={() => setDeviceModal('new')}>
            <Plus size={16} />
            <span>Add machine</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSyncAll}
            disabled={syncingId !== null || devices.length === 0}
          >
            <RefreshCw size={15} />
            <span>{syncingId === 'all' ? 'Syncing all...' : 'Sync all active'}</span>
          </button>
        </div>
      </div>

      {syncResult && (
        <div className="sync-banner">
          <div>
            <strong>Last sync ({syncResult.name} — {syncResult.source}):</strong>{' '}
            {Object.entries(syncResult.sync || {})
              .filter(([, v]) => typeof v !== 'object')
              .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
              .join(' | ')}
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setSyncResult(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* Registered machines */}
      <section className="panel">
        <div className="panel-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Server size={17} color="var(--forest)" />
            <h2 className="panel-title">Registered machines</h2>
          </div>
          <span className="panel-sub tabular">{devices.length} configured</span>
        </div>

        {devices.length === 0 ? (
          <div className="empty-state">
            <div className="empty-title">No machines registered</div>
            Add a ZKTeco terminal or BioTime server to begin pulling punches.
          </div>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Endpoint</th>
                  <th>Location</th>
                  <th>Last synced</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => (
                  <tr key={d.id}>
                    <td className="row-primary">{d.name}</td>
                    <td>{d.source_type === 'biotime' ? 'BioTime 8.5' : 'ZKTeco TCP'}</td>
                    <td className="mono">{d.host}:{d.port}</td>
                    <td className="row-secondary">{d.location || '—'}</td>
                    <td className="row-secondary tabular">{d.last_synced_at || 'Never'}</td>
                    <td>
                      <StatusPill
                        status={d.active ? 'active' : 'inactive'}
                        label={d.active ? 'Active' : 'Paused'}
                      />
                    </td>
                    <td className="num">
                      <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={testingId === d.id}
                          onClick={() => handleTest(d)}
                          title="Test reachability"
                        >
                          <Wifi size={14} />
                          <span>{testingId === d.id ? '...' : 'Test'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={syncingId !== null}
                          onClick={() => handleSyncOne(d)}
                        >
                          {syncingId === d.id ? 'Syncing...' : 'Sync'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setDeviceModal(d)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Remove machine"
                          onClick={() => handleDeleteDevice(d)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Enrolled users on a direct ZKTeco machine */}
      <section className="panel" style={{ marginTop: 16 }}>
        <div className="panel-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Fingerprint size={17} color="var(--forest)" />
            <h2 className="panel-title">Enrolled users</h2>
            <select
              className="select"
              style={{ height: 32, marginLeft: 8 }}
              aria-label="Select machine for enrolled users"
              value={selectedDeviceId}
              onChange={(e) => setSelectedDeviceId(e.target.value)}
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.source_type})
                </option>
              ))}
            </select>
          </div>
          <div className="header-actions">
            <span className="panel-sub tabular">{users.length} on device</span>
            {devices.find((d) => String(d.id) === String(selectedDeviceId))?.source_type !== 'biotime' && (
              <button type="button" className="btn btn-sm" onClick={() => setEnrollOpen(true)}>
                <Plus size={14} />
                <span>Enroll user</span>
              </button>
            )}
          </div>
        </div>

        {usersError ? (
          <div className="panel-body">
            <div className="alert-error" style={{ marginBottom: 0 }}>{usersError}</div>
          </div>
        ) : usersLoading ? (
          <div className="empty-state">Reading enrolled users from terminal...</div>
        ) : users.length === 0 ? (
          <div className="empty-state">
            <div className="empty-title">No enrolled users returned</div>
            Select a reachable ZKTeco terminal or enroll a user to begin.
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
                      {usersSource === 'biotime' ? (
                        <span className="row-secondary">BioTime</span>
                      ) : (
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => openTemplates(u)}
                          >
                            Templates
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Remove from terminal"
                            onClick={() => handleRemoveUser(u.uid, u.name)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {deviceModal && (
        <Modal
          title={isEditDevice ? `Edit ${deviceModal.name}` : 'Add machine'}
          onClose={() => setDeviceModal(null)}
        >
          <form onSubmit={handleSaveDevice}>
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="m-name">Machine name</label>
                <input
                  id="m-name"
                  name="name"
                  className="input"
                  defaultValue={isEditDevice ? deviceModal.name : ''}
                  placeholder="Branch B — iFace990"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="m-type">Connection type</label>
                <select
                  id="m-type"
                  name="source_type"
                  className="select"
                  defaultValue={isEditDevice ? deviceModal.source_type : 'device'}
                >
                  <option value="device">ZKTeco TCP terminal (port 4370)</option>
                  <option value="biotime">BioTime 8.5 server (HTTP API)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="m-active">Status</label>
                <select
                  id="m-active"
                  name="active"
                  className="select"
                  defaultValue={isEditDevice ? String(deviceModal.active) : '1'}
                >
                  <option value="1">Active</option>
                  <option value="0">Paused</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="m-host">Host or IP</label>
                <input
                  id="m-host"
                  name="host"
                  className="input mono"
                  defaultValue={isEditDevice ? deviceModal.host : ''}
                  placeholder="192.168.0.201 or http://192.168.0.16"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="m-port">Port</label>
                <input
                  id="m-port"
                  name="port"
                  type="number"
                  className="input mono"
                  defaultValue={isEditDevice ? deviceModal.port : 4370}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="m-loc">Location</label>
                <input
                  id="m-loc"
                  name="location"
                  className="input"
                  defaultValue={isEditDevice ? deviceModal.location || '' : ''}
                  placeholder="Main gate"
                />
              </div>
              <div className="field">
                <label htmlFor="m-timeout">Timeout (seconds)</label>
                <input
                  id="m-timeout"
                  name="timeout"
                  type="number"
                  min={5}
                  max={60}
                  className="input tabular"
                  defaultValue={isEditDevice ? deviceModal.timeout : 30}
                />
              </div>
              <div className="field">
                <label htmlFor="m-user">BioTime username (if BioTime)</label>
                <input
                  id="m-user"
                  name="username"
                  className="input"
                  defaultValue={isEditDevice ? deviceModal.username || '' : ''}
                />
              </div>
              <div className="field">
                <label htmlFor="m-pass">
                  BioTime password {isEditDevice && deviceModal.has_password ? '(leave blank to keep)' : ''}
                </label>
                <input id="m-pass" name="password" type="password" className="input" />
              </div>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setDeviceModal(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : isEditDevice ? 'Save changes' : 'Add machine'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {enrollOpen && (
        <Modal title="Enroll user on terminal" onClose={() => setEnrollOpen(false)}>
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
              <button type="button" className="btn" onClick={() => setEnrollOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                Enroll user
              </button>
            </div>
          </form>
        </Modal>
      )}

      {tplUser && (
        <Modal
          title={`Biometric templates — ${tplDetail?.name || tplUser.name}`}
          drawer
          onClose={() => setTplUser(null)}
        >
          <div className="row-secondary" style={{ marginBottom: 14 }}>
            UID <span className="mono">{tplUser.uid}</span>
            {tplDetail?.userid ? ` · Badge ${tplDetail.userid}` : ''}
            {tplDetail?.fingerprint_count != null ? ` · ${tplDetail.fingerprint_count} fingerprint(s)` : ''}
          </div>
          {tplError && <div className="alert-error">{tplError}</div>}
          {tplLoading ? (
            <div className="empty-state">Reading templates from terminal...</div>
          ) : (
            <>
              <h3 className="panel-title" style={{ marginBottom: 8 }}>Fingerprints</h3>
              {Object.keys(fingerprints).length === 0 ? (
                <div className="row-secondary" style={{ marginBottom: 14 }}>No fingerprints stored.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
                  {Object.entries(fingerprints).map(([idx, tpl]) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 10px',
                        border: '1px solid var(--line)',
                        borderRadius: 'var(--radius-control)',
                      }}
                    >
                      <span>
                        Finger #{idx}{' '}
                        <span className="row-secondary mono">({String(tpl).length} chars)</span>
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => handleDeleteFinger(idx)}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleAddFinger} style={{ marginBottom: 20 }}>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="fp-idx">Finger index (0–9)</label>
                    <input id="fp-idx" name="finger" type="number" min={0} max={9} className="input" defaultValue={0} required />
                  </div>
                  <div className="field full">
                    <label htmlFor="fp-tpl">Template (base64)</label>
                    <textarea id="fp-tpl" name="template_base64" className="textarea mono" required />
                  </div>
                </div>
                <div style={{ marginTop: 8 }}>
                  <button type="submit" className="btn btn-sm btn-primary" disabled={saving}>
                    Upload fingerprint
                  </button>
                </div>
              </form>

              <h3 className="panel-title" style={{ marginBottom: 8 }}>Face templates</h3>
              {Object.keys(faces).length === 0 ? (
                <div className="row-secondary" style={{ marginBottom: 14 }}>No face templates stored.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
                  {Object.entries(faces).map(([fid, info]) => (
                    <div
                      key={fid}
                      style={{
                        padding: '8px 10px',
                        border: '1px solid var(--line)',
                        borderRadius: 'var(--radius-control)',
                      }}
                    >
                      Face #{fid} — <span className="row-secondary">{info.size} bytes, quality {info.quality}</span>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleAddFace}>
                <div className="field">
                  <label htmlFor="fc-tpl">Face template (base64)</label>
                  <textarea id="fc-tpl" name="template_base64" className="textarea mono" required />
                </div>
                <div style={{ marginTop: 8 }}>
                  <button type="submit" className="btn btn-sm btn-primary" disabled={saving}>
                    Upload face template
                  </button>
                </div>
              </form>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
