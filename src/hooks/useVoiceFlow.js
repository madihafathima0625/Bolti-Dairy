/**
 * Bolti Diary — Conversational Voice Flow ("Partner Mode") & React Hook
 *
 * States: idle -> listening -> processing -> clarifying | confirming | answering -> saved
 * Plus `isSpeaking` flag: recognition NEVER starts while `isSpeaking` is true.
 * The first mic tap activates a session that loops until stopped or silent for 20 seconds.
 *
 * Privacy: Never console.logs transcripts or amounts.
 * Safety: Never saves an entry without explicit user confirmation (Confirm button,
 *         or spoken "yes" recognized by parseConfirmation for non-large amounts).
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  normalize,
  normalizeRecognitionText,
  parseUtterance,
  parseConfirmation,
  parseAmounts,
  parseAgreedWorkDetails,
} from '../lib/parser';
import {
  createEntry,
  addEntry,
  updateEntry,
  removeEntry,
  validateEntry,
  findPossibleDuplicate,
  totalEarned,
  totalReceived,
  totalAdvances,
  pendingStatus,
  daysWorked,
  sortedByDateDesc,
} from '../lib/ledger';
import { loadEntries, saveEntries, isPersistent, getStorageStatus } from '../lib/storage';
import { sitesMatch, resolveCanonicalSite } from '../lib/siteMatch';
import { filterHistoryEntries } from '../lib/history';
import {
  parseHistoryEdit,
  parseHistoryFilterCommand,
  parseShowCommand,
  resolveHistorySelection,
} from '../lib/historyVoice';
import {
  buildFullStatementSummary,
  buildFullStatementDetails,
} from '../lib/fullStatement';
import * as speechInput from '../lib/speechInput';
import * as speechOutput from '../lib/speechOutput';
import { formatCalendarDate, formatReadableDate } from '../lib/localDate';
import { showAndSpeak } from '../lib/showAndSpeak';
import { getLocale, getSpeechLang, t } from '../i18n';

const VISIBLE_WARNINGS = new Set([
  'date_assumed_yesterday',
  'date_assumed_past',
  'no_currency_word',
  'large_amount',
  'possible_duplicate',
]);

const SESSION_SILENCE_MS = 20000;
const SPEECH_RECOGNITION_ECHO_DELAY_MS = 400;
const NO_VOICE_RETRY_DELAY_MS = 500;
const END_RESTART_DELAY_MS = 0;

/**
 * Returns local calendar date string 'YYYY-MM-DD'.
 */
export function getLocalTodayStr(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Detects spoken stop/end-conversation commands ("रुको", "बस", "cancel").
 */
export function isStopCommand(text) {
  const norm = normalize(text);
  if (!norm) return false;
  return /^(?:रुको|रुक जाओ|बस|बस करो|cancel|stop|बंद करो)$/i.test(norm);
}

const SMALL_NUMBER_WORDS = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह',
  'अठारह', 'उन्नीस', 'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस',
  'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस', 'तीस', 'इकतीस', 'बत्तीस',
  'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस',
  'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास', 'पचास', 'इक्यावन', 'बावन',
  'तिरेपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ', 'साठ',
  'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ',
  'उनहत्तर', 'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर',
  'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी', 'अस्सी', 'इक्यासी', 'बयासी',
  'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे',
  'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
];

function numberWordsUnderHundred(value) {
  return SMALL_NUMBER_WORDS[value];
}

function numberToHindiWords(value) {
  if (!Number.isSafeInteger(value) || value < 0) return String(value);
  if (value < 100) return numberWordsUnderHundred(value);
  if (value < 1000) {
    const hundreds = Math.floor(value / 100);
    const remainder = value % 100;
    return `${numberWordsUnderHundred(hundreds)} सौ${remainder ? ` ${numberToHindiWords(remainder)}` : ''}`;
  }

  const scales = [
    [10000000, 'करोड़'],
    [100000, 'लाख'],
    [1000, 'हज़ार'],
  ];
  for (const [scale, label] of scales) {
    if (value >= scale) {
      const quotient = Math.floor(value / scale);
      const remainder = value % scale;
      return `${numberToHindiWords(quotient)} ${label}${remainder ? ` ${numberToHindiWords(remainder)}` : ''}`;
    }
  }
  return String(value);
}

function getNavigationCommand(text) {
  const norm = normalize(text);
  if (/(?:काम\s+किया|मजदूरी|रुपये|रुपए|दिए|मिले|एडवांस|\bwork(?:ed)?\b|\brupees\b|\bpaid\b|\badvance\b)/i.test(norm)) return null;
  if (/^(?:होम|घर|होम दिखाओ|होम पे चलो|होम पर चलो|होम पर जाओ|होम स्क्रीन|मुख्य स्क्रीन|home|go\s+home|go\s+to\s+home|open\s+home|home\s+screen|main\s+screen)$/i.test(norm) || /होम\s+(?:खोल|दिख|चल|जाओ)/i.test(norm)) return 'home';
  if (/^(?:हिस्ट्री दिखाओ|इतिहास दिखाओ|इतिहास खोलो|इतिहास|history|show\s+history|open\s+history|view\s+history)$/i.test(norm) || /(?:इतिहास|हिस्ट्री)\s+(?:खोल|दिख|देख)/i.test(norm)) return 'history';
  if (/^(?:स्टेटमेंट दिखाओ|हिसाब पर्ची दिखाओ|हिसाब पर्ची खोलो|स्टेटमेंट|हिसाब पर्ची|statement|show\s+statement|open\s+statement|wage\s+statement)$/i.test(norm) || /(?:हिसाब\s+पर्ची|स्टेटमेंट)\s+(?:खोल|दिख|देख)/i.test(norm)) return 'statement';
  return null;
}

function getHistoryCount(text) {
  const norm = normalize(text);
  if (/^(?:आखिरी|आख़िरी)\s+तीन\s+एंट्री\s+बताओ$/i.test(norm) || /^(?:tell\s+(?:me\s+)?(?:the\s+)?)?last\s+(?:3|three)\s+entr(?:y|ies)$/i.test(norm)) return 3;
  if (/^(?:आखिरी|आख़िरी)\s+एंट्री\s+बताओ$/i.test(norm) || /^(?:tell\s+(?:me\s+)?(?:the\s+)?)?last\s+entry$/i.test(norm)) return 1;
  return 0;
}

const QUERY_PROMPTS = {
  query_earned: 'कितनी कमाई हुई',
  query_received: 'कितने पैसे मिले',
  query_pending: 'कितने पैसे बाकी हैं',
  query_days: 'कितने दिन काम किया',
  query_last_advance: 'पिछली बार कितना एडवांस लिया',
  query_ranking: 'किस ठेकेदार से सबसे ज्यादा बाकी है',
  query_full_statement: 'पूरा हिसाब बताओ',
};

function isQueryIntent(intent) {
  return typeof intent === 'string' && intent.startsWith('query_');
}

function isQueryFollowUp(text) {
  return /^(?:और|aur|and)(?:\s|$)/i.test(normalize(text));
}

function parseHistoryConfirmation(text) {
  const norm = normalize(text);
  if (/^(?:हाँ|हां|haan|han|yes)$/i.test(norm)) return 'yes';
  if (/^(?:नहीं|नही|ना|no)$/i.test(norm)) return 'no';
  return null;
}

function getPeriodFilter(text) {
  const norm = normalize(text);
  if (/(?:आज|aaj|today)/.test(norm)) return 'today';
  if (/(?:पिछले\s+सात|आठ|सप्ताह|7\s+दिन|this\s+week|last\s+week|last\s+7\s+days)/.test(norm)) return 'week';
  if (/(?:पिछले\s+महीने|last\s+month)/.test(norm)) return 'last-month';
  if (/(?:इस\s+महीने|इस\s+माह|this\s+month|month)/.test(norm)) return 'month';
  return null;
}

/**
 * Tiny follow-up parser for ambiguous intent replies ("कमाई हुई या पैसे मिले?").
 * Reuses existing cue words: कमाई/काम -> work, मिले/पैसे -> payment, एडवांस/पेशगी -> advance.
 */
export function parseIntentFollowUp(text) {
  const norm = normalize(text);
  if (!norm) return null;
  if (/(?:^|\s)(?:एडवांस|एडवान्स|अग्रिम|पेशगी|advance)(?=\s|$)/i.test(norm)) {
    return 'advance';
  }
  if (/(?:^|\s)(?:कमाई|काम|दिहाड़ी|दिहाडी|मजदूरी|हाजिरी|kaam|work)(?=\s|$)/i.test(norm)) {
    return 'work';
  }
  if (/(?:^|\s)(?:मिले|मिला|मिली|पैसे|पैसा|भुगतान|पेमेंट|payment|mila|mile)(?=\s|$)/i.test(norm)) {
    return 'payment';
  }
  return null;
}

/**
 * Formats a YYYY-MM-DD date into natural Hindi or English for speech readback.
 */
function formatDateForSpeech(dateStr, todayStr, locale = getLocale()) {
  return formatReadableDate(dateStr, todayStr, locale);
}

/**
 * Builds spoken readback text for a confirmation draft, including relevant warnings.
 */
export function buildReadbackText(draft, warnings = [], todayStr, locale = getLocale()) {
  const isEn = locale === 'en';
  const dateWord = formatDateForSpeech(draft.date, todayStr, locale);
  const site = (draft.site || '').trim();
  let base = '';

  if (draft.type === 'work') {
    if (Number.isSafeInteger(draft.days) && Number.isSafeInteger(draft.rate)) {
      base = t('readback_agreed_work', {
        date: dateWord,
        days: draft.days,
        rate: isEn ? draft.rate : numberToHindiWords(draft.rate),
        amount: isEn ? draft.amount : numberToHindiWords(draft.amount),
      });
    } else {
      base = site
        ? t('readback_work', {
          date: dateWord,
          site: t('readback_work_site_prefix', { site }),
          amount: draft.amount,
        })
        : t('readback_work_no_site', { date: dateWord, amount: draft.amount });
    }
  } else if (draft.type === 'payment') {
    base = site
      ? t('readback_payment', {
        site: t('readback_payment_site_prefix', { site }),
        date: dateWord,
        amount: draft.amount,
      })
      : t('readback_payment_no_site', { date: dateWord, amount: draft.amount });
  } else {
    base = t('readback_advance', { date: dateWord, amount: draft.amount });
  }

  const spokenWarnings = [];
  if (warnings.includes('large_amount')) {
    spokenWarnings.push(t('warning_large_amount', { amount: draft.amount }));
  }
  if (warnings.includes('date_assumed_yesterday')) {
    spokenWarnings.push(t('warning_date_assumed_yesterday'));
  } else if (warnings.includes('date_assumed_past')) {
    spokenWarnings.push(t('warning_date_assumed_past'));
  }
  if (warnings.includes('no_currency_word')) {
    spokenWarnings.push(t('warning_no_currency_word'));
  }
  if (warnings.includes('possible_duplicate')) {
    spokenWarnings.push(t('warning_possible_duplicate'));
  }

  return spokenWarnings.length > 0 ? `${base} ${spokenWarnings.join(' ')}` : base;
}

/**
 * Builds answer text for query_* intents using ledger selectors.
 * Site and date-range filters are passed through to the existing ledger selectors.
 */
export function buildQueryAnswer(intent, entries, site, dateRange = null) {
  const cleanSite = typeof site === 'string' ? site.trim() : '';
  const list = Array.isArray(entries) ? entries : [];
  const range = dateRange &&
    typeof dateRange.start === 'string' &&
    typeof dateRange.end === 'string'
    ? dateRange
    : null;
  const withRange = (answer) => range
    ? `${answer} ${t('query_period_range', { start: range.start, end: range.end })}`
    : answer;
  const inRange = (entry) =>
    !range || (entry.date >= range.start && entry.date <= range.end);
  const scopedEntries = list.filter((entry) =>
    inRange(entry) && (!cleanSite || sitesMatch(entry?.site, cleanSite))
  );
  const filter = {
    ...(cleanSite ? { site: cleanSite } : {}),
    ...(range ? { dateRange: range } : {}),
  };
  const isFinancialQuery =
    intent === 'query_earned' ||
    intent === 'query_received' ||
    intent === 'query_pending' ||
    intent === 'query_days' ||
    intent === 'query_last_advance' ||
    intent === 'query_ranking';

  if (range && scopedEntries.length === 0) {
    return withRange(t(cleanSite ? 'query_period_empty_site' : 'query_period_empty', {
      site: cleanSite,
    }));
  }

  if (cleanSite && isFinancialQuery && scopedEntries.length === 0) {
    return t('query_site_not_found', { site: cleanSite });
  }

  if (cleanSite && isFinancialQuery) {
    const matchedEntry = scopedEntries.find((entry) => sitesMatch(entry?.site, cleanSite));

    if (!matchedEntry) {
      return t('query_site_not_found', { site: cleanSite });
    }

    const displaySite = (matchedEntry.site || '').trim() || cleanSite;

    switch (intent) {
      case 'query_earned': {
        const earned = totalEarned(list, filter);
        return earned === 0
          ? withRange(t('query_site_earned_zero', { site: displaySite }))
          : withRange(t('query_site_earned_answer', { site: displaySite, amount: earned }));
      }
      case 'query_received': {
        const received = totalReceived(list, filter);
        return received === 0
          ? withRange(t('query_site_received_zero', { site: displaySite }))
          : withRange(t('query_site_received_answer', { site: displaySite, amount: received }));
      }
      case 'query_pending': {
        const status = pendingStatus(list, filter);
        if (status.state === 'owed_to_worker') {
          return withRange(t('query_site_pending_owed', { site: displaySite, amount: status.amount }));
        }
        if (status.state === 'advance_outstanding') {
          return withRange(t('query_site_pending_advance', { site: displaySite, amount: status.amount }));
        }
        return withRange(t('query_site_pending_settled', { site: displaySite }));
      }
      case 'query_days': {
        const days = daysWorked(list, filter);
        return days === 0
          ? withRange(t('query_site_days_zero', { site: displaySite }))
          : withRange(t('query_site_days_answer', { site: displaySite, days }));
      }
      case 'query_last_advance':
        break;
      case 'query_ranking':
        break;
    }
  }

  switch (intent) {
    case 'query_earned': {
      const earned = totalEarned(list, filter);
      return earned === 0
        ? withRange(t('query_earned_zero'))
        : withRange(t('query_earned_answer', { amount: earned }));
    }
    case 'query_received': {
      const received = totalReceived(list, filter);
      return received === 0
        ? withRange(t('query_received_zero'))
        : withRange(t('query_received_answer', { amount: received }));
    }
    case 'query_pending': {
      const status = pendingStatus(list, filter);
      if (status.state === 'owed_to_worker') {
        return withRange(t('query_pending_owed', { amount: status.amount }));
      }
      if (status.state === 'advance_outstanding') {
        return withRange(t('query_pending_advance', { amount: status.amount }));
      }
      return withRange(t('query_pending_settled'));
    }
    case 'query_days': {
      const days = daysWorked(list, filter);
      return days === 0
        ? withRange(t('query_days_zero'))
        : withRange(t('query_days_answer', { days }));
    }
    case 'query_last_advance': {
      const lastAdvance = sortedByDateDesc(scopedEntries)
        .find((entry) => entry.type === 'advance');
      return withRange(lastAdvance
        ? t('query_last_advance_answer', { amount: lastAdvance.amount })
        : t('query_last_advance_zero'));
    }
    case 'query_ranking': {
      const groups = [];
      for (const entry of scopedEntries) {
        const entrySite = typeof entry.site === 'string' ? entry.site.trim() : '';
        const existing = groups.find((group) => (
          entrySite
            ? group.site && sitesMatch(group.site, entrySite)
            : !group.site
        ));
        if (existing) {
          existing.entries.push(entry);
        } else {
          groups.push({ site: entrySite, entries: [entry] });
        }
      }

      const ranked = groups
        .map((group) => {
          const groupFilter = group.site
            ? { site: group.site, ...(range ? { dateRange: range } : {}) }
            : range
              ? { dateRange: range }
              : undefined;
          const groupEntries = group.site ? list : group.entries;
          return {
            site: group.site,
            amount: pendingStatus(groupEntries, groupFilter).rawAmount,
          };
        })
        .filter((group) => group.amount > 0)
        .sort((a, b) => b.amount - a.amount || a.site.localeCompare(b.site));

      if (ranked.length === 0) {
        return withRange(t('query_ranking_zero'));
      }

      const highest = ranked[0].amount;
      const leaders = ranked
        .filter((group) => group.amount === highest)
        .map((group) => group.site || t('query_site_unnamed'));
      return withRange(t('query_ranking_answer', {
        sites: leaders.join(` ${t('list_conjunction')} `),
        amount: highest,
      }));
    }
    default:
      return t('clarify_intent_unclear');
  }
}

/**
 * Builds a saved confirmation message using pendingStatus.
 */
function buildSavedMessage(type, nextEntries) {
  const status = pendingStatus(nextEntries);
  if (status.state === 'settled') {
    return t('saved_settled');
  }
  if (status.state === 'advance_outstanding') {
    return t('saved_advance_outstanding', { pending: status.amount });
  }
  const key = type === 'payment' ? 'saved_payment' : type === 'advance' ? 'saved_advance' : 'saved_work';
  return t(key, { pending: status.amount });
}

/**
 * Pure/headless Conversational Voice Flow controller.
 */
export function createVoiceFlowController(deps = {}) {
  const speechIn = deps.speechInput || speechInput;
  const speechOut = deps.speechOutput || speechOutput;
  const storageApi = deps.storage || { loadEntries, saveEntries, isPersistent, getStorageStatus };
  const getToday = deps.getToday || (() => getLocalTodayStr());
  const getActiveLocale = deps.getLocale || (() => getLocale());
  const getActiveSpeechLang = () => getSpeechLang(getActiveLocale());
  const autoListen = deps.autoListen !== undefined ? deps.autoListen : true;
  const noVoiceDelayMs = deps.noVoiceDelayMs !== undefined
    ? deps.noVoiceDelayMs
    : NO_VOICE_RETRY_DELAY_MS;
  const echoDelayMs = deps.echoDelayMs !== undefined
    ? deps.echoDelayMs
    : SPEECH_RECOGNITION_ECHO_DELAY_MS;
  const onChange = deps.onChange || (() => {});
  const getWelcomeLines = deps.getWelcomeLines || (() => [t('partner_greeting')]);
  const getRetryExample = deps.getRetryExample || (() => t('onboarding_home_example_1'));
  const onNavigate = deps.onNavigate || (() => {});
  const onHistoryFilter = deps.onHistoryFilter || (() => {});
  const getHistoryFilters = deps.getHistoryFilters || (() => ({
    type: 'all',
    site: '',
    period: 'all',
  }));
  const onStatementFilter = deps.onStatementFilter || (() => {});
  const onUpdateEntry = deps.onUpdateEntry || (() => {});
  const onDeleteEntry = deps.onDeleteEntry || (() => {});
  const onVoiceDeleteRequest = deps.onVoiceDeleteRequest || (() => {});
  const onVoiceDeleteEnd = deps.onVoiceDeleteEnd || (() => {});
  const onVoiceEditRequest = deps.onVoiceEditRequest || (() => {});
  const onVoiceEditEnd = deps.onVoiceEditEnd || (() => {});
  const onHistorySelection = deps.onHistorySelection || (() => {});

  const speechSupported = speechIn.isSupported();
  const initialEntries = storageApi.loadEntries();
  const persistent = storageApi.isPersistent();
  const storageStatus = storageApi.getStorageStatus?.() || {
    corrupt: false,
    droppedInvalidCount: 0,
    corruptCopySaved: null,
  };

  let epoch = 0;
  let draftSequence = 0;
  let activeDraftToken = null;
  let lastConfirmedDraftToken = null;
  let isConfirmingSave = false;
  let lastQueryContext = null;
  let pendingFullStatement = null;
  let historyReadContext = null;
  let pendingHistorySelection = null;
  let selectedHistoryEntry = null;
  let historyUndoTimer = null;
  let silenceTimer = null;
  let restartTimer = null;
  let wakeLock = null;
  let wakeLockGeneration = 0;
  let greetingInProgress = false;

  let state = {
    flowState: 'idle', // 'idle' | 'listening' | 'processing' | 'clarifying' | 'confirming' | 'answering' | 'saved' | 'error'
    listenContext: 'utterance', // 'utterance' | 'confirm' | 'clarify' | 'after_save'
    isSpeaking: false,
    speakingText: '',
    hasGreeted: false,
    silenceRetries: 0,
    recognitionFailures: 0,
    typedFallbackOffered: false,
    entries: initialEntries,
    storageStatus,
    persistent,
    speechSupported,
    noHindiVoice: false,
    showTypedFallback: !speechSupported,
    interimText: '',
    lastTranscript: '',
    lastInterimTranscript: '',
    lastFinalTranscript: '',
    lastParsedIntent: null,
    lastNeedsClarification: null,
    lastSpeechErrorCode: null,
    draft: null,
    warnings: [],
    clarification: null,
    answerText: '',
    fullStatementActive: false,
    errorCode: null,
    errorText: speechSupported ? '' : t('error_unsupported'),
    isEditing: false,
    reaskCount: 0,
    sessionActive: false,
    editAmountPending: false,
    largeConfirmStage: 0,
    partnerAction: null,
  };

  function emit() {
    onChange({ ...state });
  }

  function setState(patch) {
    state = { ...state, ...patch };
    emit();
  }

  function waitMs(ms) {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function clearSessionSilenceTimer() {
    if (silenceTimer !== null) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  }

  function clearRestartTimer() {
    if (restartTimer !== null) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
  }

  function armSessionSilenceTimer() {
    if (!state.sessionActive || silenceTimer !== null) return;
    silenceTimer = setTimeout(() => {
      silenceTimer = null;
      if (state.sessionActive) stopConversation();
    }, SESSION_SILENCE_MS);
  }

  function resetSessionSilenceTimer() {
    clearSessionSilenceTimer();
    armSessionSilenceTimer();
  }

  async function requestWakeLock() {
    if (typeof navigator === 'undefined' || wakeLock) return;
    const requestGeneration = wakeLockGeneration;
    try {
      const wakeLockApi = navigator.wakeLock;
      if (!wakeLockApi?.request) return;
      const requestedLock = await wakeLockApi.request('screen');
      if (!state.sessionActive || requestGeneration !== wakeLockGeneration) {
        await requestedLock.release();
        return;
      }
      wakeLock = requestedLock;
    } catch {
      // Wake Lock is an optional browser capability.
    }
  }

  async function releaseWakeLock() {
    wakeLockGeneration += 1;
    const lock = wakeLock;
    wakeLock = null;
    if (!lock) return;
    try {
      await lock.release();
    } catch {
      // Wake Lock is an optional browser capability.
    }
  }

  async function speakTextInParts(textOrParts, { listenAfter = false, context = 'utterance' } = {}) {
    const parts = Array.isArray(textOrParts)
      ? textOrParts.map((part) => (typeof part === 'string' ? part.trim() : '')).filter(Boolean)
      : typeof textOrParts === 'string'
        ? textOrParts.match(/[^।!?]+[।!?]?/g)?.map((part) => part.trim()).filter(Boolean) || []
        : [];
    if (parts.length === 0) return { spoken: false };

    const myEpoch = epoch;
    let result = { spoken: false };
    for (let index = 0; index < parts.length; index += 1) {
      result = await speakAndMaybeListen(parts[index], {
        listenAfter: listenAfter && index === parts.length - 1,
        context,
      });
      if (myEpoch !== epoch) return result;
    }
    return result;
  }

  /**
   * Speaks text, waits for the speech promise to resolve BEFORE doing anything else,
   * and optionally auto-starts listening afterwards.
   * Never starts listening if `epoch` changed (user cancelled/stopped) or `isSpeaking` is true.
   */
  async function speakAndMaybeListen(
    text,
    { listenAfter = false, forceListen = false, context = 'utterance' } = {}
  ) {
    const myEpoch = epoch;
    const shouldListen = forceListen || (listenAfter && (autoListen || state.sessionActive));

    if (!text) {
      if (shouldListen && state.speechSupported && myEpoch === epoch) {
        startListening({ context });
      }
      return { spoken: false };
    }

    // Stop any recognition still unwinding from its final result before speech starts.
    speechIn.abort();
    if (state.flowState === 'listening') {
      setState({ flowState: 'idle' });
    }

    setState({
      isSpeaking: true,
      speakingText: text,
    });

    const res = await speechOut.speak(text, { lang: getActiveSpeechLang() });

    if (myEpoch !== epoch) {
      return res;
    }

    const noVoice = Boolean(res && res.reason === 'no_voice');
    setState({
      isSpeaking: false,
      ...(noVoice ? { noHindiVoice: true } : {}),
    });

    if (shouldListen && state.speechSupported) {
      if (noVoice && noVoiceDelayMs > 0) {
        await waitMs(noVoiceDelayMs);
        if (myEpoch !== epoch) return res;
      }
      await waitMs(echoDelayMs);
      if (myEpoch !== epoch) return res;
      if (!state.isSpeaking && !state.isEditing) {
        armSessionSilenceTimer();
        startListening({ context });
      }
    }

    return res;
  }

  function clearHistoryUndoTimer() {
    if (historyUndoTimer !== null) {
      clearTimeout(historyUndoTimer);
      historyUndoTimer = null;
    }
  }

  function currentHistoryFilters() {
    const filters = getHistoryFilters() || {};
    return {
      type: filters.type || 'all',
      site: filters.site || '',
      period: filters.period || 'all',
      dateRange: filters.dateRange || null,
    };
  }

  function historyEntrySpeech(entry, numericAmount = false) {
    const activeLocale = getActiveLocale();
    const isEn = activeLocale === 'en';
    const typeKey = entry.type === 'payment'
      ? 'history_type_payment'
      : entry.type === 'advance'
        ? 'history_type_advance'
        : 'history_type_work';
    const relativeDate = formatDateForSpeech(entry.date, getToday(), activeLocale);
    const date = relativeDate === entry.date
      ? formatCalendarDate(entry.date, { locale: activeLocale })
      : relativeDate;
    return t('history_voice_entry', {
      type: t(typeKey),
      amount: numericAmount || isEn ? entry.amount : numberToHindiWords(entry.amount),
      site: entry.site || t('history_voice_no_site'),
      date,
    });
  }

  async function speakHistoryReadPage() {
    if (!historyReadContext) return;
    const context = historyReadContext;
    const page = context.entries.slice(context.offset, context.offset + context.pageSize);
    if (!page.length) {
      historyReadContext = null;
      await speakAndMaybeListen(t('history_voice_read_done'), {
        listenAfter: true,
        context: 'history_read',
      });
      return;
    }

    const nextOffset = context.offset + page.length;
    const parts = [
      ...(context.offset === 0 ? context.prefixParts || [] : []),
      ...page.map((entry) => historyEntrySpeech(entry)),
    ];
    const hasMoreEntries = nextOffset < context.entries.length;
    if (context.offerMore && (!context.onlyOfferWhenMore || hasMoreEntries)) {
      parts.push(t('history_voice_more_offer'));
      historyReadContext = { ...context, offset: nextOffset };
    } else {
      historyReadContext = null;
    }
    clearSessionSilenceTimer();
    await speakTextInParts(parts, {
      listenAfter: true,
      context: 'history_read',
    });
  }

  async function showHistoryCommand(command) {
    const actionEpoch = epoch;
    clearSessionSilenceTimer();
    const filters = {
      ...(command.clearFilters
        ? { type: 'all', site: '', period: 'all', dateRange: null }
        : currentHistoryFilters()),
      ...command.filters,
    };
    if (filters.site) filters.site = resolveCanonicalSite(filters.site, state.entries);

    historyReadContext = null;
    pendingHistorySelection = null;
    selectedHistoryEntry = null;
    lastQueryContext = null;
    onNavigate('history');
    onHistoryFilter(filters);
    await waitMs(0);
    if (actionEpoch !== epoch) return;

    const visible = filterHistoryEntries(state.entries, filters, getToday());
    if (!visible.length) {
      await speakAndMaybeListen(t('history_voice_no_matching_entries'), {
        listenAfter: true,
        context: 'utterance',
      });
      return;
    }

    const prefixParts = [];
    if (command.kind === 'work') {
      prefixParts.push(t('history_voice_show_earned', { amount: totalEarned(visible) }));
    } else if (command.kind === 'payment') {
      prefixParts.push(t('history_voice_show_received', { amount: totalReceived(visible) }));
    } else if (command.kind === 'advance') {
      prefixParts.push(t('history_voice_show_advances', { amount: totalAdvances(visible) }));
    }
    prefixParts.push(t('history_voice_show_count', { count: visible.length }));

    historyReadContext = {
      entries: visible,
      offset: 0,
      pageSize: 5,
      offerMore: visible.length > 5,
      onlyOfferWhenMore: true,
      prefixParts,
    };
    await speakHistoryReadPage();
  }

  async function showFullStatement(site, dateRange, { navigate = true } = {}) {
    const actionEpoch = epoch;
    const canonicalSite = site ? resolveCanonicalSite(site, state.entries) : '';
    if (navigate) {
      onNavigate('statement');
      onStatementFilter({
        site: canonicalSite,
        period: dateRange ? 'custom' : 'all',
        dateRange: dateRange || null,
      });
    }
    await waitMs(0);
    if (actionEpoch !== epoch) return;

    const summary = buildFullStatementSummary(state.entries, {
      site: canonicalSite,
      dateRange,
    });
    clearSessionSilenceTimer();
    pendingFullStatement = summary;
    lastQueryContext = {
      intent: 'query_full_statement',
      site: canonicalSite || null,
      dateRange: dateRange || null,
    };
    setState({
      flowState: 'answering',
      listenContext: 'utterance',
      answerText: summary.spokenText,
      fullStatementActive: true,
      draft: null,
      warnings: [],
      clarification: null,
    });
    const summaryEpoch = epoch;
    await speakTextInParts(summary.spokenParts, { listenAfter: true });
    if (!summary.hasRecords && summaryEpoch === epoch && state.sessionActive) {
      armSessionSilenceTimer();
    }
  }

  async function showHomeBalance() {
    const actionEpoch = epoch;
    clearSessionSilenceTimer();
    historyReadContext = null;
    lastQueryContext = null;
    onNavigate('home');
    await waitMs(0);
    if (actionEpoch !== epoch) return;
    const answer = buildQueryAnswer('query_pending', state.entries);
    setState({
      flowState: 'answering',
      listenContext: 'utterance',
      answerText: answer,
      fullStatementActive: false,
      clarification: null,
    });
    await speakAndMaybeListen(answer, {
      listenAfter: true,
      context: 'utterance',
    });
  }

  async function speakHistorySelectionChoices(matches) {
    const parts = matches.map((entry, index) => (
      t('history_voice_choice', {
        number: getActiveLocale() === 'en' ? index + 1 : numberToHindiWords(index + 1),
        entry: historyEntrySpeech(entry),
      })
    ));
    parts.push(t('history_voice_choose'));
    clearSessionSilenceTimer();
    await speakTextInParts(parts, {
      listenAfter: true,
      context: 'history_selection',
    });
  }

  async function beginHistoryAction(kind, entry, changes = null) {
    onNavigate('history');
    clearSessionSilenceTimer();
    if (kind === 'delete') {
      onVoiceDeleteRequest(entry.id);
      setState({
        partnerAction: { kind: 'delete', entry, changes: null },
        flowState: 'confirming',
        listenContext: 'partner_action',
        reaskCount: 0,
      });
      await speakAndMaybeListen(
        `${historyEntrySpeech(entry, true)} ${t('history_voice_delete_confirm')}`,
        { listenAfter: true, context: 'partner_action' }
      );
      return;
    }

    const normalizedChanges = { ...changes };
    if (normalizedChanges.site) {
      normalizedChanges.site = resolveCanonicalSite(normalizedChanges.site, state.entries);
    }
    const validation = validateEntry({ ...entry, ...normalizedChanges });
    if (!validation.ok) {
      await speakAndMaybeListen(t('history_voice_edit_invalid'), {
        listenAfter: true,
        context: 'utterance',
      });
      return;
    }

    const duplicate = findPossibleDuplicate(
      state.entries.filter((item) => item.id !== entry.id),
      validation.entry
    );
    const field = Object.keys(normalizedChanges)[0];
    const oldValue = entry[field];
    const newValue = normalizedChanges[field];
    const oldDisplay = field === 'date'
      ? formatDateForSpeech(oldValue, getToday(), getActiveLocale())
      : oldValue;
    const newDisplay = field === 'date'
      ? formatDateForSpeech(newValue, getToday(), getActiveLocale())
      : newValue;
    const prompt = t(`history_voice_edit_confirm_${field}`, {
      oldValue: oldDisplay,
      newValue: newDisplay,
    });

    onVoiceEditRequest(entry.id, normalizedChanges);
    setState({
      partnerAction: {
        kind: 'edit',
        entry,
        changes: normalizedChanges,
        duplicate: Boolean(duplicate),
      },
      flowState: 'confirming',
      listenContext: 'partner_action',
      reaskCount: 0,
    });
    await speakAndMaybeListen(
      `${prompt}${duplicate ? ` ${t('history_voice_edit_duplicate')}` : ''}`,
      { listenAfter: true, context: 'partner_action' }
    );
  }

  function stopConversation() {
    const hadVoiceEdit = state.partnerAction?.kind === 'edit';
    const hadVoiceDelete = state.partnerAction?.kind === 'delete';
    const pendingUndoAction = state.partnerAction?.kind === 'undo'
      ? state.partnerAction
      : null;
    epoch += 1;
    lastQueryContext = null;
    pendingFullStatement = null;
    historyReadContext = null;
    pendingHistorySelection = null;
    selectedHistoryEntry = null;
    activeDraftToken = null;
    clearSessionSilenceTimer();
    clearRestartTimer();
    releaseWakeLock();
    speechIn.abort();
    speechOut.cancel();
    setState({
      flowState: 'idle',
      listenContext: 'utterance',
      isSpeaking: false,
      speakingText: '',
      interimText: '',
      draft: null,
      warnings: [],
      clarification: null,
      partnerAction: pendingUndoAction,
      isEditing: false,
      reaskCount: 0,
      silenceRetries: 0,
      recognitionFailures: 0,
      typedFallbackOffered: false,
      errorCode: null,
      errorText: '',
      sessionActive: false,
      editAmountPending: false,
      largeConfirmStage: 0,
    });
    if (hadVoiceEdit) onVoiceEditEnd();
    if (hadVoiceDelete) onVoiceDeleteEnd();
  }

  function interruptForUserAction() {
    epoch += 1;
    clearSessionSilenceTimer();
    clearRestartTimer();
    const flowState = state.flowState === 'listening'
      ? state.listenContext === 'confirm'
        ? 'confirming'
        : state.listenContext === 'clarify' || state.listenContext === 'edit_amount'
          ? 'clarifying'
          : 'idle'
      : state.flowState;
    setState({
      flowState,
      isSpeaking: false,
      speakingText: '',
      interimText: '',
    });
  }

  async function retryUnclearSpeech(context) {
    const nextFailures = state.recognitionFailures + 1;
    const offerTypedFallback = nextFailures >= 2 && !state.typedFallbackOffered;
    setState({
      flowState: context === 'confirm' ? 'confirming' : 'idle',
      recognitionFailures: nextFailures,
      ...(offerTypedFallback ? {
        showTypedFallback: true,
        typedFallbackOffered: true,
      } : {}),
      interimText: '',
      clarification: null,
      errorCode: null,
      errorText: '',
    });
    await speakAndMaybeListen(
      offerTypedFallback
        ? t('typed_fallback_offer')
        : t('recognition_retry_example', { example: getRetryExample() }),
      { listenAfter: true, context }
    );
  }

  function startListening({ context = 'utterance' } = {}) {
    if (state.isSpeaking) {
      return false;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      clearRestartTimer();
      clearSessionSilenceTimer();
      setState({
        flowState: context === 'confirm' ? 'confirming' : 'error',
        errorCode: 'network',
        lastSpeechErrorCode: 'network',
        errorText: t('error_voice_offline'),
        showTypedFallback: true,
        sessionActive: false,
        interimText: '',
      });
      return false;
    }
    if (!state.speechSupported) {
      setState({
        flowState: 'error',
        errorCode: 'unsupported',
        lastSpeechErrorCode: 'unsupported',
        errorText: t('error_unsupported'),
        showTypedFallback: true,
      });
      return false;
    }

    const myEpoch = epoch;

    setState({
      flowState: context === 'confirm' ? 'confirming' : 'listening',
      listenContext: context,
      interimText: '',
      errorCode: null,
      errorText: '',
      ...(context === 'utterance' && !state.fullStatementActive ? { answerText: '' } : {}),
    });

    let gotFinal = false;
    let fatalRecognitionError = false;

    const started = speechIn.start({
      lang: getActiveSpeechLang(),
      onInterim: (text) => {
        if (myEpoch !== epoch) return;
        if (text) resetSessionSilenceTimer();
        setState({ interimText: text, lastInterimTranscript: text });
      },
      onFinal: (text, alternatives = []) => {
        if (myEpoch !== epoch || gotFinal) return;
        gotFinal = true;
        setState({ lastFinalTranscript: text });
        return handleTranscript(text, { alternatives });
      },
      onError: async (code) => {
        if (myEpoch !== epoch) return;
        setState({ lastSpeechErrorCode: code });

        // Immediately exit 'listening' before any speech or error handling
        const fallbackState =
          context === 'confirm'
            ? 'confirming'
            : context === 'clarify' || context === 'edit_amount'
              ? 'clarifying'
              : 'idle';

        if (code === 'no_speech') {
          // If we were listening briefly after "और कुछ?", return to idle quietly
          if (context === 'after_save' && !state.sessionActive) {
            setState({
              flowState: 'idle',
              listenContext: 'utterance',
              interimText: '',
              answerText: '',
              silenceRetries: 0,
            });
            return;
          }

          const nextFailures = state.recognitionFailures + 1;
          const nextRetries = state.silenceRetries + 1;
          const offerTypedFallback = nextFailures >= 2 && !state.typedFallbackOffered;
          setState({
            flowState: fallbackState,
            silenceRetries: nextRetries,
            recognitionFailures: nextFailures,
            ...(offerTypedFallback ? {
              showTypedFallback: true,
              typedFallbackOffered: true,
            } : {}),
            interimText: '',
          });

          if (nextFailures === 1 || offerTypedFallback) {
            await speakAndMaybeListen(
              offerTypedFallback
                ? t('typed_fallback_offer')
                : t('recognition_retry_example', { example: getRetryExample() }),
              { listenAfter: true, context }
            );
          } else if ((autoListen || state.sessionActive) && state.speechSupported && myEpoch === epoch) {
            await waitMs(echoDelayMs);
            if (myEpoch === epoch && !state.isSpeaking) {
              startListening({ context });
            }
          }
          return;
        }

        fatalRecognitionError = true;
        clearRestartTimer();
        clearSessionSilenceTimer();
        const keyMap = {
          mic_denied: 'error_mic_denied',
          no_mic: 'error_no_mic',
          no_speech: 'error_no_speech',
          network: 'error_network',
          unsupported: 'error_unsupported',
        };
        const msgKey = keyMap[code] || 'error_unknown';
        setState({
          flowState: context === 'confirm' ? 'confirming' : 'error',
          errorCode: code,
          errorText: t(msgKey),
          showTypedFallback: true,
          interimText: '',
          silenceRetries: 0,
          sessionActive: false,
        });
      },
      onEnd: () => {
        if (myEpoch !== epoch) return;
        if (!fatalRecognitionError && state.sessionActive && !gotFinal && !state.isSpeaking) {
          clearRestartTimer();
          restartTimer = setTimeout(() => {
            restartTimer = null;
            if (myEpoch === epoch && state.sessionActive && !state.isSpeaking && state.flowState !== 'listening') {
              startListening({ context });
            }
          }, END_RESTART_DELAY_MS);
          return;
        }
        if (!gotFinal && state.flowState === 'listening' && !state.isSpeaking) {
          setState({
            flowState: 'idle',
            interimText: '',
          });
        }
      },
    });

    if (!started && state.flowState === 'listening') {
      setState({ flowState: 'idle' });
    }
    return started;
  }

  async function handleMicTap() {
    if (greetingInProgress) {
      greetingInProgress = false;
      epoch += 1;
      clearSessionSilenceTimer();
      clearRestartTimer();
      speechIn.abort();
      speechOut.cancel();
      setState({
        isSpeaking: false,
        speakingText: '',
        flowState: 'idle',
        sessionActive: true,
      });
      armSessionSilenceTimer();
      startListening({ context: 'utterance' });
      return;
    }

    if (state.sessionActive || state.isSpeaking || state.flowState === 'listening') {
      stopConversation();
      return;
    }

    setState({ silenceRetries: 0, sessionActive: true });
    requestWakeLock();

    if (!state.hasGreeted) {
      setState({ hasGreeted: true });
      greetingInProgress = true;
      const greetingEpoch = epoch;
      const welcomeLines = getWelcomeLines();
      try {
        for (let index = 0; index < welcomeLines.length; index += 1) {
          if (greetingEpoch !== epoch) return;
          await speakAndMaybeListen(welcomeLines[index], {
            forceListen: index === welcomeLines.length - 1,
            context: 'utterance',
          });
          if (greetingEpoch !== epoch) return;
        }
        if (welcomeLines.length === 0 && greetingEpoch === epoch) {
          armSessionSilenceTimer();
          startListening({ context: 'utterance' });
        }
      } finally {
        greetingInProgress = false;
      }
      return;
    }

    armSessionSilenceTimer();
    startListening({ context: 'utterance' });
  }

  async function enterConfirming(draft, filteredWarnings) {
    const todayStr = getToday();
    const nextWarnings = filteredWarnings.filter((w) => w !== 'possible_duplicate');
    if (findPossibleDuplicate(state.entries, draft)) {
      nextWarnings.push('possible_duplicate');
    }
    const isLargeAmount = nextWarnings.includes('large_amount');
    activeDraftToken = ++draftSequence;

    setState({
      flowState: 'confirming',
      listenContext: 'confirm',
      clarification: null,
      draft,
      warnings: nextWarnings,
      reaskCount: 0,
      silenceRetries: 0,
      isEditing: false,
      editAmountPending: false,
      largeConfirmStage: isLargeAmount ? 1 : 0,
    });

    const activeLocale = getActiveLocale();
    const readbackDraft = isLargeAmount
      ? { ...draft, amount: activeLocale === 'en' ? draft.amount : numberToHindiWords(draft.amount) }
      : draft;
    const readback = buildReadbackText(readbackDraft, nextWarnings, todayStr, activeLocale);
    await speakAndMaybeListen(readback, {
      listenAfter: true,
      context: 'confirm',
    });
  }

  async function handleTranscript(rawText, { alternatives = null } = {}) {
    let text = typeof rawText === 'string' ? rawText.trim() : '';
    if (!text) return;

    // Spoken stop command ends conversation immediately
    if (isStopCommand(text)) {
      stopConversation();
      return;
    }

    if (pendingFullStatement) {
      const decision = parseConfirmation(text);
      if (decision === 'yes') {
        const summary = pendingFullStatement;
        pendingFullStatement = null;
        const details = buildFullStatementDetails(summary);
        setState({
          flowState: 'answering',
          listenContext: 'utterance',
          answerText: details,
          fullStatementActive: true,
        });
        await speakTextInParts(details, { listenAfter: true });
      } else if (decision === 'no') {
        pendingFullStatement = null;
        setState({
          flowState: 'answering',
          listenContext: 'utterance',
          fullStatementActive: true,
        });
      } else {
        await speakAndMaybeListen(t('full_statement_detail_prompt'), {
          listenAfter: true,
        });
      }
      return;
    }

    if (state.fullStatementActive) {
      setState({ fullStatementActive: false, answerText: '' });
    }

    // Reset silence retry counter on any actual speech
    setState({ silenceRetries: 0 });
    resetSessionSilenceTimer();

    if (historyReadContext) {
      const decision = parseConfirmation(text);
      if (decision === 'yes') {
        await speakHistoryReadPage();
      } else if (decision === 'no' || /^(?:रहने दो|छोड़ो|cancel)$/i.test(normalize(text))) {
        historyReadContext = null;
        await speakAndMaybeListen(t('history_voice_read_done'), {
          listenAfter: true,
          context: 'utterance',
        });
      } else {
        await speakAndMaybeListen(t('history_voice_more_offer'), {
          listenAfter: true,
          context: 'history_read',
        });
      }
      return;
    }

    if (pendingHistorySelection) {
      if (/^(?:रहने दो|छोड़ो|cancel)$/i.test(normalize(text))) {
        pendingHistorySelection = null;
        await speakAndMaybeListen(t('history_voice_selection_cancelled'), {
          listenAfter: true,
          context: 'utterance',
        });
        return;
      }
      const selection = resolveHistorySelection(
        pendingHistorySelection.matches,
        text,
        getToday()
      );
      if (!selection || selection.matches.length === 0) {
        await speakAndMaybeListen(t('history_voice_select_unclear'), {
          listenAfter: true,
          context: 'history_selection',
        });
        return;
      }
      if (selection.matches.length > 1) {
        pendingHistorySelection = {
          ...pendingHistorySelection,
          matches: selection.matches,
        };
        await speakHistorySelectionChoices(selection.matches);
        return;
      }
      const entry = selection.matches[0];
      const pending = pendingHistorySelection;
      pendingHistorySelection = null;
      selectedHistoryEntry = entry;
      onHistorySelection(entry.id);
      if (pending.kind) {
        await beginHistoryAction(pending.kind, entry, pending.changes);
      } else {
        await speakAndMaybeListen(t('history_voice_selected', {
          entry: historyEntrySpeech(entry),
        }), { listenAfter: true, context: 'utterance' });
      }
      return;
    }

    if (state.partnerAction) {
      const action = state.partnerAction;
      const decision = parseHistoryConfirmation(text);
      const cancelAction = /^(?:रहने दो|छोड़ो|छोड़ दीजिए|छोड़ दो|cancel|never mind)$/i
        .test(normalize(text));

      if (cancelAction) {
        if (action.kind === 'undo') clearHistoryUndoTimer();
        setState({ partnerAction: null, flowState: 'idle', listenContext: 'utterance' });
        if (action.kind === 'edit') onVoiceEditEnd();
        if (action.kind === 'delete') onVoiceDeleteEnd();
        await speakAndMaybeListen(
          action.kind === 'undo' ? t('history_voice_undo_kept') : t('partner_action_kept'),
          { listenAfter: true, context: 'utterance' }
        );
        return;
      }

      if (decision === 'yes') {
        let nextEntries = state.entries;
        let savedPersistently = true;
        if (action.kind === 'undo') {
          clearHistoryUndoTimer();
          if (!state.entries.some((entry) => entry.id === action.entry.id)) {
            nextEntries = addEntry(state.entries, action.entry);
            savedPersistently = storageApi.saveEntries(nextEntries);
          }
          setState({
            entries: nextEntries,
            partnerAction: null,
            flowState: 'saved',
            listenContext: 'after_save',
            answerText: t('history_voice_undo_done'),
            ...(savedPersistently !== true ? { persistent: false } : {}),
          });
          await speakAndMaybeListen(t('history_voice_undo_done'), {
            listenAfter: true,
            context: 'after_save',
          });
          return;
        }
        if (action.kind === 'delete') {
          nextEntries = removeEntry(state.entries, action.entry.id);
          savedPersistently = storageApi.saveEntries(nextEntries);
          onDeleteEntry(action.entry.id);
        }
        if (action.kind === 'edit') {
          const validation = validateEntry({ ...action.entry, ...action.changes });
          if (!validation.ok) {
            setState({ partnerAction: null, flowState: 'idle' });
            onVoiceEditEnd();
            await speakAndMaybeListen(t('history_voice_edit_invalid'), {
              listenAfter: true,
              context: 'utterance',
            });
            return;
          }
          nextEntries = updateEntry(state.entries, action.entry.id, action.changes);
          savedPersistently = storageApi.saveEntries(nextEntries);
          onUpdateEntry(action.entry.id, action.changes);
        }
        if (action.kind === 'delete') {
          clearHistoryUndoTimer();
          onVoiceDeleteEnd();
          historyUndoTimer = setTimeout(() => {
            historyUndoTimer = null;
            if (state.partnerAction?.kind === 'undo' &&
                state.partnerAction.entry.id === action.entry.id) {
              setState({ partnerAction: null });
            }
          }, 10000);
          setState({
            entries: nextEntries,
            partnerAction: { kind: 'undo', entry: action.entry },
            flowState: 'saved',
            listenContext: 'partner_action',
            answerText: t('history_voice_deleted'),
            ...(savedPersistently !== true ? { persistent: false } : {}),
          });
          await showAndSpeak(t('history_voice_deleted'));
          await speakAndMaybeListen(t('history_voice_delete_undo_offer'), {
            listenAfter: true,
            context: 'partner_action',
          });
          return;
        }
        setState({
          entries: nextEntries,
          partnerAction: null,
          flowState: 'saved',
          listenContext: 'after_save',
          answerText: t('partner_action_done'),
          ...(savedPersistently !== true ? { persistent: false } : {}),
        });
        if (action.kind === 'edit') onVoiceEditEnd();
        await speakAndMaybeListen(t('partner_action_done'), {
          listenAfter: true,
          context: 'after_save',
        });
        return;
      }
      if (decision === 'no') {
        if (action.kind === 'undo') clearHistoryUndoTimer();
        setState({ partnerAction: null, flowState: 'idle', listenContext: 'utterance' });
        if (action.kind === 'edit') onVoiceEditEnd();
        if (action.kind === 'delete') onVoiceDeleteEnd();
        await speakAndMaybeListen(
          action.kind === 'undo' ? t('history_voice_undo_kept') : t('partner_action_kept'),
          {
          listenAfter: true,
          context: 'utterance',
          }
        );
        return;
      }
      if (state.reaskCount < 1) {
        setState({ reaskCount: state.reaskCount + 1 });
        await speakAndMaybeListen(t('confirm_unclear_retry'), {
          listenAfter: true,
          context: 'partner_action',
        });
      }
      return;
    }

    const showCommand = !state.draft && state.listenContext !== 'clarify'
      ? parseShowCommand(text, getToday())
      : null;
    if (showCommand) {
      if (showCommand.screen === 'history') {
        await showHistoryCommand(showCommand);
      } else if (showCommand.screen === 'statement') {
        await showFullStatement(showCommand.site, showCommand.dateRange);
      } else if (showCommand.screen === 'home') {
        await showHomeBalance();
      }
      return;
    }

    const historyFilterCommand = !state.draft && state.listenContext !== 'clarify'
      ? parseHistoryFilterCommand(text, getToday())
      : null;
    if (historyFilterCommand) {
      const filters = historyFilterCommand.clear
        ? historyFilterCommand.filters
        : { ...currentHistoryFilters(), ...historyFilterCommand.filters };
      if (!historyFilterCommand.clear && historyFilterCommand.filters.period) {
        filters.dateRange = historyFilterCommand.filters.dateRange || null;
      }
      if (filters.site) filters.site = resolveCanonicalSite(filters.site, state.entries);
      historyReadContext = null;
      pendingHistorySelection = null;
      selectedHistoryEntry = null;
      onNavigate('history');
      onHistoryFilter(filters);
      const filtered = filterHistoryEntries(state.entries, filters, getToday());
      const scope = [];
      if (filters.site) scope.push(`${t('history_voice_contractor')} ${filters.site}`);
      if (filters.type !== 'all') {
        const typeKey = filters.type === 'work'
          ? 'history_type_work'
          : filters.type === 'payment'
            ? 'history_type_payment'
            : 'history_type_advance';
        scope.push(t(typeKey));
      }
      if (filters.period !== 'all') {
        const periodKey = {
          today: 'history_period_today',
          week: 'history_period_week',
          month: 'history_period_month',
          'last-month': 'history_period_last_month',
        }[filters.period];
        if (periodKey) scope.push(t(periodKey));
      }
      await speakAndMaybeListen(t('history_voice_filter_result', {
        scope: scope.length ? scope.join(', ') : t('history_voice_all_scope'),
        count: filtered.length,
      }), {
        listenAfter: true,
        context: 'utterance',
      });
      return;
    }

    const normalizedText = normalize(text);
    const isStatementFilterRequest =
      !/\bfull\s+statement\b/i.test(normalizedText) &&
      (/हिसाब\s+पर्ची|स्टेटमेंट/.test(normalizedText) ||
        (/\bstatement\b/i.test(normalizedText) && Boolean(getPeriodFilter(normalizedText))));
    if (isStatementFilterRequest) {
      onNavigate('statement');
      const period = getPeriodFilter(normalizedText);
      if (period) onStatementFilter({ period, dateRange: null });
      await speakAndMaybeListen(t('statement_filter_applied'), {
        listenAfter: true,
        context: 'utterance',
      });
      return;
    }

    const historyCount = getHistoryCount(text);
    const historyReadRequested = Boolean(historyCount) ||
      /^(?:ये क्या है|पढ़कर सुनाओ|पढ़ के सुनाओ|इतिहास पढ़ो|इतिहास सुनाओ|read my history|read history|read my entries)$/i
        .test(normalize(text));
    if (!state.draft && historyReadRequested) {
      onNavigate('history');
      const visible = filterHistoryEntries(
        state.entries,
        currentHistoryFilters(),
        getToday()
      );
      if (!visible.length) {
        historyReadContext = null;
        await speakAndMaybeListen(t('history_voice_empty'), {
          listenAfter: true,
          context: 'utterance',
        });
      } else {
        historyReadContext = {
          entries: visible,
          offset: 0,
          pageSize: historyCount || 5,
          offerMore: !historyCount,
        };
        await speakHistoryReadPage();
      }
      return;
    }

    if (!state.draft) {
      const norm = normalize(text);
      const deleteIntent = /(?:हटा|मिटा|delete|remove)/i.test(norm);
      const editIntent = /(?:बदल|change|set|कर\s*दो|करो)/i.test(norm);
      const possibleRecord = parseUtterance(text, { today: getToday() });
      const isEntryRecording = !editIntent &&
        ['work', 'payment', 'advance'].includes(possibleRecord.intent);
      const actionKind = isEntryRecording
        ? null
        : deleteIntent
          ? 'delete'
          : editIntent
            ? 'edit'
            : null;
      const visible = filterHistoryEntries(
        state.entries,
        currentHistoryFilters(),
        getToday()
      );
      const selection = resolveHistorySelection(visible, text, getToday());
      const selectionCue = !isEntryRecording && (
        /(?:(?:आखिरी|आख़िरी|अंतिम)\s+(?:वाली|वाला|एंट्री)|(?:पहली|पहला|दूसरी|दूसरा|तीसरी|तीसरा)\s+(?:वाली|वाला|एंट्री)|(?:first|second|third|last|latest)\s+(?:one|entry|item)|\d+\s*(?:वीं|वां|वाली|वाला|वाले|st\b|nd\b|rd\b|th\b)|कल\s*वाली|आज\s*वाली|yesterday'?s)/i.test(norm) ||
        /(?:की|का|के|ki|ka|ke)\s*$/i.test(norm)
      );

      if (actionKind || selectionCue) {
        const changes = actionKind === 'edit' ? parseHistoryEdit(text, getToday()) : null;
        if (actionKind === 'edit' && !changes) {
          await speakAndMaybeListen(t('history_voice_edit_what'), {
            listenAfter: true,
            context: 'utterance',
          });
          return;
        }

        let matches = selection?.matches || [];
        if (!selection && selectedHistoryEntry) {
          const current = visible.find((entry) => entry.id === selectedHistoryEntry.id);
          if (current) matches = [current];
        }
        if (matches.length === 0) {
          await speakAndMaybeListen(
            actionKind ? t('history_voice_select_entry') : t('history_voice_nothing_found'),
            { listenAfter: true, context: 'utterance' }
          );
          return;
        }
        if (matches.length > 1) {
          pendingHistorySelection = { kind: actionKind, changes, matches };
          await speakHistorySelectionChoices(matches);
          return;
        }

        const entry = matches[0];
        selectedHistoryEntry = entry;
        onHistorySelection(entry.id);
        if (actionKind) {
          await beginHistoryAction(actionKind, entry, changes);
        } else {
          onNavigate('history');
          await speakAndMaybeListen(t('history_voice_selected', {
            entry: historyEntrySpeech(entry),
          }), { listenAfter: true, context: 'utterance' });
        }
        return;
      }
    }

    if (!state.draft && state.listenContext !== 'edit_amount') {
      const navigation = getNavigationCommand(text);
      if (navigation) {
        onNavigate(navigation);
        const key = navigation === 'home'
          ? 'voice_navigate_home'
          : navigation === 'history'
            ? 'voice_navigate_history'
            : 'voice_navigate_statement';
        await speakAndMaybeListen(t(key), { listenAfter: true, context: 'utterance' });
        return;
      }

    }

    if (state.editAmountPending || state.listenContext === 'edit_amount') {
      const candidates = parseAmounts(text).filter((candidate) => !candidate.followedByUnit);
      if (candidates.length !== 1 || candidates[0].value <= 0) {
        await speakAndMaybeListen(t('clarify_amount_missing'), {
          listenAfter: true,
          context: 'edit_amount',
        });
        return;
      }
      const amount = candidates[0].value;
      const warnings = state.warnings.filter((warning) => warning !== 'large_amount');
      if (amount > 50000) warnings.push('large_amount');
      const corrected = { ...state.draft, amount };
      delete corrected.days;
      delete corrected.rate;
      await enterConfirming(corrected, warnings);
      return;
    }

    // Confirmation state: parse yes/no (unless large_amount)
    if ((state.flowState === 'confirming' || state.listenContext === 'confirm') && state.draft) {
      if (Number.isSafeInteger(state.draft.days) && Number.isSafeInteger(state.draft.rate)) {
        const correction = parseAgreedWorkDetails(text);
        if (correction.days !== null || correction.rate !== null) {
          const days = correction.days ?? state.draft.days;
          const rate = correction.rate ?? state.draft.rate;
          if (days >= 1 && days <= 366 && rate > 0) {
            await enterConfirming({
              ...state.draft,
              days,
              rate,
              amount: days * rate,
            }, state.warnings);
            return;
          }
        }
      }
      if (/(?:^|\s)(?:बदलो|बदलें|बदल|गलत है|सही नहीं|edit|change|wrong|incorrect|not\s+right)(?:\s|$)/i.test(normalize(text))) {
        setState({
          flowState: 'clarifying',
          listenContext: 'edit_amount',
          clarification: { message: t('clarify_amount_missing'), options: [] },
          editAmountPending: true,
          largeConfirmStage: 0,
          interimText: '',
        });
        await speakAndMaybeListen(t('clarify_amount_missing'), {
          listenAfter: true,
          context: 'edit_amount',
        });
        return;
      }

      if (state.warnings.includes('large_amount')) {
        const decision = parseConfirmation(text);
        if (state.largeConfirmStage === 1 && decision === 'yes') {
          const amountWords = getActiveLocale() === 'en'
            ? state.draft.amount
            : numberToHindiWords(state.draft.amount);
          setState({ largeConfirmStage: 2, reaskCount: 0 });
          await speakAndMaybeListen(
            t('large_amount_second_check', { amount: amountWords }),
            { listenAfter: true, context: 'confirm' }
          );
          return;
        }
        if (state.largeConfirmStage === 2 && decision === 'yes') {
          await confirmDraft();
          return;
        }
        setState({
          flowState: 'idle',
          listenContext: 'utterance',
          draft: null,
          warnings: [],
          clarification: null,
          largeConfirmStage: 0,
          editAmountPending: false,
        });
        await speakAndMaybeListen(
          t(decision === 'no' ? 'partner_speak_again' : 'large_amount_cancelled'),
          {
            listenAfter: true,
            context: 'utterance',
          }
        );
        return;
      }

      const decision = parseConfirmation(text);
      if (decision === 'yes') {
        await confirmDraft();
        return;
      }
      if (decision === 'no') {
        setState({
          flowState: 'idle',
          listenContext: 'utterance',
          draft: null,
          warnings: [],
          reaskCount: 0,
          interimText: '',
          lastTranscript: text,
        });
        await speakAndMaybeListen(t('partner_speak_again'), {
          listenAfter: true,
          context: 'utterance',
        });
        return;
      }

      // 'unclear': re-ask once, then rely on buttons
      if (state.reaskCount < 1) {
        const nextReask = state.reaskCount + 1;
        setState({ reaskCount: nextReask, lastTranscript: text, interimText: '' });
        const todayStr = getToday();
        const readback = buildReadbackText(state.draft, state.warnings, todayStr, getActiveLocale());
        await speakAndMaybeListen(readback, {
          listenAfter: true,
          context: 'confirm',
        });
      } else {
        setState({ lastTranscript: text, interimText: '' });
        await speakAndMaybeListen(t('confirm_unclear_retry'), {
          listenAfter: true,
          context: 'confirm',
        });
      }
      return;
    }

    // Clarification follow-up state
    if ((state.flowState === 'clarifying' || state.listenContext === 'clarify') && state.clarification?.parsed) {
      const prev = state.clarification.parsed;
      const reason = state.clarification.reason;

      if (reason === 'date_missing') {
        const dateReply = parseUtterance(text, { today: getToday() });
        if (dateReply.needsClarification === 'date_missing' ||
            (dateReply.warnings || []).includes('date_defaulted_today')) {
          await speakAndMaybeListen(t('clarify_date_missing'), {
            listenAfter: true,
            context: 'clarify',
          });
          return;
        }

        setState({
          flowState: 'processing',
          listenContext: 'utterance',
          clarification: null,
        });
        const baseTranscript = (prev.transcript || '')
          .replace(/(?:^|\s)[\d\u0966-\u096F]+\s*(?:तारीख़?|tarikh|tareekh)(?=\s|$)/gi, ' ')
          .trim();
        await handleTranscript(`${baseTranscript} ${text}`.trim());
        return;
      } else if (reason === 'intent_ambiguous') {
        const followIntent = parseIntentFollowUp(text);
        if (followIntent) {
          const prevCands = parseAmounts(prev.transcript || '').filter((c) => !c.followedByUnit);
          const resolvedAmount =
            prev.amount || (prevCands.length === 1 && prevCands[0].value > 0 ? prevCands[0].value : null);

          if (resolvedAmount) {
            const filteredWarnings = (prev.warnings || []).filter((w) => VISIBLE_WARNINGS.has(w));
            if (resolvedAmount > 50000 && !filteredWarnings.includes('large_amount')) {
              filteredWarnings.push('large_amount');
            }
            const draft = {
              type: followIntent,
              amount: resolvedAmount,
              date: prev.date,
              site: resolveCanonicalSite(prev.site, state.entries),
              note: '',
              ...(prev.hours !== null && prev.hours !== undefined ? { hours: prev.hours } : {}),
              transcript: prev.transcript,
            };
            await enterConfirming(draft, filteredWarnings);
            return;
          }
        }
      } else if (reason === 'period_unknown') {
        const queryPrompt = QUERY_PROMPTS[prev.intent] || prev.transcript || '';
        const sitePrompt = prev.site ? `${prev.site} के` : '';
        const clarifiedText = `${queryPrompt} ${sitePrompt} ${text}`.trim();
        const clarified = parseUtterance(clarifiedText, { today: getToday() });
        if (!clarified.dateRange || clarified.needsClarification === 'period_unknown') {
          await speakAndMaybeListen(t('query_period_clarify'), {
            listenAfter: true,
            context: 'clarify',
          });
          return;
        }
        setState({
          flowState: 'processing',
          listenContext: 'utterance',
          clarification: null,
        });
        await handleTranscript(clarifiedText);
        return;
      } else if (reason === 'rate_missing') {
        const details = parseAgreedWorkDetails(text);
        const rateCandidates = parseAmounts(text).filter((candidate) =>
          candidate.value > 0
        );
        const rate = details.rate || (rateCandidates.length === 1 ? rateCandidates[0].value : null);
        if (Number.isSafeInteger(rate) && rate > 0 && Number.isSafeInteger(prev.days) && prev.days > 0) {
          const amount = prev.days * rate;
          await enterConfirming({
            type: 'work',
            amount,
            days: prev.days,
            rate,
            date: prev.date,
            site: resolveCanonicalSite(prev.site, state.entries),
            note: '',
            transcript: prev.transcript,
          }, prev.warnings || []);
        } else {
          await speakAndMaybeListen(t('clarify_rate_missing'), {
            listenAfter: true,
            context: 'clarify',
          });
        }
        return;
      } else if (reason === 'days_missing') {
        const details = parseAgreedWorkDetails(text);
        const dayCandidates = parseAmounts(text).filter((candidate) =>
          candidate.followedByUnit && /^दिन|day|days|din/.test(candidate.unit || '')
        );
        const days = details.days || (dayCandidates.length === 1 ? dayCandidates[0].value : null);
        if (Number.isSafeInteger(days) && days >= 1 && days <= 366 &&
            Number.isSafeInteger(prev.rate) && prev.rate > 0) {
          const amount = days * prev.rate;
          await enterConfirming({
            type: 'work',
            amount,
            days,
            rate: prev.rate,
            date: prev.date,
            site: resolveCanonicalSite(prev.site, state.entries),
            note: '',
            transcript: prev.transcript,
          }, prev.warnings || []);
        } else {
          await speakAndMaybeListen(t('clarify_days_missing'), {
            listenAfter: true,
            context: 'clarify',
          });
        }
        return;
      } else if (reason === 'amount_days_division') {
        const details = parseAgreedWorkDetails(text);
        const rateCandidates = parseAmounts(text).filter((candidate) =>
          candidate.value > 0
        );
        const rate = details.rate || (rateCandidates.length === 1 ? rateCandidates[0].value : null);
        if (Number.isSafeInteger(rate) && rate > 0 &&
            Number.isSafeInteger(prev.days) && prev.days > 0) {
          await enterConfirming({
            type: 'work',
            amount: prev.days * rate,
            days: prev.days,
            rate,
            date: prev.date,
            site: resolveCanonicalSite(prev.site, state.entries),
            note: '',
            transcript: prev.transcript,
          }, prev.warnings || []);
        } else {
          await speakAndMaybeListen(t('clarify_amount_days_division'), {
            listenAfter: true,
            context: 'clarify',
          });
        }
        return;
      } else if (reason === 'amount_missing' || reason === 'amount_multiple') {
        const followParsed = parseUtterance(text, { today: getToday() });
        const cands = parseAmounts(text).filter((c) => !c.followedByUnit);
        const resolvedAmount =
          followParsed.amount || (cands.length === 1 && cands[0].value > 0 ? cands[0].value : null);

        if (resolvedAmount && ['work', 'payment', 'advance'].includes(prev.intent)) {
          const filteredWarnings = (prev.warnings || []).filter((w) => VISIBLE_WARNINGS.has(w));
          if (resolvedAmount > 50000 && !filteredWarnings.includes('large_amount')) {
            filteredWarnings.push('large_amount');
          }
          const draft = {
            type: prev.intent,
            amount: resolvedAmount,
            date: prev.date,
            site: resolveCanonicalSite(prev.site, state.entries),
            note: '',
            ...(prev.hours !== null && prev.hours !== undefined ? { hours: prev.hours } : {}),
            transcript: prev.transcript,
          };
          await enterConfirming(draft, filteredWarnings);
          return;
        }
      }
    }

    setState({
      flowState: 'processing',
      listenContext: 'utterance',
      interimText: '',
      lastTranscript: text,
      errorCode: null,
      errorText: '',
      clarification: null,
      isEditing: false,
    });

    const todayStr = getToday();
    const parseCandidate = (candidateText) => ({
      ...parseUtterance(normalizeRecognitionText(candidateText), { today: todayStr }),
      transcript: candidateText,
    });
    let parsed = parseCandidate(text);
    const hasValidEntry = (candidate) =>
      ['work', 'payment', 'advance'].includes(candidate.intent) &&
      Number.isInteger(candidate.amount) &&
      candidate.amount > 0 &&
      !candidate.needsClarification;
    const canTryAlternatives =
      !hasValidEntry(parsed) &&
      (parsed.needsClarification === 'amount_missing' ||
        (parsed.intent === 'unknown' && parsed.needsClarification === 'intent_unclear')) &&
      !/(?:नहीं|नही|nahi|not|didn['’]?t|never)/i.test(normalize(text));

    if (canTryAlternatives && Array.isArray(alternatives)) {
      for (const alternative of alternatives.slice(1)) {
        const candidateText = typeof alternative?.transcript === 'string'
          ? alternative.transcript.trim()
          : '';
        if (!candidateText || candidateText === text) continue;
        const candidate = parseCandidate(candidateText);
        if (hasValidEntry(candidate)) {
          text = candidateText;
          parsed = candidate;
          setState({ lastFinalTranscript: candidateText });
          break;
        }
      }
    }

    const parseFailed =
      parsed.needsClarification === 'amount_missing' ||
      (parsed.intent === 'unknown' && parsed.needsClarification === 'intent_unclear');
    if (parseFailed && Array.isArray(alternatives)) {
      await retryUnclearSpeech('utterance');
      return;
    }

    if (parsed.intent !== 'unknown' && parsed.needsClarification !== 'amount_missing') {
      setState({ recognitionFailures: 0, typedFallbackOffered: false });
    }

    if (parsed.intent === 'query_full_statement' && parsed.needsClarification !== 'period_unknown') {
      await showFullStatement(parsed.site, parsed.dateRange, { navigate: false });
      return;
    }

    const isSaveIntent = ['work', 'payment', 'advance'].includes(parsed.intent);
    if (lastQueryContext && isQueryFollowUp(text) && !isSaveIntent) {
      if (isQueryIntent(parsed.intent)) {
        parsed = {
          ...parsed,
          site: parsed.site || lastQueryContext.site,
          dateRange: parsed.dateRange ||
            (parsed.needsClarification === 'period_unknown' ? null : lastQueryContext.dateRange),
        };
      } else {
        const followUpText = text.replace(/^(?:और|aur|and)\s*/i, '').trim();
        const queryText = `${QUERY_PROMPTS[lastQueryContext.intent]} ${followUpText}`.trim();
        const followUp = parseUtterance(queryText, { today: todayStr });
        if (isQueryIntent(followUp.intent)) {
          parsed = {
            ...followUp,
            transcript: queryText,
            site: followUp.site || lastQueryContext.site,
            dateRange: followUp.dateRange ||
              (followUp.needsClarification === 'period_unknown' ? null : lastQueryContext.dateRange),
          };
        }
      }
    }
    setState({
      lastParsedIntent: parsed.intent || null,
      lastNeedsClarification: parsed.needsClarification || false,
    });

    // Query intents: answer from ledger, ignore all date warnings, no confirmation needed
    if (isQueryIntent(parsed.intent) && parsed.needsClarification !== 'period_unknown') {
      const answer = buildQueryAnswer(parsed.intent, state.entries, parsed.site, parsed.dateRange);
      lastQueryContext = {
        intent: parsed.intent,
        site: parsed.site || null,
        dateRange: parsed.dateRange || null,
      };
      setState({
        flowState: 'answering',
        listenContext: 'utterance',
        answerText: answer,
        draft: null,
        warnings: [],
      });
      await speakAndMaybeListen(answer, { listenAfter: true });
      return;
    }

    // Clarification needed: ask one question at a time, then auto-listen
    if (parsed.needsClarification) {
      const reason = parsed.needsClarification;
      let message = t('clarify_intent_unclear');
      let options = [];

      if (reason === 'amount_missing') {
        message = t('clarify_amount_missing');
      } else if (reason === 'date_missing') {
        message = t('clarify_date_missing');
      } else if (reason === 'rate_missing') {
        message = t('clarify_rate_missing');
      } else if (reason === 'days_missing') {
        message = t('clarify_days_missing');
      } else if (reason === 'amount_days_division') {
        message = t('clarify_amount_days_division');
      } else if (reason === 'period_unknown') {
        message = t('query_period_clarify');
      } else if (reason === 'amount_multiple') {
        const candidates = parseAmounts(text).filter((c) => !c.followedByUnit);
        message = t('clarify_amount_multiple');
        options = candidates.map((c) => ({
          kind: 'amount',
          label: `₹${c.value}`,
          amount: c.value,
        }));
      } else if (reason === 'intent_ambiguous') {
        message = t('clarify_intent_ambiguous');
        options = [
          { kind: 'intent', label: t('clarify_btn_work'), intentType: 'work' },
          { kind: 'intent', label: t('clarify_btn_payment'), intentType: 'payment' },
        ];
      } else if (reason === 'direction_unclear') {
        message = t('clarify_direction_unclear');
      } else {
        message = t('clarify_intent_unclear');
      }

      setState({
        flowState: 'clarifying',
        listenContext: 'clarify',
        draft: null,
        warnings: [],
        clarification: {
          reason,
          message,
          options,
          parsed,
        },
      });
      await speakAndMaybeListen(message, { listenAfter: true, context: 'clarify' });
      return;
    }

    // Valid work / payment / advance -> confirming
    const filteredWarnings = (parsed.warnings || []).filter((w) => VISIBLE_WARNINGS.has(w));
    const draft = {
      type: parsed.intent,
      amount: parsed.amount,
      date: parsed.date,
      site: resolveCanonicalSite(parsed.site, state.entries),
      note: '',
      ...(parsed.hours !== null && parsed.hours !== undefined ? { hours: parsed.hours } : {}),
      ...(parsed.days !== null && parsed.days !== undefined ? { days: parsed.days } : {}),
      ...(parsed.rate !== null && parsed.rate !== undefined ? { rate: parsed.rate } : {}),
      transcript: parsed.transcript,
    };

    await enterConfirming(draft, filteredWarnings);
  }

  /**
   * Resolves a clarification tap (e.g. choosing 'work' vs 'payment', or choosing one of multiple amounts).
   */
  async function resolveClarification(option) {
    if (!state.clarification || !state.clarification.parsed) return;
    const prev = state.clarification.parsed;

    let nextIntent = prev.intent;
    let nextAmount = prev.amount;

    if (option.kind === 'intent') {
      nextIntent = option.intentType;
      if (!nextAmount && prev.transcript) {
        const cands = parseAmounts(prev.transcript).filter((c) => !c.followedByUnit);
        if (cands.length === 1 && cands[0].value > 0) {
          nextAmount = cands[0].value;
        }
      }
    } else if (option.kind === 'amount') {
      nextAmount = option.amount;
    }

    if (!['work', 'payment', 'advance'].includes(nextIntent)) {
      setState({
        clarification: {
          ...state.clarification,
          reason: 'intent_unclear',
          message: t('clarify_intent_unclear'),
          options: [
            { kind: 'intent', label: t('clarify_btn_work'), intentType: 'work' },
            { kind: 'intent', label: t('clarify_btn_payment'), intentType: 'payment' },
            { kind: 'intent', label: t('clarify_btn_advance'), intentType: 'advance' },
          ],
        },
      });
      return;
    }

    if (!nextAmount || !Number.isInteger(nextAmount) || nextAmount <= 0) {
      setState({
        clarification: {
          ...state.clarification,
          reason: 'amount_missing',
          message: t('clarify_amount_missing'),
          options: [],
          parsed: { ...prev, intent: nextIntent },
        },
      });
      await speakAndMaybeListen(t('clarify_amount_missing'), {
        listenAfter: true,
        context: 'clarify',
      });
      return;
    }

    const filteredWarnings = (prev.warnings || []).filter((w) => VISIBLE_WARNINGS.has(w));
    const draft = {
      type: nextIntent,
      amount: nextAmount,
      date: prev.date,
      site: resolveCanonicalSite(prev.site, state.entries),
      note: '',
      ...(prev.hours !== null && prev.hours !== undefined ? { hours: prev.hours } : {}),
      transcript: prev.transcript,
    };

    await enterConfirming(draft, filteredWarnings);
  }

  async function confirmDraft(overrideInput) {
    if (isConfirmingSave) {
      return { ok: false, error: 'Save already in progress' };
    }
    if (activeDraftToken !== null && lastConfirmedDraftToken === activeDraftToken) {
      return { ok: false, error: 'Draft already confirmed' };
    }
    const source = overrideInput || state.draft;
    if (!source) return { ok: false, error: 'No draft to confirm' };

    const confirmingToken = activeDraftToken;
    let result;
    let nextEntries;
    let savedPersistently;
    isConfirmingSave = true;

    try {
      const entryInput = {
        type: source.type,
        amount: Number(source.amount),
        date: source.date,
        site: source.site || '',
        note: source.note || '',
        ...(source.hours !== undefined && source.hours !== null && source.hours !== ''
          ? { hours: Number(source.hours) }
          : {}),
        ...(source.days !== undefined && source.days !== null
          ? { days: Number(source.days) }
          : {}),
        ...(source.rate !== undefined && source.rate !== null
          ? { rate: Number(source.rate) }
          : {}),
      };

      result = createEntry(entryInput);
      if (!result.ok) {
        setState({
          errorCode: 'save_failed',
          errorText: t('error_save_failed', { reason: result.error }),
        });
        await showAndSpeak(t('error_save_failed_spoken'));
        return result;
      }

      nextEntries = addEntry(state.entries, result.entry);
      savedPersistently = storageApi.saveEntries(nextEntries);
      if (confirmingToken !== null) {
        lastConfirmedDraftToken = confirmingToken;
      }

      if (savedPersistently !== true) {
        setState({
          flowState: 'error',
          listenContext: 'utterance',
          entries: nextEntries,
          draft: null,
          warnings: [],
          isEditing: false,
          editAmountPending: false,
          largeConfirmStage: 0,
          persistent: false,
          showTypedFallback: true,
          answerText: '',
          errorCode: 'save_failed',
          errorText: t('save_failed_persistence_warning'),
        });
      } else {
        const savedMsg = buildSavedMessage(result.entry.type, nextEntries);
        speechIn.abort();
        setState({
          flowState: 'saved',
          listenContext: 'after_save',
          entries: nextEntries,
          draft: null,
          warnings: [],
          isEditing: false,
          editAmountPending: false,
          largeConfirmStage: 0,
          answerText: savedMsg,
          errorCode: null,
          errorText: '',
          silenceRetries: 0,
        });
      }
    } finally {
      isConfirmingSave = false;
    }

    if (savedPersistently !== true) {
      await speakAndMaybeListen(t('save_failed_persistence_warning'), {
        listenAfter: false,
      });
      return { ok: false, entry: result.entry, persistent: false, error: 'persistence' };
    }

    const savedMsg = buildSavedMessage(result.entry.type, nextEntries);
    const fullSavedSpeech = `${savedMsg} ${t('partner_anything_else')}`;
    await speakAndMaybeListen(fullSavedSpeech, {
      listenAfter: true,
      context: 'after_save',
    });
    return { ok: true, entry: result.entry };
  }

  async function cancelDraft() {
    if (!state.sessionActive) {
      stopConversation();
      return;
    }
    setState({
      flowState: 'idle',
      listenContext: 'utterance',
      draft: null,
      warnings: [],
      clarification: null,
      editAmountPending: false,
      largeConfirmStage: 0,
      isEditing: false,
    });
    await speakAndMaybeListen(t('partner_speak_again'), {
      listenAfter: true,
      context: 'utterance',
    });
  }

  function openEdit() {
    epoch += 1;
    speechIn.abort();
    speechOut.cancel();
    setState({
      isSpeaking: false,
      isEditing: true,
      errorCode: null,
      errorText: '',
    });
  }

  function closeEdit() {
    setState({
      isEditing: false,
      errorCode: null,
      errorText: '',
    });
    if (state.sessionActive) {
      startListening({
        context: state.listenContext === 'confirm' ? 'confirm' : 'utterance',
      });
    }
  }

  function submitTypedText(text) {
    return handleTranscript(text);
  }

  function resetToIdle() {
    lastQueryContext = null;
    pendingFullStatement = null;
    historyReadContext = null;
    pendingHistorySelection = null;
    selectedHistoryEntry = null;
    if (state.sessionActive) {
      setState({ answerText: '', fullStatementActive: false });
      return;
    }
    setState({ answerText: '', fullStatementActive: false });
    stopConversation();
  }

  function listenAgain() {
    if (state.isSpeaking) return false;
    epoch += 1;
    speechIn.abort();
    const context = state.listenContext === 'edit_amount'
      ? 'edit_amount'
      : state.listenContext === 'clarify'
        ? 'clarify'
        : state.listenContext === 'confirm'
          ? 'confirm'
          : 'utterance';
    setState({ interimText: '', isSpeaking: false });
    return startListening({ context });
  }

  function updateEntryById(id, changes) {
    const hadVoiceEdit = state.partnerAction?.kind === 'edit' && state.partnerAction?.entry?.id === id;
    const nextEntries = updateEntry(state.entries, id, changes);
    const savedPersistently = storageApi.saveEntries(nextEntries);
    setState({
      entries: nextEntries,
      ...(savedPersistently !== true ? { persistent: false } : {}),
      ...(state.partnerAction?.entry?.id === id ? { partnerAction: null } : {}),
    });
    if (hadVoiceEdit) onVoiceEditEnd();
    return nextEntries;
  }

  function deleteEntryById(id) {
    const hadVoiceEdit = state.partnerAction?.kind === 'edit' && state.partnerAction?.entry?.id === id;
    const nextEntries = removeEntry(state.entries, id);
    const savedPersistently = storageApi.saveEntries(nextEntries);
    setState({
      entries: nextEntries,
      ...(savedPersistently !== true ? { persistent: false } : {}),
      ...(state.partnerAction?.entry?.id === id ? { partnerAction: null } : {}),
    });
    if (hadVoiceEdit) onVoiceEditEnd();
    return nextEntries;
  }

  function replaceEntries(nextList) {
    const hadVoiceEdit = state.partnerAction?.kind === 'edit';
    const hadVoiceDelete = state.partnerAction?.kind === 'delete';
    clearHistoryUndoTimer();
    historyReadContext = null;
    pendingHistorySelection = null;
    selectedHistoryEntry = null;
    const validEntries = [];
    const seenIds = new Set();
    if (Array.isArray(nextList)) {
      for (const item of nextList) {
        const check = validateEntry(item);
        if (check.ok && !seenIds.has(check.entry.id)) {
          seenIds.add(check.entry.id);
          validEntries.push(check.entry);
        }
      }
    }
    const savedPersistently = storageApi.saveEntries(validEntries);
    setState({
      entries: validEntries,
      partnerAction: null,
      draft: null,
      warnings: [],
      clarification: null,
      isEditing: false,
      editAmountPending: false,
      largeConfirmStage: 0,
      ...(savedPersistently !== true ? { persistent: false } : {}),
    });
    if (hadVoiceEdit) onVoiceEditEnd();
    if (hadVoiceDelete) onVoiceDeleteEnd();
    return savedPersistently === true;
  }

  function syncLocale() {
    setState({
      noHindiVoice: false,
      errorText: speechSupported ? '' : t('error_unsupported'),
      answerText: '',
    });
  }

  function dispose() {
    epoch += 1;
    clearHistoryUndoTimer();
    clearSessionSilenceTimer();
    clearRestartTimer();
    releaseWakeLock();
    speechIn.abort();
    speechOut.cancel();
  }

  return {
    getState: () => ({ ...state }),
    handleMicTap,
    listenAgain,
    handleTranscript,
    submitTypedText,
    confirmDraft,
    cancelDraft,
    stopConversation,
    interruptForUserAction,
    openEdit,
    closeEdit,
    resolveClarification,
    resetToIdle,
    updateEntryById,
    deleteEntryById,
    replaceEntries,
    syncLocale,
    dispose,
  };
}

/**
 * React hook wrapping createVoiceFlowController.
 */
export function useVoiceFlow(options = {}) {
  const controllerRef = useRef(null);
  const [, setTick] = useState(0);

  if (!controllerRef.current) {
    controllerRef.current = createVoiceFlowController({
      ...options,
      onChange: () => {
        setTick((n) => n + 1);
      },
    });
  }

  useEffect(() => {
    return () => {
      controllerRef.current?.dispose();
    };
  }, []);

  const ctrl = controllerRef.current;
  const currentState = ctrl.getState();

  return {
    ...currentState,
    handleMicTap: useCallback(() => ctrl.handleMicTap(), [ctrl]),
    listenAgain: useCallback(() => ctrl.listenAgain(), [ctrl]),
    submitTypedText: useCallback((text) => ctrl.submitTypedText(text), [ctrl]),
    confirmDraft: useCallback((override) => ctrl.confirmDraft(override), [ctrl]),
    cancelDraft: useCallback(() => ctrl.cancelDraft(), [ctrl]),
    stopConversation: useCallback(() => ctrl.stopConversation(), [ctrl]),
    interruptForUserAction: useCallback(() => ctrl.interruptForUserAction(), [ctrl]),
    openEdit: useCallback(() => ctrl.openEdit(), [ctrl]),
    closeEdit: useCallback(() => ctrl.closeEdit(), [ctrl]),
    resolveClarification: useCallback((opt) => ctrl.resolveClarification(opt), [ctrl]),
    resetToIdle: useCallback(() => ctrl.resetToIdle(), [ctrl]),
    updateEntryById: useCallback((id, changes) => ctrl.updateEntryById(id, changes), [ctrl]),
    deleteEntryById: useCallback((id) => ctrl.deleteEntryById(id), [ctrl]),
    replaceEntries: useCallback((nextList) => ctrl.replaceEntries(nextList), [ctrl]),
    syncLocale: useCallback(() => ctrl.syncLocale(), [ctrl]),
  };
}
