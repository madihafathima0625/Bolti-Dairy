import { afterEach, describe, expect, it, vi } from 'vitest';
import * as speechInput from './speechInput';
import * as speechOutput from './speechOutput';
import { prepareForUserAction } from './userAction';

describe('prepareForUserAction', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('aborts recognition and cancels speech before the action proceeds', () => {
    const calls = [];
    vi.spyOn(speechInput, 'abort').mockImplementation(() => calls.push('abort'));
    vi.spyOn(speechOutput, 'cancel').mockImplementation(() => calls.push('cancel'));
    const invalidate = vi.fn(() => calls.push('invalidate'));
    const button = document.createElement('button');
    document.body.appendChild(button);

    expect(prepareForUserAction(button, invalidate)).toBe('prepared');
    expect(calls).toEqual(['invalidate', 'abort', 'cancel']);
    expect(invalidate).toHaveBeenCalledTimes(1);
    button.remove();
  });

  it('suppresses a second tap on the same speaker within 300 ms', () => {
    const abort = vi.spyOn(speechInput, 'abort');
    const cancel = vi.spyOn(speechOutput, 'cancel');
    const invalidate = vi.fn();
    const button = document.createElement('button');
    button.className = 'speaker-icon-btn';
    document.body.appendChild(button);

    expect(prepareForUserAction(button, invalidate, 1000)).toBe('prepared');
    expect(prepareForUserAction(button, invalidate, 1299)).toBe('suppressed');
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(abort).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
    button.remove();
  });

  it('allows the same speaker again after the guard window', () => {
    const button = document.createElement('button');
    button.className = 'speaker-icon-btn';
    document.body.appendChild(button);

    expect(prepareForUserAction(button, vi.fn(), 1000)).toBe('prepared');
    expect(prepareForUserAction(button, vi.fn(), 1300)).toBe('prepared');
    button.remove();
  });
});
