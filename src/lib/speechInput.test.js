import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isSupported, start, stop, abort, mapSpeechError } from './speechInput';

describe('speechInput', () => {
  const originalSpeech = window.SpeechRecognition;
  const originalWebkit = window.webkitSpeechRecognition;

  beforeEach(() => {
    vi.useFakeTimers();
    abort();
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
  });

  afterEach(() => {
    abort();
    vi.useRealTimers();
    window.SpeechRecognition = originalSpeech;
    window.webkitSpeechRecognition = originalWebkit;
  });

  it('detects unsupported browser when SpeechRecognition is missing', () => {
    expect(isSupported()).toBe(false);
    const onError = vi.fn();
    const started = start({ onError });
    expect(started).toBe(false);
    expect(onError).toHaveBeenCalledWith('unsupported');
  });

  it('maps Web Speech API errors to stable codes and ignores aborted', () => {
    expect(mapSpeechError('not-allowed')).toBe('mic_denied');
    expect(mapSpeechError('service-not-allowed')).toBe('mic_denied');
    expect(mapSpeechError('no-speech')).toBe('no_speech');
    expect(mapSpeechError('audio-capture')).toBe('no_mic');
    expect(mapSpeechError('network')).toBe('network');
    expect(mapSpeechError('aborted')).toBeNull();
    expect(mapSpeechError('something-else')).toBe('unknown');
  });

  it('prevents double start when already listening', () => {
    const instances = [];
    window.webkitSpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.stop = vi.fn();
      this.abort = vi.fn();
      instances.push(this);
    });

    expect(isSupported()).toBe(true);
    expect(start({ lang: 'hi-IN' })).toBe(true);
    expect(start({ lang: 'hi-IN' })).toBe(false);
    expect(instances).toHaveLength(1);
    expect(instances[0].lang).toBe('hi-IN');
    expect(instances[0].continuous).toBe(false);
    expect(instances[0].interimResults).toBe(true);
    expect(instances[0].maxAlternatives).toBe(5);
  });

  it('auto-stops after ~10 seconds if no final result arrives', () => {
    let instance;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.stop = vi.fn(() => {
        if (this.onend) this.onend();
      });
      this.abort = vi.fn();
      instance = this;
    });

    const onEnd = vi.fn();
    start({ onEnd });
    expect(instance.stop).not.toHaveBeenCalled();

    vi.advanceTimersByTime(10000);
    expect(instance.stop).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('extends the auto-stop deadline while interim speech is arriving', () => {
    let instance;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.stop = vi.fn();
      this.abort = vi.fn();
      instance = this;
    });

    start();
    vi.advanceTimersByTime(9000);
    instance.onresult({
      resultIndex: 0,
      results: [{ isFinal: false, 0: { transcript: 'आज शर्मा जी' } }],
    });

    vi.advanceTimersByTime(1000);
    expect(instance.stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(9000);
    expect(instance.stop).toHaveBeenCalledTimes(1);
  });

  it('forwards interim, final, and mapped errors', () => {
    let instance;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.stop = vi.fn();
      this.abort = vi.fn();
      instance = this;
    });

    const onInterim = vi.fn();
    const onFinal = vi.fn();
    const onError = vi.fn();

    start({ onInterim, onFinal, onError });

    instance.onresult({
      resultIndex: 0,
      results: [{ isFinal: false, 0: { transcript: 'आज तीन' } }],
    });
    expect(onInterim).toHaveBeenCalledWith('आज तीन');

    instance.onerror({ error: 'not-allowed' });
    expect(onError).toHaveBeenCalledWith('mic_denied');

    instance.onerror({ error: 'aborted' });
    expect(onError).toHaveBeenCalledTimes(1);

    instance.onresult({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: 'आज 350 रुपये' } }],
    });
    vi.advanceTimersByTime(400);
    expect(onFinal).toHaveBeenCalledWith('आज 350 रुपये', [
      { transcript: 'आज 350 रुपये', confidence: null },
    ]);
  });

  it('concatenates all final result segments, including segments before resultIndex', () => {
    let instance;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.stop = vi.fn();
      this.abort = vi.fn();
      instance = this;
    });
    const onFinal = vi.fn();
    start({ onFinal });

    instance.onresult({
      resultIndex: 1,
      results: [
        { isFinal: true, 0: { transcript: 'आज शर्मा जी के साइट पे काम किया' } },
        { isFinal: true, 0: { transcript: '350 रुपये' } },
      ],
    });

    expect(onFinal).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(onFinal).toHaveBeenCalledTimes(1);
    expect(onFinal).toHaveBeenCalledWith('आज शर्मा जी के साइट पे काम किया 350 रुपये', [
      { transcript: 'आज शर्मा जी के साइट पे काम किया 350 रुपये', confidence: null },
    ]);

    instance.onresult({
      resultIndex: 1,
      results: [
        { isFinal: true, 0: { transcript: 'आज शर्मा जी के साइट पे काम किया' } },
        { isFinal: true, 0: { transcript: '350 रुपये' } },
      ],
    });
    expect(onFinal).toHaveBeenCalledTimes(1);
  });

  it('delivers finals even when a trailing result remains interim', () => {
    let instance;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.stop = vi.fn();
      this.abort = vi.fn();
      instance = this;
    });
    const onFinal = vi.fn();
    start({ onFinal });

    instance.onresult({
      resultIndex: 1,
      results: [
        { isFinal: true, 0: { transcript: 'आज शर्मा जी के साइट पे काम किया' } },
        { isFinal: false, 0: { transcript: '350 रुपये' } },
      ],
    });
    expect(onFinal).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(onFinal).toHaveBeenCalledWith('आज शर्मा जी के साइट पे काम किया', [
      { transcript: 'आज शर्मा जी के साइट पे काम किया', confidence: null },
    ]);
  });

  it('keeps alternatives and confidence, and waits for late final segments before ending', () => {
    let instance;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.stop = vi.fn();
      this.abort = vi.fn();
      instance = this;
    });
    const onFinal = vi.fn();
    const onEnd = vi.fn();
    start({ onFinal, onEnd });

    instance.onresult({
      resultIndex: 0,
      results: [{
        isFinal: true,
        length: 2,
        0: { transcript: 'आज काम किया', confidence: 0.9 },
        1: { transcript: 'आज काम किया', confidence: 0.6 },
      }],
    });
    vi.advanceTimersByTime(200);
    instance.onresult({
      resultIndex: 1,
      results: [
        {
          isFinal: true,
          length: 2,
          0: { transcript: 'आज काम किया', confidence: 0.9 },
          1: { transcript: 'आज काम किया', confidence: 0.6 },
        },
        {
          isFinal: true,
          length: 2,
          0: { transcript: '500 रुपये', confidence: 0.8 },
          1: { transcript: '5000 रुपये', confidence: 0.4 },
        },
      ],
    });
    instance.onend();

    vi.advanceTimersByTime(399);
    expect(onFinal).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    const [transcript, alternatives] = onFinal.mock.calls[0];
    expect(transcript).toBe('आज काम किया 500 रुपये');
    expect(alternatives[0].transcript).toBe('आज काम किया 500 रुपये');
    expect(alternatives[0].confidence).toBeCloseTo(0.85);
    expect(alternatives[1]).toEqual({
      transcript: 'आज काम किया 5000 रुपये',
      confidence: 0.5,
    });
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('onerror followed by onend reports no duplicate final and ends once', () => {
    let instance;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.stop = vi.fn();
      this.abort = vi.fn();
      instance = this;
    });
    const onError = vi.fn();
    const onEnd = vi.fn();
    start({ onError, onEnd });

    instance.onerror({ error: 'no-speech' });
    instance.onend();

    expect(onError).toHaveBeenCalledWith('no_speech');
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
