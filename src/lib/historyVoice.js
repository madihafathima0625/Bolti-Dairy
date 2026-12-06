import { normalize, parseAmounts, parseUtterance } from './parser';
import { hasPeriodCue, resolvePeriod } from './periodResolver';
import { sitesMatch } from './siteMatch';

const HISTORY_CUES = /(?:इतिहास|हिस्ट्री|history|एंट्री|entries?|दिखाओ|दिखा|dikhao|show|only|just|sirf|keval|सिर्फ|केवल)/i;
const CLEAR_FILTERS = /(?:सब\s*(?:कुछ\s*)?दिखाओ|सभी\s*(?:एंट्री\s*)?दिखाओ|filter\s*हटाओ|filters?\s*(?:clear|reset)|clear\s*filters?|show\s*all)/i;
const SHOW_VERB = /(?:दिखाओ|दिखाइए|दिखा|खोलो|खोलिए|open|show|read|पढ़कर|पढ़\s+के|सुनाओ|dikhao|dikha|kholo|suno|sunao)/i;

export function parseShowCommand(text, todayStr) {
  const norm = normalize(text);
  if (!norm) return null;
  if (/^(?:read my history|read history|read my entries)$/i.test(norm)) return null;

  const parsed = parseUtterance(text, { today: todayStr });
  const hasAmount = parseAmounts(text).length > 0;
  const dateRange = parsed.dateRange || resolvePeriod(text, todayStr);
  const periodLength = dateRange &&
    /(?:पिछले|pichhle?|last)\s+\d+\s+(?:दिन|din|days?)/i.test(norm);
  if (hasAmount && !periodLength) return null;
  if (hasPeriodCue(text) && !dateRange) return null;

  if (
    /(?:हिसाब(?:\s+पर्ची)?|स्टेटमेंट|statement|hisaab).*?(?:दिखाओ|दिखाइए|दिखा|खोलो|खोलिए|show|open|read|dikhao|kholo)/i.test(norm)
  ) {
    return {
      screen: 'statement',
      kind: 'full-statement',
      site: parsed.site || '',
      dateRange,
    };
  }

  const homeCommand =
    /^(?:होम|घर)(?:\s+(?:पर\s+)?(?:जाओ|जाइए|चलो|खोलो|दिखाओ))?$|^(?:go\s+(?:to\s+)?home|open\s+home|home)$/i
      .test(norm);
  const balanceShow =
    /(?:बाकी|बकाया|balance|pending)/i.test(norm) && SHOW_VERB.test(norm);
  if (homeCommand || balanceShow) {
    return { screen: 'home', kind: 'balance' };
  }

  const hasHistoryCue =
    /(?:इतिहास|हिस्ट्री|history|एंट्री|entries?|सब\s+एंट्री|all\s+entries)/i.test(norm);
  const allEntriesCommand =
    /(?:सब(?:\s+कुछ)?\s+दिखाओ|सभी\s*(?:एंट्री\s*)?दिखाओ|filter\s*हटाओ|clear\s*filters?|show\s+all|सब\s+एंट्री|सभी\s+एंट्री|all\s+entries|show\s+entries|open\s+history|हिस्ट्री\s+खोल|इतिहास\s+खोल)/i
      .test(norm);
  const type = /(?:काम|मजदूरी|दिहाड़ी|कमाई|kamai|kamaya|kaam|\bwork(?:ed|s)?\b|\bwage?s?\b|\bearned\b)/i.test(norm)
    ? 'work'
    : /(?:मिले\s+पैसे|पैसे\s+मिले|भुगतान|पैसा\s+मिला|payments?|\bpaid\b|\breceived\b|paise?\s+mile)/i.test(norm)
      ? 'payment'
      : /(?:एडवांस|पेशगी|अग्रिम|\badvance\b)/i.test(norm)
        ? 'advance'
        : 'all';
  const typeEntryCommand = type !== 'all' && (
    SHOW_VERB.test(norm) || /(?:एंट्री|entries?|काम\s+की\s+एंट्री)/i.test(norm)
  );
  const site = parsed.site || '';

  if (!allEntriesCommand && !typeEntryCommand &&
      !(hasHistoryCue && SHOW_VERB.test(norm))) {
    return null;
  }

  return {
    screen: 'history',
    kind: type,
    clearFilters: type === 'all',
    filters: {
      ...(type !== 'all' ? { type } : {}),
      ...(site ? { site } : {}),
      ...(dateRange ? { period: 'custom', dateRange } : {}),
    },
  };
}

function getHistoryPeriod(text) {
  const norm = normalize(text);
  if (/(?:आज|aaj|today)/i.test(norm)) return 'today';
  if (/(?:पिछले\s+सात\s+दिन|पिछले\s+7\s+दिन|last\s+7\s+days|past\s+7\s+days|पिछले\s+हफ्ते|pichhle\s+hafte|इस\s+हफ्ते|is\s+hafte|last\s+week|this\s+week)/i.test(norm)) return 'week';
  if (/(?:पिछले\s+महीने|pichhle\s+mahine|last\s+month)/i.test(norm)) return 'last-month';
  if (/(?:इस\s+महीने|इस\s+माह|is\s+mahine|this\s+month)/i.test(norm)) return 'month';
  return null;
}

export function parseHistoryFilterCommand(text, todayStr) {
  const norm = normalize(text);
  if (!norm) return null;
  if (CLEAR_FILTERS.test(norm)) {
    return { clear: true, filters: { type: 'all', site: '', period: 'all', dateRange: null } };
  }

  const hasAmount = parseAmounts(text).some((amount) => !amount.followedByUnit);
  const filters = {};
  if (/(?:काम|मजदूरी|दिहाड़ी|कमाई|\bwork(?:ed|s)?\b|\bwage?s?\b|\bkaam\b)/i.test(norm)) {
    filters.type = 'work';
  } else if (/(?:भुगतान|पैसा\s+मिला|पैसे\s+मिले|\bpayments?\b|\bpaid\b|\breceived\b|\bmile\b)/i.test(norm)) {
    filters.type = 'payment';
  } else if (/(?:एडवांस|पेशगी|अग्रिम|\badvance\b)/i.test(norm)) {
    filters.type = 'advance';
  }

  const period = getHistoryPeriod(norm);
  if (period) filters.period = period;

  const parsed = parseUtterance(text, { today: todayStr });
  if (parsed.site) filters.site = parsed.site;

  if (hasAmount || !Object.keys(filters).length || !HISTORY_CUES.test(norm)) return null;
  return { clear: false, filters };
}

function previousDate(todayStr) {
  const [year, month, day] = todayStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}

export function resolveHistorySelection(entries, text, todayStr) {
  const norm = normalize(text);
  if (!norm) return null;

  let position = null;
  const isDeleteCommand = /(?:हटा|मिटा|delete|remove)/i.test(norm);
  if (/(?:latest|newest|सबसे नई|आखिरी\s+एंट्री|आख़िरी\s+एंट्री)/i.test(norm) ||
      (isDeleteCommand && /(?:आखिरी|आख़िरी)\s+(?:वाला|वाली)/i.test(norm))) {
    position = 0;
  } else if (/(?:आखिरी|आख़िरी|अंतिम|last)/i.test(norm)) {
    position = entries.length - 1;
  } else if (/(?:पहली|पहला|पहले|first|1st)/i.test(norm)) {
    position = 0;
  } else if (/(?:दूसरी|दूसरा|second|2nd)/i.test(norm)) {
    position = 1;
  } else if (/(?:तीसरी|तीसरा|third|3rd)/i.test(norm)) {
    position = 2;
  } else {
    const numericPosition = /(?:^|\s)(\d+)(?:वीं|वां|वाली|वाला|(?:st|nd|rd|th)\b)/i.exec(norm);
    if (numericPosition) position = Number(numericPosition[1]) - 1;
  }
  if (position !== null) {
    return { kind: 'position', matches: position >= 0 && position < entries.length ? [entries[position]] : [] };
  }

  const amounts = parseAmounts(text).filter((candidate) => candidate.raw !== 'दो');
  const isEditCommand = /(?:बदल|change|set|कर\s*दो|करो)/i.test(norm);
  const amountCue = /(?:वाली|वाला|वाले|रकम)/i.test(norm) ||
    (/(?:amount|अमाउंट)/i.test(norm) && !isEditCommand) ||
    (isEditCommand && amounts.length > 1);
  if (amountCue) {
    const amount = amounts.find((candidate) => !candidate.followedByUnit) || amounts[0];
    if (amount) {
      return {
        kind: 'amount',
        matches: entries.filter((entry) => entry.amount === amount.value),
      };
    }
  }

  if (/(?:आज|aaj|today|कल|kal|yesterday|\d{4}-\d{2}-\d{2})/i.test(norm)) {
    const date = /(?:कल|kal|yesterday)/i.test(norm)
      ? previousDate(todayStr)
      : /(?:आज|aaj|today)/i.test(norm)
        ? todayStr
        : /(\d{4}-\d{2}-\d{2})/.exec(norm)?.[1];
    if (date) {
      return { kind: 'date', matches: entries.filter((entry) => entry.date === date) };
    }
  }

  const parsed = parseUtterance(text, { today: todayStr });
  if (parsed.site) {
    return {
      kind: 'site',
      matches: entries.filter((entry) => entry.site && sitesMatch(entry.site, parsed.site)),
    };
  }
  return null;
}

export function parseHistoryEdit(text, todayStr) {
  const norm = normalize(text);
  if (!/(?:बदल|कर\s*दो|करो|change|set)/i.test(norm)) return null;
  const edits = {};

  if (/(?:तारीख|दिनांक|date)/i.test(norm)) {
    if (!/(?:आज|aaj|today|कल|kal|yesterday|\d{4}-\d{2}-\d{2})/i.test(norm)) return null;
    if (/(?:कल|kal|yesterday)/i.test(norm)) edits.date = previousDate(todayStr);
    else if (/(?:आज|aaj|today)/i.test(norm)) edits.date = todayStr;
    else edits.date = /(\d{4}-\d{2}-\d{2})/.exec(norm)?.[1];
    if (!edits.date) return null;
  } else if (/(?:ठेकेदार|साइट|contractor|site)/i.test(norm)) {
    const target = /(?:बदल(?:\s+करके|\s+के)?|change\s+to|set\s+to)\s+(.+?)\s*(?:कर\s*दो|करो)?$/i.exec(text);
    if (!target?.[1]) return null;
    edits.site = target[1].trim().replace(/[,.!?।]+$/g, '').trim();
  } else {
    const amounts = parseAmounts(text).filter((candidate) => (
      !candidate.followedByUnit &&
      !(candidate.raw === 'दो' && /(?:कर|change)\s+दो$/i.test(norm))
    ));
    if (!amounts.length) return null;
    edits.amount = amounts[amounts.length - 1].value;
  }

  return Object.keys(edits).length === 1 ? edits : null;
}
