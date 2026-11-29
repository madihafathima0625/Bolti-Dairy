import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isSupported, speak, cancel, hasVoice } from './speechOutput';

describe('speechOutput', () => {
  const originalSynth = window.speechSynthesis;
  const originalUtterance = window.SpeechSynthesisUtterance;

  beforeEach(() => {
    vi.useFakeTimers();
    window.SpeechSynthesisUtterance = vi.fn().mockImplementation(function (text) {
      this.text = text;
      this.lang = '';
      this.voice = null;
      this.onend = null;
      this.onerror = null;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(window, 'speechSynthesis', {
      value: originalSynth,
      configurable: true,
    });
    window.SpeechSynthesisUtterance = originalUtterance;
  });

  it('resolves with no_voice when no Hindi voice exists', async () => {
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'en-US', name: 'English' }],
        speak: vi.fn(),
        cancel: vi.fn(),
      },
      configurable: true,
    });

    expect(isSupported()).toBe(true);
    expect(hasVoice('hi-IN')).toBe(false);

    const res = await speak('नमस्ते');
    expect(res).toEqual({ spoken: false, reason: 'no_voice' });
  });

  it('cancels ongoing speech and resolves on end', async () => {
    let spokenUtterance;
    const cancelSpy = vi.fn();
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        speak: vi.fn((utt) => {
          spokenUtterance = utt;
        }),
        cancel: cancelSpy,
      },
      configurable: true,
    });

    const promise = speak('दर्ज हो गया');
    await vi.advanceTimersByTimeAsync(0);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(spokenUtterance.lang).toBe('hi-IN');

    spokenUtterance.onend();
    const res = await promise;
    expect(res).toEqual({ spoken: true });
  });

  it('resolves on error without hanging', async () => {
    let spokenUtterance;
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        speak: vi.fn((utt) => {
          spokenUtterance = utt;
        }),
        cancel: vi.fn(),
      },
      configurable: true,
    });

    const promise = speak('टेस्ट');
    await vi.advanceTimersByTimeAsync(0);
    spokenUtterance.onerror();
    const res = await promise;
    expect(res).toEqual({ spoken: false, reason: 'error' });
  });

  it('resolves via safety timeout if speechSynthesis never fires onend', async () => {
    const cancelSpy = vi.fn();
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        speak: vi.fn(),
        cancel: cancelSpy,
      },
      configurable: true,
    });

    const promise = speak('नमस्ते');
    await vi.advanceTimersByTimeAsync(12000);
    const res = await promise;
    expect(res).toEqual({ spoken: true, reason: 'timeout' });
    expect(cancelSpy).toHaveBeenCalledTimes(2);
  });
});
