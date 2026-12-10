/**
 * Bolti Diary - Ledger Module (Pure JavaScript)
 * 
 * Data model, validations, immutable modifiers and financial selectors
 * for daily wage diary tracking.
 * 
 * Entry shape:
 * {
 *   id: string,
 *   type: 'work' | 'payment' | 'advance',
 *   amount: number (positive integer rupees),
 *   date: string ('YYYY-MM-DD'),
 *   site: string (optional),
 *   note: string (optional),
 *   hours: number (optional, display only, never used in calculations),
 *   days: number (optional, work only, 1-366),
 *   rate: number (optional, rupees per day, work only),
 *   createdAt: string (ISO 8601)
 * }
 */

import { sitesMatch } from './siteMatch';

export const ENTRY_TYPES = Object.freeze(['work', 'payment', 'advance']);

/**
 * Validates a calendar date string in YYYY-MM-DD format.
 * Rejects invalid syntax, non-strings, out-of-range months/days,
 * and impossible dates like 2026-02-30.
 *
 * @param {string} dateStr
 * @returns {boolean}
 */
export function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 1000 || year > 9999) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;

  // Day count check in UTC
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

/**
 * Generates a unique entry ID.
 *
 * @returns {string}
 */
function generateId() {
  return 'ent_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 9);
}

/**
 * Validates an entry or candidate object against ledger rules.
 *
 * @param {object} input
 * @returns {{ ok: boolean, entry?: object, error?: string }}
 */
export function validateEntry(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Entry must be a valid non-null object.' };
  }

  // 1. Type check
  if (!ENTRY_TYPES.includes(input.type)) {
    return {
      ok: false,
      error: `Invalid entry type "${input.type}". Must be one of: ${ENTRY_TYPES.join(', ')}.`
    };
  }

  // 2. Amount check (positive, safe integer rupee amount)
  if (
    typeof input.amount !== 'number' ||
    !Number.isSafeInteger(input.amount) ||
    input.amount <= 0 ||
    input.amount > 10000000
  ) {
    return {
      ok: false,
      error: 'राशि 1 से 1 करोड़ रुपये के बीच होनी चाहिए।'
    };
  }

  // 3. Date check (YYYY-MM-DD real calendar date)
  if (!isValidCalendarDate(input.date)) {
    return {
      ok: false,
      error: `Invalid date "${input.date}". Date must be a real calendar date in YYYY-MM-DD format.`
    };
  }

  // 4. Hours check (optional, if present must be a finite positive number)
  let normalizedHours = undefined;
  if (input.hours !== undefined && input.hours !== null) {
    if (typeof input.hours !== 'number' || Number.isNaN(input.hours) || input.hours < 0 || !Number.isFinite(input.hours)) {
      return {
        ok: false,
        error: 'Hours must be a non-negative finite number if provided.'
      };
    }
    normalizedHours = input.hours;
  }

  // 5. Agreed work days/rate check
  let normalizedDays = undefined;
  let normalizedRate = undefined;
  const hasDays = input.days !== undefined && input.days !== null;
  const hasRate = input.rate !== undefined && input.rate !== null;
  if (hasDays !== hasRate) {
    return { ok: false, error: 'दिन और रोज़ की दर दोनों साथ होनी चाहिए।' };
  }
  if (hasDays) {
    if (input.type !== 'work') {
      return { ok: false, error: 'सिर्फ़ काम की एंट्री में दिन और दर हो सकती है।' };
    }
    if (!Number.isSafeInteger(input.days) || input.days < 1 || input.days > 366) {
      return { ok: false, error: 'दिन 1 से 366 के बीच होने चाहिए।' };
    }
    if (!Number.isSafeInteger(input.rate) || input.rate <= 0 || input.rate > 10000000) {
      return { ok: false, error: 'रोज़ की दर सही संख्या होनी चाहिए।' };
    }
    if (!Number.isSafeInteger(input.days * input.rate) || input.days * input.rate !== input.amount) {
      return { ok: false, error: 'कुल राशि दिन × रोज़ की दर के बराबर होनी चाहिए।' };
    }
    normalizedDays = input.days;
    normalizedRate = input.rate;
  } else if (input.type !== 'work' &&
      (Object.prototype.hasOwnProperty.call(input, 'days') ||
       Object.prototype.hasOwnProperty.call(input, 'rate'))) {
    return { ok: false, error: 'सिर्फ़ काम की एंट्री में दिन और दर हो सकती है।' };
  }

  // 5. Site check (optional string)
  let normalizedSite = '';
  if (input.site !== undefined && input.site !== null) {
    if (typeof input.site !== 'string') {
      return { ok: false, error: 'Site must be a string if provided.' };
    }
    if (input.site.trim().length > 100) {
      return { ok: false, error: 'साइट का नाम 100 अक्षरों से ज़्यादा नहीं हो सकता।' };
    }
    normalizedSite = input.site.trim();
  }

  // 6. Note check (optional string)
  let normalizedNote = '';
  if (input.note !== undefined && input.note !== null) {
    if (typeof input.note !== 'string') {
      return { ok: false, error: 'Note must be a string if provided.' };
    }
    if (input.note.trim().length > 300) {
      return { ok: false, error: 'नोट 300 अक्षरों से ज़्यादा नहीं हो सकता।' };
    }
    normalizedNote = input.note.trim();
  }

  // 7. ID check
  if (Object.prototype.hasOwnProperty.call(input, 'id') &&
      (typeof input.id !== 'string' || input.id.trim().length === 0)) {
    return { ok: false, error: 'प्रविष्टि की पहचान खाली नहीं हो सकती।' };
  }

  // 8. createdAt check
  if (Object.prototype.hasOwnProperty.call(input, 'createdAt') &&
      input.createdAt !== undefined &&
      input.createdAt !== null &&
      (typeof input.createdAt !== 'string' || input.createdAt.trim().length === 0 ||
       Number.isNaN(Date.parse(input.createdAt)))) {
    return { ok: false, error: 'प्रविष्टि की समय जानकारी सही नहीं है।' };
  }

  const validatedEntry = {
    id: typeof input.id === 'string' && input.id.trim() ? input.id.trim() : generateId(),
    type: input.type,
    amount: input.amount,
    date: input.date,
    site: normalizedSite,
    note: normalizedNote,
    ...(normalizedHours !== undefined ? { hours: normalizedHours } : {}),
    ...(normalizedDays !== undefined ? { days: normalizedDays, rate: normalizedRate } : {}),
    createdAt: typeof input.createdAt === 'string' && input.createdAt.trim()
      ? input.createdAt.trim()
      : new Date().toISOString()
  };

  return { ok: true, entry: validatedEntry };
}

/**
 * Creates and validates a new ledger entry.
 *
 * @param {object} input
 * @returns {{ ok: true, entry: object } | { ok: false, error: string }}
 */
export function createEntry(input) {
  return validateEntry(input);
}

/**
 * Immutably adds an entry to an array of entries.
 *
 * @param {Array<object>} entries
 * @param {object} entry
 * @returns {Array<object>} New array with entry appended
 */
export function addEntry(entries = [], entry) {
  const current = Array.isArray(entries) ? entries : [];
  if (!entry) return [...current];
  return [...current, entry];
}

/**
 * Immutably updates an entry by ID with given changes.
 *
 * @param {Array<object>} entries
 * @param {string} id
 * @param {object} changes
 * @returns {Array<object>} New array with updated entry
 */
export function updateEntry(entries = [], id, changes = {}) {
  if (!Array.isArray(entries)) return [];
  return entries.map((item) => {
    if (item.id !== id) return item;
    let normalizedChanges = { ...changes };
    let clearAgreedDetails = false;
    const hasPair = item.type === 'work' &&
      Number.isSafeInteger(item.days) &&
      Number.isSafeInteger(item.rate);

    const hasAgreedDetailsChange =
      Object.prototype.hasOwnProperty.call(changes, 'days') ||
      Object.prototype.hasOwnProperty.call(changes, 'rate');
    if (
      hasPair &&
      Object.prototype.hasOwnProperty.call(changes, 'amount') &&
      !hasAgreedDetailsChange
    ) {
      // A manually overridden amount ends the agreed-days/rate record.
      delete normalizedChanges.days;
      delete normalizedChanges.rate;
      clearAgreedDetails = true;
    }

    if (Object.prototype.hasOwnProperty.call(normalizedChanges, 'days') ||
        Object.prototype.hasOwnProperty.call(normalizedChanges, 'rate')) {
      const nextDays = Object.prototype.hasOwnProperty.call(normalizedChanges, 'days')
        ? normalizedChanges.days
        : item.days;
      const nextRate = Object.prototype.hasOwnProperty.call(normalizedChanges, 'rate')
        ? normalizedChanges.rate
        : item.rate;
      if (nextDays === null || nextRate === null) {
        delete normalizedChanges.days;
        delete normalizedChanges.rate;
        clearAgreedDetails = true;
      } else {
        const days = nextDays ?? item.days;
        const rate = nextRate ?? item.rate;
        if (Number.isSafeInteger(days) && Number.isSafeInteger(rate)) {
          normalizedChanges.days = days;
          normalizedChanges.rate = rate;
          normalizedChanges.amount = days * rate;
        }
      }
    }

    const merged = {
      ...item,
      ...normalizedChanges,
      id: item.id, // ID remains immutable
      createdAt: item.createdAt // Creation timestamp preserved
    };
    if (clearAgreedDetails) {
      delete merged.days;
      delete merged.rate;
    }
    if (
      Object.prototype.hasOwnProperty.call(changes, 'hours') &&
      (changes.hours === null || changes.hours === undefined || changes.hours === '')
    ) {
      delete merged.hours;
    }
    const validated = validateEntry(merged);
    return validated.ok ? validated.entry : item;
  });
}

/**
 * Immutably removes an entry by ID.
 *
 * @param {Array<object>} entries
 * @param {string} id
 * @returns {Array<object>} New array with entry removed
 */
export function removeEntry(entries = [], id) {
  if (!Array.isArray(entries)) return [];
  return entries.filter((item) => item.id !== id);
}

/**
 * Internal helper to match an entry against optional filters.
 * Filter supports phonetic/script/honorific contractor matching via sitesMatch.
 *
 * @param {object} entry
 * @param {{ site?: string, dateRange?: { start: string, end: string } }} [filter]
 * @returns {boolean}
 */
function matchesFilter(entry, filter) {
  if (!filter) return true;

  if (filter.dateRange !== undefined && filter.dateRange !== null) {
    const { start, end } = filter.dateRange;
    if (
      typeof start !== 'string' ||
      typeof end !== 'string' ||
      !isValidCalendarDate(start) ||
      !isValidCalendarDate(end) ||
      start > end ||
      entry.date < start ||
      entry.date > end
    ) {
      return false;
    }
  }

  if (filter.site === undefined || filter.site === null) return true;
  const targetSite = String(filter.site).trim();
  if (!targetSite) return true;
  return sitesMatch(entry.site, targetSite);
}

/**
 * Filters entries by optional filter options.
 *
 * @param {Array<object>} entries
 * @param {{ site?: string, dateRange?: { start: string, end: string } }} [filter]
 * @returns {Array<object>}
 */
function filterEntries(entries = [], filter) {
  if (!Array.isArray(entries)) return [];
  if (
    !filter ||
    ((filter.site === undefined || filter.site === null) &&
      (filter.dateRange === undefined || filter.dateRange === null))
  ) {
    return entries;
  }
  return entries.filter((item) => matchesFilter(item, filter));
}

/**
 * Total earned: Sum of all 'work' entry amounts.
 *
 * @param {Array<object>} entries
 * @param {{ site?: string, dateRange?: { start: string, end: string } }} [filter]
 * @returns {number}
 */
export function totalEarned(entries = [], filter) {
  const list = filterEntries(entries, filter);
  return list.reduce((sum, item) => {
    return item.type === 'work' ? sum + item.amount : sum;
  }, 0);
}

/**
 * Total payments: Sum of all 'payment' entry amounts.
 *
 * @param {Array<object>} entries
 * @param {{ site?: string, dateRange?: { start: string, end: string } }} [filter]
 * @returns {number}
 */
export function totalPayments(entries = [], filter) {
  const list = filterEntries(entries, filter);
  return list.reduce((sum, item) => {
    return item.type === 'payment' ? sum + item.amount : sum;
  }, 0);
}

/**
 * Total advances: Sum of all 'advance' entry amounts.
 *
 * @param {Array<object>} entries
 * @param {{ site?: string, dateRange?: { start: string, end: string } }} [filter]
 * @returns {number}
 */
export function totalAdvances(entries = [], filter) {
  const list = filterEntries(entries, filter);
  return list.reduce((sum, item) => {
    return item.type === 'advance' ? sum + item.amount : sum;
  }, 0);
}

/**
 * Total received: payments + advances.
 * Advances are counted exactly once here.
 *
 * @param {Array<object>} entries
 * @param {{ site?: string, dateRange?: { start: string, end: string } }} [filter]
 * @returns {number}
 */
export function totalReceived(entries = [], filter) {
  return totalPayments(entries, filter) + totalAdvances(entries, filter);
}

/**
 * Pending balance = totalEarned - totalReceived.
 * Can be positive (money owed to worker), zero (settled),
 * or negative (advance exceeds earned wages).
 *
 * @param {Array<object>} entries
 * @param {{ site?: string, dateRange?: { start: string, end: string } }} [filter]
 * @returns {number}
 */
export function pending(entries = [], filter) {
  return totalEarned(entries, filter) - totalReceived(entries, filter);
}

/**
 * Count of DISTINCT calendar dates among work entries.
 * Two work entries on the same date count as 1 day worked.
 *
 * @param {Array<object>} entries
 * @param {{ site?: string, dateRange?: { start: string, end: string } }} [filter]
 * @returns {number}
 */
export function daysWorked(entries = [], filter) {
  const list = filterEntries(entries, filter);
  const agreedDateSet = new Set();
  let agreedDays = 0;
  for (const item of list) {
    if (item.type === 'work' && Number.isSafeInteger(item.days) && item.days > 0) {
      agreedDays += item.days;
      if (item.date) agreedDateSet.add(item.date);
    }
  }
  // One clear overlap rule: agreed day-count entries contribute their recorded
  // days; ordinary work entries do not add a second day on a date already
  // represented by an agreed entry.
  const ordinaryDistinctDates = new Set();
  for (const item of list) {
    if (item.type === 'work' && item.date &&
        (!Number.isSafeInteger(item.days) || item.days <= 0) &&
        !agreedDateSet.has(item.date)) {
      ordinaryDistinctDates.add(item.date);
    }
  }
  return agreedDays + ordinaryDistinctDates.size;
}

/**
 * Returns a new array of entries sorted by date descending.
 * Ties on date are sorted by createdAt descending.
 * Does not mutate the input array.
 *
 * @param {Array<object>} entries
 * @returns {Array<object>}
 */
export function sortedByDateDesc(entries = []) {
  if (!Array.isArray(entries)) return [];
  return [...entries].sort((a, b) => {
    if (a.date !== b.date) {
      return b.date.localeCompare(a.date);
    }
    const createdA = a.createdAt || '';
    const createdB = b.createdAt || '';
    return createdB.localeCompare(createdA);
  });
}

/**
 * Financial pending status indicator for human-friendly UI wording.
 * 
 * Returns:
 * {
 *   amount: number, // Positive magnitude of the pending or advance sum
 *   state: 'owed_to_worker' | 'settled' | 'advance_outstanding',
 *   rawAmount: number // Exact signed value (same as pending())
 * }
 *
 * @param {Array<object>} entries
 * @param {{ site?: string, dateRange?: { start: string, end: string } }} [filter]
 * @returns {{ amount: number, state: 'owed_to_worker' | 'settled' | 'advance_outstanding', rawAmount: number }}
 */
export function pendingStatus(entries = [], filter) {
  const balance = pending(entries, filter);
  if (balance > 0) {
    return {
      amount: balance,
      state: 'owed_to_worker',
      rawAmount: balance
    };
  }
  if (balance === 0) {
    return {
      amount: 0,
      state: 'settled',
      rawAmount: 0
    };
  }
  return {
    amount: Math.abs(balance),
    state: 'advance_outstanding',
    rawAmount: balance
  };
}

/**
 * Finds an existing entry that matches a candidate by type, amount, date, and site
 * (using sitesMatch when non-empty, or matching when both sites are empty).
 *
 * @param {Array<object>} entries
 * @param {object} candidate
 * @returns {object | null}
 */
export function findPossibleDuplicate(entries = [], candidate) {
  if (!Array.isArray(entries) || entries.length === 0 || !candidate || typeof candidate !== 'object') {
    return null;
  }

  const candType = candidate.type;
  const candAmount = Number(candidate.amount);
  const candDate = candidate.date;
  const candSite = typeof candidate.site === 'string' ? candidate.site.trim() : '';
  const candDays = candidate.days;
  const candRate = candidate.rate;

  if (!candType || !Number.isSafeInteger(candAmount) || candAmount <= 0 || !candDate) {
    return null;
  }

  return (
    entries.find((entry) => {
      if (!entry || entry.type !== candType || entry.amount !== candAmount || entry.date !== candDate) {
        return false;
      }
      if (entry.days !== candDays || entry.rate !== candRate) return false;
      const entrySite = typeof entry.site === 'string' ? entry.site.trim() : '';
      if (!candSite && !entrySite) return true;
      if (!candSite || !entrySite) return false;
      return sitesMatch(entrySite, candSite);
    }) || null
  );
}
