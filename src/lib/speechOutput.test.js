import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  cancel,
  getActiveUtterance,
  hasVoice,
  isSupported,
  speak,
} from './speechOutput';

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

  it('only starts the newest speech when two calls arrive before voices load', async () => {
    const utterances = [];
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        speak: vi.fn((utterance) => utterances.push(utterance)),
        cancel: vi.fn(),
      },
      configurable: true,
    });

    const first = speak('पहला जवाब');
    const second = speak('दूसरा जवाब');
    await vi.advanceTimersByTimeAsync(0);

    expect(await first).toEqual({ spoken: false, reason: 'cancelled' });
    expect(utterances).toHaveLength(1);
    expect(utterances[0].text).toBe('दूसरा जवाब');

    utterances[0].onend();
    expect(await second).toEqual({ spoken: true });
  });

  it('does not let an older utterance completion settle a newer speech', async () => {
    const utterances = [];
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        speak: vi.fn((utterance) => utterances.push(utterance)),
        cancel: vi.fn(),
      },
      configurable: true,
    });

    const first = speak('पहला');
    await vi.advanceTimersByTimeAsync(0);
    const second = speak('दूसरा');
    await vi.advanceTimersByTimeAsync(0);
    utterances[0].onend();

    expect(await first).toEqual({ spoken: false, reason: 'cancelled' });
    expect(utterances).toHaveLength(2);
    expect(utterances[1].text).toBe('दूसरा');
    utterances[1].onend();
    expect(await second).toEqual({ spoken: true });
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
    expect(getActiveUtterance()).toBeNull();
  });

  it('advances after a safety timeout without cancelling when synthesis is no longer speaking', async () => {
    const utterances = [];
    const cancelSpy = vi.fn();
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        speaking: false,
        speak: vi.fn((utterance) => utterances.push(utterance)),
        cancel: cancelSpy,
      },
      configurable: true,
    });

    const promise = speak('पहला। दूसरा।');
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(15000);

    expect(utterances).toHaveLength(2);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    utterances[1].onend();
    const res = await promise;
    expect(res).toEqual({ spoken: true, reason: 'timeout' });
  });

  it('re-arms the watchdog without cancelling while synthesis is speaking', async () => {
    const utterances = [];
    let speaking = true;
    const cancelSpy = vi.fn();
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        get speaking() {
          return speaking;
        },
        speak: vi.fn((utterance) => utterances.push(utterance)),
        cancel: cancelSpy,
      },
      configurable: true,
    });

    const promise = speak('पहला। दूसरा।');
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(15000);

    expect(utterances).toHaveLength(1);
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    speaking = false;
    await vi.advanceTimersByTimeAsync(15000);
    expect(utterances).toHaveLength(2);
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    utterances[1].onend();
    expect(await promise).toEqual({ spoken: true, reason: 'timeout' });
  });

  it('retains the active utterance until onend, then releases it', async () => {
    const utterances = [];
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        speak: vi.fn((utterance) => utterances.push(utterance)),
        cancel: vi.fn(),
      },
      configurable: true,
    });

    const promise = speak('जवाब');
    await vi.advanceTimersByTimeAsync(0);

    expect(getActiveUtterance()).toBe(utterances[0]);
    utterances[0].onend();
    expect(getActiveUtterance()).toBeNull();
    expect(await promise).toEqual({ spoken: true });
  });

  it('speaks six sentences whose total duration exceeds the old single-utterance timeout', async () => {
    const utterances = [];
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        speak: vi.fn((utterance) => {
          utterances.push(utterance);
          setTimeout(() => utterance.onend(), 2500);
        }),
        cancel: vi.fn(),
      },
      configurable: true,
    });
    const text = 'पहला वाक्य। दूसरा वाक्य। तीसरा वाक्य। चौथा वाक्य। पाँचवाँ वाक्य। छठा वाक्य।';

    const promise = speak(text);
    await vi.advanceTimersByTimeAsync(15000);

    expect(await promise).toEqual({ spoken: true });
    expect(utterances.map((utterance) => utterance.text)).toEqual([
      'पहला वाक्य।',
      'दूसरा वाक्य।',
      'तीसरा वाक्य।',
      'चौथा वाक्य।',
      'पाँचवाँ वाक्य।',
      'छठा वाक्य।',
    ]);
  });

  it('splits an overlong sentence into speech-safe pieces', async () => {
    const utterances = [];
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        speak: vi.fn((utterance) => utterances.push(utterance)),
        cancel: vi.fn(),
      },
      configurable: true,
    });
    const text = Array(10).fill('कमाई का हिसाब, बाकी रकम').join(' ');

    const promise = speak(text);
    await vi.advanceTimersByTimeAsync(0);
    for (let index = 0; index < utterances.length; index += 1) {
      utterances[index].onend();
      await vi.advanceTimersByTimeAsync(0);
    }

    expect(await promise).toEqual({ spoken: true });
    expect(utterances.length).toBeGreaterThan(1);
    expect(utterances.every((utterance) => utterance.text.length <= 150)).toBe(true);
    expect(utterances.map((utterance) => utterance.text).join(' ')).toBe(text);
  });

  it('cancels the remaining speech queue immediately', async () => {
    const utterances = [];
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        speak: vi.fn((utterance) => utterances.push(utterance)),
        cancel: vi.fn(),
      },
      configurable: true,
    });

    const promise = speak('पहला वाक्य। दूसरा वाक्य। तीसरा वाक्य।');
    await vi.advanceTimersByTimeAsync(0);
    utterances[0].onend();
    await vi.advanceTimersByTimeAsync(0);
    expect(utterances).toHaveLength(2);

    cancel();
    expect(await promise).toEqual({ spoken: false, reason: 'cancelled' });
    expect(getActiveUtterance()).toBeNull();
    utterances[1].onend();
    await vi.advanceTimersByTimeAsync(0);
    expect(utterances).toHaveLength(2);
  });

  it('a new speak call cancels the previous queue', async () => {
    const utterances = [];
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        speak: vi.fn((utterance) => utterances.push(utterance)),
        cancel: vi.fn(),
      },
      configurable: true,
    });

    const oldPromise = speak('पहला वाक्य। दूसरा वाक्य। तीसरा वाक्य।');
    await vi.advanceTimersByTimeAsync(0);
    utterances[0].onend();
    await vi.advanceTimersByTimeAsync(0);
    const newPromise = speak('नया जवाब');
    await vi.advanceTimersByTimeAsync(0);

    expect(await oldPromise).toEqual({ spoken: false, reason: 'cancelled' });
    expect(utterances).toHaveLength(3);
    utterances[1].onend();
    await vi.advanceTimersByTimeAsync(0);
    expect(utterances).toHaveLength(3);
    utterances[2].onend();
    expect(await newPromise).toEqual({ spoken: true });
  });

  it('does not continue the queue after a chunk errors', async () => {
    const utterances = [];
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
        speak: vi.fn((utterance) => utterances.push(utterance)),
        cancel: vi.fn(),
      },
      configurable: true,
    });

    const promise = speak('पहला वाक्य। दूसरा वाक्य।');
    await vi.advanceTimersByTimeAsync(0);
    utterances[0].onerror();

    expect(await promise).toEqual({ spoken: false, reason: 'error' });
    expect(utterances).toHaveLength(1);
  });
});
