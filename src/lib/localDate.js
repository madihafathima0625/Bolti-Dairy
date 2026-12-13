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
 * Formats a YYYY-MM-DD date into day + month (and optional year) for the given locale.
 */
export function formatCalendarDate(dateString, { includeYear = true, locale = 'hi' } = {}) {
  if (!isCalendarDate(dateString)) return dateString || '';
  const intlLocale = String(locale).toLowerCase().startsWith('en') ? 'en-IN' : 'hi-IN';
  return new Intl.DateTimeFormat(intlLocale, {
    day: 'numeric',
    month: 'long',
    ...(includeYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(new Date(`${dateString}T00:00:00Z`));
}

/**
 * Formats a YYYY-MM-DD date into Hindi day + month (and optional year).
 */
export function formatHindiDate(dateString, { includeYear = true } = {}) {
  return formatCalendarDate(dateString, { includeYear, locale: 'hi' });
}

/**
 * Formats a YYYY-MM-DD date readably for speech and confirmation UI in Hindi or English.
 */
export function formatReadableDate(dateStr, todayStr = getLocalDateString(), locale = 'hi') {
  const isEn = String(locale).toLowerCase().startsWith('en');
  if (!dateStr || dateStr === todayStr) return isEn ? 'Today' : 'आज';
  if (isCalendarDate(todayStr)) {
    const [y, m, d] = todayStr.split('-').map(Number);
    const yesterday = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
    if (dateStr === yesterday) return isEn ? 'Yesterday' : 'कल';
  }
  const includeYear = !isCalendarDate(todayStr) || dateStr.slice(0, 4) !== todayStr.slice(0, 4);
  return formatCalendarDate(dateStr, { includeYear, locale: isEn ? 'en' : 'hi' });
}

/**
 * Formats a YYYY-MM-DD date readably in Hindi for speech and confirmation UI:
 * "आज" / "कल", otherwise day + Hindi month name (plus year only if different from today's).
 */
export function formatReadableHindiDate(dateStr, todayStr = getLocalDateString()) {
  return formatReadableDate(dateStr, todayStr, 'hi');
}
