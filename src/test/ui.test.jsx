import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { join, resolve } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import App from '../App';
import { MicButton } from '../components/MicButton';
import * as speechOutput from '../lib/speechOutput';
import { clearMemoryStore, saveEntries } from '../lib/storage';
import { AppErrorBoundary } from '../main';

const componentsRoot = resolve(process.cwd(), 'src', 'components');

function getComponentFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return getComponentFiles(path);
    return entry.isFile() && entry.name.endsWith('.jsx') ? [path] : [];
  });
}

describe('UI accessibility and quick asks', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearMemoryStore();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the existing pending query path and speaks the answer from saved entries', async () => {
    saveEntries([
      {
        id: 'work-1',
        type: 'work',
        amount: 500,
        date: '2026-11-28',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-28T10:00:00.000Z',
      },
      {
        id: 'payment-1',
        type: 'payment',
        amount: 200,
        date: '2026-11-28',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-28T11:00:00.000Z',
      },
    ]);
    const speakSpy = vi
      .spyOn(speechOutput, 'speak')
      .mockResolvedValue({ spoken: true });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'कितने पैसे बाकी हैं?' }));

    const answer =
      'आपके ₹300 बाकी हैं। ठेकेदार को आपको ये पैसे देने हैं।';
    await waitFor(() => {
      expect(screen.getByTestId('answer-card')).toHaveTextContent(answer);
    });
    expect(speakSpy).toHaveBeenCalledWith(answer, { lang: 'hi-IN' });
  });

  it('renders no English UI text on Home apart from the app name and language toggle', () => {
    render(<App />);
    const text = (document.body.textContent || '')
      .replace('बोलती डायरी', '')
      .replace('English', '');
    expect(text).not.toMatch(/[A-Za-z]/);
  });

  it('shows the Hindi error boundary fallback for a throwing child', () => {
    const ThrowingChild = () => {
      throw new Error('test failure');
    };
    render(
      <AppErrorBoundary>
        <ThrowingChild />
      </AppErrorBoundary>
    );
    expect(
      screen.getByText('कुछ गड़बड़ हो गई। आपका हिसाब सुरक्षित है। ऐप फिर से खोलें।')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ऐप फिर से खोलें' })).toBeInTheDocument();
  });

  it('keeps hex color literals out of component files', () => {
    const offenders = getComponentFiles(componentsRoot).filter((path) =>
      /#[\da-f]{3,8}\b/i.test(readFileSync(path, 'utf8'))
    );
    expect(offenders).toEqual([]);
  });

  it('renders segmented language toggle labels with lang attributes', () => {
    render(<App />);
    const hiBtn = screen.getByTestId('lang-option-hi');
    const enBtn = screen.getByTestId('lang-option-en');
    expect(hiBtn).toHaveTextContent('हिंदी');
    expect(enBtn).toHaveTextContent('English');
    expect(hiBtn.querySelector('[lang="hi"]')).toHaveTextContent('हिंदी');
    expect(enBtn.querySelector('[lang="en"]')).toHaveTextContent('English');
  });

  it('shows empty-ledger pending message with 0 entries and settled message when balanced', () => {
    const { unmount } = render(<App />);
    expect(screen.getByTestId('tile-pending-status')).toHaveTextContent('अभी कोई हिसाब नहीं');
    expect(screen.getByTestId('empty-state-example')).toHaveTextContent('आज 500 रुपये की दिहाड़ी की');
    fireEvent.click(screen.getByTestId('lang-option-en'));
    expect(screen.getByTestId('tile-pending-status')).toHaveTextContent('No records yet');
    unmount();

    saveEntries([
      {
        id: 'w1',
        type: 'work',
        amount: 500,
        date: '2026-11-28',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-28T10:00:00.000Z',
      },
      {
        id: 'p1',
        type: 'payment',
        amount: 500,
        date: '2026-11-28',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-28T11:00:00.000Z',
      },
    ]);
    render(<App />);
    fireEvent.click(screen.getByTestId('lang-option-hi'));
    expect(screen.getByTestId('tile-pending-status')).toHaveTextContent(
      'हिसाब पूरा है। कोई पैसा बाकी नहीं।'
    );
  });

  it('shows a short label under the floating mic and pulses only while listening', () => {
    const { rerender } = render(<MicButton variant="floating" flowState="idle" />);
    expect(screen.getByTestId('floating-mic-label')).toHaveTextContent('बोलने के लिए दबाएँ');
    expect(screen.getByTestId('global-mic-button')).not.toHaveClass('is-listening');

    rerender(<MicButton variant="floating" flowState="listening" />);
    expect(screen.getByTestId('global-mic-button')).toHaveClass('is-listening');

    rerender(<MicButton variant="floating" flowState="listening" isSpeaking />);
    expect(screen.getByTestId('global-mic-button')).not.toHaveClass('is-listening');
  });

  it('places the compact localized Help toggle in the header next to the language toggle', () => {
    render(<App />);
    const header = document.querySelector('.app-header');
    const helpBtn = screen.getByTestId('header-help-btn');
    expect(header).toContainElement(helpBtn);
    expect(helpBtn).toHaveAttribute('aria-label', 'मदद');
    expect(helpBtn).toHaveTextContent('मदद');
    expect(document.querySelector('.help-toggle-btn')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('lang-option-en'));
    expect(helpBtn).toHaveAttribute('aria-label', 'Help');
    expect(helpBtn).toHaveTextContent('Help');
  });
});
