import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from '../App';
import { ConfirmationCard } from '../components/ConfirmationCard';
import * as speechOutput from '../lib/speechOutput';
import * as speechInput from '../lib/speechInput';
import {
  clearMemoryStore,
  exportJson,
  loadEntries,
  saveEntries,
} from '../lib/storage';

describe('Bolti Diary - Mobile Dashboard & Voice UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    clearMemoryStore();
  });

  it('renders the header with app name, tagline and Hindi indicator', () => {
    render(<App />);
    expect(screen.getByText('बोलती डायरी')).toBeInTheDocument();
    expect(screen.getByText(/आपका काम • आपकी कमाई • आपकी आवाज़/i)).toBeInTheDocument();
    expect(screen.getByText('हिंदी')).toBeInTheDocument();
  });

  it('shows the local-only backup notice in the help panel', () => {
    render(<App />);

    const helpPanel = screen.getByRole('region', { name: 'ऐसे बोलकर देखो' });
    const localOnlyNotice = screen.getByTestId('local-only-notice');

    expect(helpPanel).toContainElement(localOnlyNotice);
    expect(localOnlyNotice).toHaveTextContent(
      'हिसाब सिर्फ़ इस फोन में रहता है। बैकअप रखें।'
    );
  });

  it('warns when corrupt or invalid stored entries are encountered', () => {
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    window.localStorage.setItem('bolti-diary:v1', 'not-json');
    const { unmount } = render(<App />);
    expect(screen.getByTestId('storage-data-warning')).toHaveTextContent(
      'डेटा नहीं खुला। पुरानी फ़ाइल अलग रखी है।'
    );

    unmount();
    window.localStorage.clear();
    clearMemoryStore();
    window.localStorage.setItem('bolti-diary:v1', JSON.stringify([
      { id: 'invalid', type: 'work', amount: -1, date: '2026-11-20' },
    ]));
    render(<App />);
    expect(screen.getByTestId('storage-data-warning')).toHaveTextContent(
      '1 रिकॉर्ड नहीं खुले। पुरानी फ़ाइल अलग रखी है।'
    );
  });

  it('shows the storage warning when browser storage is blocked', () => {
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });

    render(<App />);

    expect(screen.getByText(
      'रिकॉर्ड इस फोन में सेव नहीं हो रहे। ऐप बंद करने पर मिट सकते हैं।'
    )).toBeInTheDocument();
  });

  it('renders the shared floating microphone and unified collapsible help', () => {
    render(<App />);
    expect(screen.getByTestId('global-mic-button')).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'मदद' });
    expect(screen.queryByRole('button', { name: 'उदाहरण' })).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('कमाई के लिए ऐसा कुछ कहिए:')).toBeInTheDocument();
  });

  it('opens help on a tab’s first visit and collapses it when returning', () => {
    render(<App />);
    const helpButton = screen.getByRole('button', { name: 'मदद' });

    expect(helpButton).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByLabelText('काम का इतिहास'));
    expect(screen.getByRole('button', { name: 'मदद' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByLabelText('होम स्क्रीन'));

    expect(screen.getByRole('button', { name: 'मदद' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('कमाई के लिए ऐसा कुछ कहिए:')).not.toBeInTheDocument();
  });

  it('keeps Home totals, recent activity and help in the requested order', () => {
    render(<App />);
    const main = screen.getByRole('main');
    const directChildren = [...main.children];
    const summaryIndex = directChildren.findIndex((child) =>
      child.classList.contains('financial-summary-section')
    );
    const activityIndex = directChildren.findIndex((child) =>
      child.classList.contains('activity-section')
    );
    const helpIndex = directChildren.findIndex((child) =>
      child.classList.contains('tab-help-panel')
    );

    expect(summaryIndex).toBeGreaterThanOrEqual(0);
    expect(summaryIndex).toBeLessThan(activityIndex);
    expect(activityIndex).toBeLessThan(helpIndex);
  });

  it('shows only the storage warning when storage and privacy notices are both active', () => {
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    window.localStorage.setItem('bolti-diary:v1', 'not-json');
    render(<App />);

    expect(screen.getByTestId('storage-data-warning')).toBeInTheDocument();
    expect(screen.queryByTestId('privacy-notice')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.notice-slot-item')).toHaveLength(1);
  });

  it('gives an active error priority over storage and privacy warnings', () => {
    window.localStorage.setItem('bolti-diary:v1', 'not-json');
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(false);
    render(<App />);

    expect(screen.getByTestId('error-banner')).toBeInTheDocument();
    expect(screen.queryByTestId('storage-data-warning')).not.toBeInTheDocument();
    expect(screen.queryByTestId('privacy-notice')).not.toBeInTheDocument();
    expect(document.querySelectorAll('.notice-slot-item')).toHaveLength(1);
  });

  it('keeps a dismissed warning hidden while its condition remains active', () => {
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    window.localStorage.setItem('bolti-diary:v1', 'not-json');
    const { rerender } = render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'बंद करें' }));
    expect(screen.queryByTestId('storage-data-warning')).not.toBeInTheDocument();
    rerender(<App />);

    expect(screen.queryByTestId('storage-data-warning')).not.toBeInTheDocument();
  });

  it('keeps the replay button inside the help panel and speaks its examples', async () => {
    const speak = vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    vi.spyOn(speechOutput, 'hasVoice').mockReturnValue(true);
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    render(<App />);

    expect(speak).not.toHaveBeenCalled();
    const helpButton = screen.getByRole('button', { name: 'मदद' });
    fireEvent.click(helpButton);
    expect(screen.queryByRole('button', { name: 'उदाहरण सुनो' })).not.toBeInTheDocument();
    fireEvent.click(helpButton);
    fireEvent.click(screen.getByRole('button', { name: 'उदाहरण सुनो' }));

    await waitFor(() => expect(speak).toHaveBeenCalled());
    expect(speak.mock.calls.some(([text]) => text.includes('पाँच सौ'))).toBe(true);
  });

  it('explains the typed fallback when speech input is unavailable outside Home', () => {
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(false);
    render(<App />);

    expect(screen.getByTestId('global-mic-button')).toBeDisabled();
    fireEvent.click(screen.getByLabelText('काम का इतिहास'));

    expect(screen.getByTestId('error-banner')).toHaveTextContent(
      'होम पर जाकर टाइप से दर्ज करें।'
    );
  });

  it('starts the existing voice flow from the History tab', async () => {
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    const start = vi.spyOn(speechInput, 'start').mockReturnValue(true);
    render(<App />);
    fireEvent.click(screen.getByLabelText('काम का इतिहास'));
    fireEvent.click(screen.getByTestId('global-mic-button'));
    expect(start).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('mic-consent-accept'));

    await waitFor(() => expect(start).toHaveBeenCalled());
  });

  it.each([false, true])(
    'honors navigator.onLine=%s before starting voice recognition',
    async (online) => {
      const onlineDescriptor = Object.getOwnPropertyDescriptor(
        window.navigator,
        'onLine'
      );
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        value: online,
      });
      vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
      const start = vi.spyOn(speechInput, 'start').mockReturnValue(true);

      try {
        render(<App />);
        fireEvent.click(screen.getByTestId('global-mic-button'));
        fireEvent.click(screen.getByTestId('mic-consent-accept'));

        if (online) {
          await waitFor(() => expect(start).toHaveBeenCalledTimes(1), { timeout: 3000 });
          expect(screen.queryByText('बोलने के लिए इंटरनेट चाहिए। अभी टाइप करें।')).not.toBeInTheDocument();
        } else {
          expect(
            await screen.findByText('बोलने के लिए इंटरनेट चाहिए। अभी टाइप करें।', {}, { timeout: 3000 })
          ).toBeInTheDocument();
          expect(start).not.toHaveBeenCalled();
        }
      } finally {
        if (onlineDescriptor) {
          Object.defineProperty(window.navigator, 'onLine', onlineDescriptor);
        } else {
          delete window.navigator.onLine;
        }
      }
    }
  );

  it('shows exact voice-selected History filters before speaking their total', async () => {
    const now = new Date();
    const today = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');
    const yesterdayDate = new Date(now);
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterday = [
      yesterdayDate.getFullYear(),
      String(yesterdayDate.getMonth() + 1).padStart(2, '0'),
      String(yesterdayDate.getDate()).padStart(2, '0'),
    ].join('-');
    saveEntries([
      {
        id: 'range-work-start',
        type: 'work',
        amount: 500,
        date: today,
        site: 'Sharma ji',
        note: '',
        createdAt: `${today}T10:00:00.000Z`,
      },
      {
        id: 'range-work-end',
        type: 'work',
        amount: 200,
        date: today,
        site: 'शर्मा जी',
        note: '',
        createdAt: `${today}T11:00:00.000Z`,
      },
      {
        id: 'range-payment',
        type: 'payment',
        amount: 100,
        date: today,
        site: 'Sharma ji',
        note: '',
        createdAt: `${today}T12:00:00.000Z`,
      },
      {
        id: 'outside-work',
        type: 'work',
        amount: 1000,
        date: yesterday,
        site: 'Sharma ji',
        note: '',
        createdAt: `${yesterday}T10:00:00.000Z`,
      },
    ]);

    let handlers;
    const originalRecognition = window.SpeechRecognition;
    window.SpeechRecognition = vi.fn();
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    vi.spyOn(speechInput, 'start').mockImplementation((options) => {
      handlers = options;
      return true;
    });
    const speak = vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });

    try {
      render(<App />);
      fireEvent.click(screen.getByTestId('global-mic-button'));
      fireEvent.click(screen.getByTestId('mic-consent-accept'));
      await waitFor(() => expect(handlers).toBeDefined());
      speak.mockClear();

      await act(async () => {
        await handlers.onFinal('Sharma ji ki kamai aaj dikhao');
      });

      expect(screen.getByTestId('history-row-range-work-start')).toBeInTheDocument();
      expect(screen.getByTestId('history-row-range-work-end')).toBeInTheDocument();
      expect(screen.queryByTestId('history-row-range-payment')).not.toBeInTheDocument();
      expect(screen.queryByTestId('history-row-outside-work')).not.toBeInTheDocument();
      expect(screen.getByRole('combobox', { name: 'अवधि' })).toHaveValue('custom');
      expect(speak).toHaveBeenNthCalledWith(1, 'कुल कमाई 700 रुपये।', { lang: 'hi-IN' });
    } finally {
      if (originalRecognition === undefined) delete window.SpeechRecognition;
      else window.SpeechRecognition = originalRecognition;
    }
  });

  it('renders the three financial summary tiles and empty state initially', () => {
    render(<App />);
    expect(screen.getByText('कमाई')).toBeInTheDocument();
    expect(screen.getByText('मिले')).toBeInTheDocument();
    expect(screen.getByText('बाकी')).toBeInTheDocument();
    expect(screen.getByText(/अभी कोई प्रविष्टि नहीं है/i)).toBeInTheDocument();
  });

  it('shows correct Home totals for a seeded diary', () => {
    saveEntries([
      {
        id: 'm1a-seeded-work',
        type: 'work',
        amount: 500,
        date: '2026-11-28',
        createdAt: '2026-11-28T10:00:00.000Z',
      },
      {
        id: 'm1a-seeded-payment',
        type: 'payment',
        amount: 200,
        date: '2026-11-28',
        createdAt: '2026-11-28T11:00:00.000Z',
      },
      {
        id: 'm1a-seeded-advance',
        type: 'advance',
        amount: 50,
        date: '2026-11-28',
        createdAt: '2026-11-28T12:00:00.000Z',
      },
    ]);

    render(<App />);

    expect(screen.getByTestId('tile-earned')).toHaveTextContent('₹500');
    expect(screen.getByTestId('tile-received')).toHaveTextContent('₹250');
    expect(screen.getByTestId('tile-pending-amount')).toHaveTextContent('₹250');
  });

  it('recalculates and persists agreed days and rate after a manual edit', () => {
    saveEntries([
      {
        id: 'm1a-agreed-edit',
        type: 'work',
        amount: 3000,
        days: 6,
        rate: 500,
        date: '2026-11-28',
        createdAt: '2026-11-28T10:00:00.000Z',
      },
    ]);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'काम का इतिहास' }));
    fireEvent.click(screen.getByRole('button', { name: 'बदलें' }));
    fireEvent.change(screen.getByLabelText(/रोज़ की दर/i), {
      target: { value: '600' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'सेव करें' }));

    expect(loadEntries()[0]).toMatchObject({
      amount: 3600,
      days: 6,
      rate: 600,
    });

    fireEvent.click(screen.getByRole('button', { name: 'होम स्क्रीन' }));
    expect(screen.getByTestId('tile-earned')).toHaveTextContent('₹3,600');
    expect(screen.getByTestId('tile-received')).toHaveTextContent('₹0');
    expect(screen.getByTestId('tile-pending-amount')).toHaveTextContent('₹3,600');
  });

  it('scrolls to and focuses the first field when a manual History edit opens', () => {
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });

    try {
      saveEntries([
        {
          id: 'manual-edit-focus',
          type: 'work',
          amount: 500,
          date: '2026-11-28',
          createdAt: '2026-11-28T10:00:00.000Z',
        },
      ]);

      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: 'काम का इतिहास' }));
      fireEvent.click(screen.getByRole('button', { name: 'बदलें' }));

      const firstField = document.getElementById('edit-type');
      expect(scrollIntoView).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(firstField);
    } finally {
      if (originalScrollIntoView) {
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
          configurable: true,
          value: originalScrollIntoView,
        });
      } else {
        delete HTMLElement.prototype.scrollIntoView;
      }
    }
  });

  it('clears agreed days and rate when only the amount is edited', () => {
    saveEntries([
      {
        id: 'm1a-amount-only-edit',
        type: 'work',
        amount: 3000,
        days: 6,
        rate: 500,
        date: '2026-11-28',
        createdAt: '2026-11-28T10:00:00.000Z',
      },
    ]);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'काम का इतिहास' }));
    fireEvent.click(screen.getByRole('button', { name: 'बदलें' }));
    fireEvent.change(screen.getByLabelText(/राशि/i), {
      target: { value: '2700' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'सेव करें' }));

    const saved = loadEntries()[0];
    expect(saved.amount).toBe(2700);
    expect(saved).not.toHaveProperty('days');
    expect(saved).not.toHaveProperty('rate');

    fireEvent.click(screen.getByRole('button', { name: 'होम स्क्रीन' }));
    expect(screen.getByTestId('tile-earned')).toHaveTextContent('₹2,700');
    expect(screen.getByTestId('tile-pending-amount')).toHaveTextContent('₹2,700');
  });

  it('shows and remembers the one-time mic consent bottom sheet before recognition starts', async () => {
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    const start = vi.spyOn(speechInput, 'start').mockReturnValue(true);
    const { unmount } = render(<App />);

    expect(screen.queryByTestId('privacy-notice')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'आगे बढ़ें' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('mic-consent-sheet')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('global-mic-button'));
    expect(screen.getByTestId('mic-consent-sheet')).toBeInTheDocument();
    expect(screen.getByTestId('mic-consent-accept')).toHaveTextContent('समझ गया');
    expect(start).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('mic-consent-accept'));
    expect(screen.queryByTestId('mic-consent-sheet')).not.toBeInTheDocument();
    expect(window.localStorage.getItem('bolti-diary:privacyNoticeSeen')).toBe('1');
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));

    unmount();
    render(<App />);
    fireEvent.click(screen.getByTestId('global-mic-button'));
    expect(screen.queryByTestId('mic-consent-sheet')).not.toBeInTheDocument();
    await waitFor(() => expect(start).toHaveBeenCalledTimes(2));
  });

  it('shows privacy and self-recorded disclaimers in the expanded help panel, not at the bottom of main', () => {
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    vi.spyOn(speechOutput, 'hasVoice').mockReturnValue(true);
    render(<App />);

    const main = screen.getByRole('main');
    const helpPanel = main.querySelector('.tab-help-panel');
    const privacyNotice = screen.getByTestId('privacy-help-notice');
    const legalDisclaimer = screen.getByTestId('help-legal-disclaimer');

    expect(screen.queryByTestId('privacy-footer')).not.toBeInTheDocument();
    expect(privacyNotice).toHaveTextContent(
      'आवाज़ पहचानने के लिए आपका ब्राउज़र आपकी आवाज़ इंटरनेट पर भेज सकता है। आपका हिसाब सिर्फ़ इस फोन में रहता है।'
    );
    expect(legalDisclaimer).toHaveTextContent(
      'यह हिसाब मज़दूर द्वारा स्वयं दर्ज किया गया है और कोई कानूनी प्रमाण नहीं है।'
    );
    expect(helpPanel).toContainElement(privacyNotice);
    expect(helpPanel).toContainElement(legalDisclaimer);
    expect(privacyNotice.parentElement.lastElementChild).toBe(privacyNotice);
    expect(screen.getByTestId('local-only-notice').parentElement).toBe(privacyNotice.parentElement);
    expect(document.querySelector('.app-footer')).not.toBeInTheDocument();
    expect(privacyNotice).toContainElement(
      screen.getByRole('button', { name: 'गोपनीयता सूचना सुनें' })
    );
  });

  it('renders bottom navigation and switches tabs cleanly', () => {
    render(<App />);
    const sharedMic = screen.getByTestId('global-mic-button');
    const historyTab = screen.getByLabelText('काम का इतिहास');
    fireEvent.click(historyTab);
    expect(screen.getByText(/काम और भुगतान का इतिहास/i)).toBeInTheDocument();
    expect(screen.getByTestId('global-mic-button')).toBe(sharedMic);

    const statementTab = screen.getByLabelText('खाता पर्ची और हिसाब');
    fireEvent.click(statementTab);
    expect(screen.getByText(/मज़दूरी विवरण/i)).toBeInTheDocument();
    expect(screen.getByTestId('global-mic-button')).toBe(sharedMic);

    const homeTab = screen.getByLabelText('होम स्क्रीन');
    fireEvent.click(homeTab);
    expect(screen.getByTestId('global-mic-button')).toBe(sharedMic);
  });

  it('a second tap on the same speaker within 300 ms does not repeat speech', () => {
    const speak = vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    render(<App />);
    speak.mockClear();
    const speaker = screen.getByRole('button', { name: 'कमाई सुनें' });

    fireEvent.click(speaker);
    fireEvent.click(speaker);

    expect(speak).toHaveBeenCalledTimes(1);
  });

  it('a newer speaker tap replaces an earlier utterance instead of overlapping it', async () => {
    const originalUtterance = window.SpeechSynthesisUtterance;
    const originalSynth = window.speechSynthesis;
    const utterances = [];
    window.SpeechSynthesisUtterance = vi.fn().mockImplementation(function (text) {
      this.text = text;
      this.onend = null;
      this.onerror = null;
    });
    const synth = {
      getVoices: () => [{ lang: 'hi-IN', name: 'Hindi' }],
      speak: vi.fn((utterance) => utterances.push(utterance)),
      cancel: vi.fn(),
    };
    Object.defineProperty(window, 'speechSynthesis', {
      value: synth,
      configurable: true,
    });

    const { unmount } = render(<App />);
    try {
      fireEvent.click(screen.getByRole('button', { name: 'कमाई सुनें' }));
      fireEvent.click(screen.getByRole('button', { name: 'मिले सुनें' }));
      await waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(1));
      expect(utterances[0].text).toBe('आपको अब तक 0 रुपये मिले हैं।');
    } finally {
      unmount();
      window.SpeechSynthesisUtterance = originalUtterance;
      Object.defineProperty(window, 'speechSynthesis', {
        value: originalSynth,
        configurable: true,
      });
    }
  });

  it('switching tabs while recognition is active aborts recognition first', async () => {
    let recognition;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      recognition = this;
      this.start = vi.fn();
      this.abort = vi.fn();
      this.stop = vi.fn();
    });
    vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'साथी से बोलें' }));
    fireEvent.click(screen.getByTestId('mic-consent-accept'));
    await waitFor(() => expect(recognition?.start).toHaveBeenCalledTimes(1));

    const abort = vi.spyOn(speechInput, 'abort');
    fireEvent.click(screen.getByRole('button', { name: 'काम का इतिहास' }));

    expect(abort).toHaveBeenCalled();
    expect(recognition.abort).toHaveBeenCalled();
    delete window.SpeechRecognition;
  });

  it('renders voice diagnostics only with the explicit debug query', () => {
    window.history.replaceState({}, '', '/');
    const firstRender = render(<App />);
    expect(screen.queryByTestId('voice-debug')).not.toBeInTheDocument();
    firstRender.unmount();

    window.history.replaceState({}, '', '/?debug=1');
    const debugRender = render(<App />);
    expect(screen.getByTestId('voice-debug')).toBeInTheDocument();
    expect(screen.getByText('अधूरा वाक्य')).toBeInTheDocument();
    expect(screen.getByText('आवाज़ की आख़िरी त्रुटि')).toBeInTheDocument();
    debugRender.unmount();
    window.history.replaceState({}, '', '/');
  });

  it('ConfirmationCard renders large amount and the three action buttons', () => {
    const onConfirm = vi.fn();
    const onEdit = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmationCard
        draft={{
          type: 'work',
          amount: 350,
          date: '2026-11-28',
          site: 'शर्मा जी',
        }}
        warnings={['no_currency_word']}
        today="2026-11-30"
        onConfirm={onConfirm}
        onEdit={onEdit}
        onCancel={onCancel}
      />
    );

    expect(screen.getByTestId('confirmation-amount')).toHaveTextContent('₹350');
    expect(screen.getByText('28 नवंबर')).toBeInTheDocument();
    expect(screen.queryByText('2026-11-28')).not.toBeInTheDocument();
    expect(screen.getByText('शर्मा जी')).toBeInTheDocument();

    const saveBtn = screen.getByRole('button', { name: 'दर्ज करें' });
    const editBtn = screen.getByRole('button', { name: 'बदलें' });
    const cancelBtn = screen.getByRole('button', { name: 'रद्द करें' });

    expect(saveBtn).toBeInTheDocument();
    expect(editBtn).toBeInTheDocument();
    expect(cancelBtn).toBeInTheDocument();

    fireEvent.click(saveBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(editBtn);
    expect(onEdit).toHaveBeenCalledTimes(1);
    fireEvent.click(cancelBtn);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('shows agreed work as days multiplied by the daily rate before confirmation', () => {
    render(
      <ConfirmationCard
        draft={{
          type: 'work',
          amount: 3000,
          days: 6,
          rate: 500,
          date: '2026-11-28',
          site: 'शर्मा जी',
        }}
        onConfirm={vi.fn()}
        onEdit={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(screen.getByText('6 दिन × ₹500')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'दर्ज करें' })).toBeInTheDocument();
  });

  it('renders readable Hindi dates on ConfirmationCard for non-today, today, yesterday, and prior-year dates', () => {
    const { rerender } = render(
      <ConfirmationCard
        draft={{ type: 'payment', amount: 500, date: '2026-11-15', site: '' }}
        today="2026-11-28"
        onConfirm={vi.fn()}
        onEdit={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByText('15 नवंबर')).toBeInTheDocument();
    expect(screen.queryByText('2026-11-15')).not.toBeInTheDocument();

    rerender(
      <ConfirmationCard
        draft={{ type: 'payment', amount: 500, date: '2025-11-15', site: '' }}
        today="2026-11-28"
        onConfirm={vi.fn()}
        onEdit={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByText('15 नवंबर 2025')).toBeInTheDocument();

    rerender(
      <ConfirmationCard
        draft={{ type: 'payment', amount: 500, date: '2026-11-28', site: '' }}
        today="2026-11-28"
        onConfirm={vi.fn()}
        onEdit={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByText('आज')).toBeInTheDocument();

    rerender(
      <ConfirmationCard
        draft={{ type: 'payment', amount: 500, date: '2026-11-27', site: '' }}
        today="2026-11-28"
        onConfirm={vi.fn()}
        onEdit={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByText('कल')).toBeInTheDocument();
  });

  it('keeps voice queries and subsequent voice saves consistent after editing and deleting in History', async () => {
    saveEntries([
      {
        id: 'e1',
        type: 'work',
        amount: 500,
        date: '2026-11-28',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-28T10:00:00.000Z',
      },
      {
        id: 'e2',
        type: 'payment',
        amount: 200,
        date: '2026-11-28',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-28T11:00:00.000Z',
      },
    ]);

    let handlers;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.abort = vi.fn();
      this.stop = vi.fn();
    });
    vi.spyOn(speechInput, 'start').mockImplementation((opts) => {
      handlers = opts;
      return true;
    });
    const speakSpy = vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });

    try {
      render(<App />);

      // Switch to History, edit e1 (500 -> 800), and delete e2 (200)
      fireEvent.click(screen.getByRole('button', { name: 'काम का इतिहास' }));
      fireEvent.click(screen.getAllByRole('button', { name: 'बदलें' })[1]);
      fireEvent.change(screen.getByLabelText(/राशि/i), { target: { value: '800' } });
      fireEvent.click(screen.getByRole('button', { name: 'सेव करें' }));

      fireEvent.click(screen.getAllByRole('button', { name: 'हटाएँ' })[0]);
      fireEvent.click(screen.getByRole('button', { name: 'हाँ, मिटाओ' }));

      // Switch back to Home and query pending balance via quick-ask / voice path
      fireEvent.click(screen.getByRole('button', { name: 'होम स्क्रीन' }));
      fireEvent.click(screen.getByRole('button', { name: 'कितने पैसे बाकी हैं?' }));
      await waitFor(() => {
        expect(screen.getByTestId('answer-card')).toHaveTextContent('₹800');
      });
      expect(speakSpy).toHaveBeenCalledWith(
        expect.stringContaining('₹800'),
        { lang: 'hi-IN' }
      );

      // Now record a new payment by voice and confirm — must NOT revert e1 or resurrect e2
      fireEvent.click(screen.getByRole('button', { name: 'साथी से बोलें' }));
      fireEvent.click(screen.getByTestId('mic-consent-accept'));
      await waitFor(() => expect(speechInput.start).toHaveBeenCalled());
      await act(async () => {
        await handlers.onFinal('आज 100 रुपये मिले');
      });
      await waitFor(() => {
        expect(screen.getByTestId('confirmation-amount')).toHaveTextContent('₹100');
      });
      fireEvent.click(screen.getByRole('button', { name: 'दर्ज करें' }));

      await waitFor(() => {
        expect(loadEntries()).toHaveLength(2);
      });
      const persisted = loadEntries();
      expect(persisted.find((e) => e.id === 'e1')?.amount).toBe(800);
      expect(persisted.find((e) => e.id === 'e2')).toBeUndefined();
      expect(persisted.some((e) => e.type === 'payment' && e.amount === 100)).toBe(true);
      expect(screen.getByTestId('tile-pending-amount')).toHaveTextContent('₹700');
    } finally {
      delete window.SpeechRecognition;
    }
  });

  it('keeps voice queries and subsequent saves consistent after restoring a backup in History', async () => {
    saveEntries([
      {
        id: 'old-1',
        type: 'work',
        amount: 300,
        date: '2026-11-28',
        site: 'रमेश',
        note: '',
        createdAt: '2026-11-28T10:00:00.000Z',
      },
    ]);

    const restoredEntries = [
      {
        id: 'backup-1',
        type: 'work',
        amount: 1200,
        date: '2026-11-25',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-25T10:00:00.000Z',
      },
    ];

    let handlers;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.abort = vi.fn();
      this.stop = vi.fn();
    });
    vi.spyOn(speechInput, 'start').mockImplementation((opts) => {
      handlers = opts;
      return true;
    });
    vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    if (!globalThis.URL.createObjectURL) {
      globalThis.URL.createObjectURL = vi.fn(() => 'blob:test');
      globalThis.URL.revokeObjectURL = vi.fn();
    }

    try {
      render(<App />);

      // Switch to History and restore backup
      fireEvent.click(screen.getByRole('button', { name: 'काम का इतिहास' }));
      const backupFile = new File([exportJson(restoredEntries)], 'backup.json', {
        type: 'application/json',
      });
      fireEvent.change(screen.getByTestId('backup-file-input'), {
        target: { files: [backupFile] },
      });
      await waitFor(() =>
        expect(screen.getByTestId('import-confirm-dialog')).toBeInTheDocument()
      );
      fireEvent.click(
        screen.getAllByRole('button', { name: 'बैकअप डाउनलोड करें' }).at(-1)
      );
      fireEvent.click(screen.getByRole('button', { name: 'हाँ, वापस लाएँ' }));

      // Switch back to Home, verify query and subsequent voice save
      fireEvent.click(screen.getByRole('button', { name: 'होम स्क्रीन' }));
      fireEvent.click(screen.getByRole('button', { name: 'कितने पैसे बाकी हैं?' }));
      await waitFor(() => {
        expect(screen.getByTestId('answer-card')).toHaveTextContent('₹1200');
      });

      fireEvent.click(screen.getByRole('button', { name: 'साथी से बोलें' }));
      fireEvent.click(screen.getByTestId('mic-consent-accept'));
      await waitFor(() => expect(speechInput.start).toHaveBeenCalled());
      await act(async () => {
        await handlers.onFinal('आज 200 रुपये मिले');
      });
      await waitFor(() => {
        expect(screen.getByTestId('confirmation-amount')).toHaveTextContent('₹200');
      });
      fireEvent.click(screen.getByRole('button', { name: 'दर्ज करें' }));

      await waitFor(() => {
        expect(loadEntries()).toHaveLength(2);
      });
      const persisted = loadEntries();
      expect(persisted.find((e) => e.id === 'old-1')).toBeUndefined();
      expect(persisted.find((e) => e.id === 'backup-1')?.amount).toBe(1200);
      expect(screen.getByTestId('tile-pending-amount')).toHaveTextContent('₹1,000');
    } finally {
      delete window.SpeechRecognition;
    }
  });

  it('History site filter finds Devanagari and Latin variants of the same contractor', () => {
    saveEntries([
      {
        id: 'e1',
        type: 'work',
        amount: 600,
        date: '2026-11-27',
        site: 'Sharma ji',
        note: '',
        createdAt: '2026-11-27T10:00:00.000Z',
      },
      {
        id: 'e2',
        type: 'payment',
        amount: 200,
        date: '2026-11-28',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-28T10:00:00.000Z',
      },
      {
        id: 'e3',
        type: 'work',
        amount: 500,
        date: '2026-11-28',
        site: 'Verma ji',
        note: '',
        createdAt: '2026-11-28T11:00:00.000Z',
      },
    ]);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'काम का इतिहास' }));

    const siteSelect = screen.getByRole('combobox', { name: 'साइट / ठेकेदार' });
    fireEvent.change(siteSelect, { target: { value: 'शर्मा जी' } });

    expect(screen.getByTestId('history-row-e1')).toBeInTheDocument();
    expect(screen.getByTestId('history-row-e2')).toBeInTheDocument();
    expect(screen.queryByTestId('history-row-e3')).not.toBeInTheDocument();
  });

  it('shows the possible_duplicate warning on ConfirmationCard for a repeated entry', async () => {
    const today = new Date();
    const todayStr = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, '0'),
      String(today.getDate()).padStart(2, '0'),
    ].join('-');

    saveEntries([
      {
        id: 'dup-1',
        type: 'work',
        amount: 500,
        date: todayStr,
        site: 'शर्मा जी',
        note: '',
        createdAt: `${todayStr}T09:00:00.000Z`,
      },
    ]);

    let handlers;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.abort = vi.fn();
      this.stop = vi.fn();
    });
    vi.spyOn(speechInput, 'start').mockImplementation((opts) => {
      handlers = opts;
      return true;
    });
    vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });

    try {
      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: 'साथी से बोलें' }));
      fireEvent.click(screen.getByTestId('mic-consent-accept'));
      await waitFor(() => expect(speechInput.start).toHaveBeenCalled());

      await act(async () => {
        await handlers.onFinal('आज शर्मा जी के साइट पे 500 रुपये काम किया');
      });

      const card = await screen.findByTestId('confirmation-card');
      expect(card).toHaveTextContent('ऐसी ही एक एंट्री पहले से दर्ज है। क्या फिर से दर्ज करनी है?');
    } finally {
      delete window.SpeechRecognition;
    }
  });

  it('clears hours from an existing entry via EditEntryForm without changing totals', () => {
    saveEntries([
      {
        id: 'hrs-1',
        type: 'work',
        amount: 500,
        date: '2026-11-28',
        site: 'शर्मा जी',
        note: '',
        hours: 8,
        createdAt: '2026-11-28T10:00:00.000Z',
      },
    ]);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'काम का इतिहास' }));
    expect(screen.getByText('8 घंटे')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'बदलें' }));
    fireEvent.change(screen.getByLabelText(/घंटे/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'सेव करें' }));

    const saved = loadEntries();
    expect(saved).toHaveLength(1);
    expect('hours' in saved[0]).toBe(false);
    expect(saved[0].amount).toBe(500);
    expect(screen.queryByText('8 घंटे')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'होम स्क्रीन' }));
    expect(screen.getByTestId('tile-earned')).toHaveTextContent('₹500');
    expect(screen.getByTestId('tile-received')).toHaveTextContent('₹0');
    expect(screen.getByTestId('tile-pending-amount')).toHaveTextContent('₹500');
  });

  it('closes the EditEntryForm after voice-confirmed edit and does not reopen on later entries', async () => {
    saveEntries([
      {
        id: 've-1',
        type: 'work',
        amount: 350,
        date: '2026-11-28',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-28T10:00:00.000Z',
      },
    ]);

    let handlers;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.abort = vi.fn();
      this.stop = vi.fn();
    });
    vi.spyOn(speechInput, 'start').mockImplementation((opts) => {
      handlers = opts;
      return true;
    });
    vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });

    try {
      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: 'साथी से बोलें' }));
      fireEvent.click(screen.getByTestId('mic-consent-accept'));
      await waitFor(() => expect(speechInput.start).toHaveBeenCalled());

      await act(async () => {
        await handlers.onFinal('वो 350 वाला बदल के 400 कर दो');
      });
      await waitFor(() => {
        expect(screen.getByText('प्रविष्टि बदलें')).toBeInTheDocument();
      });

      await act(async () => {
        await handlers.onFinal('हाँ');
      });
      await waitFor(() => {
        expect(screen.queryByText('प्रविष्टि बदलें')).not.toBeInTheDocument();
      });
      expect(loadEntries()[0].amount).toBe(400);

      // Add a later entry and verify the edit form does not reopen
      await act(async () => {
        await handlers.onFinal('आज 200 रुपये काम किया');
      });
      await act(async () => {
        await handlers.onFinal('हाँ');
      });
      await waitFor(() => {
        expect(loadEntries()).toHaveLength(2);
      });
      expect(screen.queryByText('प्रविष्टि बदलें')).not.toBeInTheDocument();
    } finally {
      delete window.SpeechRecognition;
    }
  });

  it('shows restore success and no warning when localStorage works', async () => {
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    const restoredEntries = [
      {
        id: 'restore-ok-1',
        type: 'work',
        amount: 900,
        date: '2026-11-26',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-26T10:00:00.000Z',
      },
    ];
    if (!globalThis.URL.createObjectURL) {
      globalThis.URL.createObjectURL = vi.fn(() => 'blob:test');
      globalThis.URL.revokeObjectURL = vi.fn();
    }

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'काम का इतिहास' }));

    const backupFile = new File([exportJson(restoredEntries)], 'backup.json', {
      type: 'application/json',
    });
    fireEvent.change(screen.getByTestId('backup-file-input'), {
      target: { files: [backupFile] },
    });
    await waitFor(() =>
      expect(screen.getByTestId('import-confirm-dialog')).toBeInTheDocument()
    );
    fireEvent.click(
      screen.getAllByRole('button', { name: 'बैकअप डाउनलोड करें' }).at(-1)
    );
    fireEvent.click(screen.getByRole('button', { name: 'हाँ, वापस लाएँ' }));

    expect(screen.getByTestId('import-success')).toHaveTextContent(
      '1 प्रविष्टियाँ सफलतापूर्वक वापस आ गईं।'
    );
    expect(screen.queryByTestId('import-error')).not.toBeInTheDocument();
    expect(loadEntries()).toEqual(restoredEntries);
  });

  it('shows the not-saved warning when localStorage fails during restore', async () => {
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    const restoredEntries = [
      {
        id: 'restore-fail-1',
        type: 'work',
        amount: 900,
        date: '2026-11-26',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-26T10:00:00.000Z',
      },
    ];
    if (!globalThis.URL.createObjectURL) {
      globalThis.URL.createObjectURL = vi.fn(() => 'blob:test');
      globalThis.URL.revokeObjectURL = vi.fn();
    }

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'काम का इतिहास' }));

    const backupFile = new File([exportJson(restoredEntries)], 'backup.json', {
      type: 'application/json',
    });
    fireEvent.change(screen.getByTestId('backup-file-input'), {
      target: { files: [backupFile] },
    });
    await waitFor(() =>
      expect(screen.getByTestId('import-confirm-dialog')).toBeInTheDocument()
    );
    fireEvent.click(
      screen.getAllByRole('button', { name: 'बैकअप डाउनलोड करें' }).at(-1)
    );

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    fireEvent.click(screen.getByRole('button', { name: 'हाँ, वापस लाएँ' }));

    expect(screen.queryByTestId('import-success')).not.toBeInTheDocument();
    expect(await screen.findByTestId('import-error')).toHaveTextContent(
      'हिसाब वापस आया, पर फोन में सेव नहीं हुआ।'
    );
  });

  it('keeps days, rate, amount and Home earned total after delete and undo through the UI flow', async () => {
    saveEntries([
      {
        id: 'undo-agreed-1',
        type: 'work',
        days: 6,
        rate: 500,
        amount: 3000,
        date: '2026-11-28',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-28T10:00:00.000Z',
      },
    ]);

    let handlers;
    window.SpeechRecognition = vi.fn().mockImplementation(function () {
      this.start = vi.fn();
      this.abort = vi.fn();
      this.stop = vi.fn();
    });
    vi.spyOn(speechInput, 'start').mockImplementation((opts) => {
      handlers = opts;
      return true;
    });
    vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });

    try {
      render(<App />);
      expect(screen.getByTestId('tile-earned')).toHaveTextContent('₹3,000');

      fireEvent.click(screen.getByRole('button', { name: 'साथी से बोलें' }));
      fireEvent.click(screen.getByTestId('mic-consent-accept'));
      await waitFor(() => expect(speechInput.start).toHaveBeenCalled());

      await act(async () => {
        await handlers.onFinal('आखिरी एंट्री हटाओ');
      });
      await waitFor(() => {
        expect(screen.getByTestId('history-delete-confirm-undo-agreed-1')).toBeInTheDocument();
      });

      await act(async () => {
        await handlers.onFinal('हाँ');
      });
      await waitFor(() => {
        expect(loadEntries()).toHaveLength(0);
        expect(screen.queryByTestId('history-row-undo-agreed-1')).not.toBeInTheDocument();
      });

      await act(async () => {
        await handlers.onFinal('हाँ');
      });
      await waitFor(() => {
        expect(loadEntries()).toHaveLength(1);
        expect(screen.getByTestId('history-row-undo-agreed-1')).toBeInTheDocument();
      });

      expect(loadEntries()[0]).toMatchObject({
        id: 'undo-agreed-1',
        type: 'work',
        days: 6,
        rate: 500,
        amount: 3000,
      });
      expect(screen.getByTestId('history-row-undo-agreed-1')).toHaveTextContent('6 दिन x ₹500');
      expect(screen.getByTestId('history-row-undo-agreed-1')).toHaveTextContent('₹3,000');

      fireEvent.click(screen.getByRole('button', { name: 'होम स्क्रीन' }));
      expect(screen.getByTestId('tile-earned')).toHaveTextContent('₹3,000');
    } finally {
      delete window.SpeechRecognition;
    }
  });
});
