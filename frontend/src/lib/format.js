export function formatMinutes(total) {
  const m = Number(total) || 0;
  if (m <= 0) return '0m';
  const h = Math.floor(m / 60);
  const rem = Math.round(m % 60);
  if (h === 0) return `${rem}m`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}

export function formatTime(dateTime) {
  if (!dateTime) return '—';
  const str = String(dateTime);
  const match = str.match(/(\d{2}:\d{2})/);
  return match ? match[1] : str;
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(`${String(dateStr).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortDay(dateStr) {
  if (!dateStr) return '';
  const d = new Date(`${String(dateStr).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', { weekday: 'short' });
}

export function formatDayMonth(dateStr) {
  if (!dateStr) return '';
  const d = new Date(`${String(dateStr).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatCurrency(amount) {
  const n = Number(amount) || 0;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

export function formatVerifyMode(mode) {
  switch (Number(mode)) {
    case 1:
      return 'Fingerprint';
    case 2:
      return 'Card';
    case 15:
      return 'Face';
    default:
      return mode == null ? 'Unknown' : `Mode ${mode}`;
  }
}

export function formatPunchState(state) {
  switch (Number(state)) {
    case 0:
      return 'Check in';
    case 1:
      return 'Check out';
    case 4:
      return 'Break in';
    case 5:
      return 'Break out';
    default:
      return state == null ? '—' : `State ${state}`;
  }
}

export function statusLabel(status) {
  if (!status) return '—';
  const s = String(status);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** YYYY-MM-DD in the viewer's own time zone (toISOString() would use UTC). */
export function toISODate(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO() {
  return toISODate(new Date());
}

export function daysAgoISO(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toISODate(d);
}
