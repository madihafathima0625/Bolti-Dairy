import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as speechInput from '../lib/speechInput';
import * as speechOutput from '../lib/speechOutput';
import { parseUtterance } from '../lib/parser';
import { setLocale } from '../i18n';
import { clearMemoryStore } from '../lib/storage';

describe('Multilingual Hindi / English voice and UI support', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    clearMemoryStore();
    setLocale('hi');
    vi.spyOn(speechOutput, 'hasVoice').mockReturnValue(false);
    vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    vi.spyOn(speechOutput, 'cancel').mockImplementation(() => {});
  });

  afterEach(() => {
    setLocale('hi');
  });

  it('switches UI between Hindi and English via the Header selector and persists choice', () => {
    render(<App />);

    expect(screen.getByTestId('lang-option-hi')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('lang-option-en')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('कुल कमाई')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('lang-option-en'));

    expect(screen.getByTestId('lang-option-en')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('lang-option-hi')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Bolti Diary')).toBeInTheDocument();
    expect(screen.getByText('Earned')).toBeInTheDocument();
    expect(screen.getByText('Home')).toBeInTheDocument();
    expect(screen.getByText('History')).toBeInTheDocument();
    expect(screen.getByText('Statement')).toBeInTheDocument();
    expect(window.localStorage.getItem('bolti-diary:locale')).toBe('en');

    fireEvent.click(screen.getByTestId('lang-option-hi'));
    expect(screen.getByText('बोलती डायरी')).toBeInTheDocument();
    expect(window.localStorage.getItem('bolti-diary:locale')).toBe('hi');
  });

  it('uses en-IN for speech recognition and spoken responses when English is selected, and preserves ledger on switch back', async () => {
    let recognitionOptions;
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    const startSpy = vi.spyOn(speechInput, 'start').mockImplementation((options) => {
      recognitionOptions = options;
      return true;
    });
    const speakSpy = vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });

    render(<App />);
    fireEvent.click(screen.getByTestId('lang-option-en'));
    speakSpy.mockClear();

    fireEvent.click(screen.getByTestId('global-mic-button'));
    expect(screen.getByTestId('mic-consent-accept')).toHaveTextContent('Got it');
    fireEvent.click(screen.getByTestId('mic-consent-accept'));

    await waitFor(() => {
      expect(startSpy).toHaveBeenCalledWith(expect.objectContaining({ lang: 'en-IN' }));
    });
    expect(speakSpy).toHaveBeenCalledWith(
      'Hello, I am Bolti Diary. Speak now. For help, press the Help button.',
      { lang: 'en-IN' }
    );

    await act(async () => {
      await recognitionOptions.onFinal('Worked today at Metro site for 500 rupees');
    });

    await waitFor(() => {
      expect(screen.getByTestId('confirmation-card')).toBeInTheDocument();
    });
    expect(screen.getByTestId('confirmation-amount')).toHaveTextContent('₹500');
    expect(speakSpy).toHaveBeenLastCalledWith(
      'You did ₹500 of work at Metro on Today. Should I save this?',
      { lang: 'en-IN' }
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByTestId('tile-earned')).toHaveTextContent('₹500');
      expect(screen.getByTestId('answer-card')).toHaveTextContent('Saved. Pending balance is ₹500.');
    });
    expect(speakSpy).toHaveBeenLastCalledWith(
      'Saved. Pending balance is ₹500. Anything else?',
      { lang: 'en-IN' }
    );

    // Quick-ask query in English speaks in en-IN
    fireEvent.click(screen.getByRole('button', { name: 'How much is pending?' }));
    await waitFor(() => {
      expect(screen.getByTestId('answer-card')).toHaveTextContent(
        '₹500 is pending. The contractor owes you this amount.'
      );
    });
    expect(speakSpy).toHaveBeenLastCalledWith(
      '₹500 is pending. The contractor owes you this amount.',
      { lang: 'en-IN' }
    );

    // Switching back to Hindi preserves the saved ₹500 ledger and switches speech back to hi-IN
    fireEvent.click(screen.getByTestId('lang-option-hi'));
    expect(screen.getByTestId('tile-earned')).toHaveTextContent('₹500');
    speakSpy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'कमाई सुनें' }));
    expect(speakSpy).toHaveBeenCalledWith('आपकी कुल कमाई 500 रुपये है।', { lang: 'hi-IN' });
  });

  it('parses English dates, sites, and earned phrases cleanly', () => {
    const today = '2026-11-28';
    expect(parseUtterance('Worked yesterday at Metro site for 600 rupees', { today })).toMatchObject({
      intent: 'work',
      amount: 600,
      date: '2026-11-27',
      site: 'Metro',
      needsClarification: false,
    });
    expect(parseUtterance('Received 300 from Ramesh', { today })).toMatchObject({
      intent: 'payment',
      amount: 300,
      date: today,
      site: 'Ramesh',
      needsClarification: false,
    });
    expect(parseUtterance('I earned 500 rupees today', { today })).toMatchObject({
      intent: 'work',
      amount: 500,
      date: today,
      needsClarification: false,
    });
  });
});
