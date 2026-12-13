import { StrictMode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as speechOutput from '../lib/speechOutput';
import * as speechInput from '../lib/speechInput';
import { parseUtterance } from '../lib/parser';
import { parseHistoryFilterCommand, parseShowCommand } from '../lib/historyVoice';

const welcomeLines = [
  'नमस्ते, मैं बोलती डायरी हूँ। बोलिए। मदद के लिए ? बटन दबाइए।',
];

const homeTourLines = [
  'होम पर कमाई और बाकी देखें।',
  'कमाई के लिए ऐसा कुछ कहिए: शर्मा जी के यहाँ छह दिन काम किया रोज़ पाँच सौ।',
  'पैसे मिले हों तो ऐसा कुछ कहिए: शर्मा जी से पाँच सौ मिले।',
  'उधार या एडवांस हो तो ऐसा कुछ कहिए: शर्मा जी से दो सौ एडवांस मिले।',
  'बाकी जानना हो तो पूछिए: शर्मा जी से कितना बाकी है?',
];

const historyTourLines = [
  'इतिहास में एंट्री सुनने के लिए कहिए: आखिरी एंट्री बताओ।',
  'ठेकेदार की एंट्री देखने के लिए कहिए: शर्मा जी की एंट्री दिखाओ।',
];

const statementTourLines = [
  'हिसाब सुनने के लिए कहिए: हिसाब दिखाओ।',
];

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
    expect(parseUtterance('शर्मा जी के यहाँ छह दिन काम किया रोज़ पाँच सौ', {
      today: '2026-11-28',
    })).toMatchObject({ intent: 'work', days: 6, rate: 500, amount: 3000 });
    expect(parseUtterance('शर्मा जी से पाँच सौ मिले', {
      today: '2026-11-28',
    })).toMatchObject({ intent: 'payment', amount: 500 });
    expect(parseUtterance('शर्मा जी से दो सौ एडवांस मिले', {
      today: '2026-11-28',
    })).toMatchObject({ intent: 'advance', amount: 200 });
    expect(parseUtterance('शर्मा जी से कितना बाकी है?', {
      today: '2026-11-28',
    })).toMatchObject({ intent: 'query_pending' });
    expect(parseHistoryFilterCommand('शर्मा जी की एंट्री दिखाओ', '2026-11-28'))
      .toMatchObject({ filters: { site: 'शर्मा जी' } });
    expect(parseShowCommand('हिसाब दिखाओ', '2026-11-28'))
      .toMatchObject({ screen: 'statement', kind: 'full-statement' });
  });

  it('keeps every spoken line short and free of quotes or commas', () => {
    for (const line of [...welcomeLines, ...homeTourLines, ...historyTourLines, ...statementTourLines]) {
      expect(line.length).toBeLessThan(80);
      expect(line).not.toMatch(/["']/);
      if (!welcomeLines.includes(line)) expect(line).not.toContain(',');
    }
  });

  it('speaks each tab tour only after its Help speaker is pressed', async () => {
    const speechInput = await import('../lib/speechInput');
    const start = vi.spyOn(speechInput, 'start').mockReturnValue(true);
    render(<StrictMode><App /></StrictMode>);

    expect(speechOutput.speak).not.toHaveBeenCalled();
    const spokenLines = [];
    const replayActiveTour = async (lines) => {
      fireEvent.click(screen.getByRole('button', { name: 'उदाहरण सुनो' }));
      spokenLines.push(...lines);
      await waitFor(() => {
        expect(speechOutput.speak.mock.calls.map(([text]) => text)).toEqual(spokenLines);
      });
    };

    await replayActiveTour(homeTourLines);
    fireEvent.click(screen.getByRole('button', { name: 'काम का इतिहास' }));
    expect(speechOutput.speak.mock.calls.map(([text]) => text)).toEqual(spokenLines);
    await replayActiveTour(historyTourLines);
    fireEvent.click(screen.getByRole('button', { name: 'खाता पर्ची और हिसाब' }));
    expect(speechOutput.speak.mock.calls.map(([text]) => text)).toEqual(spokenLines);
    await replayActiveTour(statementTourLines);
    expect(start).not.toHaveBeenCalled();
  });

  it('speaks only the short App welcome before starting recognition', async () => {
    const start = vi.spyOn(speechInput, 'start').mockReturnValue(true);
    const welcomeResolvers = [];
    let welcomeStarted = false;
    speechOutput.speak.mockImplementation((text) => {
      if (text === welcomeLines[0] || welcomeStarted) {
        welcomeStarted = true;
        return new Promise((resolve) => welcomeResolvers.push(resolve));
      }
      return Promise.resolve({ spoken: true });
    });
    render(<App />);

    expect(speechOutput.speak).not.toHaveBeenCalled();
    const welcomeStart = 0;
    fireEvent.click(screen.getByTestId('global-mic-button'));
    fireEvent.click(screen.getByTestId('mic-consent-accept'));

    for (let index = 0; index < welcomeLines.length; index += 1) {
      await waitFor(() => {
        expect(speechOutput.speak.mock.calls.slice(welcomeStart).map(([text]) => text))
          .toEqual(welcomeLines.slice(0, index + 1));
      });
      expect(start).not.toHaveBeenCalled();
      welcomeResolvers.shift()({ spoken: true });
    }

    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    expect(speechOutput.speak.mock.calls.slice(welcomeStart).map(([text]) => text))
      .toEqual(welcomeLines);
  });

  it('shows labelled text cards and replays the active tab lines', async () => {
    render(<App />);

    expect(await screen.findByText('ऐसे बोलकर देखो')).toBeInTheDocument();
    const workLabel = screen.getByText('कमाई के लिए ऐसा कुछ कहिए:');
    expect(workLabel.tagName).toBe('STRONG');
    expect(workLabel.parentElement).toHaveTextContent('शर्मा जी के यहाँ छह दिन काम किया रोज़ पाँच सौ।');
    expect(speechOutput.speak).not.toHaveBeenCalled();
    const replay = screen.getByRole('button', { name: 'उदाहरण सुनो' });
    fireEvent.click(replay);

    await waitFor(() => {
      expect(speechOutput.speak.mock.calls.map(([text]) => text)).toEqual(homeTourLines);
    });
  });

  it('shows the voice-unavailable notice when Help speech finds no Hindi voice', async () => {
    speechOutput.hasVoice.mockReturnValue(false);
    vi.spyOn(speechOutput, 'isSupported').mockReturnValue(true);
    speechOutput.speak.mockResolvedValue({ spoken: false, reason: 'no_voice' });
    render(<App />);

    expect(await screen.findByText('ऐसे बोलकर देखो')).toBeInTheDocument();
    expect(speechOutput.speak).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'उदाहरण सुनो' }));

    expect(await screen.findByTestId('hindi-voice-notice')).toHaveTextContent(
      'आवाज़ वाला जवाब नहीं मिलेगा — हिंदी आवाज़ इस डिवाइस में नहीं है। लेकिन सब कुछ दिखेगा।'
    );
    expect(speechOutput.speak).toHaveBeenCalledWith(homeTourLines[0], { lang: 'hi-IN' });
  });

  it('cancels a tab tour on a non-button tap', async () => {
    let finishSpeech;
    speechOutput.speak.mockImplementation(() => new Promise((resolve) => {
      finishSpeech = resolve;
    }));
    render(<App />);
    expect(speechOutput.speak).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'उदाहरण सुनो' }));
    await waitFor(() => expect(speechOutput.speak).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByTestId('local-only-notice'));
    expect(speechOutput.cancel).toHaveBeenCalled();
    finishSpeech?.({ spoken: true });
    await waitFor(() => expect(speechOutput.speak).toHaveBeenCalledTimes(1));
  });

  it('cancels a running tour before the Help privacy speaker speaks', async () => {
    let finishTour;
    speechOutput.speak
      .mockImplementationOnce(() => new Promise((resolve) => {
        finishTour = resolve;
      }))
      .mockResolvedValue({ spoken: true });
    render(<App />);

    expect(speechOutput.speak).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'उदाहरण सुनो' }));
    await waitFor(() => expect(speechOutput.speak).toHaveBeenCalledTimes(1));

    const noticeText = screen.getByTestId('privacy-help-notice').querySelector('p').textContent;
    fireEvent.click(screen.getByRole('button', { name: 'गोपनीयता सूचना सुनें' }));

    expect(speechOutput.cancel).toHaveBeenCalled();
    await waitFor(() => expect(speechOutput.speak).toHaveBeenCalledTimes(2));
    expect(speechOutput.speak).toHaveBeenLastCalledWith(noticeText, { lang: 'hi-IN' });

    finishTour?.({ spoken: true });
    await waitFor(() => expect(speechOutput.speak).toHaveBeenCalledTimes(2));
  });

  it('does not auto-play a tour with a storage warning, but permits explicit replay', async () => {
    window.localStorage.setItem('bolti-diary:v1', 'not-json');
    render(<App />);

    await waitFor(() => {
      expect(speechOutput.speak).toHaveBeenCalledWith(
        expect.stringContaining('डेटा नहीं खुला'),
        { lang: 'hi-IN' }
      );
    });
    const tourExample = 'शर्मा जी के यहाँ छह दिन काम किया';
    expect(speechOutput.speak.mock.calls.some(([text]) => text.includes(tourExample))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'उदाहरण सुनो' }));
    await waitFor(() => {
      expect(speechOutput.speak.mock.calls.some(([text]) => text.includes(tourExample))).toBe(true);
    });
  });
});
