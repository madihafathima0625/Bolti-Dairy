import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createVoiceFlowController, buildQueryAnswer, buildReadbackText } from './useVoiceFlow';
import {
  createEntry,
  totalEarned,
  totalReceived,
  totalAdvances,
  pending,
} from '../lib/ledger';
import { filterHistoryEntries } from '../lib/history';
import {
  buildFullStatementSummary,
  buildFullStatementDetails,
} from '../lib/fullStatement';
import { loadEntries, saveEntries, isPersistent, clearMemoryStore } from '../lib/storage';
import { prepareForUserAction } from '../lib/userAction';

function makeMockSpeechInput({ supported = true } = {}) {
  let handlers = {};
  return {
    isSupported: () => supported,
    start: vi.fn((opts) => {
      handlers = opts;
      return supported;
    }),
    stop: vi.fn(),
    abort: vi.fn(),
    triggerInterim: (text) => handlers.onInterim?.(text),
    triggerFinal: (text, alternatives) => handlers.onFinal?.(text, alternatives),
    triggerError: (code) => handlers.onError?.(code),
    triggerEnd: () => handlers.onEnd?.(),
  };
}

function makeMockSpeechOutput() {
  return {
    isSupported: () => true,
    hasVoice: () => true,
    speak: vi.fn().mockResolvedValue({ spoken: true }),
    cancel: vi.fn(),
  };
}

function makeHistoryEntry({ id, type = 'work', amount = 100, date = '2026-11-28', site = '' }) {
  const result = createEntry({ type, amount, date, site });
  return {
    ...result.entry,
    id,
    createdAt: `${date}T12:00:00.000Z`,
  };
}

function makeSeededStorage(entries) {
  let current = entries;
  return {
    loadEntries: () => current,
    saveEntries: vi.fn((next) => {
      current = next;
      return true;
    }),
    isPersistent: () => true,
  };
}

const createdControllers = [];

afterEach(() => {
  createdControllers.splice(0).forEach((controller) => controller.dispose());
});

describe('useVoiceFlow / createVoiceFlowController', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearMemoryStore();
  });

  function setup(opts = {}) {
    const speechIn = makeMockSpeechInput({ supported: opts.supported ?? true });
    const speechOut = makeMockSpeechOutput();
    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput: speechOut,
      storage: { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
      autoListen: false,
      echoDelayMs: opts.echoDelayMs ?? 400,
    });
    createdControllers.push(ctrl);
    return { ctrl, speechIn, speechOut };
  }

  it('(a) & (b) parses work 350 -> confirm -> saved, then payment 200 -> confirm -> pending 150', async () => {
    const { ctrl, speechIn } = setup();

    await ctrl.handleMicTap();
    expect(ctrl.getState().flowState).toBe('listening');

    await speechIn.triggerFinal('आज शर्मा जी के साइट पे काम किया, 350 रुपये');
    let st = ctrl.getState();
    expect(st.flowState).toBe('confirming');
    expect(st.draft.type).toBe('work');
    expect(st.draft.amount).toBe(350);
    expect(st.draft.site).toBe('शर्मा जी');
    expect(st.warnings).not.toContain('date_defaulted_today');

    await ctrl.confirmDraft();
    st = ctrl.getState();
    expect(st.flowState).toBe('listening');
    expect(st.entries).toHaveLength(1);
    expect(totalEarned(st.entries)).toBe(350);

    await ctrl.handleTranscript('आज शर्मा जी ने 200 रुपये दिए');
    st = ctrl.getState();
    expect(st.flowState).toBe('confirming');
    expect(st.draft.type).toBe('payment');
    expect(st.draft.amount).toBe(200);

    await ctrl.confirmDraft();
    st = ctrl.getState();
    expect(st.entries).toHaveLength(2);
    expect(totalEarned(st.entries)).toBe(350);
    expect(totalReceived(st.entries)).toBe(200);
    expect(pending(st.entries)).toBe(150);
  });

  it('(c) ambiguous utterance -> clarifying, nothing saved', async () => {
    const { ctrl } = setup();
    await ctrl.handleTranscript('आज काम किया और 300 रुपये दिए');
    const st = ctrl.getState();
    expect(st.flowState).toBe('clarifying');
    expect(st.clarification.reason).toBe('intent_ambiguous');
    expect(st.entries).toHaveLength(0);
  });

  it('(d) missing amount -> clarifying, nothing saved', async () => {
    const { ctrl } = setup();
    await ctrl.handleTranscript('आज शर्मा जी के साइट पे काम किया');
    const st = ctrl.getState();
    expect(st.flowState).toBe('clarifying');
    expect(st.clarification.reason).toBe('amount_missing');
    expect(st.entries).toHaveLength(0);
  });

  it('uses the first clear alternative when the primary transcript is unclear', async () => {
    const { ctrl, speechIn } = setup();
    await ctrl.handleMicTap();

    await speechIn.triggerFinal('अस्पष्ट शब्द', [
      { transcript: 'अस्पष्ट शब्द', confidence: 0.8 },
      { transcript: 'आज 500 रुपये काम किया', confidence: 0.6 },
      { transcript: 'आज 700 रुपये काम किया', confidence: 0.4 },
    ]);

    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().draft).toMatchObject({
      type: 'work',
      amount: 500,
      transcript: 'आज 500 रुपये काम किया',
    });
    expect(ctrl.getState().lastFinalTranscript).toBe('आज 500 रुपये काम किया');
  });

  it('tries alternatives when the primary intent is clear but the amount is missing', async () => {
    const { ctrl, speechIn } = setup();
    await ctrl.handleMicTap();

    await speechIn.triggerFinal('आज काम किया', [
      { transcript: 'आज काम किया', confidence: 0.8 },
      { transcript: 'आज 450 रुपये काम किया', confidence: 0.6 },
    ]);

    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().draft.amount).toBe(450);
  });

  it('keeps a valid primary transcript even when an alternative changes its amount', async () => {
    const { ctrl, speechIn } = setup();
    await ctrl.handleMicTap();

    await speechIn.triggerFinal('आज 350 रुपये काम किया', [
      { transcript: 'आज 350 रुपये काम किया', confidence: 0.8 },
      { transcript: 'आज 500 रुपये काम किया', confidence: 0.6 },
    ]);

    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().draft.amount).toBe(350);
    expect(ctrl.getState().draft.transcript).toBe('आज 350 रुपये काम किया');
  });

  it('speaks an example on the first parse failure and offers typing after the second', async () => {
    const { ctrl, speechIn, speechOut } = setup();
    await ctrl.handleMicTap();

    await speechIn.triggerFinal('अस्पष्ट शब्द', [
      { transcript: 'अस्पष्ट शब्द', confidence: 0.8 },
      { transcript: 'कुछ और शब्द', confidence: 0.6 },
      { transcript: 'आज काम किया', confidence: 0.4 },
    ]);
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('शर्मा जी के यहाँ छह दिन काम किया रोज़ पाँच सौ'),
      { lang: 'hi-IN' }
    );
    expect(ctrl.getState().showTypedFallback).toBe(false);

    await speechIn.triggerFinal('अभी भी अस्पष्ट', [
      { transcript: 'अभी भी अस्पष्ट', confidence: 0.7 },
    ]);
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('टाइप करके भी दर्ज कर सकते हैं'),
      { lang: 'hi-IN' }
    );
    expect(ctrl.getState().showTypedFallback).toBe(true);
    expect(ctrl.getState().typedFallbackOffered).toBe(true);
  });

  it('(e) cancel discards draft and saves nothing', async () => {
    const { ctrl } = setup();
    await ctrl.handleTranscript('आज 400 रुपये की दिहाड़ी की');
    expect(ctrl.getState().flowState).toBe('confirming');

    ctrl.cancelDraft();
    const st = ctrl.getState();
    expect(st.flowState).toBe('idle');
    expect(st.draft).toBeNull();
    expect(st.entries).toHaveLength(0);
  });

  it('(f) spoken "नहीं" in confirming -> nothing saved', async () => {
    const { ctrl } = setup();
    await ctrl.handleTranscript('आज 400 रुपये की दिहाड़ी की');
    expect(ctrl.getState().flowState).toBe('confirming');

    await ctrl.handleTranscript('नहीं');
    const st = ctrl.getState();
    expect(st.flowState).toBe('idle');
    expect(st.entries).toHaveLength(0);
  });

  it('(g) spoken "हाँ" in confirming -> saves entry', async () => {
    const { ctrl } = setup();
    await ctrl.handleTranscript('आज 400 रुपये की दिहाड़ी की');
    expect(ctrl.getState().flowState).toBe('confirming');

    await ctrl.handleTranscript('हाँ');
    const st = ctrl.getState();
    expect(st.flowState).toBe('saved');
    expect(st.entries).toHaveLength(1);
    expect(st.entries[0].amount).toBe(400);
  });

  it('accepts a whole-word slang affirmative after readback', async () => {
    const { ctrl } = setup();
    await ctrl.handleTranscript('आज 400 रुपये की दिहाड़ी की');
    await ctrl.handleTranscript('okay');

    expect(ctrl.getState().entries).toHaveLength(1);
    expect(ctrl.getState().entries[0].amount).toBe(400);
  });

  it('(h) unclear reply in confirming -> not saved', async () => {
    const { ctrl } = setup();
    await ctrl.handleTranscript('आज 400 रुपये की दिहाड़ी की');
    expect(ctrl.getState().flowState).toBe('confirming');

    await ctrl.handleTranscript('शायद');
    const st = ctrl.getState();
    expect(st.flowState).toBe('confirming');
    expect(st.entries).toHaveLength(0);
    expect(st.reaskCount).toBe(1);
  });

  it('(i) query_pending answers from saved data', async () => {
    const { ctrl } = setup();
    await ctrl.handleTranscript('आज 500 रुपये की दिहाड़ी की');
    await ctrl.confirmDraft();
    await ctrl.handleTranscript('आज 200 रुपये मिले');
    await ctrl.confirmDraft();

    await ctrl.handleTranscript('कितने पैसे बाकी हैं');
    const st = ctrl.getState();
    expect(st.flowState).toBe('answering');
    expect(st.answerText).toContain('300');
  });

  it('(j) mic_denied -> error state and typed fallback visible', async () => {
    const { ctrl, speechIn } = setup();
    await ctrl.handleMicTap();
    await speechIn.triggerError('mic_denied');

    const st = ctrl.getState();
    expect(st.flowState).toBe('error');
    expect(st.errorCode).toBe('mic_denied');
    expect(st.showTypedFallback).toBe(true);
  });

  it.each(['mic_denied', 'network', 'no_mic', 'unsupported', 'unknown'])(
    'does not restart recognition after fatal "%s" error and recognizer end',
    async (code) => {
      vi.useFakeTimers();
      try {
        const { ctrl, speechIn } = setup({ echoDelayMs: 0 });
        await ctrl.handleMicTap();
        expect(speechIn.start).toHaveBeenCalledTimes(1);

        await speechIn.triggerError(code);
        speechIn.triggerEnd();
        await vi.advanceTimersByTimeAsync(0);

        expect(speechIn.start).toHaveBeenCalledTimes(1);
        expect(ctrl.getState()).toMatchObject({
          flowState: 'error',
          errorCode: code,
          sessionActive: false,
          showTypedFallback: true,
        });
      } finally {
        vi.useRealTimers();
      }
    }
  );

  it('still retries recognition after a no_speech error', async () => {
    vi.useFakeTimers();
    try {
      const { ctrl, speechIn } = setup({ echoDelayMs: 0 });
      await ctrl.handleMicTap();

      await speechIn.triggerError('no_speech');

      expect(speechIn.start).toHaveBeenCalledTimes(2);
      expect(ctrl.getState().sessionActive).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('(k) saved entries survive a simulated reload via loadEntries()', async () => {
    const { ctrl } = setup();
    await ctrl.handleTranscript('आज 350 रुपये की दिहाड़ी की');
    await ctrl.confirmDraft();

    const reloaded = loadEntries();
    expect(reloaded).toHaveLength(1);
    expect(reloaded[0].amount).toBe(350);
    expect(reloaded[0].type).toBe('work');
  });
});


describe('useVoiceFlow — Conversational Partner Mode', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearMemoryStore();
  });

  function setupPartner({
    noVoice = false,
    autoListen = true,
    onNavigate,
    onHistoryFilter,
    onStatementFilter,
    getHistoryFilters,
    getRetryExample,
    getWelcomeLines,
    onUpdateEntry,
    onDeleteEntry,
    onVoiceDeleteRequest,
    onVoiceDeleteEnd,
    onVoiceEditRequest,
    speechOutput: suppliedSpeechOutput,
    storage,
  } = {}) {
    const speechIn = makeMockSpeechInput({ supported: true });
    let pendingSpeakResolvers = [];

    const speechOut = suppliedSpeechOutput || {
      isSupported: () => true,
      hasVoice: () => !noVoice,
      speak: vi.fn(() => {
        if (noVoice) {
          return Promise.resolve({ spoken: false, reason: 'no_voice' });
        }
        return Promise.resolve({ spoken: true });
      }),
      speakDeferred: () =>
        new Promise((resolve) => {
          pendingSpeakResolvers.push(resolve);
        }),
      resolveNextSpeak: () => {
        const fn = pendingSpeakResolvers.shift();
        if (fn) fn({ spoken: true });
      },
      cancel: vi.fn(),
    };

    const transitions = [];
    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput: speechOut,
      storage: storage || { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
      autoListen,
      noVoiceDelayMs: 0,
      echoDelayMs: 0,
      onNavigate,
      onHistoryFilter,
      onStatementFilter,
      getHistoryFilters,
      getRetryExample,
      getWelcomeLines,
      onUpdateEntry,
      onDeleteEntry,
      onVoiceDeleteRequest,
      onVoiceDeleteEnd,
      onVoiceEditRequest,
      onChange: (st) => {
        transitions.push(st);
        // Invariant: listening must NEVER be active while speaking
        expect(st.isSpeaking && st.flowState === 'listening').toBe(false);
      },
    });
    createdControllers.push(ctrl);

    return { ctrl, speechIn, speechOut, transitions };
  }

  it('speaks welcome lines in order and starts recognition only after the last line', async () => {
    const welcomeLines = ['पहला वाक्य।', 'दूसरा वाक्य।', 'तीसरा वाक्य।'];
    const resolvers = [];
    const speechOutput = {
      isSupported: () => true,
      hasVoice: () => true,
      speak: vi.fn(() => new Promise((resolve) => {
        resolvers.push(resolve);
      })),
      cancel: vi.fn(),
    };
    const { ctrl, speechIn } = setupPartner({
      speechOutput,
      getWelcomeLines: () => welcomeLines,
    });
    const firstTap = ctrl.handleMicTap();

    expect(speechOutput.speak.mock.calls.map(([text]) => text)).toEqual([welcomeLines[0]]);
    expect(speechIn.start).not.toHaveBeenCalled();
    resolvers.shift()({ spoken: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(speechOutput.speak.mock.calls.map(([text]) => text)).toEqual(welcomeLines.slice(0, 2));
    expect(speechIn.start).not.toHaveBeenCalled();
    resolvers.shift()({ spoken: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(speechOutput.speak.mock.calls.map(([text]) => text)).toEqual(welcomeLines);
    expect(speechIn.start).not.toHaveBeenCalled();
    resolvers.shift()({ spoken: true });
    await firstTap;
    expect(speechIn.start).toHaveBeenCalledTimes(1);

    ctrl.stopConversation();
    await ctrl.handleMicTap();
    expect(speechOutput.speak).toHaveBeenCalledTimes(3);
    expect(speechIn.start).toHaveBeenCalledTimes(2);
  });

  it('cancels the remaining welcome lines and starts listening on a second mic tap', async () => {
    let finishFirstLine;
    const speechOutput = {
      isSupported: () => true,
      hasVoice: () => true,
      speak: vi.fn(() => new Promise((resolve) => {
        finishFirstLine = resolve;
      })),
      cancel: vi.fn(),
    };
    const { ctrl, speechIn } = setupPartner({
      speechOutput,
      getWelcomeLines: () => ['पहला वाक्य।', 'दूसरा वाक्य।', 'तीसरा वाक्य।'],
    });
    const firstTap = ctrl.handleMicTap();

    await ctrl.handleMicTap();

    expect(speechOutput.cancel).toHaveBeenCalled();
    expect(speechIn.start).toHaveBeenCalledTimes(1);
    finishFirstLine({ spoken: true });
    await firstTap;
    expect(speechOutput.speak).toHaveBeenCalledTimes(1);
  });

  it('uses the active tab example in the recognition retry hint', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner({
      getRetryExample: () => 'आखिरी एंट्री हटाओ',
    });
    await ctrl.handleMicTap();
    await speechIn.triggerError('no_speech');

    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('आखिरी एंट्री हटाओ'),
      { lang: 'hi-IN' }
    );
  });

  it('clarifies missing agreed work rate and repeats the computed draft', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner({ autoListen: false });
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('छह दिन काम किया');

    expect(ctrl.getState().clarification.reason).toBe('rate_missing');
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      'रोज़ का कितना तय हुआ था?',
      { lang: 'hi-IN' }
    );

    await ctrl.handleTranscript('पांच सौ रोज़');
    expect(ctrl.getState().draft).toMatchObject({
      type: 'work',
      days: 6,
      rate: 500,
      amount: 3000,
    });
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('दर्ज करूँ'),
      { lang: 'hi-IN' }
    );
  });

  it('saves voice-confirmed agreed work days and rate with the entry', async () => {
    const { ctrl, speechIn } = setupPartner({ autoListen: false });
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('छह दिन रोज़ 500 काम किया');

    await ctrl.confirmDraft();

    expect(loadEntries()[0]).toMatchObject({
      type: 'work',
      amount: 3000,
      days: 6,
      rate: 500,
    });
  });

  it('keeps ordinary voice work entries without agreed days or rate', async () => {
    const { ctrl, speechIn } = setupPartner({ autoListen: false });
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 500 रुपये काम किया');

    await ctrl.confirmDraft();

    const saved = loadEntries()[0];
    expect(saved).toMatchObject({ type: 'work', amount: 500 });
    expect(saved).not.toHaveProperty('days');
    expect(saved).not.toHaveProperty('rate');
  });

  it('rejects an agreed-work amount mismatch without saving', async () => {
    const { ctrl, speechIn } = setupPartner({ autoListen: false });
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 500 रुपये काम किया');

    const result = await ctrl.confirmDraft({
      ...ctrl.getState().draft,
      days: 2,
      rate: 300,
    });

    expect(result.ok).toBe(false);
    expect(ctrl.getState().entries).toHaveLength(0);
    expect(loadEntries()).toHaveLength(0);
  });

  it('clarifies missing agreed work days and computes the draft total', async () => {
    const { ctrl, speechIn } = setupPartner({ autoListen: false });
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('रोज़ 500 काम किया');

    expect(ctrl.getState().clarification.reason).toBe('days_missing');

    await ctrl.handleTranscript('6 दिन');
    expect(ctrl.getState().draft).toMatchObject({
      type: 'work',
      days: 6,
      rate: 500,
      amount: 3000,
    });
  });

  it('corrects agreed days at confirmation and recomputes the total', async () => {
    const { ctrl, speechIn } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('छह दिन रोज़ 500 काम किया');
    expect(ctrl.getState().draft.amount).toBe(3000);

    await speechIn.triggerFinal('नहीं, सात दिन');
    expect(ctrl.getState().draft).toMatchObject({
      days: 7,
      rate: 500,
      amount: 3500,
    });
  });

  it('auto-listen starts ONLY AFTER speak promise resolves (never while speaking)', async () => {
    const speechIn = makeMockSpeechInput({ supported: true });
    let resolveSpeak;
    const speechOut = {
      isSupported: () => true,
      hasVoice: () => true,
      speak: vi.fn(
        () =>
          new Promise((resolve) => {
            resolveSpeak = resolve;
          })
      ),
      cancel: vi.fn(),
    };

    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput: speechOut,
      storage: { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
      autoListen: true,
      noVoiceDelayMs: 0,
      echoDelayMs: 0,
      onChange: (st) => {
        expect(st.isSpeaking && st.flowState === 'listening').toBe(false);
      },
    });
    createdControllers.push(ctrl);

    // First mic tap triggers greeting speech
    const tapPromise = ctrl.handleMicTap();
    expect(ctrl.getState().isSpeaking).toBe(true);
    expect(speechIn.start).not.toHaveBeenCalled();

    // Resolve greeting speech -> now auto-listen starts
    resolveSpeak({ spoken: true });
    await tapPromise;

    expect(ctrl.getState().isSpeaking).toBe(false);
    expect(ctrl.getState().flowState).toBe('listening');
    expect(speechIn.start).toHaveBeenCalledTimes(1);
  });

  it('yes saves, speaks balance + "और कुछ?", and keeps the session listening through silence', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();

    await ctrl.handleMicTap(); // greeting -> listening
    await speechIn.triggerFinal('आज 350 रुपये काम किया');
    expect(ctrl.getState().flowState).toBe('confirming');

    // Auto-listening started after readback
    await speechIn.triggerFinal('हाँ');
    const stAfterSave = ctrl.getState();
    expect(stAfterSave.listenContext).toBe('after_save');
    expect(stAfterSave.flowState).toBe('listening');
    expect(stAfterSave.entries).toHaveLength(1);
    expect(stAfterSave.entries[0].amount).toBe(350);
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('और कुछ?'),
      { lang: 'hi-IN' }
    );

    // Silence is handled by the persistent session rather than ending it.
    await speechIn.triggerError('no_speech');
    expect(ctrl.getState().flowState).toBe('listening');
    expect(ctrl.getState().sessionActive).toBe(true);
    ctrl.stopConversation();
    expect(ctrl.getState().errorCode).toBeNull();
  });

  it('keeps a confirmed entry in memory but warns if local save fails', async () => {
    const { ctrl, speechOut } = setupPartner({
      storage: {
        loadEntries: () => [],
        saveEntries: () => false,
        isPersistent: () => true,
      },
    });

    await ctrl.handleMicTap();
    await ctrl.handleTranscript('आज 400 रुपये काम किया');
    await ctrl.handleTranscript('हाँ');

    expect(ctrl.getState().entries).toHaveLength(1);
    expect(ctrl.getState().entries[0].amount).toBe(400);
    expect(ctrl.getState().persistent).toBe(false);
    expect(ctrl.getState().showTypedFallback).toBe(true);
    expect(ctrl.getState().errorText).toBe(
      'सेव नहीं हो पाया। कृपया बैकअप डाउनलोड करें।'
    );
    expect(speechOut.speak).toHaveBeenCalledWith(
      'सेव नहीं हो पाया। कृपया बैकअप डाउनलोड करें।',
      { lang: 'hi-IN' }
    );
  });

  it('no discards draft, acknowledges in Hindi, and auto-listens', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();

    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 400 रुपये काम किया');
    expect(ctrl.getState().flowState).toBe('confirming');

    const startsBefore = speechIn.start.mock.calls.length;
    await speechIn.triggerFinal('नहीं');
    expect(ctrl.getState().entries).toHaveLength(0);
    expect(ctrl.getState().draft).toBeNull();
    expect(speechOut.speak).toHaveBeenLastCalledWith('कोई बात नहीं, फिर आराम से बताइए', { lang: 'hi-IN' });
    expect(ctrl.getState().flowState).toBe('listening');
    expect(speechIn.start.mock.calls.length).toBe(startsBefore + 1);
  });

  it('unclear replies keep listening without saving', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();

    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 400 रुपये काम किया');
    const startsAfterReadback = speechIn.start.mock.calls.length;

    await speechIn.triggerFinal('शायद'); // 1st unclear -> re-asks once + auto-listens
    expect(ctrl.getState().reaskCount).toBe(1);
    expect(speechIn.start.mock.calls.length).toBe(startsAfterReadback + 1);

    await speechIn.triggerFinal('पता'); // Follow-up prompt -> listening resumes
    expect(speechIn.start.mock.calls.length).toBe(startsAfterReadback + 2);
    expect(ctrl.getState().entries).toHaveLength(0);
    expect(ctrl.getState().flowState).toBe('confirming');
    expect(speechOut.speak).toHaveBeenLastCalledWith('कृपया साफ़ बोलें, हाँ या नहीं।', { lang: 'hi-IN' });
  });

  it('large_amount requires two clear spoken confirmations', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();

    await ctrl.handleMicTap();
    const startsBeforeUtterance = speechIn.start.mock.calls.length;
    await speechIn.triggerFinal('आज 60000 रुपये काम किया');

    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().warnings).toContain('large_amount');
    expect(speechIn.start.mock.calls.length).toBe(startsBeforeUtterance + 1);
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('साठ हज़ार'),
      { lang: 'hi-IN' }
    );

    await speechIn.triggerFinal('हाँ');
    expect(ctrl.getState().entries).toHaveLength(0);
    expect(ctrl.getState().largeConfirmStage).toBe(2);
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('पक्का? हाँ बोलिए'),
      { lang: 'hi-IN' }
    );
    await speechIn.triggerFinal('हाँ');
    expect(ctrl.getState().entries).toHaveLength(1);
    expect(ctrl.getState().entries[0].amount).toBe(60000);
  });

  it('silence gives an example and typed fallback, then ends the session at 20 seconds', async () => {
    vi.useFakeTimers();
    const { ctrl, speechIn, speechOut } = setupPartner();

    try {
      await ctrl.handleMicTap();
      await speechIn.triggerError('no_speech');
      await speechIn.triggerError('no_speech');
      await speechIn.triggerError('no_speech');

      const prompts = speechOut.speak.mock.calls.map(([text]) => text);
      expect(prompts.some((text) =>
        text.includes('समझ नहीं आया। कहें: शर्मा जी के यहाँ छह दिन काम किया रोज़ पाँच सौ')
      )).toBe(true);
      expect(prompts).toContain('आवाज़ साफ़ नहीं समझी। नीचे टाइप करके भी दर्ज कर सकते हैं।');
      expect(ctrl.getState().showTypedFallback).toBe(true);
      expect(ctrl.getState().sessionActive).toBe(true);

      await vi.advanceTimersByTimeAsync(20000);
      expect(ctrl.getState().sessionActive).toBe(false);
      expect(ctrl.getState().flowState).toBe('idle');
    } finally {
      vi.useRealTimers();
    }
  });

  it('spoken "रुको" stops conversation immediately', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();

    await ctrl.handleMicTap();
    await speechIn.triggerFinal('रुको');
    expect(ctrl.getState().flowState).toBe('idle');
    expect(speechIn.abort).toHaveBeenCalled();
    expect(speechOut.cancel).toHaveBeenCalled();
    expect(ctrl.getState().entries).toHaveLength(0);
  });

  it.each(['बस', 'रुको', 'cancel'])('spoken stop command "%s" ends the active session', async (command) => {
    const { ctrl, speechIn } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal(command);
    expect(ctrl.getState().sessionActive).toBe(false);
    expect(ctrl.getState().flowState).toBe('idle');
  });

  it('keeps listening across two entries without another mic tap', async () => {
    const { ctrl, speechIn } = setupPartner();
    await ctrl.handleMicTap();
    const startsAfterFirstTap = speechIn.start.mock.calls.length;

    await speechIn.triggerFinal('आज 350 रुपये काम किया');
    await speechIn.triggerFinal('हाँ');
    await speechIn.triggerFinal('आज 200 रुपये मिले');
    await speechIn.triggerFinal('हाँ');

    expect(speechIn.start.mock.calls.length).toBeGreaterThan(startsAfterFirstTap + 3);
    expect(ctrl.getState().entries).toHaveLength(2);
    expect(ctrl.getState().sessionActive).toBe(true);
  });

  it('routes standalone navigation phrases but ignores them inside work utterances', async () => {
    const onNavigate = vi.fn();
    const { ctrl, speechIn, speechOut } = setupPartner({ onNavigate });
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('हिस्ट्री दिखाओ');
    expect(onNavigate).toHaveBeenLastCalledWith('history');
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      'इस अवधि में कोई एंट्री नहीं मिली।',
      { lang: 'hi-IN' }
    );

    await speechIn.triggerFinal('आज हिस्ट्री दिखाओ साइट पर 350 रुपये काम किया');
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(ctrl.getState().draft.type).toBe('work');
    expect(ctrl.getState().draft.amount).toBe(350);
  });

  it('voice amount edit updates and re-confirms before saving', async () => {
    const { ctrl, speechIn } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज शर्मा जी के साइट पे 350 रुपये काम किया');
    await speechIn.triggerFinal('बदलो');
    expect(ctrl.getState().editAmountPending).toBe(true);
    expect(ctrl.getState().entries).toHaveLength(0);

    await speechIn.triggerFinal('600 रुपये');
    expect(ctrl.getState().draft.amount).toBe(600);
    expect(ctrl.getState().draft.site).toBe('शर्मा जी');
    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().entries).toHaveLength(0);

    await speechIn.triggerFinal('हाँ');
    expect(ctrl.getState().entries).toHaveLength(1);
    expect(ctrl.getState().entries[0].amount).toBe(600);
  });

  it('keeps diagnostic transcript and parse details for the latest voice turn', async () => {
    const { ctrl, speechIn } = setupPartner();
    await ctrl.handleMicTap();
    speechIn.triggerInterim('आज शर्मा जी के साइट पे काम');
    await speechIn.triggerFinal('आज शर्मा जी के साइट पे काम किया 350 रुपये');

    expect(ctrl.getState()).toMatchObject({
      lastInterimTranscript: 'आज शर्मा जी के साइट पे काम',
      lastFinalTranscript: 'आज शर्मा जी के साइट पे काम किया 350 रुपये',
      lastParsedIntent: 'work',
      lastNeedsClarification: false,
    });

    await speechIn.triggerError('network');
    expect(ctrl.getState().lastSpeechErrorCode).toBe('network');
  });

  it('does not let a cancelled speech promise clear a newer speaking state', async () => {
    const speechIn = makeMockSpeechInput();
    const resolvers = [];
    const speechOut = {
      ...makeMockSpeechOutput(),
      speak: vi.fn(() => new Promise((resolve) => resolvers.push(resolve))),
    };
    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput: speechOut,
      storage: { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
      echoDelayMs: 0,
    });
    createdControllers.push(ctrl);

    const staleGreeting = ctrl.handleMicTap();
    ctrl.stopConversation();
    const currentTurn = ctrl.handleTranscript('आज 350 रुपये काम किया');

    resolvers[0]({ spoken: true });
    await staleGreeting;
    expect(ctrl.getState().isSpeaking).toBe(true);

    resolvers[1]({ spoken: true });
    await currentTurn;
    expect(ctrl.getState().isSpeaking).toBe(false);
  });

  it('does not auto-listen from a stale speech completion after a user action starts a newer turn', async () => {
    const speechIn = makeMockSpeechInput();
    const resolvers = [];
    const speechOut = {
      ...makeMockSpeechOutput(),
      speak: vi.fn(() => new Promise((resolve) => resolvers.push(resolve))),
    };
    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput: speechOut,
      storage: { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
      autoListen: true,
      echoDelayMs: 0,
    });
    createdControllers.push(ctrl);

    const firstSpeaker = ctrl.handleMicTap();
    const speakerButton = document.createElement('button');
    speakerButton.className = 'speaker-icon-btn';
    document.body.appendChild(speakerButton);
    expect(prepareForUserAction(speakerButton, ctrl.interruptForUserAction)).toBe('prepared');
    speakerButton.remove();
    const secondSpeaker = ctrl.handleTranscript('आज 350 रुपये काम किया');

    resolvers[0]({ spoken: true });
    await firstSpeaker;
    expect(speechIn.start).not.toHaveBeenCalled();

    resolvers[1]({ spoken: true });
    await secondSpeaker;
    expect(speechIn.start).toHaveBeenCalledTimes(1);
    expect(ctrl.getState().listenContext).toBe('confirm');
  });

  it('interrupts readback before confirm and saves the draft exactly once', async () => {
    const speechIn = makeMockSpeechInput();
    const save = vi.fn(() => true);
    const resolvers = [];
    const speechOut = {
      ...makeMockSpeechOutput(),
      speak: vi.fn(() => new Promise((resolve) => resolvers.push(resolve))),
    };
    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput: speechOut,
      storage: { loadEntries, saveEntries: save, isPersistent },
      getToday: () => '2026-11-28',
      autoListen: false,
    });
    createdControllers.push(ctrl);

    const readback = ctrl.handleTranscript('आज 350 रुपये काम किया');
    ctrl.interruptForUserAction();
    speechIn.abort();
    speechOut.cancel();
    const confirming = ctrl.confirmDraft();

    expect(save).toHaveBeenCalledTimes(1);
    expect(ctrl.getState().entries).toHaveLength(1);
    resolvers[0]({ spoken: true });
    await readback;
    expect(ctrl.getState().isSpeaking).toBe(true);

    resolvers[1]({ spoken: true });
    await confirming;
    expect(save).toHaveBeenCalledTimes(1);
    expect(ctrl.getState().entries).toHaveLength(1);
  });

  it('a second mic tap during the welcome cancels speech and starts recognition', async () => {
    const speechIn = makeMockSpeechInput();
    let resolveGreeting;
    const speechOut = {
      ...makeMockSpeechOutput(),
      speak: vi.fn(() => new Promise((resolve) => {
        resolveGreeting = resolve;
      })),
    };
    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput: speechOut,
      storage: { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
      autoListen: true,
    });
    createdControllers.push(ctrl);
    const greeting = ctrl.handleMicTap();

    expect(ctrl.getState().isSpeaking).toBe(true);
    ctrl.interruptForUserAction();
    speechIn.abort();
    speechOut.cancel();
    await ctrl.handleMicTap();
    resolveGreeting({ spoken: false, reason: 'cancelled' });
    await greeting;

    expect(ctrl.getState()).toMatchObject({
      flowState: 'listening',
      isSpeaking: false,
      sessionActive: true,
    });
    expect(speechIn.abort).toHaveBeenCalled();
    expect(speechOut.cancel).toHaveBeenCalled();
  });

  it('does not treat a delete word inside a work utterance as a delete command', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज साइट पर काम किया, 350 रुपये, पुराना सामान हटाओ');

    expect(ctrl.getState().draft).toMatchObject({ type: 'work', amount: 350 });
    expect(speechOut.speak).not.toHaveBeenLastCalledWith(
      'हटाने के लिए स्क्रीन पर हटाएँ बटन दबाएँ।',
      { lang: 'hi-IN' }
    );
    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().entries).toHaveLength(0);

    await speechIn.triggerFinal('हाँ');
    expect(ctrl.getState().entries).toHaveLength(1);
    expect(ctrl.getState().entries[0].amount).toBe(350);
  });

  it('cancel button discards the draft without ending an active session', async () => {
    const { ctrl, speechIn } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 400 रुपये काम किया');
    await ctrl.cancelDraft();

    expect(ctrl.getState().draft).toBeNull();
    expect(ctrl.getState().entries).toHaveLength(0);
    expect(ctrl.getState().sessionActive).toBe(true);
    expect(ctrl.getState().flowState).toBe('listening');
  });

  it('confirms a payment without a date word using today and reads back "आज"', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('शर्मा जी ने 200 रुपये दिए');

    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().draft.date).toBe('2026-11-28');
    expect(ctrl.getState().draft.amount).toBe(200);
    expect(ctrl.getState().draft.site).toBe('शर्मा जी');
    expect(ctrl.getState().warnings).not.toContain('date_defaulted_today');
    expect(ctrl.getState().entries).toHaveLength(0);
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('आज'),
      { lang: 'hi-IN' }
    );
  });

  it('confirms work without a date word using today', async () => {
    const { ctrl, speechIn } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('शर्मा जी के साइट पे काम किया 350 रुपये');

    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().draft.date).toBe('2026-11-28');
    expect(ctrl.getState().draft.amount).toBe(350);
    expect(ctrl.getState().draft.site).toBe('शर्मा जी');
    expect(ctrl.getState().entries).toHaveLength(0);
  });

  it.each([
    ['कल 400 रुपये की दिहाड़ी की', '2026-11-27', 'date_assumed_yesterday'],
    ['परसों 400 रुपये की दिहाड़ी की', '2026-11-26', 'date_assumed_past'],
  ])('confirms "%s" with its date warning', async (utterance, date, warning) => {
    const { ctrl, speechIn } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal(utterance);

    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().draft.date).toBe(date);
    expect(ctrl.getState().warnings).toContain(warning);
    expect(ctrl.getState().entries).toHaveLength(0);
  });

  it('cancels a large amount when the first reply is unclear', async () => {
    const { ctrl, speechIn } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 60000 रुपये काम किया');
    await speechIn.triggerFinal('शायद');
    expect(ctrl.getState().draft).toBeNull();
    expect(ctrl.getState().entries).toHaveLength(0);
  });

  it('cancels a large amount on no and asks for a fresh utterance', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 60000 रुपये काम किया');
    await speechIn.triggerFinal('हाँ');
    await speechIn.triggerFinal('नहीं');
    expect(ctrl.getState().draft).toBeNull();
    expect(ctrl.getState().entries).toHaveLength(0);
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      'कोई बात नहीं, फिर आराम से बताइए',
      { lang: 'hi-IN' }
    );
  });

  it('reads recent history from saved entries', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज शर्मा जी के साइट पे 350 रुपये काम किया');
    await speechIn.triggerFinal('हाँ');
    await speechIn.triggerFinal('आखिरी एंट्री बताओ');

    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('आज'),
      { lang: 'hi-IN' }
    );
    expect(speechOut.speak.mock.lastCall[0]).toContain('शर्मा जी');
    expect(speechOut.speak.mock.lastCall[0]).toContain('तीन सौ पचास रुपये');
  });

  it('asks before deleting the latest entry by voice', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 350 रुपये काम किया');
    await speechIn.triggerFinal('हाँ');
    await speechIn.triggerFinal('आखिरी एंट्री हटाओ');

    expect(ctrl.getState().entries).toHaveLength(1);
    expect(speechOut.speak.mock.lastCall[0]).toContain('350 रुपये');
    expect(speechOut.speak.mock.lastCall[0]).toContain('मिटाऊँ');
    expect(ctrl.getState().partnerAction).toMatchObject({ kind: 'delete' });
  });

  it('deletes the latest entry only after a clear spoken yes', async () => {
    const onDeleteEntry = vi.fn();
    const onVoiceDeleteRequest = vi.fn();
    const { ctrl, speechIn } = setupPartner({
      onDeleteEntry,
      onVoiceDeleteRequest,
    });
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 350 रुपये काम किया');
    await speechIn.triggerFinal('हाँ');
    await speechIn.triggerFinal('आखिरी वाला हटा दो');

    expect(onVoiceDeleteRequest).toHaveBeenCalledWith(
      ctrl.getState().partnerAction.entry.id
    );
    await speechIn.triggerFinal('नहीं');
    expect(onDeleteEntry).not.toHaveBeenCalled();
  });

  it('edits a uniquely matching amount only after spoken confirmation', async () => {
    const onUpdateEntry = vi.fn();
    const onVoiceEditRequest = vi.fn();
    const { ctrl, speechIn } = setupPartner({
      onUpdateEntry,
      onVoiceEditRequest,
    });
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 350 रुपये काम किया');
    await speechIn.triggerFinal('हाँ');
    await speechIn.triggerFinal('वो 350 वाला बदल के 400 कर दो');

    const entryId = ctrl.getState().partnerAction.entry.id;
    expect(onVoiceEditRequest).toHaveBeenCalledWith(
      entryId,
      { amount: 400 }
    );
    await speechIn.triggerFinal('हाँ');
    expect(onUpdateEntry).toHaveBeenCalledWith(
      entryId,
      { amount: 400 }
    );
  });

  it('filters History by contractor, reports the visible count, and clears all filters', async () => {
    let filters = { type: 'all', site: '', period: 'all' };
    const onHistoryFilter = vi.fn((next) => {
      filters = next;
    });
    const onNavigate = vi.fn();
    const storage = makeSeededStorage([
      makeHistoryEntry({ id: 'sharma', amount: 500, site: 'शर्मा जी' }),
      makeHistoryEntry({ id: 'verma', amount: 300, site: 'Verma ji', date: '2026-11-27' }),
    ]);
    const { ctrl, speechOut } = setupPartner({
      storage,
      getHistoryFilters: () => filters,
      onHistoryFilter,
      onNavigate,
    });

    await ctrl.handleTranscript('only Verma ji');
    expect(onNavigate).toHaveBeenLastCalledWith('history');
    expect(filters).toEqual({
      type: 'all',
      site: 'Verma ji',
      period: 'all',
      dateRange: null,
    });
    expect(speechOut.speak.mock.lastCall[0]).toContain('1 एंट्री');
    expect(speechOut.speak.mock.lastCall[0]).toContain('Verma ji');

    await ctrl.handleTranscript('सब दिखाओ');
    expect(filters).toEqual({
      type: 'all',
      site: '',
      period: 'all',
      dateRange: null,
    });
    expect(speechOut.speak.mock.calls.some(([text]) => text.includes('कुल 2 एंट्री')))
      .toBe(true);
  });

  it.each([
    ['कमाई दिखाओ', 'work', totalEarned, 500],
    ['मिले पैसे दिखाओ', 'payment', totalReceived, 200],
    ['एडवांस दिखाओ', 'advance', totalAdvances, 100],
  ])('speaks the %s total from the visible selector-filtered entries', async (command, type, selector, expected) => {
    const entries = [
      makeHistoryEntry({ id: 'work', amount: 500, site: 'Sharma ji' }),
      makeHistoryEntry({ id: 'payment', type: 'payment', amount: 200, site: 'Sharma ji' }),
      makeHistoryEntry({ id: 'advance', type: 'advance', amount: 100, site: 'Sharma ji' }),
    ];
    let filters = { type: 'all', site: '', period: 'all', dateRange: null };
    const { ctrl, speechOut } = setupPartner({
      autoListen: false,
      storage: makeSeededStorage(entries),
      getHistoryFilters: () => filters,
      onHistoryFilter: (next) => {
        filters = next;
      },
    });

    await ctrl.handleTranscript(command);
    const visible = filterHistoryEntries(entries, filters, '2026-11-28');
    expect(visible.every((entry) => entry.type === type)).toBe(true);
    expect(selector(visible)).toBe(expected);
    expect(filters.type).toBe(type);
    expect(speechOut.speak.mock.calls[0][0]).toContain(`${expected} रुपये`);
    expect(speechOut.speak.mock.calls.slice(2).join(' ')).toContain('दर्ज हुए');
  });

  it('navigates and applies contractor and resolver date filters before speaking matching History totals', async () => {
    const entries = [
      makeHistoryEntry({ id: 'work-start', amount: 500, date: '2026-11-16', site: 'Sharma ji' }),
      makeHistoryEntry({ id: 'payment-middle', type: 'payment', amount: 100, date: '2026-11-19', site: 'Sharma ji' }),
      makeHistoryEntry({ id: 'work-end', amount: 200, date: '2026-11-22', site: 'शर्मा जी' }),
      makeHistoryEntry({ id: 'outside-before', amount: 1000, date: '2026-11-15', site: 'Sharma ji' }),
      makeHistoryEntry({ id: 'outside-after', amount: 1200, date: '2026-11-23', site: 'Sharma ji' }),
      makeHistoryEntry({ id: 'other-site', amount: 900, date: '2026-11-21', site: 'Verma ji' }),
    ];
    const events = [];
    let filters = { type: 'all', site: '', period: 'all', dateRange: null };
    const speechOutput = {
      isSupported: () => true,
      hasVoice: () => true,
      speak: vi.fn((text) => {
        events.push(`speak:${text}`);
        return Promise.resolve({ spoken: true });
      }),
      cancel: vi.fn(),
    };
    const { ctrl } = setupPartner({
      autoListen: false,
      storage: makeSeededStorage(entries),
      getHistoryFilters: () => filters,
      onNavigate: (screen) => events.push(`navigate:${screen}`),
      onHistoryFilter: (next) => {
        filters = next;
        events.push('filters');
      },
      speechOutput,
    });

    await ctrl.handleTranscript('शर्मा जी की कमाई पिछले हफ्ते दिखाओ');

    expect(events.slice(0, 3)).toEqual([
      'navigate:history',
      'filters',
      expect.stringMatching(/^speak:/),
    ]);
    expect(filters).toMatchObject({
      type: 'work',
      site: 'Sharma ji',
      period: 'custom',
      dateRange: { start: '2026-11-16', end: '2026-11-22' },
    });
    const visible = filterHistoryEntries(entries, filters, '2026-11-28');
    expect(visible.map((entry) => entry.id)).toEqual(['work-end', 'work-start']);
    expect(totalEarned(visible)).toBe(700);
    expect(speechOutput.speak.mock.calls[0][0]).toBe('कुल कमाई 700 रुपये।');
    expect(speechOutput.speak.mock.calls.map(([text]) => text).join(' '))
      .not.toContain('1000 रुपये');
  });

  it('reads show-all entries newest-first in pages of five and offers the next page only when needed', async () => {
    const entries = Array.from({ length: 6 }, (_, index) => makeHistoryEntry({
      id: `show-${index}`,
      amount: (6 - index) * 100,
      date: `2026-11-${String(28 - index).padStart(2, '0')}`,
    }));
    const { ctrl, speechOut } = setupPartner({
      autoListen: false,
      storage: makeSeededStorage(entries),
    });

    await ctrl.handleTranscript('show entries');
    expect(speechOut.speak.mock.calls[0][0]).toBe('कुल 6 एंट्री हैं।');
    expect(speechOut.speak.mock.calls.slice(1, 6).map(([text]) => text)).toHaveLength(5);
    expect(speechOut.speak.mock.calls[1][0]).toContain('छह सौ');
    expect(speechOut.speak.mock.calls[5][0]).toContain('दो सौ');
    expect(speechOut.speak.mock.calls[6][0]).toBe('और बताऊँ?');

    await ctrl.handleTranscript('हाँ');
    expect(speechOut.speak.mock.calls[7][0]).toContain('एक सौ');
    expect(speechOut.speak.mock.calls).toHaveLength(8);
  });

  it('navigates to an empty filtered History result and says no entries without totals', async () => {
    const onNavigate = vi.fn();
    const onHistoryFilter = vi.fn();
    const { ctrl, speechOut } = setupPartner({
      autoListen: false,
      storage: makeSeededStorage([
        makeHistoryEntry({ id: 'existing', amount: 500, site: 'Sharma ji' }),
      ]),
      onNavigate,
      onHistoryFilter,
    });

    await ctrl.handleTranscript('Gupta ji ki kamai last week dikhao');

    expect(onNavigate).toHaveBeenLastCalledWith('history');
    expect(onHistoryFilter).toHaveBeenCalledWith(expect.objectContaining({
      type: 'work',
      site: 'Gupta ji',
      dateRange: { start: '2026-11-16', end: '2026-11-22' },
    }));
    expect(speechOut.speak).toHaveBeenCalledTimes(1);
    expect(speechOut.speak.mock.calls[0][0]).toBe('इस अवधि में कोई एंट्री नहीं मिली।');
  });

  it('sends full-statement filters to Statement before speaking matching selector totals', async () => {
    const entries = [
      makeHistoryEntry({ id: 'work-start', amount: 500, date: '2026-11-16', site: 'Sharma ji' }),
      makeHistoryEntry({ id: 'payment-end', type: 'payment', amount: 100, date: '2026-11-22', site: 'Sharma ji' }),
      makeHistoryEntry({ id: 'outside', amount: 900, date: '2026-11-15', site: 'Sharma ji' }),
      makeHistoryEntry({ id: 'other-site', amount: 1000, date: '2026-11-20', site: 'Verma ji' }),
    ];
    const events = [];
    let statementFilters = null;
    const speechOutput = {
      isSupported: () => true,
      hasVoice: () => true,
      speak: vi.fn((text) => {
        events.push(`speak:${text}`);
        return Promise.resolve({ spoken: true });
      }),
      cancel: vi.fn(),
    };
    const { ctrl } = setupPartner({
      autoListen: false,
      storage: makeSeededStorage(entries),
      onNavigate: (screen) => events.push(`navigate:${screen}`),
      onStatementFilter: (next) => {
        statementFilters = next;
        events.push('filters');
      },
      speechOutput,
    });

    await ctrl.handleTranscript('Sharma ji ka hisaab last week dikhao');

    expect(events.slice(0, 3)).toEqual([
      'navigate:statement',
      'filters',
      expect.stringMatching(/^speak:/),
    ]);
    expect(statementFilters).toEqual({
      site: 'Sharma ji',
      period: 'custom',
      dateRange: { start: '2026-11-16', end: '2026-11-22' },
    });
    const visible = filterHistoryEntries(entries, {
      type: 'all',
      site: statementFilters.site,
      period: statementFilters.period,
      dateRange: statementFilters.dateRange,
    }, '2026-11-28');
    const summary = buildFullStatementSummary(entries, {
      site: statementFilters.site,
      dateRange: statementFilters.dateRange,
    });
    expect(totalEarned(visible)).toBe(summary.totalEarned);
    expect(totalReceived(visible)).toBe(summary.totalReceived);
    expect(speechOutput.speak.mock.calls.map(([text]) => text)).toEqual(summary.spokenParts);
  });

  it('navigates home before speaking its stored balance, but ordinary balance questions stay put', async () => {
    const entries = [
      makeHistoryEntry({ id: 'work', amount: 500 }),
      makeHistoryEntry({ id: 'payment', type: 'payment', amount: 200 }),
    ];
    const events = [];
    const speechOutput = {
      isSupported: () => true,
      hasVoice: () => true,
      speak: vi.fn((text) => {
        events.push(`speak:${text}`);
        return Promise.resolve({ spoken: true });
      }),
      cancel: vi.fn(),
    };
    const onNavigate = vi.fn((screen) => events.push(`navigate:${screen}`));
    const { ctrl } = setupPartner({
      autoListen: false,
      storage: makeSeededStorage(entries),
      onNavigate,
      speechOutput,
    });

    await ctrl.handleTranscript('balance dikhao');
    const answer = buildQueryAnswer('query_pending', entries);
    expect(onNavigate).toHaveBeenLastCalledWith('home');
    expect(events[0]).toBe('navigate:home');
    expect(speechOutput.speak).toHaveBeenLastCalledWith(answer, { lang: 'hi-IN' });

    onNavigate.mockClear();
    await ctrl.handleTranscript('कितना बाकी है');
    expect(onNavigate).not.toHaveBeenCalled();
    expect(speechOutput.speak).toHaveBeenLastCalledWith(
      buildQueryAnswer('query_pending', entries),
      { lang: 'hi-IN' }
    );
  });

  it('does not start listening until all spoken show results finish', async () => {
    const resolvers = [];
    const speechOutput = {
      isSupported: () => true,
      hasVoice: () => true,
      speak: vi.fn(() => new Promise((resolve) => resolvers.push(resolve))),
      cancel: vi.fn(),
    };
    const entries = [
      makeHistoryEntry({ id: 'newest', amount: 200, date: '2026-11-28' }),
      makeHistoryEntry({ id: 'older', amount: 100, date: '2026-11-27' }),
    ];
    const { ctrl, speechIn } = setupPartner({
      storage: makeSeededStorage(entries),
      speechOutput,
      autoListen: true,
    });
    const result = ctrl.handleTranscript('show entries');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(speechOutput.speak).toHaveBeenCalledTimes(1);
    expect(speechIn.start).not.toHaveBeenCalled();

    resolvers.shift()({ spoken: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(speechOutput.speak).toHaveBeenCalledTimes(2);
    expect(speechIn.start).not.toHaveBeenCalled();

    resolvers.shift()({ spoken: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(speechOutput.speak).toHaveBeenCalledTimes(3);
    expect(speechIn.start).not.toHaveBeenCalled();

    resolvers.shift()({ spoken: true });
    await result;
    expect(speechIn.start).toHaveBeenCalledTimes(1);
  });

  it('cancels the remaining show-result sentences when interrupted', async () => {
    let resolveSpeech;
    const speechOutput = {
      isSupported: () => true,
      hasVoice: () => true,
      speak: vi.fn(() => new Promise((resolve) => {
        resolveSpeech = resolve;
      })),
      cancel: vi.fn(),
    };
    const { ctrl } = setupPartner({
      autoListen: false,
      storage: makeSeededStorage([
        makeHistoryEntry({ id: 'newest', amount: 200, date: '2026-11-28' }),
        makeHistoryEntry({ id: 'older', amount: 100, date: '2026-11-27' }),
      ]),
      speechOutput,
    });

    const result = ctrl.handleTranscript('show entries');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(speechOutput.speak).toHaveBeenCalledTimes(1);
    await ctrl.handleMicTap();
    resolveSpeech({ spoken: false, reason: 'cancelled' });
    await result;

    expect(speechOutput.cancel).toHaveBeenCalled();
    expect(speechOutput.speak).toHaveBeenCalledTimes(1);
  });

  it('reads the visible History newest first in pages of at most five entries', async () => {
    const entries = Array.from({ length: 6 }, (_, index) => makeHistoryEntry({
      id: `entry-${index}`,
      amount: (6 - index) * 100,
      date: `2026-11-${String(28 - index).padStart(2, '0')}`,
    }));
    const { ctrl, speechIn, speechOut } = setupPartner({
      storage: makeSeededStorage(entries),
    });

    await ctrl.handleTranscript('read my history');
    expect(speechOut.speak).toHaveBeenCalledTimes(6);
    expect(speechOut.speak.mock.calls[0][0]).toContain('छह सौ');
    expect(speechOut.speak.mock.calls[4][0]).toContain('दो सौ');
    expect(speechOut.speak.mock.calls[5][0]).toBe('और बताऊँ?');

    await speechIn.triggerFinal('हाँ');
    expect(speechOut.speak).toHaveBeenCalledTimes(8);
    expect(speechOut.speak.mock.calls[6][0]).toContain('एक सौ');
    expect(speechOut.speak.mock.calls[7][0]).toBe('और बताऊँ?');

    await speechIn.triggerFinal('हाँ');
    expect(speechOut.speak).toHaveBeenCalledTimes(9);
    expect(speechOut.speak.mock.calls[8][0]).toBe('इतनी ही एंट्री हैं।');
  });

  it('asks which matching entry before acting when voice selection is ambiguous', async () => {
    const entries = [
      makeHistoryEntry({ id: 'newer', amount: 500, site: 'शर्मा जी' }),
      makeHistoryEntry({ id: 'older', amount: 500, site: 'Verma ji', date: '2026-11-27' }),
    ];
    const { ctrl, speechOut } = setupPartner({ storage: makeSeededStorage(entries) });

    await ctrl.handleTranscript('500 वाली');
    expect(ctrl.getState().partnerAction).toBeNull();
    expect(speechOut.speak.mock.calls.map(([text]) => text).join(' '))
      .toContain('कौन सी एंट्री');

    await ctrl.handleTranscript('दूसरी वाली');
    expect(ctrl.getState().partnerAction).toBeNull();
    expect(speechOut.speak.mock.lastCall[0]).toContain('Verma ji');
  });

  it('deletes only after yes and restores the identical entry and balance during undo', async () => {
    const entries = [
      makeHistoryEntry({ id: 'work', amount: 300, date: '2026-11-27', site: 'Sharma ji' }),
      makeHistoryEntry({ id: 'payment', type: 'payment', amount: 150, site: 'Sharma ji' }),
    ];
    const { ctrl, speechOut } = setupPartner({ storage: makeSeededStorage(entries) });
    const initialBalance = pending(entries);

    await ctrl.handleTranscript('आखिरी एंट्री हटाओ');
    expect(ctrl.getState().entries).toEqual(entries);
    expect(ctrl.getState().partnerAction.kind).toBe('delete');
    expect(speechOut.speak.mock.lastCall[0]).toContain('क्या इसे मिटाऊँ');

    await ctrl.handleTranscript('हाँ');
    expect(ctrl.getState().entries).toHaveLength(1);
    expect(ctrl.getState().partnerAction.kind).toBe('undo');
    expect(speechOut.speak.mock.lastCall[0]).toContain('दस सेकंड');

    await ctrl.handleTranscript('हाँ');
    expect(ctrl.getState().entries).toEqual(entries);
    expect(pending(ctrl.getState().entries)).toBe(initialBalance);
    expect(ctrl.getState().partnerAction).toBeNull();
  });

  it('cancels a pending delete without changing the ledger', async () => {
    const entry = makeHistoryEntry({ id: 'work', amount: 300 });
    const { ctrl } = setupPartner({ storage: makeSeededStorage([entry]) });

    await ctrl.handleTranscript('आखिरी एंट्री हटाओ');
    await ctrl.handleTranscript('रहने दो');

    expect(ctrl.getState().entries).toEqual([entry]);
    expect(ctrl.getState().partnerAction).toBeNull();
  });

  it('keeps delete pending for unclear replies and requires a clear yes', async () => {
    const entry = makeHistoryEntry({ id: 'work', amount: 300 });
    const { ctrl } = setupPartner({ storage: makeSeededStorage([entry]) });

    await ctrl.handleTranscript('आखिरी एंट्री हटाओ');
    await ctrl.handleTranscript('okay');
    expect(ctrl.getState().entries).toEqual([entry]);
    expect(ctrl.getState().partnerAction.kind).toBe('delete');

    await ctrl.handleTranscript('हाँ');
    expect(ctrl.getState().entries).toHaveLength(0);
    expect(ctrl.getState().partnerAction.kind).toBe('undo');
  });

  it('expires voice undo after ten seconds', async () => {
    vi.useFakeTimers();
    try {
      const entry = makeHistoryEntry({ id: 'work', amount: 300 });
      const { ctrl } = setupPartner({ storage: makeSeededStorage([entry]) });

      await ctrl.handleTranscript('आखिरी एंट्री हटाओ');
      await ctrl.handleTranscript('हाँ');
      expect(ctrl.getState().partnerAction.kind).toBe('undo');

      await vi.advanceTimersByTimeAsync(9999);
      expect(ctrl.getState().partnerAction.kind).toBe('undo');
      await vi.advanceTimersByTimeAsync(1);
      expect(ctrl.getState().partnerAction).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('speaks recovery when the requested History entry does not exist', async () => {
    const { ctrl, speechOut } = setupPartner({ storage: makeSeededStorage([]) });

    await ctrl.handleTranscript('500 वाली');

    expect(speechOut.speak.mock.lastCall[0]).toContain('कोई मिलती एंट्री नहीं मिली');
  });

  it.each([
    ['500 वाली अमाउंट बदल के 600 करो', { amount: 600 }, 'राशि'],
    ['500 वाली तारीख कल कर दो', { date: '2026-11-27' }, 'तारीख़'],
    ['500 वाली ठेकेदार बदल के वर्मा जी', { site: 'वर्मा जी' }, 'ठेकेदार'],
  ])('confirms and applies the voice edit "%s"', async (utterance, changes, spokenField) => {
    const entry = makeHistoryEntry({ id: 'work', amount: 500, site: 'शर्मा जी' });
    const { ctrl, speechOut } = setupPartner({ storage: makeSeededStorage([entry]) });

    await ctrl.handleTranscript(utterance);
    expect(ctrl.getState().entries[0]).toEqual(entry);
    expect(ctrl.getState().partnerAction.kind).toBe('edit');
    expect(speechOut.speak.mock.lastCall[0]).toContain(spokenField);

    await ctrl.handleTranscript('हाँ');
    expect(ctrl.getState().entries[0]).toMatchObject(changes);
  });

  it('rejects invalid voice edits without changing the entry', async () => {
    const entry = makeHistoryEntry({ id: 'work', amount: 500 });
    const { ctrl, speechOut } = setupPartner({ storage: makeSeededStorage([entry]) });

    await ctrl.handleTranscript('500 वाली अमाउंट बदल के 20000000 करो');

    expect(ctrl.getState().entries).toEqual([entry]);
    expect(ctrl.getState().partnerAction).toBeNull();
    expect(speechOut.speak.mock.lastCall[0]).toContain('यह बदलाव सही नहीं है');
  });

  it('does not use a new amount as the old entry selector', async () => {
    const entry = makeHistoryEntry({ id: 'existing', amount: 600 });
    const { ctrl, speechOut } = setupPartner({ storage: makeSeededStorage([entry]) });

    await ctrl.handleTranscript('अमाउंट बदल के 700 करो');

    expect(ctrl.getState().entries).toEqual([entry]);
    expect(ctrl.getState().partnerAction).toBeNull();
    expect(speechOut.speak.mock.lastCall[0]).toContain('कौन सी एंट्री');
  });

  it('warns before confirming an edit that would create a duplicate', async () => {
    const entries = [
      makeHistoryEntry({ id: 'first', amount: 500, date: '2026-11-27', site: 'Sharma ji' }),
      makeHistoryEntry({ id: 'second', amount: 600, date: '2026-11-27', site: 'शर्मा जी' }),
    ];
    const { ctrl, speechOut } = setupPartner({ storage: makeSeededStorage(entries) });

    await ctrl.handleTranscript('600 वाली अमाउंट बदल के 500 करो');

    expect(ctrl.getState().entries).toEqual(entries);
    expect(speechOut.speak.mock.lastCall[0]).toContain('ऐसी मिलती एंट्री भी है');
    expect(ctrl.getState().partnerAction.kind).toBe('edit');
  });

  it('does not reuse a selected contractor when recording a new Home entry', async () => {
    const entry = makeHistoryEntry({ id: 'existing', amount: 500, site: 'Sharma ji' });
    const { ctrl } = setupPartner({ storage: makeSeededStorage([entry]) });

    await ctrl.handleTranscript('Sharma ji ki');
    await ctrl.handleTranscript('आज 300 रुपये काम किया');

    expect(ctrl.getState().draft).toMatchObject({
      type: 'work',
      amount: 300,
      site: '',
    });
  });

  it('continues normally when requesting the screen wake lock fails', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'wakeLock');
    const request = vi.fn().mockRejectedValue(new Error('unsupported'));
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request },
    });

    try {
      const { ctrl } = setupPartner();
      await ctrl.handleMicTap();
      await Promise.resolve();
      expect(request).toHaveBeenCalledWith('screen');
      expect(ctrl.getState().sessionActive).toBe(true);
      expect(ctrl.getState().flowState).toBe('listening');
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'wakeLock', descriptor);
      else delete navigator.wakeLock;
    }
  });

  it('releases the screen wake lock when the session ends', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'wakeLock');
    const release = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: vi.fn().mockResolvedValue({ release }) },
    });

    try {
      const { ctrl } = setupPartner();
      await ctrl.handleMicTap();
      await Promise.resolve();
      ctrl.stopConversation();
      expect(release).toHaveBeenCalledTimes(1);
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'wakeLock', descriptor);
      else delete navigator.wakeLock;
    }
  });

  it('waits 400 ms after speech before starting recognition', async () => {
    vi.useFakeTimers();
    const speechIn = makeMockSpeechInput();
    const speechOut = makeMockSpeechOutput();
    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput: speechOut,
      storage: { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
    });
    createdControllers.push(ctrl);

    try {
      const greeting = ctrl.handleMicTap();
      await vi.advanceTimersByTimeAsync(399);
      expect(speechIn.start).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await greeting;
      expect(speechIn.start).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('intent_ambiguous can be answered by voice ("कमाई हुई") and saved', async () => {
    const { ctrl, speechIn } = setupPartner();

    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज काम किया और 300 रुपये दिए');
    expect(ctrl.getState().listenContext).toBe('clarify');
    expect(ctrl.getState().flowState).toBe('listening');
    expect(ctrl.getState().clarification.reason).toBe('intent_ambiguous');

    await speechIn.triggerFinal('कमाई हुई');
    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().draft.type).toBe('work');
    expect(ctrl.getState().draft.amount).toBe(300);

    await speechIn.triggerFinal('हाँ');
    expect(ctrl.getState().entries).toHaveLength(1);
    expect(ctrl.getState().entries[0].type).toBe('work');
    expect(ctrl.getState().entries[0].amount).toBe(300);
  });

  it('no Hindi voice path sets noHindiVoice, keeps speakingText, and still auto-listens', async () => {
    const { ctrl, speechIn } = setupPartner({ noVoice: true });

    await ctrl.handleMicTap();
    const st = ctrl.getState();
    expect(st.noHindiVoice).toBe(true);
    expect(st.speakingText).toContain('नमस्ते!');
    expect(st.flowState).toBe('listening');
    expect(speechIn.start).toHaveBeenCalledTimes(1);
  });

  it('keeps voice queries and subsequent saves consistent after updateEntryById, deleteEntryById, and replaceEntries', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();

    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 500 रुपये काम किया');
    await speechIn.triggerFinal('हाँ');
    const firstId = ctrl.getState().entries[0].id;

    // 1. Update entry through controller and verify query + subsequent confirmDraft
    ctrl.updateEntryById(firstId, { amount: 800 });
    await speechIn.triggerFinal('कितने पैसे बाकी हैं');
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('₹800'),
      { lang: 'hi-IN' }
    );

    await speechIn.triggerFinal('आज 200 रुपये मिले');
    await speechIn.triggerFinal('हाँ');
    expect(loadEntries().map((e) => e.amount)).toEqual([800, 200]);

    // 2. Delete the first entry and verify subsequent confirmDraft does not resurrect it
    ctrl.deleteEntryById(firstId);
    await speechIn.triggerFinal('आज 300 रुपये काम किया');
    await speechIn.triggerFinal('हाँ');
    expect(loadEntries().find((e) => e.id === firstId)).toBeUndefined();
    expect(loadEntries().map((e) => e.amount)).toEqual([200, 300]);

    // 3. Replace entries (backup restore) and verify query + subsequent confirmDraft use restored state
    ctrl.replaceEntries([
      {
        id: 'restored-1',
        type: 'work',
        amount: 1200,
        date: '2026-11-25',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-25T10:00:00.000Z',
      },
    ]);
    await speechIn.triggerFinal('कितने पैसे बाकी हैं');
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('₹1200'),
      { lang: 'hi-IN' }
    );

    await speechIn.triggerFinal('आज 100 रुपये मिले');
    await speechIn.triggerFinal('हाँ');
    expect(loadEntries().map((e) => e.amount)).toEqual([1200, 100]);
  });

  it('updates ledger totals immediately after replacing entries', () => {
    const { ctrl } = setupPartner({ autoListen: false });
    const restoredEntries = [
      makeHistoryEntry({ id: 'm1a-restored-work', amount: 1200 }),
      makeHistoryEntry({
        id: 'm1a-restored-payment',
        type: 'payment',
        amount: 200,
      }),
    ];

    ctrl.replaceEntries(restoredEntries);

    expect(totalEarned(ctrl.getState().entries)).toBe(1200);
    expect(totalReceived(ctrl.getState().entries)).toBe(200);
    expect(pending(ctrl.getState().entries)).toBe(1000);
    expect(loadEntries().map((entry) => entry.id)).toEqual([
      'm1a-restored-work',
      'm1a-restored-payment',
    ]);
  });

  it('persists partner voice delete and edit directly to storage and validates changes', async () => {
    const { ctrl, speechIn } = setupPartner();
    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 350 रुपये काम किया');
    await speechIn.triggerFinal('हाँ');

    await speechIn.triggerFinal('वो 350 वाला बदल के 450 कर दो');
    await speechIn.triggerFinal('हाँ');
    expect(loadEntries()).toHaveLength(1);
    expect(loadEntries()[0].amount).toBe(450);

    await speechIn.triggerFinal('आखिरी एंट्री हटाओ');
    await speechIn.triggerFinal('हाँ');
    expect(loadEntries()).toHaveLength(0);
  });
});

describe('useVoiceFlow — Contractor-Specific Balance Queries (Milestone 2)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearMemoryStore();
  });

  function setupWithEntries(seedEntries) {
    saveEntries(seedEntries);
    const speechIn = makeMockSpeechInput({ supported: true });
    const speechOut = makeMockSpeechOutput();
    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput: speechOut,
      storage: { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
      autoListen: false,
      noVoiceDelayMs: 0,
      echoDelayMs: 0,
    });
    createdControllers.push(ctrl);
    return { ctrl, speechIn, speechOut };
  }

  function makeTwoContractorEntries() {
    return [
      createEntry({ type: 'work', amount: 1000, date: '2026-11-26', site: 'Sharma ji' }).entry,
      createEntry({ type: 'payment', amount: 400, date: '2026-11-27', site: 'Sharma ji' }).entry,
      createEntry({ type: 'work', amount: 500, date: '2026-11-27', site: 'Verma ji' }).entry,
      createEntry({ type: 'payment', amount: 500, date: '2026-11-28', site: 'Verma ji' }).entry,
    ];
  }

  it('scopes pending balance queries per contractor and keeps overall queries combined', async () => {
    const entries = [
      ...makeTwoContractorEntries(),
      createEntry({ type: 'work', amount: 300, date: '2026-11-28', site: 'Ramesh ji' }).entry,
    ];
    const { ctrl, speechOut } = setupWithEntries(entries);

    // Sharma ji: 1000 - 400 = 600 (NOT combined 900)
    await ctrl.handleTranscript('Sharma ji ka kitna baaki hai');
    expect(ctrl.getState().flowState).toBe('answering');
    expect(ctrl.getState().answerText).toContain('Sharma ji');
    expect(ctrl.getState().answerText).toContain('₹600');
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('₹600'),
      { lang: 'hi-IN' }
    );

    // Verma ji: 500 - 500 = 0 (settled)
    await ctrl.handleTranscript('Verma ji ka kitna baaki hai');
    expect(ctrl.getState().answerText).toContain('Verma ji');
    expect(ctrl.getState().answerText).toContain('हिसाब पूरा है');

    // Overall query without site: 1800 - 900 = 900
    await ctrl.handleTranscript('कितने पैसे बाकी हैं?');
    expect(ctrl.getState().answerText).toContain('₹900');
  });

  it('scopes earned, received, and days queries by contractor', async () => {
    const entries = [
      createEntry({ type: 'work', amount: 1000, date: '2026-11-25', site: 'Sharma ji' }).entry,
      createEntry({ type: 'work', amount: 400, date: '2026-11-26', site: 'Sharma ji' }).entry,
      createEntry({ type: 'payment', amount: 600, date: '2026-11-26', site: 'Sharma ji' }).entry,
      createEntry({ type: 'work', amount: 500, date: '2026-11-27', site: 'Verma ji' }).entry,
      createEntry({ type: 'payment', amount: 500, date: '2026-11-28', site: 'Verma ji' }).entry,
    ];
    const { ctrl } = setupWithEntries(entries);

    await ctrl.handleTranscript('Sharma ji ke yahan kitni kamai hui');
    expect(ctrl.getState().answerText).toContain('Sharma ji');
    expect(ctrl.getState().answerText).toContain('₹1400');

    await ctrl.handleTranscript('Sharma ji ne kitne paise diye?');
    expect(ctrl.getState().answerText).toContain('Sharma ji');
    expect(ctrl.getState().answerText).toContain('₹600');

    await ctrl.handleTranscript('Sharma ji ke yahan kitne din kaam kiya');
    expect(ctrl.getState().answerText).toContain('Sharma ji');
    expect(ctrl.getState().answerText).toContain('2 दिन');
  });

  it('returns no-records-for-contractor answer for unknown contractor and never falls back to overall total', async () => {
    const { ctrl, speechOut } = setupWithEntries(makeTwoContractorEntries());

    await ctrl.handleTranscript('Gupta ji ka kitna baaki hai');
    const answer = ctrl.getState().answerText;
    expect(answer).toContain('Gupta ji');
    expect(answer).toContain('कोई हिसाब दर्ज नहीं');
    expect(answer).not.toContain('600');
    expect(answer).not.toContain('1500');
    expect(speechOut.speak).toHaveBeenLastCalledWith(answer, { lang: 'hi-IN' });
  });

  it('reflects History edits and deletes (M1 updateEntryById/deleteEntryById) in site-scoped queries', async () => {
    const entries = makeTwoContractorEntries();
    const { ctrl } = setupWithEntries(entries);

    // Edit Sharma ji work 1000 -> 1300 (pending becomes 1300 - 400 = 900)
    ctrl.updateEntryById(entries[0].id, { amount: 1300 });
    await ctrl.handleTranscript('how much does Sharma ji owe me');
    expect(ctrl.getState().answerText).toContain('₹900');

    // Delete Sharma ji payment 400 (pending becomes 1300)
    ctrl.deleteEntryById(entries[1].id);
    await ctrl.handleTranscript('Sharma ji ka kitna baaki hai');
    expect(ctrl.getState().answerText).toContain('₹1300');

    // Delete Sharma ji remaining entry -> now unknown/no records for Sharma ji
    ctrl.deleteEntryById(entries[0].id);
    await ctrl.handleTranscript('Sharma ji ka kitna baaki hai');
    expect(ctrl.getState().answerText).toContain('कोई हिसाब दर्ज नहीं');
    expect(ctrl.getState().answerText).not.toContain('500');
  });

  it('counts advances once in received and pending for site-scoped queries', async () => {
    const entries = [
      createEntry({ type: 'work', amount: 1000, date: '2026-11-26', site: 'Sharma ji' }).entry,
      createEntry({ type: 'payment', amount: 300, date: '2026-11-27', site: 'Sharma ji' }).entry,
      createEntry({ type: 'advance', amount: 200, date: '2026-11-28', site: 'Sharma ji' }).entry,
      createEntry({ type: 'advance', amount: 500, date: '2026-11-28', site: 'Verma ji' }).entry,
    ];
    const { ctrl } = setupWithEntries(entries);

    await ctrl.handleTranscript('Sharma ji ne kitne paise diye?');
    expect(ctrl.getState().answerText).toContain('₹500');

    await ctrl.handleTranscript('Sharma ji ka kitna baaki hai');
    expect(ctrl.getState().answerText).toContain('₹500');

    await ctrl.handleTranscript('Verma ji ka kitna baaki hai');
    expect(ctrl.getState().answerText).toContain('₹500');
    expect(ctrl.getState().answerText).toContain('एडवांस');
  });

  it('matches site names case-insensitively and ignores extra whitespace', () => {
    const entries = [
      createEntry({ type: 'work', amount: 800, date: '2026-11-26', site: '  Metro Station  ' }).entry,
      createEntry({ type: 'payment', amount: 250, date: '2026-11-27', site: 'metro station' }).entry,
      createEntry({ type: 'work', amount: 500, date: '2026-11-28', site: 'Other Site' }).entry,
    ];

    const pendingAnswer = buildQueryAnswer('query_pending', entries, '  mEtRo StAtIoN ');
    expect(pendingAnswer).toContain('Metro Station');
    expect(pendingAnswer).toContain('₹550');

    const earnedAnswer = buildQueryAnswer('query_earned', entries, 'METRO STATION');
    expect(earnedAnswer).toContain('₹800');
  });

  it('answers period queries from inclusive selector filters and speaks the same answer', async () => {
    const entries = [
      createEntry({ type: 'work', amount: 500, date: '2026-11-16', site: 'Sharma ji' }).entry,
      createEntry({ type: 'payment', amount: 100, date: '2026-11-22', site: 'शर्मा जी' }).entry,
      createEntry({ type: 'advance', amount: 50, date: '2026-11-20', site: 'Sharma ji' }).entry,
      createEntry({ type: 'work', amount: 900, date: '2026-11-15', site: 'Sharma ji' }).entry,
      createEntry({ type: 'work', amount: 1200, date: '2026-11-23', site: 'Sharma ji' }).entry,
    ];
    const dateRange = { start: '2026-11-16', end: '2026-11-22' };
    const { ctrl, speechOut } = setupWithEntries(entries);

    await ctrl.handleTranscript('how much did I earn from Sharma ji last week');

    const answer = ctrl.getState().answerText;
    expect(totalEarned(entries, { site: 'Sharma ji', dateRange })).toBe(500);
    expect(answer).toContain('₹500');
    expect(answer).toContain('2026-11-16 से 2026-11-22');
    expect(speechOut.speak).toHaveBeenLastCalledWith(answer, { lang: 'hi-IN' });
  });

  it('answers last advance and ranks siteMatch groups, ties, unnamed and unsettled balances', () => {
    const advanceEntries = [
      createEntry({ type: 'advance', amount: 40, date: '2026-11-16', site: 'Sharma ji' }).entry,
      createEntry({ type: 'advance', amount: 75, date: '2026-11-20', site: 'शर्मा जी' }).entry,
    ];
    const rankingEntries = [
      createEntry({ type: 'work', amount: 300, date: '2026-11-16', site: 'Sharma ji' }).entry,
      createEntry({ type: 'work', amount: 200, date: '2026-11-17', site: 'शर्मा जी' }).entry,
      createEntry({ type: 'work', amount: 600, date: '2026-11-18', site: 'Verma ji' }).entry,
      createEntry({ type: 'payment', amount: 100, date: '2026-11-19', site: 'Verma ji' }).entry,
      createEntry({ type: 'work', amount: 500, date: '2026-11-20', site: '' }).entry,
      createEntry({ type: 'work', amount: 200, date: '2026-11-21', site: 'Settled ji' }).entry,
      createEntry({ type: 'payment', amount: 200, date: '2026-11-22', site: 'Settled ji' }).entry,
    ];

    const advanceAnswer = buildQueryAnswer(
      'query_last_advance',
      advanceEntries,
      'Sharma ji',
      { start: '2026-11-16', end: '2026-11-22' }
    );
    expect(advanceAnswer).toContain('₹75');
    expect(advanceAnswer).toContain('2026-11-16 से 2026-11-22');

    const rankingAnswer = buildQueryAnswer('query_ranking', rankingEntries);
    expect(rankingAnswer).toContain('Sharma ji');
    expect(rankingAnswer).toContain('Verma ji');
    expect(rankingAnswer).toContain('बिना नाम');
    expect(rankingAnswer).toContain('₹500');
    expect(rankingAnswer).not.toContain('Settled ji');

    const emptyPeriodAnswer = buildQueryAnswer('query_pending', [], null, {
      start: '2026-11-16',
      end: '2026-11-22',
    });
    expect(emptyPeriodAnswer).toContain('इस अवधि में कोई रिकॉर्ड नहीं है');
    expect(emptyPeriodAnswer).toContain('2026-11-16 से 2026-11-22');
  });

  it('reuses the previous query filters on conversational follow-ups', async () => {
    const entries = [
      createEntry({ type: 'work', amount: 500, date: '2026-11-16', site: 'Sharma ji' }).entry,
      createEntry({ type: 'work', amount: 700, date: '2026-11-17', site: 'Verma ji' }).entry,
      createEntry({ type: 'work', amount: 400, date: '2026-10-12', site: 'Verma ji' }).entry,
    ];
    const { ctrl } = setupWithEntries(entries);

    await ctrl.handleTranscript('Sharma ji ki kitni kamai hui last week');
    expect(ctrl.getState().answerText).toContain('₹500');
    expect(ctrl.getState().answerText).toContain('2026-11-16 से 2026-11-22');

    await ctrl.handleTranscript('और Verma ji से?');
    expect(ctrl.getState().answerText).toContain('₹700');
    expect(ctrl.getState().answerText).toContain('2026-11-16 से 2026-11-22');

    await ctrl.handleTranscript('और पिछले महीने?');
    expect(ctrl.getState().answerText).toContain('₹400');
    expect(ctrl.getState().answerText).toContain('2026-10-01 से 2026-10-31');
  });

  it('does not apply query context to a saved entry and clears it on stop/reset', async () => {
    const { ctrl } = setupWithEntries([
      createEntry({ type: 'work', amount: 500, date: '2026-11-20', site: 'Sharma ji' }).entry,
    ]);

    await ctrl.handleTranscript('Sharma ji ka kitna baaki hai');
    await ctrl.handleTranscript('आज 200 रुपये मिले');
    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().draft.site).toBe('');

    ctrl.stopConversation();
    await ctrl.handleTranscript('और पिछले महीने?');
    expect(ctrl.getState().flowState).toBe('clarifying');
    expect(ctrl.getState().clarification.reason).toBe('intent_unclear');

    await ctrl.handleTranscript('कितने पैसे बाकी हैं');
    ctrl.resetToIdle();
    await ctrl.handleTranscript('और शर्मा जी से?');
    expect(ctrl.getState().flowState).toBe('clarifying');
    expect(ctrl.getState().clarification.reason).toBe('intent_unclear');
  });

  it('asks before answering an unsupported period and resolves it after clarification', async () => {
    const { ctrl } = setupWithEntries([
      createEntry({ type: 'work', amount: 500, date: '2026-11-20', site: 'Sharma ji' }).entry,
    ]);

    await ctrl.handleTranscript('how much did I earn this year');
    expect(ctrl.getState().flowState).toBe('clarifying');
    expect(ctrl.getState().clarification.reason).toBe('period_unknown');
    expect(ctrl.getState().answerText).toBe('');

    await ctrl.handleTranscript('पिछले महीने');
    expect(ctrl.getState().flowState).toBe('answering');
    expect(ctrl.getState().answerText).toContain('2026-10-01 से 2026-10-31');
  });
});

describe('useVoiceFlow — Full Hisaab (Milestone 9)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearMemoryStore();
  });

  function setupFullStatement(
    entries,
    speechOutput = makeMockSpeechOutput(),
    { autoListen = false, echoDelayMs = 0 } = {}
  ) {
    saveEntries(entries);
    const speechIn = makeMockSpeechInput({ supported: true });
    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput,
      storage: { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
      autoListen,
      noVoiceDelayMs: 0,
      echoDelayMs,
    });
    createdControllers.push(ctrl);
    return { ctrl, speechIn, speechOut: speechOutput };
  }

  it('speaks and displays the same selector-derived summary for a contractor', async () => {
    const entries = [
      createEntry({ type: 'work', amount: 800, date: '2026-11-26', site: 'Sharma ji' }).entry,
      createEntry({ type: 'payment', amount: 300, date: '2026-11-27', site: 'शर्मा जी' }).entry,
      createEntry({ type: 'advance', amount: 100, date: '2026-11-28', site: 'Sharma ji' }).entry,
      createEntry({ type: 'work', amount: 999, date: '2026-11-28', site: 'Verma ji' }).entry,
    ];
    const { ctrl, speechOut } = setupFullStatement(entries);

    await ctrl.handleTranscript('Sharma ji ka poora hisaab');

    const expected = buildFullStatementSummary(entries, { site: 'Sharma ji' });
    const spokenParts = speechOut.speak.mock.calls.map(([text]) => text);
    const spoken = spokenParts.join(' ');
    expect(ctrl.getState().answerText).toBe(expected.spokenText);
    expect(ctrl.getState().fullStatementActive).toBe(true);
    expect(spokenParts).toEqual(expected.spokenParts);
    expect(spoken).toBe(expected.spokenText);
    expect(spoken).toContain('कमाई 800 रुपये');
    expect(spoken).toContain('कुल 400 रुपये मिले');
    expect(spoken).toContain('इनमें 100 रुपये एडवांस हैं');
    expect(spoken).toContain('₹400 बाकी हैं');
    expect(spoken).toContain('आपने 1 दिन काम किया।');
  });

  it('continues speaking later parts after a part reports the safety timeout', async () => {
    vi.useFakeTimers();
    const entries = [
      createEntry({ type: 'work', amount: 500, date: '2026-11-20', site: 'Sharma ji' }).entry,
    ];
    const speechOut = makeMockSpeechOutput();
    speechOut.speak.mockImplementationOnce(
      () => new Promise((resolve) => {
        setTimeout(() => resolve({ spoken: true, reason: 'timeout' }), 12000);
      })
    );
    const { ctrl, speechOut: output } = setupFullStatement(entries, speechOut);

    try {
      const summaryPromise = ctrl.handleTranscript('Sharma ji ka poora hisaab');
      await vi.advanceTimersByTimeAsync(0);
      expect(output.speak).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(12000);
      await summaryPromise;

      const expected = buildFullStatementSummary(entries, { site: 'Sharma ji' });
      expect(output.speak.mock.calls.map(([text]) => text)).toEqual(expected.spokenParts);
    } finally {
      ctrl.stopConversation();
      vi.useRealTimers();
    }
  });

  it('keeps the session timer paused and microphone idle until the last part completes', async () => {
    vi.useFakeTimers();
    const entries = [
      createEntry({ type: 'work', amount: 500, date: '2026-11-20', site: 'Sharma ji' }).entry,
    ];
    const speechOut = makeMockSpeechOutput();
    const pendingSpeech = [];
    let speechCall = 0;
    speechOut.speak.mockImplementation((text) => {
      speechCall += 1;
      if (speechCall === 1) return Promise.resolve({ spoken: true });
      return new Promise((resolve) => pendingSpeech.push({ text, resolve }));
    });
    const { ctrl, speechIn } = setupFullStatement(entries, speechOut);

    try {
      await ctrl.handleMicTap();
      expect(speechIn.start).toHaveBeenCalledTimes(1);

      const summaryPromise = speechIn.triggerFinal('Sharma ji ka poora hisaab');
      const expected = buildFullStatementSummary(entries, { site: 'Sharma ji' });
      await vi.advanceTimersByTimeAsync(0);
      expect(pendingSpeech).toHaveLength(1);
      expect(speechIn.start).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(20000);
      expect(speechOut.cancel).not.toHaveBeenCalled();

      for (let index = 0; index < expected.spokenParts.length; index += 1) {
        expect(pendingSpeech[index].text).toBe(expected.spokenParts[index]);
        pendingSpeech[index].resolve({ spoken: true });
        if (index < expected.spokenParts.length - 1) {
          for (let flush = 0; flush < 10 && pendingSpeech.length <= index + 1; flush += 1) {
            await Promise.resolve();
          }
          expect(pendingSpeech).toHaveLength(index + 2);
          expect(speechIn.start).toHaveBeenCalledTimes(1);
        }
      }

      await summaryPromise;
      expect(speechIn.start).toHaveBeenCalledTimes(2);
    } finally {
      ctrl.stopConversation();
      vi.useRealTimers();
    }
  });

  it('speaks no more than five newest entries after yes and stops detail on no', async () => {
    const entries = Array.from({ length: 7 }, (_, index) =>
      createEntry({
        type: 'work',
        amount: (index + 1) * 100,
        date: `2026-11-${String(index + 1).padStart(2, '0')}`,
        site: 'Sharma ji',
      }).entry
    );
    const { ctrl, speechIn, speechOut } = setupFullStatement(entries);

    await ctrl.handleMicTap();
    await speechIn.triggerFinal('full statement');
    const summary = buildFullStatementSummary(entries);
    const callsBeforeDetails = speechOut.speak.mock.calls.length;
    await speechIn.triggerFinal('हाँ');

    const detailText = speechOut.speak.mock.calls
      .slice(callsBeforeDetails)
      .map(([text]) => text)
      .join(' ');
    expect(ctrl.getState().answerText).toBe(buildFullStatementDetails(summary));
    expect(detailText).toBe(buildFullStatementDetails(summary));
    expect(detailText.match(/ रुपये।/g)).toHaveLength(5);
    expect(detailText.indexOf('700 रुपये')).toBeLessThan(detailText.indexOf('600 रुपये'));
    expect(detailText).toContain('2 पुरानी एंट्री');
    expect(detailText).toContain('पूरी सूची स्क्रीन पर');
  });

  it('does not speak the detail list when the worker declines it', async () => {
    const entries = [
      createEntry({ type: 'work', amount: 500, date: '2026-11-20', site: 'Sharma ji' }).entry,
    ];
    const { ctrl, speechIn, speechOut } = setupFullStatement(entries);

    await ctrl.handleMicTap();
    await speechIn.triggerFinal('full statement');
    const summaryText = buildFullStatementSummary(entries).spokenText;
    const callsBeforeNo = speechOut.speak.mock.calls.length;
    await speechIn.triggerFinal('नहीं');
    expect(speechOut.speak).toHaveBeenCalledTimes(callsBeforeNo);
    expect(ctrl.getState().answerText).toBe(summaryText);
  });

  it('tapping the mic during summary speech cancels the remaining speech parts', async () => {
    const speechOut = makeMockSpeechOutput();
    let resolveSpeech;
    speechOut.speak.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSpeech = resolve; })
    );
    const { ctrl } = setupFullStatement([
      createEntry({ type: 'work', amount: 500, date: '2026-11-20', site: 'Sharma ji' }).entry,
    ], speechOut);

    const summaryPromise = ctrl.handleTranscript('full statement');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(speechOut.speak).toHaveBeenCalledTimes(1);
    await ctrl.handleMicTap();
    resolveSpeech({ spoken: false, reason: 'cancelled' });
    await summaryPromise;

    expect(speechOut.cancel).toHaveBeenCalled();
    expect(speechOut.speak).toHaveBeenCalledTimes(1);
    expect(ctrl.getState().isSpeaking).toBe(false);
  });
});

describe('useVoiceFlow — Payment Direction Guard (Milestone 3.1)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearMemoryStore();
  });

  it('puts "मैंने 200 दिए" into clarifying (direction_unclear) and saves nothing', async () => {
    const speechIn = makeMockSpeechInput({ supported: true });
    const speechOut = makeMockSpeechOutput();
    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput: speechOut,
      storage: { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
      autoListen: false,
      noVoiceDelayMs: 0,
      echoDelayMs: 0,
    });
    createdControllers.push(ctrl);

    await ctrl.handleTranscript('मैंने 200 दिए');

    const st = ctrl.getState();
    expect(st.flowState).toBe('clarifying');
    expect(st.clarification?.reason).toBe('direction_unclear');
    expect(st.clarification?.message).toContain('मिले हैं या आपने किसी को दिए');
    expect(st.draft).toBeNull();
    expect(st.entries).toHaveLength(0);
    expect(loadEntries()).toHaveLength(0);
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      st.clarification.message,
      { lang: 'hi-IN' }
    );
  });
});

describe('useVoiceFlow — Contractor Name Matching (Milestone 5)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearMemoryStore();
  });

  function setupMatching(seedEntries) {
    saveEntries(seedEntries);
    const speechIn = makeMockSpeechInput({ supported: true });
    const speechOut = makeMockSpeechOutput();
    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput: speechOut,
      storage: { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
      autoListen: false,
      noVoiceDelayMs: 0,
      echoDelayMs: 0,
    });
    createdControllers.push(ctrl);
    return { ctrl, speechIn, speechOut };
  }

  it('answers "शर्मा जी का कितना बाकी है" using entries stored under "Sharma ji" and says stored name', async () => {
    const { ctrl, speechOut } = setupMatching([
      createEntry({ type: 'work', amount: 1000, date: '2026-11-26', site: 'Sharma ji' }).entry,
      createEntry({ type: 'payment', amount: 400, date: '2026-11-27', site: 'Sharma ji' }).entry,
      createEntry({ type: 'work', amount: 500, date: '2026-11-28', site: 'Verma ji' }).entry,
    ]);

    await ctrl.handleTranscript('शर्मा जी का कितना बाकी है');
    expect(ctrl.getState().flowState).toBe('answering');
    expect(ctrl.getState().answerText).toContain('Sharma ji');
    expect(ctrl.getState().answerText).toContain('₹600');
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('Sharma ji'),
      { lang: 'hi-IN' }
    );
  });

  it('still returns no-records for an unknown contractor without falling back to overall totals', async () => {
    const { ctrl } = setupMatching([
      createEntry({ type: 'work', amount: 1000, date: '2026-11-26', site: 'Sharma ji' }).entry,
    ]);

    await ctrl.handleTranscript('गुप्ता जी का कितना बाकी है');
    expect(ctrl.getState().answerText).toContain('गुप्ता जी');
    expect(ctrl.getState().answerText).toContain('कोई हिसाब दर्ज नहीं');
    expect(ctrl.getState().answerText).not.toContain('1000');
  });

  it('normalizes draft site to existing stored spelling "Sharma ji" when spoken as "शर्मा जी"', async () => {
    const { ctrl } = setupMatching([
      createEntry({ type: 'work', amount: 1000, date: '2026-11-26', site: 'Sharma ji' }).entry,
    ]);

    await ctrl.handleTranscript('आज शर्मा जी के साइट पे काम किया, 400 रुपये');
    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().draft.site).toBe('Sharma ji');

    await ctrl.confirmDraft();
    const saved = loadEntries();
    expect(saved).toHaveLength(2);
    expect(saved[0].site).toBe('Sharma ji');
    expect(saved[1].site).toBe('Sharma ji');
  });
});

describe('useVoiceFlow — Duplicate-Entry Protection (Milestone 4)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearMemoryStore();
  });

  function setupDupTest(seedEntries = []) {
    saveEntries(seedEntries);
    const speechIn = makeMockSpeechInput({ supported: true });
    const speechOut = makeMockSpeechOutput();
    const ctrl = createVoiceFlowController({
      speechInput: speechIn,
      speechOutput: speechOut,
      storage: { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
      autoListen: false,
      noVoiceDelayMs: 0,
      echoDelayMs: 0,
    });
    createdControllers.push(ctrl);
    return { ctrl, speechIn, speechOut };
  }

  it('confirmDraft called twice in quick succession saves exactly one entry', async () => {
    const { ctrl } = setupDupTest();
    await ctrl.handleTranscript('आज 500 रुपये काम किया');
    expect(ctrl.getState().flowState).toBe('confirming');

    const [res1, res2] = await Promise.all([ctrl.confirmDraft(), ctrl.confirmDraft()]);
    expect(res1.ok).toBe(true);
    expect(res2.ok).toBe(false);
    expect(ctrl.getState().entries).toHaveLength(1);
    expect(loadEntries()).toHaveLength(1);
  });

  it('warns on identical repeated entry without saving until confirmed, saves on yes, and discards on no', async () => {
    const { ctrl, speechOut } = setupDupTest([
      createEntry({ type: 'work', amount: 500, date: '2026-11-28', site: 'Sharma ji' }).entry,
    ]);

    // Repeat identical entry (via Devanagari variant) -> warns, nothing saved yet
    await ctrl.handleTranscript('आज शर्मा जी के साइट पे 500 रुपये काम किया');
    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().warnings).toContain('possible_duplicate');
    expect(ctrl.getState().entries).toHaveLength(1);
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('पहले से दर्ज है'),
      { lang: 'hi-IN' }
    );

    // Saying no discards without adding
    await ctrl.handleTranscript('नहीं');
    expect(ctrl.getState().entries).toHaveLength(1);
    expect(ctrl.getState().draft).toBeNull();

    // Repeat again and say yes -> saves the second entry (2 entries total)
    await ctrl.handleTranscript('आज शर्मा जी के साइट पे 500 रुपये काम किया');
    expect(ctrl.getState().warnings).toContain('possible_duplicate');
    await ctrl.handleTranscript('हाँ');
    expect(ctrl.getState().entries).toHaveLength(2);
    expect(loadEntries()).toHaveLength(2);
  });

  it('produces no duplicate warning for a different amount and clears warning when edited to non-duplicate', async () => {
    const { ctrl } = setupDupTest([
      createEntry({ type: 'work', amount: 500, date: '2026-11-28', site: 'Sharma ji' }).entry,
    ]);

    // Different amount -> no possible_duplicate warning
    await ctrl.handleTranscript('आज शर्मा जी के साइट पे 600 रुपये काम किया');
    expect(ctrl.getState().warnings).not.toContain('possible_duplicate');
    await ctrl.cancelDraft();

    // Identical amount -> has possible_duplicate warning, then voice-edit amount to 700 -> clears warning
    await ctrl.handleTranscript('आज शर्मा जी के साइट पे 500 रुपये काम किया');
    expect(ctrl.getState().warnings).toContain('possible_duplicate');

    await ctrl.handleTranscript('बदलो');
    await ctrl.handleTranscript('700 रुपये');
    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().draft.amount).toBe(700);
    expect(ctrl.getState().warnings).not.toContain('possible_duplicate');
  });

  it('asks date_missing on invalid तारीख and resolves a dated draft on "कल" without saving a wrong or missing date', async () => {
    const { ctrl, speechOut } = setupDupTest();

    await ctrl.handleTranscript('32 तारीख को 500 मिले');
    expect(ctrl.getState().flowState).toBe('clarifying');
    expect(ctrl.getState().clarification.reason).toBe('date_missing');
    expect(ctrl.getState().clarification.message).toBe('तारीख़ समझ नहीं आई। आज या कल बताइए।');
    expect(ctrl.getState().draft).toBeNull();
    expect(ctrl.getState().entries).toHaveLength(0);

    // An unclear reply keeps clarifying and never creates/saves a draft
    await ctrl.handleTranscript('500');
    expect(ctrl.getState().flowState).toBe('clarifying');
    expect(ctrl.getState().draft).toBeNull();
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      'तारीख़ समझ नहीं आई। आज या कल बताइए।',
      { lang: 'hi-IN' }
    );

    // Answering "कल" produces a dated draft for yesterday (2026-11-27)
    await ctrl.handleTranscript('कल');
    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().draft).toMatchObject({
      type: 'payment',
      amount: 500,
      date: '2026-11-27',
    });

    await ctrl.handleTranscript('हाँ');
    expect(loadEntries()).toHaveLength(1);
    expect(loadEntries()[0]).toMatchObject({
      type: 'payment',
      amount: 500,
      date: '2026-11-27',
    });
  });

  it('formats non-today dates in speech readback as Hindi day+month (with year only when different)', () => {
    const draft = { type: 'payment', amount: 500, date: '2026-11-15', site: '' };
    const readback = buildReadbackText(draft, [], '2026-11-28');
    expect(readback).toContain('15 नवंबर');
    expect(readback).not.toContain('2026-11-15');

    const prevYearReadback = buildReadbackText({ ...draft, date: '2025-11-15' }, [], '2026-11-28');
    expect(prevYearReadback).toContain('15 नवंबर 2025');

    expect(buildReadbackText({ ...draft, date: '2026-11-28' }, [], '2026-11-28')).toContain('आज');
    expect(buildReadbackText({ ...draft, date: '2026-11-27' }, [], '2026-11-28')).toContain('कल');
  });

  it('speaks "15 नवंबर" for "15 तारीख को 500 मिले" while storing ISO date "2026-11-15"', async () => {
    const { ctrl, speechOut } = setupDupTest();
    await ctrl.handleTranscript('15 तारीख को 500 मिले');
    expect(ctrl.getState().flowState).toBe('confirming');
    expect(speechOut.speak).toHaveBeenLastCalledWith(
      expect.stringContaining('15 नवंबर'),
      { lang: 'hi-IN' }
    );
    expect(speechOut.speak.mock.lastCall[0]).not.toContain('2026-11-15');

    await ctrl.handleTranscript('हाँ');
    expect(loadEntries()[0]).toMatchObject({
      type: 'payment',
      amount: 500,
      date: '2026-11-15',
    });
  });
});
