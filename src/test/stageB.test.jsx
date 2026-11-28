import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FinancialSummary } from '../components/FinancialSummary';
import { ConfirmationCard } from '../components/ConfirmationCard';
import { MicButton } from '../components/MicButton';
import App from '../App';
import * as speechOutput from '../lib/speechOutput';
import { saveEntries, clearMemoryStore } from '../lib/storage';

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
    expect(speakSpy).toHaveBeenCalledWith('आपके 350 रुपये बाकी हैं।', {
      lang: 'hi-IN',
    });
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
    expect(fallback).toHaveTextContent('हिसाब बराबर है। कुछ बाकी नहीं।');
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
    expect(speakSpy).toHaveBeenCalledWith('मजदूरी ₹60000', { lang: 'hi-IN' });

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
});
