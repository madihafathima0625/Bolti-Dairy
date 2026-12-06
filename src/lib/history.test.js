import { describe, expect, it } from 'vitest';
import { filterHistoryEntries } from './history';

const entries = [
  { id: 'today-work', type: 'work', amount: 500, date: '2026-11-28', site: 'शर्मा जी' },
  { id: 'yesterday-payment', type: 'payment', amount: 200, date: '2026-11-27', site: 'Sharma ji' },
  { id: 'week-edge', type: 'work', amount: 400, date: '2026-11-22', site: 'शर्मा जी' },
  { id: 'outside-week', type: 'work', amount: 350, date: '2026-11-21', site: 'शर्मा जी' },
  { id: 'last-month', type: 'advance', amount: 100, date: '2026-10-31', site: 'Verma ji' },
  { id: 'future', type: 'work', amount: 900, date: '2026-11-29', site: 'शर्मा जी' },
];

describe('filterHistoryEntries', () => {
  it('combines type, contractor spelling and period filters', () => {
    const result = filterHistoryEntries(entries, {
      type: 'work',
      site: 'Sharma ji',
      period: 'week',
    }, '2026-11-28');

    expect(result.map((entry) => entry.id)).toEqual([
      'today-work',
      'week-edge',
    ]);
  });

  it('keeps the existing last-seven-days boundaries and excludes future entries', () => {
    const result = filterHistoryEntries(entries, { period: 'week' }, '2026-11-28');

    expect(result.map((entry) => entry.id)).toEqual([
      'today-work',
      'yesterday-payment',
      'week-edge',
    ]);
  });

  it('filters the selected calendar month and previous calendar month', () => {
    expect(filterHistoryEntries(entries, { period: 'month' }, '2026-11-28')
      .map((entry) => entry.id)).toContain('today-work');
    expect(filterHistoryEntries(entries, { period: 'last-month' }, '2026-11-28')
      .map((entry) => entry.id)).toEqual(['last-month']);
  });

  it('applies inclusive exact date ranges alongside type and contractor filters', () => {
    const result = filterHistoryEntries(entries, {
      type: 'work',
      site: 'Sharma ji',
      period: 'custom',
      dateRange: { start: '2026-11-22', end: '2026-11-28' },
    }, '2026-11-28');

    expect(result.map((entry) => entry.id)).toEqual(['today-work', 'week-edge']);
  });
});
