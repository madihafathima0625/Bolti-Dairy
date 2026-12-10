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
