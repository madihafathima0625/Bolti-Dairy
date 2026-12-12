import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HistoryScreen } from '../components/HistoryScreen';
import { buildQueryAnswer, createVoiceFlowController } from '../hooks/useVoiceFlow';
import { createEntry, pending, totalEarned, totalReceived, updateEntry } from './ledger';
import { parseUtterance } from './parser';
import { exportJson, importJson } from './storage';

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
  return { controller, speechOutput, storage, getStoredEntries: () => storedEntries };
}

afterEach(() => {
  controllers.splice(0).forEach((controller) => controller.dispose());
});

describe('financial safety triage', () => {
  it('1. keeps hours separate from the amount in "8 घंटे 600"', () => {
    const result = parseUtterance('8 घंटे 600', { today: TODAY });
    expect(result.amount).toBe(600);
    expect(result.hours).toBe(8);
    expect(result.days).toBeNull();
    expect(result.rate).toBeNull();
    expect(result.needsClarification).toBe('intent_unclear');
    expect(result.amount).not.toBe(8 * 600);
  });

  it('1a. resolves work and received cues while keeping hours separate from days', () => {
    const result = parseUtterance('8 घंटे काम किया 600 मिले', { today: TODAY });
    expect(result.intent).toBe('work');
    expect(result.amount).toBe(600);
    expect(result.hours).toBe(8);
    expect(result.days).toBeNull();
    expect(result.rate).toBeNull();
    expect(result.needsClarification).toBe(false);
  });

  it('1b. extracts the amount from "8 घंटे के 600" without using hours as days', () => {
    const result = parseUtterance('8 घंटे के 600', { today: TODAY });
    expect(result.amount).toBe(600);
    expect(result.hours).toBe(8);
    expect(result.days).toBeNull();
    expect(result.rate).toBeNull();
    expect(result.needsClarification).toBe('intent_unclear');
  });

  it('2. does not make work or amount from "तीन दिन से काम नहीं मिला"', () => {
    const result = parseUtterance('तीन दिन से काम नहीं मिला', { today: TODAY });
    expect(result.intent).not.toBe('work');
    expect(result.amount).toBeNull();
  });

  it('3. distinguishes contractor payment from first-person giving direction', () => {
    const received = parseUtterance('शर्मा जी ने 500 दिए', { today: TODAY });
    const given = parseUtterance('मैंने शर्मा जी को 500 दिए', { today: TODAY });
    expect(received.intent).toBe('payment');
    expect(received.amount).toBe(500);
    expect(given.intent).toBe('unknown');
    expect(given.amount).toBeNull();
    expect(given.needsClarification).toBe('direction_unclear');
  });

  it('4. distinguishes advance received from payment received', () => {
    const advance = parseUtterance('500 एडवांस मिले', { today: TODAY });
    const payment = parseUtterance('500 मिले', { today: TODAY });
    expect(advance.intent).toBe('advance');
    expect(advance.amount).toBe(500);
    expect(payment.intent).toBe('payment');
    expect(payment.amount).toBe(500);
  });

  it('5. parses six agreed workdays at ₹500 per day as ₹3000', () => {
    const result = parseUtterance('शर्मा जी के यहाँ छह दिन काम किया रोज़ 500', { today: TODAY });
    expect(result).toMatchObject({
      intent: 'work',
      days: 6,
      rate: 500,
      amount: 3000,
      needsClarification: false,
    });
  });

  it('6. recalculates amount when the agreed rate changes', () => {
    const work = makeEntry({ id: 'rate-edit', amount: 3000, days: 6, rate: 500 });
    const updated = updateEntry([work], work.id, { rate: 600 })[0];
    expect(updated).toMatchObject({ days: 6, rate: 600, amount: 3600 });
  });

  it('9. replaces restored entries and uses them for totals, contractor balance, and the next entry', async () => {
    const oldEntry = makeEntry({ id: 'old-work', amount: 9000, site: 'Verma ji' });
    const restoredEntries = [
      makeEntry({ id: 'restored-work', amount: 3000, days: 6, rate: 500 }),
      makeEntry({ id: 'restored-payment', type: 'payment', amount: 1000 }),
    ];
    const { controller, getStoredEntries } = makeController([oldEntry]);
    const imported = importJson(exportJson(restoredEntries, '2026-11-28T12:00:00.000Z'));

    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(controller.replaceEntries(imported.entries)).toBe(true);

    let entries = controller.getState().entries;
    expect(entries.map((entry) => entry.id)).toEqual(['restored-work', 'restored-payment']);
    expect(totalEarned(entries)).toBe(3000);
    expect(totalReceived(entries)).toBe(1000);
    expect(pending(entries)).toBe(2000);
    expect(buildQueryAnswer('query_pending', entries, 'शर्मा जी')).toContain('2000');

    await controller.handleTranscript('आज 500 रुपये मिले');
    await controller.confirmDraft();
    entries = controller.getState().entries;
    expect(entries.map((entry) => entry.id)).toContain('restored-work');
    expect(entries.map((entry) => entry.id)).not.toContain('old-work');
    expect(getStoredEntries()).toEqual(entries);
    expect(totalReceived(entries)).toBe(1500);
    expect(pending(entries)).toBe(1500);
  });

  it('10. rejects malformed backup JSON without replacing existing entries and reports an error', async () => {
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

    const malformed = new File(['{not json'], 'broken.json', { type: 'application/json' });
    fireEvent.change(screen.getByTestId('backup-file-input'), {
      target: { files: [malformed] },
    });

    await waitFor(() => expect(screen.getByTestId('import-error')).toBeInTheDocument());
    expect(screen.getByTestId('history-row-existing')).toBeInTheDocument();
    expect(onImportEntries).not.toHaveBeenCalled();
  });
});

describe('voice edit and delete safety triage', () => {
  it('7. requires readback and explicit yes before applying voice edit or delete', async () => {
    const work = makeEntry({ id: 'voice-action' });
    const { controller, speechOutput, storage } = makeController([work]);

    await controller.handleTranscript('500 वाली अमाउंट बदल के 600 करो');
    expect(controller.getState().entries[0].amount).toBe(500);
    expect(controller.getState().partnerAction).toMatchObject({ kind: 'edit' });
    expect(speechOutput.speak).toHaveBeenCalled();
    expect(storage.saveEntries).not.toHaveBeenCalled();

    await controller.handleTranscript('हाँ');
    expect(controller.getState().entries[0].amount).toBe(600);

    await controller.handleTranscript('आखिरी एंट्री हटाओ');
    expect(controller.getState().entries).toHaveLength(1);
    expect(controller.getState().partnerAction).toMatchObject({ kind: 'delete' });
    expect(speechOutput.speak.mock.lastCall[0]).toContain('मिटाऊँ');

    await controller.handleTranscript('हाँ');
    expect(controller.getState().entries).toHaveLength(0);
  });

  it('8. keeps voice delete pending after unclear replies and cancels on no', async () => {
    const work = makeEntry({ id: 'unclear-delete' });
    const { controller, storage } = makeController([work]);

    await controller.handleTranscript('आखिरी एंट्री हटाओ');
    for (const reply of ['शायद', 'noise', '']) {
      await controller.handleTranscript(reply);
      expect(controller.getState().partnerAction).toMatchObject({ kind: 'delete' });
      expect(controller.getState().entries).toEqual([work]);
    }

    await controller.handleTranscript('नहीं');
    expect(controller.getState().partnerAction).toBeNull();
    expect(controller.getState().entries).toEqual([work]);
    expect(storage.saveEntries).not.toHaveBeenCalled();
  });
});
