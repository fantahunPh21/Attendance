import { useCallback, useState } from 'react';
import { getSession, logout } from './lib/api';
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

export default function App() {
  const initial = getSession();
  const [user, setUser] = useState(initial ? initial.user : null);
  const [route, setRoute] = useState('overview');
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((message, kind = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setRoute('overview');
  };

  if (!user) {
    return <Login onAuthenticated={(u) => setUser(u)} />;
  }

  let page;
  switch (route) {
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
