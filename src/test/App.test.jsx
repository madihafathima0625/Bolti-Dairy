import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from '../App';
import { ConfirmationCard } from '../components/ConfirmationCard';

describe('Bolti Diary - Mobile Dashboard & Voice UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders the header with app name, tagline and Hindi indicator', () => {
    render(<App />);
    expect(screen.getByText('बोलती डायरी')).toBeInTheDocument();
    expect(screen.getByText(/आपका काम • आपकी कमाई • आपकी आवाज़/i)).toBeInTheDocument();
    expect(screen.getByText('हिंदी')).toBeInTheDocument();
  });

  it('renders the prominent microphone button and collapsible examples', () => {
    render(<App />);
    expect(screen.getByText('बोलकर दर्ज करें')).toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'उदाहरण' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('renders the three financial summary tiles and empty state initially', () => {
    render(<App />);
    expect(screen.getByText('कमाई')).toBeInTheDocument();
    expect(screen.getByText('मिले')).toBeInTheDocument();
    expect(screen.getByText('बाकी')).toBeInTheDocument();
    expect(screen.getByText(/अभी कोई प्रविष्टि नहीं है/i)).toBeInTheDocument();
  });

  it('renders bottom navigation and switches tabs cleanly', () => {
    render(<App />);
    const historyTab = screen.getByLabelText('काम का इतिहास');
    fireEvent.click(historyTab);
    expect(screen.getByText(/काम और भुगतान का इतिहास/i)).toBeInTheDocument();

    const statementTab = screen.getByLabelText('खाता पर्ची और हिसाब');
    fireEvent.click(statementTab);
    expect(screen.getByText(/मज़दूरी विवरण/i)).toBeInTheDocument();

    const homeTab = screen.getByLabelText('होम स्क्रीन');
    fireEvent.click(homeTab);
    expect(screen.getByText('बोलकर दर्ज करें')).toBeInTheDocument();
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
        onConfirm={onConfirm}
        onEdit={onEdit}
        onCancel={onCancel}
      />
    );

    expect(screen.getByTestId('confirmation-amount')).toHaveTextContent('₹350');
    expect(screen.getByText('2026-11-28')).toBeInTheDocument();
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
});
