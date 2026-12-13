import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { EditEntryForm } from '../components/EditEntryForm';
import { HistoryScreen } from '../components/HistoryScreen';
import { createVoiceFlowController } from '../hooks/useVoiceFlow';
import * as speechInput from '../lib/speechInput';
import * as speechOutput from '../lib/speechOutput';
import { clearMemoryStore, exportJson } from '../lib/storage';
import { t } from '../i18n';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  clearMemoryStore();
});

function spyOnSpeech() {
  const calls = [];
  vi.spyOn(speechInput, 'abort').mockImplementation(() => calls.push('abort'));
  const speak = vi.spyOn(speechOutput, 'speak').mockImplementation(() => {
    calls.push('speak');
    return Promise.resolve({ spoken: false, reason: 'no_voice' });
  });
  return { calls, speak };
}

function validBackupEntries() {
  return [{
    id: 'backup-work',
    type: 'work',
    amount: 500,
    date: '2026-11-28',
    site: 'शर्मा जी',
    note: '',
    createdAt: '2026-11-28T10:00:00.000Z',
  }];
}

describe('spoken important messages', () => {
  it('speaks the help-panel privacy notice only when its speaker is pressed', async () => {
    const { speak } = spyOnSpeech();
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    vi.spyOn(speechOutput, 'hasVoice').mockReturnValue(true);
    render(<App />);

    const notice = screen.getByTestId('privacy-help-notice');
    const visibleMessage = notice.querySelector('p').textContent;

    expect(speak).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'गोपनीयता सूचना सुनें' }));
    expect(speak).not.toHaveBeenCalled();

    await waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
    expect(speak).toHaveBeenCalledWith(visibleMessage, { lang: 'hi-IN' });
  });

  it('speaks the one-time consent sheet notice only when its speaker button is pressed', async () => {
    const { calls, speak } = spyOnSpeech();
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    const { rerender } = render(<App />);
    fireEvent.click(screen.getByTestId('global-mic-button'));
    const sheet = screen.getByTestId('mic-consent-sheet');
    const visibleMessage = sheet.querySelector('p').textContent;

    expect(speak).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('mic-consent-speak'));

    await waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
    expect(speak).toHaveBeenCalledWith(visibleMessage, { lang: 'hi-IN' });
    expect(calls.lastIndexOf('abort')).toBeLessThan(calls.indexOf('speak'));

    rerender(<App />);
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it('speaks a mic error once after aborting recognition and keeps it visible on rerender', async () => {
    const { calls, speak } = spyOnSpeech();
    speak.mockResolvedValue({ spoken: true });
    const speechError = new Error('synthesis unavailable');
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    let recognitionHandlers;
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    vi.spyOn(speechInput, 'start').mockImplementation((options) => {
      recognitionHandlers = options;
      return true;
    });

    const { rerender } = render(<App />);
    fireEvent.click(screen.getByTestId('global-mic-button'));
    fireEvent.click(screen.getByTestId('mic-consent-accept'));
    await waitFor(() => expect(recognitionHandlers).toBeDefined());

    speak.mockClear();
    calls.length = 0;
    speak.mockImplementationOnce(() => {
      calls.push('speak');
      return Promise.reject(speechError);
    });
    await act(async () => recognitionHandlers.onError('mic_denied'));

    const visibleMessage = screen.getByTestId('error-banner').querySelector('p').textContent;
    await waitFor(() => {
      expect(speak).toHaveBeenCalledTimes(1);
      expect(errorLog).toHaveBeenCalledWith(
        'Unable to speak user-facing message.',
        speechError
      );
    });
    expect(speak).toHaveBeenCalledWith(visibleMessage, { lang: 'hi-IN' });
    expect(calls.slice(0, 2)).toEqual(['abort', 'speak']);

    rerender(<App />);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('error-banner')).toHaveTextContent(visibleMessage);

    fireEvent.click(screen.getByRole('button', { name: 'सूचना फिर से सुनें' }));
    await waitFor(() => expect(speak).toHaveBeenCalledTimes(2));
    expect(speak).toHaveBeenLastCalledWith(visibleMessage, { lang: 'hi-IN' });
  });

  it('speaks voice-save validation failures in clean Hindi after aborting recognition', async () => {
    const { calls, speak } = spyOnSpeech();
    const input = { isSupported: () => true, start: vi.fn(), stop: vi.fn(), abort: vi.fn() };
    const output = {
      isSupported: () => true,
      hasVoice: () => true,
      speak: vi.fn().mockResolvedValue({ spoken: true }),
      cancel: vi.fn(),
    };
    const controller = createVoiceFlowController({
      speechInput: input,
      speechOutput: output,
      storage: {
        loadEntries: () => [],
        saveEntries: () => true,
        isPersistent: () => true,
      },
      getToday: () => '2026-11-28',
      autoListen: false,
    });

    const result = await controller.confirmDraft({
      type: 'work',
      amount: 0,
      date: '2026-11-28',
    });

    expect(result.ok).toBe(false);
    expect(controller.getState().errorText).toContain('दर्ज नहीं हुआ');
    await waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
    expect(speak).toHaveBeenCalledWith(t('error_save_failed_spoken'), { lang: 'hi-IN' });
    expect(calls.slice(0, 2)).toEqual(['abort', 'speak']);
    controller.dispose();
  });

  it('speaks a manual edit validation error once without repeating on rerender', async () => {
    const { calls, speak } = spyOnSpeech();
    const draft = {
      type: 'work',
      amount: 500,
      date: '2026-11-28',
      site: 'शर्मा जी',
    };
    const { rerender } = render(
      <EditEntryForm initialDraft={draft} onSave={vi.fn()} onCancel={vi.fn()} />
    );

    fireEvent.change(screen.getByLabelText('राशि (₹)'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'सेव करें' }));

    const visibleMessage = screen.getByRole('alert').textContent;
    await waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
    expect(speak).toHaveBeenCalledWith(visibleMessage, { lang: 'hi-IN' });
    expect(calls.slice(0, 2)).toEqual(['abort', 'speak']);

    rerender(<EditEntryForm initialDraft={draft} onSave={vi.fn()} onCancel={vi.fn()} />);
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it('speaks invalid-import errors once using the visible Hindi message', async () => {
    const { calls, speak } = spyOnSpeech();
    render(
      <HistoryScreen
        entries={[]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={vi.fn()}
        onImportEntries={vi.fn()}
      />
    );
    const badFile = new File(['not-json'], 'backup.json', { type: 'application/json' });
    fireEvent.change(screen.getByTestId('backup-file-input'), {
      target: { files: [badFile] },
    });

    const error = await screen.findByTestId('import-error');
    const visibleMessage = error.textContent;
    await waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
    expect(speak).toHaveBeenCalledWith(visibleMessage, { lang: 'hi-IN' });
    expect(calls.slice(0, 2)).toEqual(['abort', 'speak']);
  });

  it.each([true, false])(
    'speaks restore confirmation and the %s restore outcome without repeating',
    async (saved) => {
      const { calls, speak } = spyOnSpeech();
      const onImportEntries = vi.fn(() => saved);
      const { rerender } = render(
        <HistoryScreen
          entries={[]}
          onUpdateEntry={vi.fn()}
          onDeleteEntry={vi.fn()}
          onImportEntries={onImportEntries}
        />
      );
      const file = new File([exportJson(validBackupEntries())], 'backup.json', {
        type: 'application/json',
      });
      fireEvent.change(screen.getByTestId('backup-file-input'), {
        target: { files: [file] },
      });
      const dialog = await screen.findByTestId('import-confirm-dialog');
      const prompt = `${dialog.querySelector('#restore-title').textContent} ${dialog.querySelector('#restore-description').textContent}`;

      await waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
      expect(speak).toHaveBeenNthCalledWith(1, prompt, { lang: 'hi-IN' });
      expect(calls.slice(0, 2)).toEqual(['abort', 'speak']);

      const createObjectURL = globalThis.URL.createObjectURL;
      const revokeObjectURL = globalThis.URL.revokeObjectURL;
      if (!createObjectURL) {
        globalThis.URL.createObjectURL = vi.fn(() => 'blob:test');
        globalThis.URL.revokeObjectURL = vi.fn();
      }
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      fireEvent.click(screen.getAllByRole('button', { name: 'बैकअप डाउनलोड करें' }).at(-1));
      if (createObjectURL) globalThis.URL.createObjectURL = createObjectURL;
      else delete globalThis.URL.createObjectURL;
      if (revokeObjectURL) globalThis.URL.revokeObjectURL = revokeObjectURL;
      else delete globalThis.URL.revokeObjectURL;
      fireEvent.click(screen.getByRole('button', { name: 'हाँ, वापस लाएँ' }));

      const outcome = await screen.findByTestId(saved ? 'import-success' : 'import-error');
      const visibleOutcome = outcome.textContent;
      await waitFor(() => expect(speak).toHaveBeenCalledTimes(2));
      expect(speak).toHaveBeenNthCalledWith(2, visibleOutcome, { lang: 'hi-IN' });
      expect(onImportEntries).toHaveBeenCalledTimes(1);

      rerender(
        <HistoryScreen
          entries={[]}
          onUpdateEntry={vi.fn()}
          onDeleteEntry={vi.fn()}
          onImportEntries={onImportEntries}
        />
      );
      expect(speak).toHaveBeenCalledTimes(2);
    }
  );

  it.each([
    {
      name: 'blocked storage',
      setup: () => vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('SecurityError');
      }),
      message: 'रिकॉर्ड इस फोन में सेव नहीं हो रहे। ऐप बंद करने पर मिट सकते हैं।',
    },
    {
      name: 'corrupt storage',
      setup: () => window.localStorage.setItem('bolti-diary:v1', 'not-json'),
      message: 'डेटा नहीं खुला। पुरानी फ़ाइल अलग रखी है।',
    },
    {
      name: 'dropped invalid records',
      setup: () => window.localStorage.setItem('bolti-diary:v1', JSON.stringify([
        { id: 'invalid', type: 'work', amount: -1, date: '2026-11-20' },
      ])),
      message: '1 रिकॉर्ड नहीं खुले। पुरानी फ़ाइल अलग रखी है।',
    },
  ])('speaks the $name warning once and leaves it visible', async ({ setup, message }) => {
    const { calls, speak } = spyOnSpeech();
    setup();
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    const { rerender } = render(<App />);
    const visibleWarning = await screen.findByText(message);
    await waitFor(() => expect(speak).toHaveBeenCalledWith(message, { lang: 'hi-IN' }));
    expect(calls.slice(0, 2)).toEqual(['abort', 'speak']);

    rerender(<App />);
    expect(visibleWarning).toBeInTheDocument();
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it('speaks the voice-delete result once before the existing undo offer', async () => {
    const { calls, speak } = spyOnSpeech();
    let handlers = {};
    const input = {
      isSupported: () => true,
      start: vi.fn((options) => {
        handlers = options;
        return true;
      }),
      stop: vi.fn(),
      abort: vi.fn(),
    };
    const output = {
      isSupported: () => true,
      hasVoice: () => true,
      speak: vi.fn().mockResolvedValue({ spoken: true }),
      cancel: vi.fn(),
    };
    const controller = createVoiceFlowController({
      speechInput: input,
      speechOutput: output,
      storage: {
        loadEntries: () => [],
        saveEntries: () => true,
        isPersistent: () => true,
      },
      getToday: () => '2026-11-28',
      autoListen: false,
      noVoiceDelayMs: 0,
      echoDelayMs: 0,
    });

    await controller.handleMicTap();
    await handlers.onFinal('आज 350 रुपये काम किया');
    await handlers.onFinal('हाँ');
    await handlers.onFinal('आखिरी एंट्री हटाओ');
    calls.length = 0;
    speak.mockClear();
    await handlers.onFinal('हाँ');

    expect(controller.getState().answerText).toBe('एंट्री मिट गई।');
    await waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
    expect(speak).toHaveBeenCalledWith('एंट्री मिट गई।', { lang: 'hi-IN' });
    expect(calls.slice(0, 2)).toEqual(['abort', 'speak']);
    controller.dispose();
  });

  it('shows the spoken voice-delete result on the History screen', async () => {
    const { speak } = spyOnSpeech();
    speak.mockImplementation(() => Promise.resolve({ spoken: true }));
    let recognitionHandlers;
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
    vi.spyOn(speechInput, 'start').mockImplementation((options) => {
      recognitionHandlers = options;
      return true;
    });

    const { rerender } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'साथी से बोलें' }));
    fireEvent.click(screen.getByTestId('mic-consent-accept'));
    await waitFor(() => expect(recognitionHandlers).toBeDefined());

    await act(async () => recognitionHandlers.onFinal('आज 350 रुपये काम किया'));
    await act(async () => recognitionHandlers.onFinal('हाँ'));
    await act(async () => recognitionHandlers.onFinal('आखिरी एंट्री हटाओ'));
    await waitFor(() => expect(
      document.querySelector('[data-testid^="history-delete-confirm-"]')
    ).toBeInTheDocument());

    speak.mockClear();
    await act(async () => recognitionHandlers.onFinal('हाँ'));
    const visibleResult = await screen.findByTestId('voice-delete-answer');
    expect(visibleResult).toHaveTextContent('एंट्री मिट गई।');
    await waitFor(() => expect(speak).toHaveBeenNthCalledWith(
      1,
      'एंट्री मिट गई।',
      { lang: 'hi-IN' }
    ));

    rerender(<App />);
    expect(speak).toHaveBeenCalledTimes(2);
  });

  it('speaks the manual-delete result once without promising in-app recovery', async () => {
    const { calls, speak } = spyOnSpeech();
    const entry = {
      id: 'manual-delete',
      type: 'work',
      amount: 500,
      date: '2026-11-28',
      site: 'शर्मा जी',
      note: '',
      createdAt: '2026-11-28T10:00:00.000Z',
    };
    const onDeleteEntry = vi.fn();
    const { rerender } = render(
      <HistoryScreen
        entries={[entry]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={onDeleteEntry}
        onImportEntries={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'हटाएँ' }));
    await waitFor(() => expect(speak).toHaveBeenCalledWith(
      expect.stringMatching(/500.*28 नवंबर|28 नवंबर.*500/),
      { lang: 'hi-IN' }
    ));
    speak.mockClear();
    calls.length = 0;
    fireEvent.click(screen.getByRole('button', { name: 'हाँ, मिटाओ' }));

    const visibleMessage = await screen.findByTestId('manual-delete-outcome');
    const text = visibleMessage.textContent;
    expect(text).toBe('एंट्री मिट गई। इसे ऐप से वापस नहीं ला सकते।');
    expect(text).not.toContain('बैकअप');
    expect(text).not.toContain('रिस्टोर');
    await waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
    expect(speak).toHaveBeenCalledWith(text, { lang: 'hi-IN' });
    expect(onDeleteEntry).toHaveBeenCalledWith('manual-delete');
    expect(calls[0]).toBe('abort');
    expect(calls.indexOf('speak')).toBeGreaterThan(0);

    rerender(
      <HistoryScreen
        entries={[entry]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={onDeleteEntry}
        onImportEntries={vi.fn()}
      />
    );
    expect(speak).toHaveBeenCalledTimes(1);
  });

  it('shows and speaks the manual-delete result after entry-mic confirmation', async () => {
    const { calls, speak } = spyOnSpeech();
    const entry = {
      id: 'entry-mic-delete',
      type: 'work',
      amount: 500,
      date: '2026-11-28',
      site: 'शर्मा जी',
      note: '',
      createdAt: '2026-11-28T10:00:00.000Z',
    };
    const onDeleteEntry = vi.fn();
    let recognitionHandlers;
    vi.spyOn(speechInput, 'start').mockImplementation((options) => {
      recognitionHandlers = options;
      return true;
    });
    const { rerender } = render(
      <HistoryScreen
        entries={[entry]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={onDeleteEntry}
        onImportEntries={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'हटाएँ' }));
    await waitFor(() => expect(speak).toHaveBeenCalledWith(
      expect.stringMatching(/500.*28 नवंबर|28 नवंबर.*500/),
      { lang: 'hi-IN' }
    ));
    speak.mockClear();
    calls.length = 0;
    fireEvent.click(screen.getByRole('button', { name: 'बोलकर जवाब दें' }));
    await waitFor(() => expect(recognitionHandlers).toBeDefined());

    await act(async () => recognitionHandlers.onFinal('हाँ'));

    const visibleMessage = await screen.findByTestId('manual-delete-outcome');
    expect(visibleMessage).toHaveTextContent('एंट्री मिट गई। इसे ऐप से वापस नहीं ला सकते।');
    await waitFor(() => expect(speak).toHaveBeenCalledTimes(1));
    expect(speak).toHaveBeenCalledWith(visibleMessage.textContent, { lang: 'hi-IN' });
    expect(onDeleteEntry).toHaveBeenCalledWith('entry-mic-delete');
    expect(calls.lastIndexOf('abort')).toBeLessThan(calls.indexOf('speak'));

    rerender(
      <HistoryScreen
        entries={[entry]}
        onUpdateEntry={vi.fn()}
        onDeleteEntry={onDeleteEntry}
        onImportEntries={vi.fn()}
      />
    );
    expect(speak).toHaveBeenCalledTimes(1);
  });
});
