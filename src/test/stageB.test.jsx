import React from 'react';
import { screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from './testUtils';
import { FinancialSummary } from '../components/FinancialSummary';
import { ConfirmationCard } from '../components/ConfirmationCard';
import { MicButton } from '../components/MicButton';
import App from '../App';
import * as speechOutput from '../lib/speechOutput';
import { saveEntries, clearMemoryStore } from '../lib/storage';
import { buildFullStatementSummary } from '../lib/fullStatement';

describe('Stage B — Picture-First UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearMemoryStore();
    vi.restoreAllMocks();
  });

  it('mirrors listening, speaking, and confirmation states with clear icons and amount', () => {
    const { rerender } = render(<MicButton flowState="listening" />);
    const mirror = screen.getByTestId('voice-status-mirror');
    expect(mirror).toHaveClass('is-listening');
    expect(screen.getByTestId('voice-status-mic')).toBeInTheDocument();

    rerender(<MicButton flowState="confirming" draft={{ amount: 60000 }} />);
    expect(screen.getByTestId('voice-status-mirror')).toHaveClass('is-confirming');
    expect(screen.getByTestId('voice-status-check')).toBeInTheDocument();
    expect(screen.getByText('₹60,000')).toBeInTheDocument();

    rerender(<MicButton flowState="listening" isSpeaking />);
    expect(screen.getByTestId('voice-status-speaker')).toBeInTheDocument();
  });

  it('shows the final recognized text in the normal mic UI', () => {
    render(<MicButton recognizedText="आज 350 रुपये काम किया" />);

    expect(screen.getByTestId('heard-transcript'))
      .toHaveTextContent('ऐप ने यह सुना: आज 350 रुपये काम किया');
  });

  it('summary tiles render amounts from real entries and speaker buttons call speak()', () => {
    const speakSpy = vi
      .spyOn(speechOutput, 'speak')
      .mockResolvedValue({ spoken: true });

    render(
      <FinancialSummary
        summary={{ totalEarned: 550, amountReceived: 200, pendingAmount: 350 }}
        pendingInfo={{ amount: 350, state: 'owed_to_worker', rawAmount: 350 }}
      />
    );

    expect(screen.getByTestId('tile-earned')).toHaveTextContent('₹550');
    expect(screen.getByTestId('tile-received')).toHaveTextContent('₹200');
    expect(screen.getByTestId('tile-pending')).toHaveTextContent('₹350');

    fireEvent.click(screen.getByRole('button', { name: 'कमाई सुनें' }));
    expect(speakSpy).toHaveBeenCalledWith('आपकी कुल कमाई 550 रुपये है।', {
      lang: 'hi-IN',
    });

    fireEvent.click(screen.getByRole('button', { name: 'मिले सुनें' }));
    expect(speakSpy).toHaveBeenCalledWith('आपको अब तक 200 रुपये मिले हैं।', {
      lang: 'hi-IN',
    });

    fireEvent.click(screen.getByRole('button', { name: 'बाकी सुनें' }));
    expect(speakSpy).toHaveBeenCalledWith(
      'आपके ₹350 बाकी हैं। ठेकेदार को आपको ये पैसे देने हैं।',
      {
        lang: 'hi-IN',
      }
    );
  });

  it.each([
    [
      'owed_to_worker',
      300,
      'आपके ₹300 बाकी हैं। ठेकेदार को आपको ये पैसे देने हैं।',
    ],
    ['settled', 0, 'हिसाब पूरा है। कोई पैसा बाकी नहीं।'],
    [
      'advance_outstanding',
      100,
      'आपने ₹100 एडवांस ज़्यादा लिया है। ये आपकी आगे की कमाई से कटेगा।',
    ],
  ])('renders and speaks the %s balance wording', (state, amount, sentence) => {
    const speakSpy = vi
      .spyOn(speechOutput, 'speak')
      .mockResolvedValue({ spoken: true });

    render(
      <FinancialSummary
        summary={{
          totalEarned: 500,
          amountReceived: 200,
          pendingAmount: state === 'advance_outstanding' ? -amount : amount,
        }}
        pendingInfo={{
          amount,
          state,
          rawAmount: state === 'advance_outstanding' ? -amount : amount,
        }}
      />
    );

    expect(screen.getByTestId('tile-pending-status')).toHaveTextContent(sentence);
    fireEvent.click(screen.getByRole('button', { name: 'बाकी सुनें' }));
    expect(speakSpy).toHaveBeenCalledWith(sentence, { lang: 'hi-IN' });
  });

  it('summary tile speaker shows text on screen when no Hindi voice', async () => {
    vi.spyOn(speechOutput, 'speak').mockResolvedValue({
      spoken: false,
      reason: 'no_voice',
    });

    render(
      <FinancialSummary
        summary={{ totalEarned: 0, amountReceived: 0, pendingAmount: 0 }}
        pendingInfo={{ amount: 0, state: 'settled', rawAmount: 0 }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'बाकी सुनें' }));
    const fallback = await screen.findByTestId('tile-spoken-fallback');
    expect(fallback).toHaveTextContent('हिसाब पूरा है। कोई पैसा बाकी नहीं।');
  });

  it('ConfirmationCard repeats the supplied readback and shows the labelled entry summary', () => {
    const speakSpy = vi
      .spyOn(speechOutput, 'speak')
      .mockResolvedValue({ spoken: true });
    const readbackText = 'आज ₹600 का काम दर्ज कर दूँ?';

    render(
      <ConfirmationCard
        draft={{ type: 'work', amount: 600, date: '2026-11-28', site: '' }}
        today="2026-11-30"
        readbackText={readbackText}
        onConfirm={vi.fn()}
        onEdit={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    expect(screen.getByText('प्रकार')).toBeInTheDocument();
    expect(screen.getByText('काम')).toBeInTheDocument();
    expect(screen.getByText('रकम')).toBeInTheDocument();
    expect(screen.getByTestId('confirmation-amount')).toHaveTextContent('₹600');
    expect(screen.getByText('तारीख़')).toBeInTheDocument();
    expect(screen.getByText('28 नवंबर')).toBeInTheDocument();
    expect(screen.getByText('साइट / ठेकेदार')).toBeInTheDocument();
    expect(screen.getByText('साइट नहीं बताई')).toBeInTheDocument();
    expect(screen.getByText('दर्ज कर दूँ?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'दर्ज करें' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'रद्द करें' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'दोबारा सुनें' }));
    expect(speakSpy).toHaveBeenCalledWith(readbackText, { lang: 'hi-IN' });
  });

  it('ConfirmationCard has ✓ and ✗ buttons with accessible names and speaker repeat button', () => {
    const speakSpy = vi
      .spyOn(speechOutput, 'speak')
      .mockResolvedValue({ spoken: true });
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onEdit = vi.fn();

    render(
      <ConfirmationCard
        draft={{ type: 'work', amount: 60000, date: '2026-11-28', site: 'शर्मा जी' }}
        readbackText="मजदूरी का पूरा सारांश"
        warnings={['large_amount']}
        onConfirm={onConfirm}
        onEdit={onEdit}
        onCancel={onCancel}
      />
    );

    const saveBtn = screen.getByRole('button', { name: 'दर्ज करें' });
    const cancelBtn = screen.getByRole('button', { name: 'रद्द करें' });
    const repeatBtn = screen.getByRole('button', { name: 'दोबारा सुनें' });

    expect(saveBtn).toBeInTheDocument();
    expect(cancelBtn).toBeInTheDocument();
    expect(screen.getByText(/बोलकर पुष्टि/i)).toBeInTheDocument();

    fireEvent.click(repeatBtn);
    expect(speakSpy).toHaveBeenCalledWith('मजदूरी का पूरा सारांश', { lang: 'hi-IN' });

    fireEvent.click(saveBtn);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(cancelBtn);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('first-run guide shows only when no entries and no seenGuide flag', () => {
    const { unmount } = render(<App />);
    expect(screen.getByTestId('first-run-guide')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'समझ गया' }));
    expect(screen.queryByTestId('first-run-guide')).not.toBeInTheDocument();
    expect(window.localStorage.getItem('bolti-diary:seenGuide')).toBe('1');
    unmount();

    // Reload with flag set -> guide stays hidden
    const { unmount: unmount2 } = render(<App />);
    expect(screen.queryByTestId('first-run-guide')).not.toBeInTheDocument();
    unmount2();

    // Clear flag, add an entry -> guide stays hidden because entries exist
    window.localStorage.removeItem('bolti-diary:seenGuide');
    saveEntries([
      {
        id: 'e1',
        type: 'work',
        amount: 350,
        date: '2026-11-28',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-28T10:00:00.000Z',
      },
    ]);
    render(<App />);
    expect(screen.queryByTestId('first-run-guide')).not.toBeInTheDocument();
  });

  it('shows a typed full-hisaab response in the Home answer card', async () => {
    const entries = [
      {
        id: 'm9-work',
        type: 'work',
        amount: 800,
        date: '2026-11-26',
        site: 'Sharma ji',
        note: '',
        createdAt: '2026-11-26T10:00:00.000Z',
      },
      {
        id: 'm9-payment',
        type: 'payment',
        amount: 300,
        date: '2026-11-27',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-27T10:00:00.000Z',
      },
    ];
    saveEntries(entries);
    window.localStorage.setItem('bolti-diary:seenGuide', '1');
    window.localStorage.setItem('bolti-diary:privacyNoticeSeen', '1');
    vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });

    render(<App />);
    fireEvent.change(screen.getByPlaceholderText('यहाँ टाइप करें…'), {
      target: { value: 'full statement' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'भेजें' }));

    const answerCard = await screen.findByTestId('answer-card');
    expect(answerCard).toHaveTextContent(
      buildFullStatementSummary(entries).spokenText
    );
  });
});
