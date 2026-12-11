import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  saveEntries,
  loadEntries,
  isPersistent,
  exportJson,
  importJson,
  clearMemoryStore,
  STORAGE_KEY,
  CORRUPT_BACKUP_KEY
} from './storage';
import { createEntry } from './ledger';
import * as storageModule from './storage';

describe('Bolti Diary - Storage Module', () => {
  beforeEach(() => {
    // Clear localStorage, in-memory store and mocks before each test
    localStorage.clear();
    clearMemoryStore();
    vi.restoreAllMocks();
  });

  it('performs save and load round trip successfully', () => {
    const entry1 = createEntry({ type: 'work', amount: 350, date: '2026-11-20', site: 'Sharma ji' }).entry;
    const entry2 = createEntry({ type: 'payment', amount: 200, date: '2026-11-21', site: 'Sharma ji' }).entry;
    const list = [entry1, entry2];

    const saved = saveEntries(list);
    expect(saved).toBe(true);

    const loaded = loadEntries();
    expect(loaded).toHaveLength(2);
    expect(loaded[0].id).toBe(entry1.id);
    expect(loaded[0].amount).toBe(350);
    expect(loaded[1].id).toBe(entry2.id);
    expect(loaded[1].amount).toBe(200);
    expect(isPersistent()).toBe(true);
  });

  it('round trips agreed days/rate and imports old entries unchanged', () => {
    const agreed = createEntry({
      id: 'agreed-1',
      type: 'work',
      amount: 3000,
      days: 6,
      rate: 500,
      date: '2026-11-20',
      site: 'Sharma ji',
    }).entry;
    const oldEntry = createEntry({
      id: 'old-1',
      type: 'work',
      amount: 350,
      date: '2026-11-21',
    }).entry;
    delete oldEntry.days;
    delete oldEntry.rate;

    const exported = exportJson([agreed, oldEntry]);
    expect(JSON.parse(exported)).toMatchObject({
      app: 'bolti-diary',
      formatVersion: 1,
      entryCount: 2,
      entries: [agreed, oldEntry],
    });
    const imported = importJson(exported);
    expect(imported.ok).toBe(true);
    expect(imported.entries).toEqual([agreed, oldEntry]);
  });

  it('handles empty storage gracefully returning []', () => {
    localStorage.removeItem(STORAGE_KEY);
    const loaded = loadEntries();
    expect(loaded).toEqual([]);
  });

  it('does not crash on corrupt JSON, returns [] and preserves raw string under corrupt backup key', () => {
    const corruptString = '{ "invalidJson": [ missingClosingBrace ';
    localStorage.setItem(STORAGE_KEY, corruptString);

    const loaded = loadEntries();
    expect(loaded).toEqual([]);

    // Check backup key preserves corrupt payload
    const backedUp = localStorage.getItem(CORRUPT_BACKUP_KEY);
    expect(backedUp).toBe(corruptString);
  });

  it('does not crash when parsed JSON is not an array, returns [] and backs up corrupt data', () => {
    const notAnArray = JSON.stringify({ message: 'I am an object not an array' });
    localStorage.setItem(STORAGE_KEY, notAnArray);

    const loaded = loadEntries();
    expect(loaded).toEqual([]);
    expect(localStorage.getItem(CORRUPT_BACKUP_KEY)).toBe(notAnArray);
  });

  it('drops invalid entries while preserving valid ones on load', () => {
    const valid1 = createEntry({ type: 'work', amount: 400, date: '2026-11-20' }).entry;
    const invalid1 = { id: 'bad-1', type: 'unknown_type', amount: 400, date: '2026-11-20' };
    const invalid2 = { id: 'bad-2', type: 'work', amount: -50, date: '2026-11-20' };
    const invalid3 = { id: 'bad-3', type: 'work', amount: 400, date: '2026-02-30' }; // Invalid date
    const valid2 = createEntry({ type: 'payment', amount: 200, date: '2026-11-21' }).entry;

    const mixed = [valid1, invalid1, invalid2, invalid3, valid2];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(mixed));

    const loaded = loadEntries();
    expect(loaded).toHaveLength(2);
    expect(loaded[0].id).toBe(valid1.id);
    expect(loaded[1].id).toBe(valid2.id);
  });

  it('reports corrupt and dropped-entry status while preserving raw payload copies', () => {
    const invalidPayload = JSON.stringify([
      createEntry({ type: 'work', amount: 400, date: '2026-11-20' }).entry,
      { id: 'invalid', type: 'work', amount: -1, date: '2026-11-20' },
    ]);
    localStorage.setItem(STORAGE_KEY, invalidPayload);

    expect(loadEntries()).toHaveLength(1);
    expect(storageModule.getStorageStatus()).toMatchObject({
      corrupt: false,
      droppedInvalidCount: 1,
      corruptCopySaved: true,
    });

    const copyKeys = Object.keys(localStorage)
      .filter((key) => key.startsWith('bolti-diary:v1:corrupt:'));
    expect(copyKeys).toHaveLength(1);
    expect(localStorage.getItem(copyKeys[0])).toBe(invalidPayload);

    localStorage.setItem(STORAGE_KEY, '{broken');
    expect(loadEntries()).toEqual([]);
    expect(storageModule.getStorageStatus()).toMatchObject({
      corrupt: true,
      droppedInvalidCount: 0,
      corruptCopySaved: true,
    });
  });

  it('keeps only the three newest timestamped corrupt copies', () => {
    for (let index = 0; index < 4; index += 1) {
      localStorage.setItem(STORAGE_KEY, `broken-${index}`);
      loadEntries();
    }

    const copyKeys = Object.keys(localStorage)
      .filter((key) => key.startsWith('bolti-diary:v1:corrupt:'));
    expect(copyKeys).toHaveLength(3);
    expect(copyKeys.map((key) => localStorage.getItem(key))).toEqual([
      'broken-1',
      'broken-2',
      'broken-3',
    ]);
  });

  it('falls back to in-memory store when localStorage throws (e.g. QuotaExceeded or disabled)', () => {
    // Mock setItem to throw (e.g. quota exceeded or security restriction)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError: LocalStorage quota exceeded');
    });

    expect(isPersistent()).toBe(false);

    const entry = createEntry({ type: 'advance', amount: 500, date: '2026-11-25' }).entry;
    // Should not throw
    expect(() => saveEntries([entry])).not.toThrow();

    // Mock getItem to throw as well
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError: LocalStorage disabled');
    });

    // Should load from in-memory fallback without crashing
    const loaded = loadEntries();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe(entry.id);
    expect(loaded[0].amount).toBe(500);
  });

  it('rejects duplicate IDs and oversized import payloads', () => {
    const duplicate = [
      { id: 'same-id', type: 'work', amount: 350, date: '2026-11-20', createdAt: '2026-11-20T10:00:00.000Z' },
      { id: 'same-id', type: 'payment', amount: 200, date: '2026-11-21', createdAt: '2026-11-21T10:00:00.000Z' },
    ];
    expect(importJson(JSON.stringify(duplicate)).ok).toBe(false);
    expect(importJson(' '.repeat(1000001)).ok).toBe(false);
    const many = Array.from({ length: 5001 }, (_, i) => ({
      id: `id-${i}`,
      type: 'work',
      amount: 350,
      date: '2026-11-20',
      createdAt: '2026-11-20T10:00:00.000Z',
    }));
    expect(importJson(JSON.stringify(many)).ok).toBe(false);
  });

  it('exports entries to formatted JSON string and imports back cleanly', () => {
    const entry1 = createEntry({ type: 'work', amount: 500, date: '2026-11-20', site: 'Metro' }).entry;
    const entry2 = createEntry({ type: 'payment', amount: 500, date: '2026-11-20', site: 'Metro' }).entry;
    const list = [entry1, entry2];

    const jsonStr = exportJson(list);
    expect(typeof jsonStr).toBe('string');

    const backup = JSON.parse(jsonStr);
    expect(backup).toMatchObject({
      app: 'bolti-diary',
      formatVersion: 1,
      entryCount: 2,
      entries: list,
    });
    const imported = importJson(jsonStr);
    expect(imported.ok).toBe(true);
    expect(imported.entries).toHaveLength(2);
    expect(imported.entries[0].id).toBe(entry1.id);
    expect(imported.entries[1].id).toBe(entry2.id);
  });

  it('imports legacy plain-array backups without changing their entries', () => {
    const entries = [
      createEntry({
        id: 'legacy-work',
        type: 'work',
        amount: 500,
        date: '2026-11-20',
      }).entry,
    ];

    expect(importJson(JSON.stringify(entries))).toEqual({
      ok: true,
      entries,
    });
  });

  it('accepts a backup exported in the old main build plain-array JSON format', () => {
    const oldBuildEntries = [
      {
        id: 'ent_m1a_1',
        type: 'work',
        amount: 3000,
        days: 6,
        rate: 500,
        date: '2026-11-20',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-20T10:00:00.000Z',
      },
      {
        id: 'ent_m1a_2',
        type: 'work',
        amount: 450,
        hours: 8,
        date: '2026-11-21',
        site: 'Verma ji',
        note: 'ओवरटाइम',
        createdAt: '2026-11-21T10:00:00.000Z',
      },
      {
        id: 'ent_m1a_3',
        type: 'payment',
        amount: 1000,
        date: '2026-11-22',
        site: 'शर्मा जी',
        note: '',
        createdAt: '2026-11-22T10:00:00.000Z',
      },
      {
        id: 'ent_m1a_4',
        type: 'advance',
        amount: 500,
        date: '2026-11-23',
        site: '',
        note: '',
        createdAt: '2026-11-23T10:00:00.000Z',
      },
    ];
    // Old main build exportJson(entries) returned JSON.stringify(list, null, 2)
    const oldMainExport = JSON.stringify(oldBuildEntries, null, 2);

    const imported = importJson(oldMainExport);
    expect(imported.ok).toBe(true);
    expect(imported.entries).toEqual(oldBuildEntries);
  });

  it('rejects malformed text or invalid entries on importJson', () => {
    // Non-string
    expect(importJson(123).ok).toBe(false);
    // Invalid JSON
    expect(importJson('{ not valid json').ok).toBe(false);
    // Not an array
    expect(importJson('{"type": "work"}').ok).toBe(false);
    // Array with an invalid entry
    const invalidEntryJson = JSON.stringify([
      { type: 'work', amount: -100, date: '2026-11-20' }
    ]);
    const res = importJson(invalidEntryJson);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Invalid entry at index 0/i);
  });
});
