import { useState } from 'react';
import {
  Activity,
  CalendarDays,
  Clock,
  Fingerprint,
  LogOut,
  Menu,
  Receipt,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { isDemoMode } from '../lib/api';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'attendance', label: 'Attendance', icon: Clock },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'shifts', label: 'Shifts & calendar', icon: CalendarDays },
  { id: 'leave', label: 'Leave', icon: CalendarDays },
  { id: 'corrections', label: 'Corrections', icon: SlidersHorizontal },
  { id: 'payroll', label: 'Payroll', icon: Receipt, roles: ['admin', 'hr'] },
  { id: 'terminal', label: 'Terminal', icon: Fingerprint, roles: ['admin', 'hr'] },
];

export function Shell({ user, route, onNavigate, onLogout, toasts, children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const demo = isDemoMode();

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
        <div className="rail-brand">
          <div className="brand-mark" aria-hidden="true">
            <Clock size={16} strokeWidth={2.2} />
          </div>
          <div>
            <div className="brand-name">Rollcall</div>
            <div className="brand-sub">Attendance &amp; payroll</div>
          </div>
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
          {demo && (
            <div className="demo-badge">
              <span>Demo data active</span>
            </div>
          )}
          <div className="user-row">
            <div className="user-info">
              <div className="user-name">{user.name || user.username}</div>
              <div className="user-role">{user.role}</div>
            </div>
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
          <span className="brand-name">Rollcall</span>
          <span style={{ width: 32 }} />
        </header>

        <main className="canvas">{children}</main>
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
    </div>
  );
}
