import { useCallback, useEffect, useState } from 'react';
import { api, clearSession, getSession, isDemoMode, logout } from './lib/api';
import { Shell } from './components/Shell';
import { Login } from './pages/Login';
import { Overview } from './pages/Overview';
import { Attendance } from './pages/Attendance';
import { Employees } from './pages/Employees';
import { Shifts } from './pages/Shifts';
import { Leave } from './pages/Leave';
import { Corrections } from './pages/Corrections';
import { Payroll } from './pages/Payroll';
import { Terminal } from './pages/Terminal';
import { Users } from './pages/Users';

const ROUTES = ['overview', 'attendance', 'employees', 'shifts', 'leave', 'corrections', 'payroll', 'terminal', 'users'];

// The page lives in the URL hash so refresh and Back/Forward work.
function routeFromHash() {
  const id = window.location.hash.replace(/^#\/?/, '');
  return ROUTES.includes(id) ? id : 'overview';
}

export default function App() {
  const initial = getSession();
  const [user, setUser] = useState(initial ? initial.user : null);
  const [route, setRouteState] = useState(routeFromHash);
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((message, kind = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const setRoute = useCallback((id) => {
    window.location.hash = `/${id}`;
  }, []);

  useEffect(() => {
    const onHash = () => {
      setRouteState(routeFromHash());
      window.scrollTo(0, 0);
    };
    const onExpired = () => setUser(null);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('rollcall:session-expired', onExpired);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('rollcall:session-expired', onExpired);
    };
  }, []);

  // Verify stored session against /api/auth/me on mount so revoked/disabled
  // accounts are gated out immediately.
  useEffect(() => {
    if (!initial || isDemoMode()) return;
    api('/api/auth/me')
      .then((res) => {
        if (res?.user) setUser(res.user);
      })
      .catch(() => {
        clearSession();
        setUser(null);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setRoute('overview');
  };

  if (!user) {
    return <Login onAuthenticated={(u) => setUser(u)} />;
  }

  // Admin/HR pages typed into the URL by other roles fall back to Overview.
  const restricted =
    (['payroll', 'terminal'].includes(route) && !['admin', 'hr'].includes(user.role)) ||
    (route === 'users' && user.role !== 'admin');

  let page;
  switch (restricted ? 'overview' : route) {
    case 'attendance':
      page = <Attendance user={user} notify={notify} />;
      break;
    case 'employees':
      page = <Employees user={user} notify={notify} />;
      break;
    case 'shifts':
      page = <Shifts user={user} notify={notify} />;
      break;
    case 'leave':
      page = <Leave user={user} notify={notify} />;
      break;
    case 'corrections':
      page = <Corrections user={user} notify={notify} />;
      break;
    case 'payroll':
      page = <Payroll user={user} notify={notify} />;
      break;
    case 'terminal':
      page = <Terminal user={user} notify={notify} />;
      break;
    case 'users':
      page = <Users user={user} notify={notify} />;
      break;
    default:
      page = <Overview user={user} notify={notify} onNavigate={setRoute} />;
  }

  return (
    <Shell
      user={user}
      route={route}
      onNavigate={setRoute}
      onLogout={handleLogout}
      toasts={toasts}
    >
      {page}
    </Shell>
  );
}
