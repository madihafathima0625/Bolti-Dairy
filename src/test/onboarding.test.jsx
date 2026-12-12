import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as speechOutput from '../lib/speechOutput';
import * as speechInput from '../lib/speechInput';
import { parseUtterance } from '../lib/parser';
import { parseHistoryFilterCommand, parseShowCommand } from '../lib/historyVoice';

describe('spoken onboarding', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    vi.spyOn(speechOutput, 'hasVoice').mockReturnValue(true);
    vi.spyOn(speechOutput, 'speak').mockResolvedValue({ spoken: true });
    vi.spyOn(speechOutput, 'cancel').mockImplementation(() => {});
    vi.spyOn(speechInput, 'isSupported').mockReturnValue(true);
  });

  it('uses Home example phrases recognized by the parser', () => {
    expect(parseUtterance('शर्मा जी के यहाँ छह दिन काम किया, रोज़ 500', {
      today: '2026-11-28',
    })).toMatchObject({ intent: 'work', days: 6, rate: 500, amount: 3000 });
    expect(parseUtterance('शर्मा जी ने 500 दिए', {
      today: '2026-11-28',
    })).toMatchObject({ intent: 'payment', amount: 500 });
    expect(parseUtterance('शर्मा जी से कितना बाकी?', {
      today: '2026-11-28',
    })).toMatchObject({ intent: 'query_pending' });
    expect(parseHistoryFilterCommand('शर्मा जी की एंट्री दिखाओ', '2026-11-28'))
      .toMatchObject({ filters: { site: 'शर्मा जी' } });
    expect(parseShowCommand('हिसाब दिखाओ', '2026-11-28'))
      .toMatchObject({ screen: 'statement', kind: 'full-statement' });
  });

  it('speaks each tab tour once per session and does not start recognition', async () => {
    const speechInput = await import('../lib/speechInput');
    const start = vi.spyOn(speechInput, 'start').mockReturnValue(true);
    render(<App />);

    await waitFor(() => {
      expect(speechOutput.speak).toHaveBeenCalledWith(
        expect.stringContaining('शर्मा जी के यहाँ छह दिन काम किया'),
        { lang: 'hi-IN' }
      );
    });
    fireEvent.click(screen.getByRole('button', { name: 'काम का इतिहास' }));
    await waitFor(() => {
      expect(speechOutput.speak).toHaveBeenCalledWith(
        expect.stringContaining('आखिरी एंट्री हटाओ'),
        { lang: 'hi-IN' }
      );
    });
    fireEvent.click(screen.getByRole('button', { name: 'खाता पर्ची और हिसाब' }));
    await waitFor(() => {
      expect(speechOutput.speak).toHaveBeenCalledWith(
        expect.stringContaining('हिसाब दिखाओ'),
        { lang: 'hi-IN' }
      );
    });
    fireEvent.click(screen.getByRole('button', { name: 'होम स्क्रीन' }));
    expect(speechOutput.speak.mock.calls.filter(([text]) =>
      text.includes('शर्मा जी के यहाँ छह दिन काम किया')
    )).toHaveLength(1);
    expect(start).not.toHaveBeenCalled();
  });

  it('shows text examples and replays the active tab guidance on request', async () => {
    render(<App />);

    expect(await screen.findByText('ऐसे बोलकर देखो')).toBeInTheDocument();
    const replay = screen.getByRole('button', { name: 'उदाहरण सुनो' });
    fireEvent.click(replay);

    await waitFor(() => {
      expect(speechOutput.speak).toHaveBeenCalledTimes(2);
    });
    expect(speechOutput.speak.mock.calls[0][0]).toBe(speechOutput.speak.mock.calls[1][0]);
  });

  it('keeps examples visible without speaking when no Hindi voice is available', async () => {
    speechOutput.hasVoice.mockReturnValue(false);
    render(<App />);

    expect(await screen.findByText('ऐसे बोलकर देखो')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'उदाहरण सुनो' })).not.toBeInTheDocument();
    expect(speechOutput.speak).not.toHaveBeenCalled();
  });

  it('cancels a tab tour on a non-button tap', async () => {
    let finishSpeech;
    speechOutput.speak.mockImplementation(() => new Promise((resolve) => {
      finishSpeech = resolve;
    }));
    render(<App />);
    await waitFor(() => expect(speechOutput.speak).toHaveBeenCalled());

    fireEvent.click(screen.getByTestId('local-only-notice'));
    expect(speechOutput.cancel).toHaveBeenCalled();
    finishSpeech?.({ spoken: true });
  });

  it('skips the tab tour while a storage warning is active', async () => {
    window.localStorage.setItem('bolti-diary:v1', 'not-json');
    render(<App />);

    await waitFor(() => {
      expect(speechOutput.speak).toHaveBeenCalledWith(
        expect.stringContaining('डेटा नहीं खुला'),
        { lang: 'hi-IN' }
      );
    });
    expect(speechOutput.speak.mock.calls.some(([text]) =>
      text.includes('शर्मा जी के यहाँ छह दिन काम किया')
    )).toBe(false);
  });
});
