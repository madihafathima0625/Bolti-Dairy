import { describe, expect, it } from 'vitest';
import { createEntry } from './ledger';
import {
  applyMerge,
  applyReplace,
  buildBackup,
  classify,
  parseBackup,
  previewTotals,
} from './backup';

function entry(overrides = {}) {
  const result = createEntry({
    id: 'entry-1',
    type: 'work',
    amount: 500,
    date: '2026-11-28',
    site: 'Sharma ji',
    createdAt: '2026-11-28T10:00:00.000Z',
    ...overrides,
  });
  if (!result.ok) throw new Error(result.error);
  return result.entry;
}

describe('backup data functions', () => {
  it('builds a v1 envelope with a stable export time and count', () => {
    const entries = [entry(), entry({ id: 'entry-2', type: 'payment', amount: 200 })];
    expect(buildBackup(entries, new Date('2026-11-28T12:30:00.000Z'))).toEqual({
      app: 'bolti-diary',
      formatVersion: 1,
      exportedAt: '2026-11-28T12:30:00.000Z',
      entryCount: 2,
      entries,
    });
  });

  it('parses both a v1 envelope and a legacy array', () => {
    const first = entry();
    const second = entry({ id: 'entry-2', type: 'payment', amount: 200 });
    const envelope = buildBackup([first], new Date('2026-11-28T12:30:00.000Z'));

    expect(parseBackup(JSON.stringify(envelope))).toMatchObject({
      valid: [first],
      invalid: [],
      duplicateIdsInFile: [],
      meta: { format: 'v1', app: 'bolti-diary', formatVersion: 1, entryCount: 1 },
    });
    expect(parseBackup(JSON.stringify([second]))).toMatchObject({
      valid: [second],
      invalid: [],
      duplicateIdsInFile: [],
      meta: { format: 'legacy', entryCount: 1 },
    });
  });

  it('returns invalid record reasons and duplicate IDs without throwing', () => {
    const repeated = entry();
    const result = parseBackup(JSON.stringify([
      repeated,
      { id: 'bad', type: 'work', amount: -1, date: '2026-11-28' },
      repeated,
    ]));

    expect(result.valid).toHaveLength(2);
    expect(result.invalid).toEqual([
      { index: 1, reason: expect.stringContaining('राशि') },
    ]);
    expect(result.duplicateIdsInFile).toEqual(['entry-1']);
    expect(() => parseBackup('{')).not.toThrow();
    expect(parseBackup('{').invalid[0].index).toBe(-1);
  });

  it('rejects unsupported envelope metadata and a mismatched entry count', () => {
    const backup = buildBackup([entry()], new Date('2026-11-28T12:30:00.000Z'));
    expect(parseBackup(JSON.stringify({ ...backup, formatVersion: 2 })).invalid[0].reason)
      .toContain('version');
    expect(parseBackup(JSON.stringify({ ...backup, entryCount: 2 })).invalid[0].reason)
      .toContain('count');
  });

  it('classifies new entries, exact duplicates, ID conflicts, and probable duplicates', () => {
    const currentEntry = entry();
    const incoming = [
      entry(),
      entry({ amount: 600 }),
      entry({ id: 'probable-1' }),
      entry({ id: 'new-1', amount: 900 }),
    ];

    expect(classify([currentEntry], incoming)).toEqual({
      new: [incoming[2], incoming[3]],
      exactDuplicates: [{ incoming: incoming[0], current: currentEntry }],
      conflicts: [{ incoming: incoming[1], current: currentEntry }],
      probableDuplicates: [{ incoming: incoming[2], current: currentEntry }],
    });
  });

  it('replaces with incoming entries and optionally skips probable duplicates', () => {
    const currentEntry = entry();
    const probable = entry({ id: 'probable-1' });
    const other = entry({ id: 'new-1', amount: 900 });

    expect(applyReplace([currentEntry], [probable, other])).toEqual([probable, other]);
    expect(applyReplace([currentEntry], [probable, other], {
      skipProbableDuplicates: true,
    })).toEqual([other]);
  });

  it('merges new entries, keeps current on ID conflicts, and keeps probable matches by default', () => {
    const currentEntry = entry();
    const conflict = entry({ amount: 700 });
    const probable = entry({ id: 'probable-1' });
    const other = entry({ id: 'new-1', amount: 900 });

    expect(applyMerge([currentEntry], [conflict, probable, other])).toEqual([
      currentEntry,
      probable,
      other,
    ]);
    expect(applyMerge([currentEntry], [probable, other], {
      skipProbableDuplicates: true,
    })).toEqual([currentEntry, other]);
    expect(() => applyMerge([], [other, other])).toThrow(/duplicate IDs/);
  });

  it('previews replace and merge totals using ledger selectors', () => {
    const current = [
      entry(),
      entry({ id: 'current-payment', type: 'payment', amount: 100 }),
    ];
    const incoming = [
      entry({ id: 'incoming-work', amount: 800 }),
      entry({ id: 'incoming-advance', type: 'advance', amount: 50 }),
    ];

    expect(previewTotals('replace', current, incoming)).toEqual({
      before: { earned: 500, received: 100, pending: 400 },
      after: { earned: 800, received: 50, pending: 750 },
    });
    expect(previewTotals('merge', current, incoming)).toEqual({
      before: { earned: 500, received: 100, pending: 400 },
      after: { earned: 1300, received: 150, pending: 1150 },
    });
  });
});
