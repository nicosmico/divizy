const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Today's date as `YYYY-MM-DD` in the user's **local** time zone (not UTC:
 * `toISOString()` would return tomorrow's date in the evening in Chile).
 */
export function todayLocal(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const dateFormatter = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Formats a `YYYY-MM-DD` date (read as a local calendar day, so it never
 * shifts by time zone) or an ISO timestamp as, e.g., `5 may 2026`.
 */
export function formatDate(value: string): string {
  const match = DATE_ONLY.exec(value);
  const date = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return dateFormatter.format(date).replace(/\./g, '');
}

const dateTimeFormatter = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * Formats an ISO timestamp in the user's time zone as, e.g.,
 * `24 nov 2026, 10:42` (the moment a snapshot was taken).
 */
export function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return dateTimeFormatter.format(date).replace(/\./g, '');
}

/**
 * How long ago an ISO timestamp was, for the History of changes: `hace un
 * momento`, `hace 5 min`, `hace 2 h`, `ayer` and, after that, the date.
 */
export function formatAgo(value: string, now: string): string {
  const at = new Date(value).getTime();
  const reference = new Date(now).getTime();
  if (Number.isNaN(at) || Number.isNaN(reference)) return value;
  const minutes = Math.floor((reference - at) / 60_000);
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  if (hours < 48) return 'ayer';
  return formatDate(value);
}
