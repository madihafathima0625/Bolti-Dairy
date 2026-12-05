const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function normalizePeriodText(text) {
  if (typeof text !== 'string') return '';
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[फ़]/g, 'फ')
    .replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDate(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = DATE_PATTERN.exec(dateStr);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function formatDate(date) {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftDays(date, count) {
  return new Date(date.getTime() + count * 86400000);
}

const BOUNDARY = '(?:^|[\\s,;:!?।])';
const END_BOUNDARY = '(?=$|[\\s,;:!?।])';

const PERIOD_MATCHERS = [
  {
    name: 'today',
    regex: new RegExp(`${BOUNDARY}(?:आज|aaj|today)${END_BOUNDARY}`, 'i'),
  },
  {
    name: 'yesterday',
    regex: new RegExp(`${BOUNDARY}(?:कल|kal|yesterday)${END_BOUNDARY}`, 'i'),
  },
  {
    name: 'this-week',
    regex: new RegExp(
      `${BOUNDARY}(?:इस\\s+(?:हफ्ते|हफ़्ते|सप्ताह)|iss?\\s+(?:hafte|hafta|haftey)|this\\s+week)${END_BOUNDARY}`,
      'i'
    ),
  },
  {
    name: 'last-week',
    regex: new RegExp(
      `${BOUNDARY}(?:पिछले\\s+(?:हफ्ते|हफ़्ते|सप्ताह)|pichhle?\\s+(?:hafte|hafta|haftey)|last\\s+week)${END_BOUNDARY}`,
      'i'
    ),
  },
  {
    name: 'this-month',
    regex: new RegExp(
      `${BOUNDARY}(?:इस\\s+(?:महीने|माह)|iss?\\s+(?:mahine|maheene|maah)|this\\s+month)${END_BOUNDARY}`,
      'i'
    ),
  },
  {
    name: 'last-month',
    regex: new RegExp(
      `${BOUNDARY}(?:पिछले\\s+(?:महीने|माह)|pichhle?\\s+(?:mahine|maheene|maah)|last\\s+month)${END_BOUNDARY}`,
      'i'
    ),
  },
  {
    name: 'last-days',
    regex: new RegExp(
      `${BOUNDARY}(?:पिछले|pichhle?|last)\\s+(\\d+)\\s+(?:दिन|din|days?)${END_BOUNDARY}`,
      'i'
    ),
  },
];

const PERIOD_CUE_REGEX = new RegExp(
  `${BOUNDARY}(?:आज|कल|परसों|aaj|kal|parso|parson|today|yesterday|tomorrow)${END_BOUNDARY}` +
    `|${BOUNDARY}(?:इस|पिछले|पिछली|पिछला|अगले|आगामी|बीते|बीता|iss?|pichhle?|agale|previous)\\s+(?:\\d+\\s+)?(?:दिन|हफ्त\\S*|सप्ताह|महीने?|माह|साल|वर्ष|दिनों|तिमाही|din|haft\\S*|mahine?|maah|saal|week|month|year|day|quarter|साल|वर्ष)s?${END_BOUNDARY}` +
    `|${BOUNDARY}(?:this|last|next|past|previous)\\s+(?:\\d+\\s+)?(?:days?|weeks?|months?|years?|quarters?)${END_BOUNDARY}`,
  'i'
);

function getRange(kind, today, amount) {
  const weekday = today.getUTCDay();
  const mondayOffset = (weekday + 6) % 7;
  let start;
  let end;

  switch (kind) {
    case 'today':
      start = today;
      end = today;
      break;
    case 'yesterday':
      start = shiftDays(today, -1);
      end = start;
      break;
    case 'this-week':
      start = shiftDays(today, -mondayOffset);
      end = shiftDays(start, 6);
      break;
    case 'last-week':
      start = shiftDays(today, -mondayOffset - 7);
      end = shiftDays(start, 6);
      break;
    case 'this-month':
      start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
      end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0));
      break;
    case 'last-month':
      start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
      end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
      break;
    case 'last-days':
      start = shiftDays(today, -(amount - 1));
      end = today;
      break;
    default:
      return null;
  }

  const startStr = formatDate(start);
  const endStr = formatDate(end);
  if (!parseDate(startStr) || !parseDate(endStr)) return null;
  return { start: startStr, end: endStr };
}

/**
 * Resolves a spoken period phrase in local calendar dates.
 * The caller supplies the app's local-today value as YYYY-MM-DD.
 *
 * @param {string} phrase
 * @param {string} todayStr
 * @returns {{ start: string, end: string } | null}
 */
export function resolvePeriod(phrase, todayStr) {
  const normalized = normalizePeriodText(phrase);
  const today = parseDate(todayStr);
  if (!normalized || !today) return null;

  const matches = [];
  let unmatchedText = normalized;
  for (const { name, regex } of PERIOD_MATCHERS) {
    const globalRegex = new RegExp(regex.source, 'gi');
    const found = Array.from(normalized.matchAll(globalRegex));
    for (const match of found) {
      const amount = name === 'last-days' ? Number(match[1]) : undefined;
      if (name === 'last-days' && (!Number.isSafeInteger(amount) || amount < 1)) {
        return null;
      }
      matches.push({ name, amount });
    }
    unmatchedText = unmatchedText.replace(globalRegex, ' ');
  }
  if (matches.length !== 1 || PERIOD_CUE_REGEX.test(unmatchedText)) return null;
  return getRange(matches[0].name, today, matches[0].amount);
}

/**
 * Indicates whether a phrase appears to request a period, even if unsupported.
 *
 * @param {string} phrase
 * @returns {boolean}
 */
export function hasPeriodCue(phrase) {
  return PERIOD_CUE_REGEX.test(normalizePeriodText(phrase));
}
