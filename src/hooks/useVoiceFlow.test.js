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
      autoListenConfirm: false,
    });
    return { ctrl, speechIn, speechOut };
  }

  it('(a) & (b) parses work 350 -> confirm -> saved, then payment 200 -> confirm -> pending 150', async () => {
    const { ctrl, speechIn } = setup();

    ctrl.handleMicTap();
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

  it('(j) mic_denied -> error state and typed fallback visible', () => {
    const { ctrl, speechIn } = setup();
    ctrl.handleMicTap();
    speechIn.triggerError('mic_denied');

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
