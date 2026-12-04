import { describe, it, expect } from 'vitest';
import { siteKey, sitesMatch, resolveCanonicalSite } from './siteMatch';

describe('siteMatch — Deterministic Contractor Matching (Milestone 5)', () => {
  describe('sitesMatch() positive matches', () => {
    it.each([
      ['Sharma ji', 'शर्मा जी'],
      ['Sharma', 'शर्मा जी'],
      ['sharma jee', 'Sharma ji'],
      ['SHARMA JI ', 'sharma ji'],
      ['Verma ji', 'वर्मा जी'],
      ['Ramesh thekedar', 'रमेश ठेकेदार'],
      ['Warma ji', 'वर्मा जी'],
      ['विकास भाई', 'Wikas'],
      ['सुभाष', 'Subhash'],
      ['Deepak ji', 'दीपक जी'],
      ['Kapoor saheb', 'कपूर साहब'],
    ])('matches "%s" and "%s"', (a, b) => {
      expect(sitesMatch(a, b)).toBe(true);
      expect(sitesMatch(b, a)).toBe(true);
    });
  });

  describe('sitesMatch() negative matches', () => {
    it.each([
      ['Sharma ji', 'Verma ji'],
      ['Sharma', 'Sharma Construction'],
      ['Site A', 'Site B'],
      ['Ram', 'Ramesh'],
      ['', 'Sharma ji'],
      ['', ''],
      ['A', 'A'],
      ['A', 'A ji'],
      ['श', 'श'],
      ['जी', 'जी'],
      ['a', 'Sharma ji'],
      ['श', 'Sharma'],
    ])('does NOT match "%s" and "%s"', (a, b) => {
      expect(sitesMatch(a, b)).toBe(false);
    });
  });

  describe('siteKey()', () => {
    it('strips honorifics, collapses vowel length & doubled letters, and keeps digits distinct', () => {
      expect(siteKey('  शर्मा जी  ')).toBe('sharma');
      expect(siteKey('Sharma ji')).toBe('sharma');
      expect(siteKey('Ramesh ठेकेदार')).toBe('ramesh');
      expect(siteKey('Site 11')).not.toBe(siteKey('Site 1'));
    });
  });

  describe('resolveCanonicalSite()', () => {
    it('returns matching stored spelling, prefers most recent if >1 variants, or keeps spoken if none match', () => {
      const entries = [
        { site: 'Sharma ji', date: '2026-11-26', createdAt: '2026-11-26T10:00:00.000Z' },
        { site: 'शर्मा जी', date: '2026-11-28', createdAt: '2026-11-28T10:00:00.000Z' },
        { site: 'Verma ji', date: '2026-11-27', createdAt: '2026-11-27T10:00:00.000Z' },
      ];

      expect(resolveCanonicalSite('वर्मा जी', entries)).toBe('Verma ji');
      expect(resolveCanonicalSite('Sharma', entries)).toBe('शर्मा जी');
      expect(resolveCanonicalSite('गुप्ता जी', entries)).toBe('गुप्ता जी');
    });
  });
});
