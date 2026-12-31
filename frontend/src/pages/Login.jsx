import { useState } from 'react';
import { Clock } from 'lucide-react';
import { getApiBase, login, setApiBase, startDemoSession } from '../lib/api';

const CLOCK_BARS = [42, 68, 92, 86, 74, 88, 96, 80, 62, 72, 54, 30];

export function Login({ onAuthenticated }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [apiUrl, setApiUrl] = useState(getApiBase());
  const [showServer, setShowServer] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      setApiBase(apiUrl);
      const user = await login(username.trim(), password);
      onAuthenticated(user);
    } catch (err) {
      setError(err.message || 'Could not sign in. Check your username, password, and API address.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = () => {
    const user = startDemoSession();
    onAuthenticated(user);
  };

  return (
    <div className="login-page">
      <section className="login-aside">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            className="brand-mark"
            style={{ background: 'rgba(255,255,255,0.16)', color: '#fff' }}
          >
            <Clock size={16} strokeWidth={2.2} />
          </div>
          <span style={{ fontWeight: 700, fontSize: 16, letterSpacing: '-0.02em' }}>
            Rollcall
          </span>
        </div>

        <div>
          <h1 className="login-aside-title">Every punch, shift, and payroll line in one place.</h1>
          <p className="login-aside-copy">
            Connects directly to your ZKTeco iFace990 Plus terminal or BioTime 8.5 server to track daily attendance, handle corrections, and approve monthly payroll.
          </p>

          <div className="login-clock-strip" aria-hidden="true">
            {CLOCK_BARS.map((pct, i) => (
              <div key={i} className="login-clock-bar">
                <span style={{ height: `${pct}%` }} />
              </div>
            ))}
          </div>
        </div>

        <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.68)' }}>
          Backed by the PHP REST API in <code className="mono" style={{ color: '#fff' }}>api/index.php</code>
        </div>
      </section>

      <section className="login-main">
        <div className="login-card">
          <h1>Sign in</h1>
          <p>Use an admin, HR, or staff account created with create_admin.php.</p>

          {error && <div className="alert-error" role="alert">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="field" style={{ marginBottom: 12 }}>
              <label htmlFor="login-username">Username</label>
              <input
                id="login-username"
                className="input"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
              />
            </div>

            <div className="field" style={{ marginBottom: 16 }}>
              <label htmlFor="login-password">Password</label>
              <input
                id="login-password"
                className="input"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
              />
            </div>

            <div style={{ marginBottom: 16 }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ paddingLeft: 0 }}
                onClick={() => setShowServer((s) => !s)}
              >
                {showServer ? 'Hide API server option' : 'Configure API server URL'}
              </button>
              {showServer && (
                <div className="field" style={{ marginTop: 8 }}>
                  <label htmlFor="api-base">API base URL (leave blank for Vite proxy)</label>
                  <input
                    id="api-base"
                    className="input mono"
                    type="text"
                    value={apiUrl}
                    onChange={(e) => setApiUrl(e.target.value)}
                    placeholder="http://127.0.0.1:8000"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={loading}
            >
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="login-divider">or</div>

          <button
            type="button"
            className="btn"
            style={{ width: '100%' }}
            onClick={handleDemo}
          >
            Explore with sample data
          </button>
        </div>
      </section>
    </div>
  );
}
