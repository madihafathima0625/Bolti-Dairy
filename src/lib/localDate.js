/**
 * Returns a Date's device-local calendar date as YYYY-MM-DD.
 *
 * @param {Date} now
 * @returns {string}
 */
export function getLocalDateString(now = new Date()) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new TypeError('Expected a valid Date.');
  }

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * Formats a YYYY-MM-DD date into Hindi day + month (and optional year).
 */
export function formatHindiDate(dateString, { includeYear = true } = {}) {
  if (!isCalendarDate(dateString)) return dateString || '';
  return new Intl.DateTimeFormat('hi-IN', {
    day: 'numeric',
    month: 'long',
    ...(includeYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(new Date(`${dateString}T00:00:00Z`));
}

/**
 * Formats a YYYY-MM-DD date readably in Hindi for speech and confirmation UI:
 * "आज" / "कल", otherwise day + Hindi month name (plus year only if different from today's).
 */
export function formatReadableHindiDate(dateStr, todayStr = getLocalDateString()) {
  if (!dateStr || dateStr === todayStr) return 'आज';
  if (isCalendarDate(todayStr)) {
    const [y, m, d] = todayStr.split('-').map(Number);
    const yesterday = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
    if (dateStr === yesterday) return 'कल';
  }
  const includeYear = !isCalendarDate(todayStr) || dateStr.slice(0, 4) !== todayStr.slice(0, 4);
  return formatHindiDate(dateStr, { includeYear });
}
