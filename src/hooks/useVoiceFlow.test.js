import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createVoiceFlowController } from './useVoiceFlow';
import { totalEarned, totalReceived, pending } from '../lib/ledger';
import { loadEntries, saveEntries, isPersistent, clearMemoryStore } from '../lib/storage';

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
    triggerFinal: (text) => handlers.onFinal?.(text),
    triggerError: (code) => handlers.onError?.(code),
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
    });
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
    expect(st.flowState).toBe('saved');
    expect(st.entries).toHaveLength(1);
    expect(totalEarned(st.entries)).toBe(350);

    await ctrl.handleTranscript('शर्मा जी ने 200 रुपये दिए');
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
    await ctrl.handleTranscript('आज काम किया और 300 रुपये मिले');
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
    await ctrl.handleTranscript('200 रुपये मिले');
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

  function setupPartner({ noVoice = false, autoListen = true } = {}) {
    const speechIn = makeMockSpeechInput({ supported: true });
    let pendingSpeakResolvers = [];

    const speechOut = {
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
      storage: { loadEntries, saveEntries, isPersistent },
      getToday: () => '2026-11-28',
      autoListen,
      noVoiceDelayMs: 0,
      onChange: (st) => {
        transitions.push(st);
        // Invariant: listening must NEVER be active while speaking
        expect(st.isSpeaking && st.flowState === 'listening').toBe(false);
      },
    });

    return { ctrl, speechIn, speechOut, transitions };
  }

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
      onChange: (st) => {
        expect(st.isSpeaking && st.flowState === 'listening').toBe(false);
      },
    });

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

  it('yes saves, speaks balance + "और कुछ?", and silence returns to idle quietly', async () => {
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

    // Silence after "और कुछ?" returns quietly to idle (no error)
    await speechIn.triggerError('no_speech');
    expect(ctrl.getState().flowState).toBe('idle');
    expect(ctrl.getState().errorCode).toBeNull();
  });

  it('no discards draft, speaks "फिर से बोलिए", and auto-listens', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();

    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 400 रुपये काम किया');
    expect(ctrl.getState().flowState).toBe('confirming');

    const startsBefore = speechIn.start.mock.calls.length;
    await speechIn.triggerFinal('नहीं');
    expect(ctrl.getState().entries).toHaveLength(0);
    expect(ctrl.getState().draft).toBeNull();
    expect(speechOut.speak).toHaveBeenLastCalledWith('फिर से बोलिए', { lang: 'hi-IN' });
    expect(speechIn.start.mock.calls.length).toBe(startsBefore + 1);
  });

  it('unclear reply re-asks once, then stops auto-listening and relies on buttons', async () => {
    const { ctrl, speechIn } = setupPartner();

    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज 400 रुपये काम किया');
    const startsAfterReadback = speechIn.start.mock.calls.length;

    await speechIn.triggerFinal('शायद'); // 1st unclear -> re-asks once + auto-listens
    expect(ctrl.getState().reaskCount).toBe(1);
    expect(speechIn.start.mock.calls.length).toBe(startsAfterReadback + 1);

    await speechIn.triggerFinal('पता'); // 2nd unclear -> no more auto-listen, still not saved
    expect(speechIn.start.mock.calls.length).toBe(startsAfterReadback + 1);
    expect(ctrl.getState().entries).toHaveLength(0);
    expect(ctrl.getState().flowState).toBe('confirming');
  });

  it('large_amount never saves by voice and requires button click', async () => {
    const { ctrl, speechIn } = setupPartner();

    await ctrl.handleMicTap();
    const startsBeforeUtterance = speechIn.start.mock.calls.length;
    await speechIn.triggerFinal('आज 60000 रुपये काम किया');

    expect(ctrl.getState().flowState).toBe('confirming');
    expect(ctrl.getState().warnings).toContain('large_amount');
    // Must NOT auto-listen for yes/no on large_amount
    expect(speechIn.start.mock.calls.length).toBe(startsBeforeUtterance);

    // Even if spoken/typed "हाँ", must not save
    await ctrl.handleTranscript('हाँ');
    expect(ctrl.getState().entries).toHaveLength(0);

    // Button confirmDraft() DOES save
    await ctrl.confirmDraft();
    expect(ctrl.getState().entries).toHaveLength(1);
    expect(ctrl.getState().entries[0].amount).toBe(60000);
  });

  it('silence retries max 2 times (speaks help line once) then stops', async () => {
    const { ctrl, speechIn, speechOut } = setupPartner();

    await ctrl.handleMicTap(); // start #1
    expect(speechIn.start).toHaveBeenCalledTimes(1);

    await speechIn.triggerError('no_speech'); // retry #1 + help line
    expect(speechOut.speak).toHaveBeenCalledWith(
      expect.stringContaining('बोलिए, जैसे'),
      { lang: 'hi-IN' }
    );
    expect(speechIn.start).toHaveBeenCalledTimes(2);

    await speechIn.triggerError('no_speech'); // retry #2
    expect(speechIn.start).toHaveBeenCalledTimes(3);

    await speechIn.triggerError('no_speech'); // max reached -> stops and shows error
    expect(speechIn.start).toHaveBeenCalledTimes(3);
    expect(ctrl.getState().flowState).toBe('error');
    expect(ctrl.getState().errorCode).toBe('no_speech');
    expect(ctrl.getState().showTypedFallback).toBe(true);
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

  it('intent_ambiguous can be answered by voice ("कमाई हुई") and saved', async () => {
    const { ctrl, speechIn } = setupPartner();

    await ctrl.handleMicTap();
    await speechIn.triggerFinal('आज काम किया और 300 रुपये मिले');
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
    expect(st.speakingText).toBe('नमस्ते, बोलिए');
    expect(st.flowState).toBe('listening');
    expect(speechIn.start).toHaveBeenCalledTimes(1);
  });
});
