import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { login } from '../lib/api';

export function Login({ onAuthenticated }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    const u = username.trim();
    if (!u || !password) {
      setError('Enter both your username and password.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const user = await login(u, password);
      onAuthenticated(user);
    } catch (err) {
      setError(err.message || 'Sign-in failed. Verify your credentials and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyState = (e) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLock(e.getModifierState('CapsLock'));
    }
  };

  return (
    <div className="login-page">
      <main className="login-shell">
        <div className="login-card">
          <div className="login-brand">
            <img
              src="/sunshine-logo.png"
              alt="Sunshine Construction Pvt. Ltd. Co."
              className="login-logo"
            />
            <div className="login-brand-caption">Attendance &amp; payroll</div>
          </div>

          {error && (
            <div className="alert-error" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="login-form" noValidate>
            <div className="field">
              <label htmlFor="login-username">Username</label>
              <input
                id="login-username"
                className="input login-input"
                type="text"
                name="username"
                autoComplete="username"
                autoFocus
                required
                disabled={loading}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="login-password">Password</label>
              <div className="password-wrap">
                <input
                  id="login-password"
                  className="input login-input"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  required
                  disabled={loading}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={handleKeyState}
                  onKeyDown={handleKeyState}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {capsLock && (
                <div className="login-caps">Caps Lock is on.</div>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary login-submit"
              disabled={loading}
            >
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="login-help">
            Accounts are managed by an administrator. Contact HR or IT if you need access or a password reset.
          </div>
        </div>

        <footer className="login-foot">
          &copy; {new Date().getFullYear()} Sunshine Construction Pvt. Ltd. Co.
        </footer>
      </main>
    </div>
  );
}
