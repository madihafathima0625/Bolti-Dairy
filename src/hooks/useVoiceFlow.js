/**
 * Bolti Diary — Voice Flow State Machine & React Hook
 *
 * States: idle -> listening -> processing -> clarifying | confirming | answering -> saved | error -> idle
 *
 * Privacy: Never console.logs transcripts or amounts.
 * Safety: Never saves an entry without explicit user confirmation (Confirm button
 *         or spoken "yes" recognized by parseConfirmation).
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  parseUtterance,
  parseConfirmation,
  parseAmounts,
} from '../lib/parser';
import {
  createEntry,
  addEntry,
  totalEarned,
  totalReceived,
  pendingStatus,
  daysWorked,
} from '../lib/ledger';
import { loadEntries, saveEntries, isPersistent } from '../lib/storage';
import * as speechInput from '../lib/speechInput';
import * as speechOutput from '../lib/speechOutput';
import { t } from '../i18n';

const VISIBLE_WARNINGS = new Set([
  'date_assumed_yesterday',
  'date_assumed_past',
  'no_currency_word',
  'large_amount',
]);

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
 * Formats a YYYY-MM-DD date into natural Hindi for speech readback.
 */
function formatDateForSpeech(dateStr, todayStr) {
  if (!dateStr || dateStr === todayStr) return 'आज';
  const [y, m, d] = todayStr.split('-').map(Number);
  const yesterday = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  if (dateStr === yesterday) return 'कल';
  return dateStr;
}

/**
 * Builds spoken readback text for a confirmation draft, including relevant warnings.
 */
export function buildReadbackText(draft, warnings = [], todayStr) {
  const dateWord = formatDateForSpeech(draft.date, todayStr);
  const site = (draft.site || '').trim();
  let base = '';

  if (draft.type === 'work') {
    base = site
      ? t('readback_work', { date: dateWord, site: `${site} के साइट पर `, amount: draft.amount })
      : t('readback_work_no_site', { date: dateWord, amount: draft.amount });
  } else if (draft.type === 'payment') {
    base = site
      ? t('readback_payment', { site: `${site} `, date: dateWord, amount: draft.amount })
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

  return spokenWarnings.length > 0 ? `${base} ${spokenWarnings.join(' ')}` : base;
}

/**
 * Builds answer text for query_* intents using ledger selectors.
 */
export function buildQueryAnswer(intent, entries) {
  switch (intent) {
    case 'query_earned': {
      const earned = totalEarned(entries);
      return earned === 0
        ? t('query_earned_zero')
        : t('query_earned_answer', { amount: earned });
    }
    case 'query_received': {
      const received = totalReceived(entries);
      return received === 0
        ? t('query_received_zero')
        : t('query_received_answer', { amount: received });
    }
    case 'query_pending': {
      const status = pendingStatus(entries);
      if (status.state === 'owed_to_worker') {
        return t('query_pending_owed', { amount: status.amount });
      }
      if (status.state === 'advance_outstanding') {
        return t('query_pending_advance', { amount: status.amount });
      }
      return t('query_pending_settled');
    }
    case 'query_days': {
      const days = daysWorked(entries);
      return days === 0
        ? t('query_days_zero')
        : t('query_days_answer', { days });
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
 * Pure/headless Voice Flow controller for deterministic testing and React integration.
 */
export function createVoiceFlowController(deps = {}) {
  const speechIn = deps.speechInput || speechInput;
  const speechOut = deps.speechOutput || speechOutput;
  const storageApi = deps.storage || { loadEntries, saveEntries, isPersistent };
  const getToday = deps.getToday || (() => getLocalTodayStr());
  const autoListenConfirm = deps.autoListenConfirm !== undefined ? deps.autoListenConfirm : true;
  const onChange = deps.onChange || (() => {});

  const speechSupported = speechIn.isSupported();
  const initialEntries = storageApi.loadEntries();
  const persistent = storageApi.isPersistent();

  let state = {
    flowState: 'idle', // 'idle' | 'listening' | 'processing' | 'clarifying' | 'confirming' | 'answering' | 'saved' | 'error'
    entries: initialEntries,
    persistent,
    speechSupported,
    noHindiVoice: false,
    showTypedFallback: !speechSupported,
    interimText: '',
    lastTranscript: '',
    draft: null,
    warnings: [],
    clarification: null, // { reason, message, options?: Array<{ label, type?, amount? }>, parsed? }
    answerText: '',
    errorCode: null,
    errorText: speechSupported ? '' : t('error_unsupported'),
    isEditing: false,
    reaskCount: 0,
  };

  function emit() {
    onChange({ ...state });
  }

  function setState(patch) {
    state = { ...state, ...patch };
    emit();
  }

  async function speakText(text) {
    if (!text) return { spoken: false };
    const res = await speechOut.speak(text, { lang: 'hi-IN' });
    if (res && res.reason === 'no_voice') {
      setState({ noHindiVoice: true });
    }
    return res;
  }

  function startListening({ preserveConfirming = false } = {}) {
    if (!state.speechSupported) {
      setState({
        flowState: 'error',
        errorCode: 'unsupported',
        errorText: t('error_unsupported'),
        showTypedFallback: true,
      });
      return false;
    }

    speechOut.cancel();
    const prevFlowState = state.flowState;

    if (!preserveConfirming) {
      setState({
        flowState: 'listening',
        interimText: '',
        errorCode: null,
        errorText: '',
        answerText: '',
      });
    } else {
      setState({
        interimText: '',
        errorCode: null,
        errorText: '',
      });
    }

    let gotFinal = false;

    const started = speechIn.start({
      lang: 'hi-IN',
      onInterim: (text) => {
        setState({ interimText: text });
      },
      onFinal: (text) => {
        gotFinal = true;
        handleTranscript(text);
      },
      onError: (code) => {
        const keyMap = {
          mic_denied: 'error_mic_denied',
          no_mic: 'error_no_mic',
          no_speech: 'error_no_speech',
          network: 'error_network',
          unsupported: 'error_unsupported',
        };
        const msgKey = keyMap[code] || 'error_unknown';
        setState({
          flowState: preserveConfirming && prevFlowState === 'confirming' ? 'confirming' : 'error',
          errorCode: code,
          errorText: t(msgKey),
          showTypedFallback: true,
          interimText: '',
        });
      },
      onEnd: () => {
        if (!gotFinal && state.flowState === 'listening') {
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

  function handleMicTap() {
    if (state.flowState === 'listening') {
      speechIn.stop();
      return;
    }
    startListening({ preserveConfirming: false });
  }

  async function handleTranscript(rawText) {
    const text = typeof rawText === 'string' ? rawText.trim() : '';
    if (!text) return;

    // Only run parseConfirmation when state is 'confirming'
    if (state.flowState === 'confirming' && state.draft) {
      const decision = parseConfirmation(text);
      if (decision === 'yes') {
        await confirmDraft();
        return;
      }
      if (decision === 'no') {
        cancelDraft();
        return;
      }
      // 'unclear': re-ask once, then rely on buttons
      if (state.reaskCount < 1) {
        const nextReask = state.reaskCount + 1;
        setState({ reaskCount: nextReask, lastTranscript: text, interimText: '' });
        const todayStr = getToday();
        const readback = buildReadbackText(state.draft, state.warnings, todayStr);
        await speakText(readback);
        if (autoListenConfirm && state.flowState === 'confirming' && state.speechSupported) {
          startListening({ preserveConfirming: true });
        }
      } else {
        setState({ lastTranscript: text, interimText: '' });
      }
      return;
    }

    setState({
      flowState: 'processing',
      interimText: '',
      lastTranscript: text,
      errorCode: null,
      errorText: '',
      clarification: null,
      isEditing: false,
    });

    const todayStr = getToday();
    const parsed = parseUtterance(text, { today: todayStr });

    // Query intents: answer from ledger, ignore all date warnings, no confirmation needed
    if (parsed.intent && parsed.intent.startsWith('query_')) {
      const answer = buildQueryAnswer(parsed.intent, state.entries);
      setState({
        flowState: 'answering',
        answerText: answer,
        draft: null,
        warnings: [],
      });
      await speakText(answer);
      return;
    }

    // Clarification needed: never guess or save
    if (parsed.needsClarification) {
      const reason = parsed.needsClarification;
      let message = t('clarify_intent_unclear');
      let options = [];

      if (reason === 'amount_missing') {
        message = t('clarify_amount_missing');
      } else if (reason === 'amount_multiple') {
        const candidates = parseAmounts(text).filter((c) => !c.followedByUnit);
        const amountsStr = candidates.map((c) => `₹${c.value}`).join(', ');
        message = t('clarify_amount_multiple', { amounts: amountsStr });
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
      } else {
        message = t('clarify_intent_unclear');
      }

      setState({
        flowState: 'clarifying',
        draft: null,
        warnings: [],
        clarification: {
          reason,
          message,
          options,
          parsed,
        },
      });
      await speakText(message);
      return;
    }

    // Valid work / payment / advance -> confirming
    const filteredWarnings = (parsed.warnings || []).filter((w) => VISIBLE_WARNINGS.has(w));
    const draft = {
      type: parsed.intent,
      amount: parsed.amount,
      date: parsed.date,
      site: parsed.site || '',
      note: '',
      ...(parsed.hours !== null && parsed.hours !== undefined ? { hours: parsed.hours } : {}),
      transcript: parsed.transcript,
    };

    setState({
      flowState: 'confirming',
      draft,
      warnings: filteredWarnings,
      reaskCount: 0,
      isEditing: false,
    });

    const readback = buildReadbackText(draft, filteredWarnings, todayStr);
    await speakText(readback);

    if (autoListenConfirm && state.flowState === 'confirming' && !state.isEditing && state.speechSupported) {
      startListening({ preserveConfirming: true });
    }
  }

  /**
   * Resolves a clarification tap (e.g. choosing 'work' vs 'payment', or choosing one of multiple amounts).
   */
  async function resolveClarification(option) {
    if (!state.clarification || !state.clarification.parsed) return;
    const prev = state.clarification.parsed;
    const todayStr = getToday();

    let nextIntent = prev.intent;
    let nextAmount = prev.amount;

    if (option.kind === 'intent') {
      nextIntent = option.intentType;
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
      await speakText(t('clarify_amount_missing'));
      return;
    }

    const filteredWarnings = (prev.warnings || []).filter((w) => VISIBLE_WARNINGS.has(w));
    const draft = {
      type: nextIntent,
      amount: nextAmount,
      date: prev.date,
      site: prev.site || '',
      note: '',
      ...(prev.hours !== null && prev.hours !== undefined ? { hours: prev.hours } : {}),
      transcript: prev.transcript,
    };

    setState({
      flowState: 'confirming',
      clarification: null,
      draft,
      warnings: filteredWarnings,
      reaskCount: 0,
    });

    const readback = buildReadbackText(draft, filteredWarnings, todayStr);
    await speakText(readback);
  }

  async function confirmDraft(overrideInput) {
    const source = overrideInput || state.draft;
    if (!source) return { ok: false, error: 'No draft to confirm' };

    const entryInput = {
      type: source.type,
      amount: Number(source.amount),
      date: source.date,
      site: source.site || '',
      note: source.note || '',
      ...(source.hours !== undefined && source.hours !== null && source.hours !== ''
        ? { hours: Number(source.hours) }
        : {}),
    };

    const result = createEntry(entryInput);
    if (!result.ok) {
      setState({
        errorCode: 'save_failed',
        errorText: t('error_save_failed', { reason: result.error }),
      });
      return result;
    }

    const nextEntries = addEntry(state.entries, result.entry);
    storageApi.saveEntries(nextEntries);
    const savedMsg = buildSavedMessage(result.entry.type, nextEntries);

    speechIn.abort();
    setState({
      flowState: 'saved',
      entries: nextEntries,
      draft: null,
      warnings: [],
      isEditing: false,
      answerText: savedMsg,
      errorCode: null,
      errorText: '',
    });

    await speakText(savedMsg);
    return { ok: true, entry: result.entry };
  }

  function cancelDraft() {
    speechIn.abort();
    speechOut.cancel();
    setState({
      flowState: 'idle',
      draft: null,
      warnings: [],
      clarification: null,
      interimText: '',
      isEditing: false,
      reaskCount: 0,
      errorCode: null,
      errorText: '',
    });
  }

  function openEdit() {
    speechIn.abort();
    speechOut.cancel();
    setState({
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
  }

  function submitTypedText(text) {
    return handleTranscript(text);
  }

  function resetToIdle() {
    speechIn.abort();
    speechOut.cancel();
    setState({
      flowState: 'idle',
      interimText: '',
      draft: null,
      warnings: [],
      clarification: null,
      answerText: '',
      errorCode: null,
      errorText: '',
      isEditing: false,
      reaskCount: 0,
    });
  }

  return {
    getState: () => ({ ...state }),
    handleMicTap,
    handleTranscript,
    submitTypedText,
    confirmDraft,
    cancelDraft,
    openEdit,
    closeEdit,
    resolveClarification,
    resetToIdle,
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
      speechInput.abort();
      speechOutput.cancel();
    };
  }, []);

  const ctrl = controllerRef.current;
  const currentState = ctrl.getState();

  return {
    ...currentState,
    handleMicTap: useCallback(() => ctrl.handleMicTap(), [ctrl]),
    submitTypedText: useCallback((text) => ctrl.submitTypedText(text), [ctrl]),
    confirmDraft: useCallback((override) => ctrl.confirmDraft(override), [ctrl]),
    cancelDraft: useCallback(() => ctrl.cancelDraft(), [ctrl]),
    openEdit: useCallback(() => ctrl.openEdit(), [ctrl]),
    closeEdit: useCallback(() => ctrl.closeEdit(), [ctrl]),
    resolveClarification: useCallback((opt) => ctrl.resolveClarification(opt), [ctrl]),
    resetToIdle: useCallback(() => ctrl.resetToIdle(), [ctrl]),
  };
}
