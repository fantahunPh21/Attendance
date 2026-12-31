import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  CalendarDays,
  Clock,
  Fingerprint,
  KeyRound,
  LogOut,
  Menu,
  Receipt,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { api, isDemoMode } from '../lib/api';
import { watchTableLabels } from '../lib/tableLabels';
import { Modal } from './Modal';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'attendance', label: 'Attendance', icon: Clock },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'shifts', label: 'Shifts & calendar', icon: CalendarDays },
  { id: 'leave', label: 'Leave', icon: CalendarDays },
  { id: 'corrections', label: 'Corrections', icon: SlidersHorizontal },
  { id: 'payroll', label: 'Payroll', icon: Receipt, roles: ['admin', 'hr'] },
  { id: 'terminal', label: 'Machines', icon: Fingerprint, roles: ['admin', 'hr'] },
  { id: 'users', label: 'Access & users', icon: ShieldCheck, roles: ['admin'] },
];

export function Shell({ user, route, onNavigate, onLogout, toasts, children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [apiHealth, setApiHealth] = useState('checking');
  const [pwOpen, setPwOpen] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState('');
  const demo = isDemoMode();
  const mainRef = useRef(null);

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwError('');
    const f = new FormData(e.currentTarget);
    setPwSaving(true);
    try {
      await api('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: String(f.get('current_password')),
          new_password: String(f.get('new_password')),
        }),
      });
      setPwOpen(false);
    } catch (err) {
      setPwError(err.message);
    } finally {
      setPwSaving(false);
    }
  };

  useEffect(() => watchTableLabels(mainRef.current), []);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        await api('/api/health');
        if (!cancelled) setApiHealth('ok');
      } catch {
        if (!cancelled) setApiHealth('down');
      }
    };
    check();
    const id = setInterval(check, 45000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.roles || item.roles.includes(user.role)
  );

  const handleNav = (id) => {
    onNavigate(id);
    setMenuOpen(false);
  };

  return (
    <div className="app-shell">
      <div
        className={`rail-backdrop ${menuOpen ? 'open' : ''}`}
        onClick={() => setMenuOpen(false)}
      />

      <aside className={`rail ${menuOpen ? 'open' : ''}`} aria-label="Primary navigation">
        <div className="rail-brand" style={{ padding: '14px 16px' }}>
          <img
            src="/sunshine-logo.png"
            alt="Sunshine Construction Pvt. Ltd. Co."
            style={{ width: '100%', maxWidth: 184, height: 'auto', display: 'block', objectFit: 'contain' }}
          />
          <button
            type="button"
            className="icon-btn"
            style={{ marginLeft: 'auto', display: menuOpen ? 'inline-flex' : 'none' }}
            onClick={() => setMenuOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="rail-nav">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => handleNav(item.id)}
              >
                <Icon size={17} strokeWidth={active ? 2.1 : 1.75} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="rail-footer">
          {demo ? (
            <div className="demo-badge">
              <span>Demo data active</span>
            </div>
          ) : (
            <div
              className="row-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12 }}
              title="Live check via GET /api/health"
            >
              <span
                className="dot"
                style={{
                  background:
                    apiHealth === 'ok'
                      ? 'var(--status-present)'
                      : apiHealth === 'down'
                        ? 'var(--status-absent)'
                        : 'var(--status-neutral)',
                }}
              />
              <span>
                {apiHealth === 'ok'
                  ? 'API connected'
                  : apiHealth === 'down'
                    ? 'API unreachable'
                    : 'Checking API...'}
              </span>
            </div>
          )}
          <div className="user-row">
            <div className="user-info">
              <div className="user-name">{user.name || user.username}</div>
              <div className="user-role">{user.role}</div>
            </div>
            <div style={{ display: 'inline-flex', gap: 2 }}>
              {!demo && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => {
                    setPwError('');
                    setPwOpen(true);
                  }}
                  title="Change password"
                  aria-label="Change password"
                >
                  <KeyRound size={15} />
                </button>
              )}
              <button
                type="button"
                className="icon-btn"
                onClick={onLogout}
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="mobile-bar">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setMenuOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={20} />
          </button>
          <img
            src="/sunshine-logo.png"
            alt="Sunshine Construction"
            style={{ height: 28, width: 'auto', display: 'block', objectFit: 'contain' }}
          />
          <span style={{ width: 32 }} />
        </header>

        <main className="canvas" ref={mainRef}>{children}</main>
      </div>

      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : ''}`}>
              {t.message}
            </div>
          ))}
        </div>
      )}
      {pwOpen && (
        <Modal title="Change password" onClose={() => setPwOpen(false)}>
          {pwError && <div className="alert-error">{pwError}</div>}
          <form onSubmit={handlePasswordChange}>
            <div className="field" style={{ marginBottom: 12 }}>
              <label htmlFor="pw-cur">Current password</label>
              <input id="pw-cur" name="current_password" type="password" className="input" required />
            </div>
            <div className="field">
              <label htmlFor="pw-new">New password (min 8 characters)</label>
              <input id="pw-new" name="new_password" type="password" minLength={8} className="input" required />
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setPwOpen(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={pwSaving}>
                {pwSaving ? 'Updating...' : 'Update password'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
