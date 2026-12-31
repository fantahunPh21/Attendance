import { statusLabel } from '../lib/format';

export function StatusPill({ status, label }) {
  const key = String(status || 'neutral').toLowerCase();
  return (
    <span className={`status-pill status-${key}`}>
      {label || statusLabel(status)}
    </span>
  );
}
