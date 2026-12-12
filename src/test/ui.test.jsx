import { screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { join, resolve } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import App from '../App';
import { render } from './testUtils';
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

  it('renders no English UI text on Home apart from the app name', () => {
    render(<App />);
    const text = (document.body.textContent || '').replace('बोलती डायरी', '');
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
});
