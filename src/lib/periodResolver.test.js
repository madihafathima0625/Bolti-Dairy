import { describe, expect, it } from 'vitest';
import { hasPeriodCue, resolvePeriod } from './periodResolver';

describe('resolvePeriod', () => {
  it.each([
    ['आज', '2024-02-29', { start: '2024-02-29', end: '2024-02-29' }],
    ['aaj', '2024-02-29', { start: '2024-02-29', end: '2024-02-29' }],
    ['today', '2024-02-29', { start: '2024-02-29', end: '2024-02-29' }],
    ['कल', '2024-03-01', { start: '2024-02-29', end: '2024-02-29' }],
    ['yesterday', '2024-03-01', { start: '2024-02-29', end: '2024-02-29' }],
    ['इस हफ्ते', '2024-03-03', { start: '2024-02-26', end: '2024-03-03' }],
    ['this week', '2024-03-03', { start: '2024-02-26', end: '2024-03-03' }],
    ['पिछले हफ्ते', '2024-03-03', { start: '2024-02-19', end: '2024-02-25' }],
    ['last week', '2024-01-01', { start: '2023-12-25', end: '2023-12-31' }],
    ['इस महीने', '2024-02-29', { start: '2024-02-01', end: '2024-02-29' }],
    ['this month', '2024-01-15', { start: '2024-01-01', end: '2024-01-31' }],
    ['पिछले महीने', '2024-01-12', { start: '2023-12-01', end: '2023-12-31' }],
    ['last month', '2024-03-01', { start: '2024-02-01', end: '2024-02-29' }],
    ['पिछले ३ दिन', '2024-03-01', { start: '2024-02-28', end: '2024-03-01' }],
    ['pichhle 3 din', '2024-03-01', { start: '2024-02-28', end: '2024-03-01' }],
    ['last 3 days', '2024-03-01', { start: '2024-02-28', end: '2024-03-01' }],
  ])('resolves %s from %s', (phrase, today, expected) => {
    expect(resolvePeriod(phrase, today)).toEqual(expected);
  });

  it('uses Monday-to-Sunday weeks across year boundaries', () => {
    expect(resolvePeriod('this week', '2023-12-31')).toEqual({
      start: '2023-12-25',
      end: '2023-12-31',
    });
  });

  it.each([
    'last year',
    'इस साल',
    'पिछले 0 दिन',
    'tomorrow',
    'परसों',
    'this month last week',
    'this month last year',
    '',
    null,
  ])(
    'returns null for an unknown or ambiguous phrase: %s',
    (phrase) => {
      expect(resolvePeriod(phrase, '2024-02-29')).toBeNull();
    }
  );

  it('rejects invalid dates and flags unsupported period wording for clarification', () => {
    expect(resolvePeriod('आज', '2024-02-30')).toBeNull();
    expect(hasPeriodCue('इस साल')).toBe(true);
    expect(hasPeriodCue('पिछले ३ दिन')).toBe(true);
    expect(hasPeriodCue('tomorrow')).toBe(true);
    expect(hasPeriodCue('कितनी कमाई')).toBe(false);
  });
});
