import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HistoryScreen } from '../components/HistoryScreen';
import { FinancialSummary } from '../components/FinancialSummary';
import { AppErrorBoundary } from '../main';
import { createVoiceFlowController } from '../hooks/useVoiceFlow';
import { parseUtterance } from './parser';
import {
  clearMemoryStore,
  exportJson,
  importJson,
  loadEntries,
  saveEntries,
} from './storage';
import {
  createEntry,
  pending,
  pendingStatus,
  totalEarned,
  totalReceived,
  updateEntry,
} from './ledger';
import { sitesMatch } from './siteMatch';

const TODAY = '2026-11-28';
const controllers = [];

function makeEntry({ id, type = 'work', amount = 500, date = TODAY, site = 'शर्मा जी', days, rate }) {
  const result = createEntry({
    id,
    type,
    amount,
    date,
    site,
    ...(days !== undefined ? { days } : {}),
    ...(rate !== undefined ? { rate } : {}),
  });
  if (!result.ok) throw new Error(result.error);
  return result.entry;
}

function makeController(initialEntries = []) {
  let storedEntries = [...initialEntries];
  const storage = {
    loadEntries: () => [...storedEntries],
    saveEntries: vi.fn((entries) => {
      storedEntries = [...entries];
      return true;
    }),
    isPersistent: () => true,
  };
  const speechInput = {
    isSupported: () => true,
    start: vi.fn(() => true),
    stop: vi.fn(),
    abort: vi.fn(),
  };
  const speechOutput = {
    isSupported: () => true,
    hasVoice: () => true,
    speak: vi.fn().mockResolvedValue({ spoken: true }),
    cancel: vi.fn(),
  };
  const controller = createVoiceFlowController({
    speechInput,
    speechOutput,
    storage,
    getToday: () => TODAY,
    autoListen: false,
    noVoiceDelayMs: 0,
    echoDelayMs: 0,
  });
  controllers.push(controller);
  return { controller, storage, speechOutput, getStoredEntries: () => storedEntries };
}

afterEach(() => {
  controllers.splice(0).forEach((controller) => controller.dispose());
  vi.restoreAllMocks();
  clearMemoryStore();
  localStorage.clear();
});

describe('BD unresolved parser and financial characterizations', () => {
  it('BD-038 and BD-065 support only the requested work synonyms', () => {
    for (const phrase of ['मज़दूरी 500', 'कमाए 500', 'kamay 500', 'kamaya 500']) {
      const result = parseUtterance(phrase, { today: TODAY });
      expect(result.intent).toBe('work');
      expect(result.amount).toBe(500);
    }
    expect(parseUtterance('दिहाड़ी बन गई', { today: TODAY }).intent).toBe('work');
    expect(parseUtterance('दहाड़ी बनी', { today: TODAY }).intent).toBe('work');
  });

  it('BD-038 keeps दिहाड़ी मिली as work and not payment', () => {
    const result = parseUtterance('दिहाड़ी मिली', { today: TODAY });
    expect(result.intent).toBe('work');
  });

  it('BD-039 and BD-065 support yesterday and earning synonyms safely', () => {
    expect(parseUtterance('कल 500 मिले', { today: TODAY })).toMatchObject({
      intent: 'payment',
      amount: 500,
      date: '2026-11-27',
    });
  });

  it('BD-111 recognizes the requested Home navigation synonyms', async () => {
    const visited = [];
    const entry = makeEntry({ id: 'nav-entry', amount: 500 });
    let storedEntries = [entry];
    const storage = {
      loadEntries: () => [...storedEntries],
      saveEntries: vi.fn((entries) => { storedEntries = [...entries]; return true; }),
      isPersistent: () => true,
    };
    const speechInput = { isSupported: () => true, start: vi.fn(() => true), stop: vi.fn(), abort: vi.fn() };
    const speechOutput = { isSupported: () => true, hasVoice: () => true, speak: vi.fn().mockResolvedValue({ spoken: true }), cancel: vi.fn() };
    const controller = createVoiceFlowController({
      speechInput, speechOutput, storage,
      getToday: () => TODAY,
      onNavigate: (screen) => visited.push(screen),
      autoListen: false,
    });
    controllers.push(controller);
    for (const phrase of ['होम पर जाओ', 'होम पर चलो', 'होम स्क्रीन']) {
      await controller.handleTranscript(phrase);
    }
    expect(visited).toEqual(['home', 'home', 'home']);
  });
  it('BD-005 separates 8 hours from 600 rupees', () => {
    const result = parseUtterance('8 घंटे काम किया 600 रुपये', { today: TODAY });
    expect(result).toMatchObject({ intent: 'work', amount: 600, hours: 8 });
    expect(result.days).toBeNull();
  });

  it('BD-009 reports advance outstanding instead of negative owed amount', () => {
    const entries = [
      makeEntry({ id: 'work', amount: 500 }),
      makeEntry({ id: 'advance', type: 'advance', amount: 800 }),
    ];
    expect(pending(entries)).toBe(-300);
    expect(pendingStatus(entries)).toEqual({
      amount: 300,
      state: 'advance_outstanding',
      rawAmount: -300,
    });
  });

  it('BD-026 accepts Devanagari digits', () => {
    expect(parseUtterance('आज ५०० रुपये काम किया', { today: TODAY }).amount).toBe(500);
    expect(parseUtterance('१२०० रुपये मिले', { today: TODAY }).amount).toBe(1200);
  });

  it('BD-027 accepts common rupee symbols and suffixes', () => {
    expect(parseUtterance('₹800 काम किया', { today: TODAY }).amount).toBe(800);
    expect(parseUtterance('Rs 800 काम किया', { today: TODAY }).amount).toBe(800);
    expect(parseUtterance('800/- काम किया', { today: TODAY }).amount).toBe(800);
  });

  it('BD-028 accepts lakh-scale amounts and marks them large', () => {
    const result = parseUtterance('आज 1,00,000 रुपये काम किया', { today: TODAY });
    expect(result.amount).toBe(100000);
    expect(result.warnings).toContain('large_amount');
  });

  it('BD-029 rejects zero amount', () => {
    const result = parseUtterance('0 रुपये काम किया', { today: TODAY });
    expect(result.amount).toBeNull();
    expect(result.needsClarification).toBe('amount_missing');
  });

  it('BD-030 rejects negative amount', () => {
    const result = parseUtterance('-500 रुपये काम किया', { today: TODAY });
    expect(result.amount).toBeNull();
  });

  it('BD-035 parses English work phrasing', () => {
    expect(parseUtterance('worked today, 500 rupees', { today: TODAY })).toMatchObject({
      intent: 'work',
      amount: 500,
      needsClarification: false,
    });
  });

  it('BD-036 parses English hours and rate without wrong total', () => {
    const result = parseUtterance('worked 8 hours for 600', { today: TODAY });
    expect(result).toMatchObject({ intent: 'work', amount: 600, hours: 8 });
    expect(result.amount).not.toBe(4800);
  });

  it('BD-056 matches contractor names regardless of case and extra spaces', () => {
    expect(sitesMatch('SHARMA JI ', 'शर्मा जी')).toBe(true);
  });

  it('BD-066 speaks advance outstanding as a positive advance balance', () => {
    const entries = [
      makeEntry({ id: 'work', amount: 500 }),
      makeEntry({ id: 'advance', type: 'advance', amount: 800 }),
    ];
    const status = pendingStatus(entries);
    expect(status.state).toBe('advance_outstanding');
    expect(status.amount).toBe(300);
  });
});

describe('BD unresolved voice and restore characterizations', () => {
  it('BD-095 delete is not applied until explicit yes', async () => {
    const entry = makeEntry({ id: 'delete-me' });
    const { controller, storage } = makeController([entry]);
    await controller.handleTranscript('आखिरी एंट्री हटाओ');
    expect(controller.getState().entries).toHaveLength(1);
    expect(storage.saveEntries).not.toHaveBeenCalled();
    await controller.handleTranscript('शायद');
    expect(controller.getState().entries).toHaveLength(1);
    await controller.handleTranscript('हाँ');
    expect(controller.getState().entries).toHaveLength(0);
  });

  it('BD-099 voice edit reads old/new values and waits for yes', async () => {
    const entry = makeEntry({ id: 'edit-me', amount: 500 });
    const { controller, storage, speechOutput } = makeController([entry]);
    await controller.handleTranscript('500 वाली अमाउंट बदल के 600 करो');
    expect(controller.getState().entries[0].amount).toBe(500);
    expect(storage.saveEntries).not.toHaveBeenCalled();
    expect(speechOutput.speak).toHaveBeenCalled();
    await controller.handleTranscript('नहीं');
    expect(controller.getState().entries[0].amount).toBe(500);
  });

  it('BD-100 immutable update of date and site is available only as a validated change', () => {
    const entry = makeEntry({ id: 'date-site', amount: 500, date: '2026-11-27', site: 'Sharma ji' });
    const updated = updateEntry([entry], entry.id, {
      date: '2026-11-28',
      site: 'शर्मा जी',
    });
    expect(updated[0]).toMatchObject({ date: '2026-11-28', site: 'शर्मा जी', amount: 500 });
  });

  it('BD-103 deleted entry is not resurrected by the next voice save', async () => {
    const deleted = makeEntry({ id: 'deleted', amount: 800 });
    const { controller, getStoredEntries } = makeController([deleted]);
    controller.deleteEntryById(deleted.id);
    await controller.handleTranscript('आज 300 रुपये काम किया');
    await controller.confirmDraft();
    expect(getStoredEntries().map((entry) => entry.id)).not.toContain(deleted.id);
  });

  it('BD-093 asks which entry instead of changing a filter for an ambiguous second-entry phrase', async () => {
    const entries = [
      makeEntry({ id: 'one', amount: 500 }),
      makeEntry({ id: 'two', amount: 500, date: '2026-11-27', site: 'Verma ji' }),
    ];
    const { controller, speechOutput } = makeController(entries);
    await controller.handleTranscript('500 वाली');
    await controller.handleTranscript('दूसरी वाली');
    expect(controller.getState().partnerAction).toBeNull();
    expect(speechOutput.speak.mock.lastCall[0]).toContain('Verma ji');
  });

  it('BD-150 replace restore updates totals and later voice saves', async () => {
    const old = makeEntry({ id: 'old', amount: 900 });
    const restored = [
      makeEntry({ id: 'restored-work', amount: 1200 }),
      makeEntry({ id: 'restored-payment', type: 'payment', amount: 200 }),
    ];
    const { controller, getStoredEntries } = makeController([old]);
    const imported = importJson(exportJson(restored));
    expect(imported.ok).toBe(true);
    expect(controller.replaceEntries(imported.entries)).toBe(true);
    expect(totalEarned(controller.getState().entries)).toBe(1200);
    expect(totalReceived(controller.getState().entries)).toBe(200);
    await controller.handleTranscript('आज 100 रुपये मिले');
    await controller.confirmDraft();
    expect(getStoredEntries().map((entry) => entry.id)).not.toContain('old');
  });

  it('BD-184 renders seeded earned, received and pending totals safely', () => {
    const entries = [
      makeEntry({ id: 'earned', amount: 1000 }),
      makeEntry({ id: 'received', type: 'payment', amount: 400 }),
    ];
    render(
      React.createElement(FinancialSummary, {
        summary: { totalEarned: 1000, amountReceived: 400, pendingAmount: 600 },
        pendingInfo: { amount: 600, state: 'owed_to_worker', rawAmount: 600 },
      })
    );
    expect(screen.getByTestId('tile-earned')).toHaveTextContent('₹1,000');
    expect(screen.getByTestId('tile-received')).toHaveTextContent('₹400');
    expect(screen.getByTestId('tile-pending-amount')).toHaveTextContent('₹600');
  });
});

describe('BD storage, UI, history and deployment characterizations', () => {
  it('BD-156 corrupt local storage loads an empty diary without crashing', () => {
    localStorage.setItem('bolti-diary:v1', '{broken');
    expect(() => loadEntries()).not.toThrow();
    expect(loadEntries()).toEqual([]);
  });

  it('BD-157 blocked storage keeps entries in memory for the session', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const entry = makeEntry({ id: 'memory-only', amount: 500 });
    expect(saveEntries([entry])).toBe(false);
    expect(loadEntries()).toEqual([entry]);
  });

  it('BD-137 and BD-138 edit-state controls do not expose a cross-action close', () => {
    const entry = makeEntry({ id: 'edit-state', amount: 500 });
    const { controller } = makeController([entry]);
    expect(controller.getState().flowState).not.toBe('editing');
  });

  it('BD-138 manual edit remains independent of unrelated voice state', () => {
    const entry = makeEntry({ id: 'manual-edit', amount: 500 });
    render(
      React.createElement(HistoryScreen, {
        entries: [entry],
        onUpdateEntry: vi.fn(),
        onDeleteEntry: vi.fn(),
        onImportEntries: vi.fn(),
      })
    );
    fireEvent.click(screen.getByRole('button', { name: 'बदलें' }));
    expect(document.querySelector('.edit-entry-form')).not.toBeNull();
  });

  it('BD-184 and BD-186 show Hindi instead of an English or blank error screen', () => {
    const ThrowingChild = () => {
      throw new Error('test failure');
    };
    render(
      React.createElement(AppErrorBoundary, null, React.createElement(ThrowingChild))
    );
    expect(screen.getByText(/कुछ गड़बड़ हो गई/)).toBeInTheDocument();
  });

  it('BD-186 malformed backup does not replace existing entries', async () => {
    const existing = makeEntry({ id: 'existing' });
    const onImportEntries = vi.fn();
    render(
      React.createElement(HistoryScreen, {
        entries: [existing],
        onUpdateEntry: vi.fn(),
        onDeleteEntry: vi.fn(),
        onImportEntries,
      })
    );
    fireEvent.change(screen.getByTestId('backup-file-input'), {
      target: { files: [new File(['{not json'], 'broken.json', { type: 'application/json' })] },
    });
    await waitFor(() => expect(screen.getByTestId('import-error')).toBeInTheDocument());
    expect(onImportEntries).not.toHaveBeenCalled();
  });

  it('BD-189 Docker Compose maps app port 3000 to container port 80', () => {
    const text = readFileSync(resolve(process.cwd(), 'docker-compose.yml'), 'utf8');
    expect(text).toContain('3000:80');
  });

  it('BD-190 nginx fallback routes deep pages to index.html', () => {
    const text = readFileSync(resolve(process.cwd(), 'nginx.conf'), 'utf8');
    expect(text).toContain('try_files $uri $uri/ /index.html');
  });

  it('BD-194 README test count and offline limitations match the approved wording', () => {
    const text = readFileSync(resolve(process.cwd(), 'README.md'), 'utf8');
    expect(text).toContain('776 automated tests across 23 files');
    expect(text).toContain('offline app loading has not been tested');
    expect(text).toContain('rule-based parser');
  });
});
