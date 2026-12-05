import { describe, expect, it } from 'vitest';
import {
  parseHistoryEdit,
  parseHistoryFilterCommand,
  resolveHistorySelection,
} from './historyVoice';

const entries = [
  { id: 'one', type: 'work', amount: 500, date: '2026-11-28', site: 'शर्मा जी' },
  { id: 'two', type: 'payment', amount: 500, date: '2026-11-27', site: 'Sharma ji' },
  { id: 'three', type: 'work', amount: 300, date: '2026-11-26', site: 'Verma ji' },
];

describe('History voice parsing', () => {
  it.each([
    ['शर्मा जी की एंट्री दिखाओ', { site: 'शर्मा जी' }],
    ['sirf Sharma ji ki entry dikhao', { site: 'Sharma ji' }],
    ['only Verma ji', { site: 'Verma ji' }],
  ])('parses contractor filters in "%s"', (utterance, expected) => {
    expect(parseHistoryFilterCommand(utterance, '2026-11-28')?.filters).toMatchObject(expected);
  });

  it('combines contractor, type and period filters and clears all filters', () => {
    expect(parseHistoryFilterCommand('show only Sharma ji work this week', '2026-11-28')?.filters)
      .toEqual({ type: 'work', period: 'week', site: 'Sharma ji' });
    expect(parseHistoryFilterCommand('शर्मा जी की काम एंट्री इस हफ्ते दिखाओ', '2026-11-28')?.filters)
      .toEqual({ type: 'work', period: 'week', site: 'शर्मा जी' });
    expect(parseHistoryFilterCommand('sirf Sharma ji ki payment entry is hafte dikhao', '2026-11-28')?.filters)
      .toEqual({ type: 'payment', period: 'week', site: 'Sharma ji' });
    expect(parseHistoryFilterCommand('show only Verma ji payment last month', '2026-11-28')?.filters)
      .toEqual({ type: 'payment', period: 'last-month', site: 'Verma ji' });
    expect(parseHistoryFilterCommand('filter हटाओ', '2026-11-28'))
      .toEqual({ clear: true, filters: { type: 'all', site: '', period: 'all' } });
  });

  it.each([
    ['दूसरी वाली', 'two'],
    ['आखिरी वाली', 'three'],
    ['500 वाली', 'one'],
    ['कल वाली', 'two'],
    ['शर्मा जी की', 'one'],
  ])('selects by phrase "%s"', (utterance, expectedId) => {
    const result = resolveHistorySelection(entries, utterance, '2026-11-28');
    expect(result?.matches.map((entry) => entry.id)).toContain(expectedId);
  });

  it('parses amount, date and contractor edits from explicit commands', () => {
    expect(parseHistoryEdit('अमाउंट बदल के 600 करो', '2026-11-28')).toEqual({ amount: 600 });
    expect(parseHistoryEdit('तारीख कल कर दो', '2026-11-28')).toEqual({ date: '2026-11-27' });
    expect(parseHistoryEdit('ठेकेदार बदल के वर्मा जी', '2026-11-28')).toEqual({ site: 'वर्मा जी' });
    expect(resolveHistorySelection(entries, 'अमाउंट बदल के 600 करो', '2026-11-28')).toBeNull();
  });
});
