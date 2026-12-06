import { describe, it, expect } from 'vitest';
import {
  createEntry,
  validateEntry,
  addEntry,
  updateEntry,
  removeEntry,
  totalEarned,
  totalPayments,
  totalAdvances,
  totalReceived,
  pending,
  daysWorked,
  sortedByDateDesc,
  pendingStatus,
  isValidCalendarDate,
  findPossibleDuplicate
} from './ledger';

describe('Bolti Diary - Ledger Module', () => {
  describe('Entry Creation & Validation', () => {
    it('validates optional agreed work days and rate as a pair', () => {
      expect(createEntry({
        type: 'work', amount: 3000, days: 6, rate: 500, date: '2026-11-28',
      }).ok).toBe(true);
      expect(createEntry({
        type: 'work', amount: 3000, days: 6, date: '2026-11-28',
      }).ok).toBe(false);
      expect(createEntry({
        type: 'work', amount: 3000, rate: 500, date: '2026-11-28',
      }).ok).toBe(false);
      expect(createEntry({
        type: 'work', amount: 2999, days: 6, rate: 500, date: '2026-11-28',
      }).ok).toBe(false);
      expect(createEntry({
        type: 'work', amount: 3000, days: 367, rate: 500, date: '2026-11-28',
      }).ok).toBe(false);
      expect(createEntry({
        type: 'payment', amount: 3000, days: 6, rate: 500, date: '2026-11-28',
      }).ok).toBe(false);
    });

    it('keeps days/rate consistent during updates', () => {
      const entry = createEntry({
        id: 'agreed',
        type: 'work',
        amount: 3000,
        days: 6,
        rate: 500,
        date: '2026-11-28',
      }).entry;
      const changedDays = updateEntry([entry], 'agreed', { days: 7 });
      expect(changedDays[0]).toMatchObject({ amount: 3500, days: 7, rate: 500 });
      const changedRate = updateEntry([entry], 'agreed', { rate: 600 });
      expect(changedRate[0]).toMatchObject({ amount: 3600, days: 6, rate: 600 });
      const overridden = updateEntry([entry], 'agreed', { amount: 3200 });
      expect(overridden[0].amount).toBe(3200);
      expect(overridden[0].days).toBeUndefined();
      expect(overridden[0].rate).toBeUndefined();
    });

    it('creates a valid work entry with generated id and createdAt', () => {
      const res = createEntry({
        type: 'work',
        amount: 350,
        date: '2026-11-28',
        site: 'Sharma ji',
        note: 'Half day mason work'
      });

      expect(res.ok).toBe(true);
      expect(res.entry).toBeDefined();
      expect(res.entry.id).toMatch(/^ent_/);
      expect(res.entry.type).toBe('work');
      expect(res.entry.amount).toBe(350);
      expect(res.entry.date).toBe('2026-11-28');
      expect(res.entry.site).toBe('Sharma ji');
      expect(res.entry.note).toBe('Half day mason work');
      expect(res.entry.createdAt).toBeDefined();
    });

    it('creates payment and advance entries', () => {
      const paymentRes = createEntry({
        type: 'payment',
        amount: 500,
        date: '2026-11-28'
      });
      expect(paymentRes.ok).toBe(true);
      expect(paymentRes.entry.type).toBe('payment');

      const advanceRes = createEntry({
        type: 'advance',
        amount: 200,
        date: '2026-11-28'
      });
      expect(advanceRes.ok).toBe(true);
      expect(advanceRes.entry.type).toBe('advance');
    });

    it('rejects invalid entry types', () => {
      const res = createEntry({
        type: 'bonus',
        amount: 100,
        date: '2026-11-28'
      });
      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/Invalid entry type/i);
    });

    it('rejects amounts over 10 million and oversized site or note fields', () => {
      expect(createEntry({ type: 'work', amount: 10000001, date: '2026-11-28' }).ok).toBe(false);
      expect(createEntry({ type: 'work', amount: 350, date: '2026-11-28', site: 'x'.repeat(101) }).ok).toBe(false);
      expect(createEntry({ type: 'work', amount: 350, date: '2026-11-28', note: 'x'.repeat(301) }).ok).toBe(false);
      expect(createEntry({ type: 'work', amount: 350, date: '2026-11-28', id: '   ' }).ok).toBe(false);
      expect(createEntry({ type: 'work', amount: 350, date: '2026-11-28', createdAt: 'not-a-date' }).ok).toBe(false);
    });

    it('rejects invalid amounts: 0, negative, decimal, NaN, strings', () => {
      // 0
      expect(createEntry({ type: 'work', amount: 0, date: '2026-11-28' }).ok).toBe(false);
      // negative
      expect(createEntry({ type: 'work', amount: -150, date: '2026-11-28' }).ok).toBe(false);
      // decimal / float
      expect(createEntry({ type: 'work', amount: 350.5, date: '2026-11-28' }).ok).toBe(false);
      expect(createEntry({ type: 'work', amount: 100.01, date: '2026-11-28' }).ok).toBe(false);
      // NaN
      expect(createEntry({ type: 'work', amount: NaN, date: '2026-11-28' }).ok).toBe(false);
      // string amounts
      expect(createEntry({ type: 'work', amount: '350', date: '2026-11-28' }).ok).toBe(false);
      expect(createEntry({ type: 'work', amount: '350.00', date: '2026-11-28' }).ok).toBe(false);
      // null / undefined
      expect(createEntry({ type: 'work', amount: null, date: '2026-11-28' }).ok).toBe(false);
      expect(createEntry({ type: 'work', date: '2026-11-28' }).ok).toBe(false);
    });

    it('rejects invalid calendar dates like 2026-02-30', () => {
      // Non-existent February 30
      expect(createEntry({ type: 'work', amount: 350, date: '2026-02-30' }).ok).toBe(false);
      // 2026 is not a leap year -> Feb 29 is invalid
      expect(createEntry({ type: 'work', amount: 350, date: '2026-02-29' }).ok).toBe(false);
      // April 31 does not exist (April has 30 days)
      expect(createEntry({ type: 'work', amount: 350, date: '2026-04-31' }).ok).toBe(false);
      // Month out of range
      expect(createEntry({ type: 'work', amount: 350, date: '2026-13-01' }).ok).toBe(false);
      expect(createEntry({ type: 'work', amount: 350, date: '2026-00-10' }).ok).toBe(false);
      // Day out of range
      expect(createEntry({ type: 'work', amount: 350, date: '2026-01-32' }).ok).toBe(false);
      expect(createEntry({ type: 'work', amount: 350, date: '2026-01-00' }).ok).toBe(false);
      // Malformed strings
      expect(createEntry({ type: 'work', amount: 350, date: '28-11-2026' }).ok).toBe(false);
      expect(createEntry({ type: 'work', amount: 350, date: '2026/11/28' }).ok).toBe(false);
      expect(createEntry({ type: 'work', amount: 350, date: 'yesterday' }).ok).toBe(false);
    });

    it('accepts leap year dates correctly (e.g. 2024-02-29)', () => {
      expect(isValidCalendarDate('2024-02-29')).toBe(true);
      expect(isValidCalendarDate('2026-02-28')).toBe(true);
    });

    it('stores hours for display only when provided and rejects invalid hours', () => {
      const validHours = createEntry({
        type: 'work',
        amount: 400,
        date: '2026-11-28',
        hours: 8.5
      });
      expect(validHours.ok).toBe(true);
      expect(validHours.entry.hours).toBe(8.5);

      const invalidHours = createEntry({
        type: 'work',
        amount: 400,
        date: '2026-11-28',
        hours: -2
      });
      expect(invalidHours.ok).toBe(false);
    });
  });

  describe('Spec Example: Basic calculations', () => {
    it('calculates: work 350 at Sharma ji, payment 200 -> earned 350, received 200, pending 150', () => {
      const work = createEntry({
        type: 'work',
        amount: 350,
        date: '2026-11-27',
        site: 'Sharma ji'
      }).entry;

      const payment = createEntry({
        type: 'payment',
        amount: 200,
        date: '2026-11-28',
        site: 'Sharma ji'
      }).entry;

      const entries = [work, payment];

      expect(totalEarned(entries)).toBe(350);
      expect(totalPayments(entries)).toBe(200);
      expect(totalAdvances(entries)).toBe(0);
      expect(totalReceived(entries)).toBe(200);
      expect(pending(entries)).toBe(150);

      const status = pendingStatus(entries);
      expect(status.state).toBe('owed_to_worker');
      expect(status.amount).toBe(150);
    });
  });

  describe('Multiple Workdays and Partial Payments', () => {
    it('aggregates multiple workdays and partial payments correctly', () => {
      const entries = [
        createEntry({ type: 'work', amount: 400, date: '2026-11-20' }).entry,
        createEntry({ type: 'work', amount: 450, date: '2026-11-21' }).entry,
        createEntry({ type: 'work', amount: 400, date: '2026-11-22' }).entry,
        createEntry({ type: 'payment', amount: 500, date: '2026-11-22' }).entry,
        createEntry({ type: 'payment', amount: 300, date: '2026-11-23' }).entry
      ];

      // Total earned: 400 + 450 + 400 = 1250
      expect(totalEarned(entries)).toBe(1250);
      // Total payments: 500 + 300 = 800
      expect(totalPayments(entries)).toBe(800);
      expect(totalReceived(entries)).toBe(800);
      // Pending: 1250 - 800 = 450
      expect(pending(entries)).toBe(450);
      expect(daysWorked(entries)).toBe(3);

      const status = pendingStatus(entries);
      expect(status.state).toBe('owed_to_worker');
      expect(status.amount).toBe(450);
    });
  });

  describe('Advances & Negative Pending Balance', () => {
    it('handles advance before any work: earned 0, advance 500 -> pending -500, state advance_outstanding. Then work 350 -> pending -150 without double counting', () => {
      // 1. Advance taken before any work
      const advance = createEntry({
        type: 'advance',
        amount: 500,
        date: '2026-11-25',
        note: 'Ration advance'
      }).entry;

      let entries = [advance];

      expect(totalEarned(entries)).toBe(0);
      expect(totalPayments(entries)).toBe(0);
      expect(totalAdvances(entries)).toBe(500);
      expect(totalReceived(entries)).toBe(500);
      expect(pending(entries)).toBe(-500);

      let status = pendingStatus(entries);
      expect(status.state).toBe('advance_outstanding');
      expect(status.amount).toBe(500);
      expect(status.rawAmount).toBe(-500);

      // 2. Worker performs work 350
      const work = createEntry({
        type: 'work',
        amount: 350,
        date: '2026-11-26'
      }).entry;

      entries = addEntry(entries, work);

      expect(totalEarned(entries)).toBe(350);
      expect(totalPayments(entries)).toBe(0);
      expect(totalAdvances(entries)).toBe(500);
      // Advances must not be double counted: totalReceived is still 500
      expect(totalReceived(entries)).toBe(500);
      // Pending: 350 - 500 = -150
      expect(pending(entries)).toBe(-150);

      status = pendingStatus(entries);
      expect(status.state).toBe('advance_outstanding');
      expect(status.amount).toBe(150);
      expect(status.rawAmount).toBe(-150);
    });

    it('settles cleanly when pending is exactly 0', () => {
      const entries = [
        createEntry({ type: 'work', amount: 600, date: '2026-11-25' }).entry,
        createEntry({ type: 'advance', amount: 200, date: '2026-11-25' }).entry,
        createEntry({ type: 'payment', amount: 400, date: '2026-11-26' }).entry
      ];

      expect(totalEarned(entries)).toBe(600);
      expect(totalReceived(entries)).toBe(600);
      expect(pending(entries)).toBe(0);

      const status = pendingStatus(entries);
      expect(status.state).toBe('settled');
      expect(status.amount).toBe(0);
      expect(status.rawAmount).toBe(0);
    });
  });

  describe('daysWorked and Same-Date Behaviour', () => {
    it('counts agreed days and prevents ordinary same-date entries from doubling', () => {
      const entries = [
        createEntry({
          id: 'agreed',
          type: 'work',
          amount: 3000,
          days: 6,
          rate: 500,
          date: '2026-11-27',
          site: 'Sharma ji',
        }).entry,
        createEntry({
          type: 'work',
          amount: 400,
          date: '2026-11-27',
          site: 'Sharma ji',
        }).entry,
        createEntry({
          type: 'work',
          amount: 500,
          date: '2026-11-28',
          site: 'Sharma ji',
        }).entry,
      ];

      expect(daysWorked(entries)).toBe(7);
      expect(daysWorked(entries, { site: 'Sharma ji' })).toBe(7);
    });

    it('counts two work entries on the same date as 1 day worked', () => {
      const entries = [
        createEntry({ type: 'work', amount: 250, date: '2026-11-27', note: 'Morning shift' }).entry,
        createEntry({ type: 'work', amount: 250, date: '2026-11-27', note: 'Evening overtime' }).entry
      ];

      expect(daysWorked(entries)).toBe(1);
      expect(totalEarned(entries)).toBe(500);
    });

    it('documents same-date different-site behavior: 1 distinct day across diary, filtered counts per site', () => {
      const morningSiteA = createEntry({
        type: 'work',
        amount: 300,
        date: '2026-11-27',
        site: 'Site Alpha',
        note: 'Morning shift'
      }).entry;

      const afternoonSiteB = createEntry({
        type: 'work',
        amount: 300,
        date: '2026-11-27',
        site: 'Site Beta',
        note: 'Afternoon shift'
      }).entry;

      const entries = [morningSiteA, afternoonSiteB];

      // Across the whole diary, the worker worked on 1 distinct calendar day
      expect(daysWorked(entries)).toBe(1);
      expect(totalEarned(entries)).toBe(600);

      // When filtered by Site Alpha: 1 day worked for Site Alpha, earned 300
      expect(daysWorked(entries, { site: 'Site Alpha' })).toBe(1);
      expect(totalEarned(entries, { site: 'Site Alpha' })).toBe(300);

      // When filtered by Site Beta: 1 day worked for Site Beta, earned 300
      expect(daysWorked(entries, { site: 'Site Beta' })).toBe(1);
      expect(totalEarned(entries, { site: 'Site Beta' })).toBe(300);

      // When filtered by a site with no work: 0 days worked
      expect(daysWorked(entries, { site: 'Site Gamma' })).toBe(0);
      expect(totalEarned(entries, { site: 'Site Gamma' })).toBe(0);
    });
  });

  describe('Update and Remove Entries', () => {
    it('updates a misheard amount and updates totals correctly', () => {
      const entry1 = createEntry({ type: 'work', amount: 350, date: '2026-11-20' }).entry;
      const entry2 = createEntry({ type: 'work', amount: 300, date: '2026-11-21' }).entry;
      let entries = [entry1, entry2];

      expect(totalEarned(entries)).toBe(650);

      // Correct entry1 amount from 350 to 550
      entries = updateEntry(entries, entry1.id, { amount: 550 });
      expect(totalEarned(entries)).toBe(850);
      expect(entries.find((e) => e.id === entry1.id).amount).toBe(550);
    });

    it('removes an entry and updates totals correctly', () => {
      const entry1 = createEntry({ type: 'work', amount: 350, date: '2026-11-20' }).entry;
      const entry2 = createEntry({ type: 'payment', amount: 200, date: '2026-11-21' }).entry;
      let entries = [entry1, entry2];

      expect(pending(entries)).toBe(150);

      // Remove payment
      entries = removeEntry(entries, entry2.id);
      expect(entries.length).toBe(1);
      expect(totalPayments(entries)).toBe(0);
      expect(pending(entries)).toBe(350);
    });
  });

  describe('Site Filter (Case-insensitive trimmed match)', () => {
    it('filters all selectors cleanly with case-insensitive and trimmed site names', () => {
      const e1 = createEntry({ type: 'work', amount: 500, date: '2026-11-20', site: 'Metro Station' }).entry;
      const e2 = createEntry({ type: 'payment', amount: 300, date: '2026-11-21', site: '  metro station  ' }).entry;
      const e3 = createEntry({ type: 'work', amount: 400, date: '2026-11-22', site: 'Hospital Project' }).entry;

      const entries = [e1, e2, e3];

      // Metro Station (mixed casing and whitespace in filter)
      const metroFilter = { site: '  mEtRo StAtIoN ' };
      expect(totalEarned(entries, metroFilter)).toBe(500);
      expect(totalPayments(entries, metroFilter)).toBe(300);
      expect(totalReceived(entries, metroFilter)).toBe(300);
      expect(pending(entries, metroFilter)).toBe(200);
      expect(daysWorked(entries, metroFilter)).toBe(1);

      // Hospital Project
      const hospitalFilter = { site: 'hospital project' };
      expect(totalEarned(entries, hospitalFilter)).toBe(400);
      expect(totalPayments(entries, hospitalFilter)).toBe(0);
      expect(pending(entries, hospitalFilter)).toBe(400);
    });

    it('combines Devanagari, Latin, and honorific variants of one contractor and excludes others', () => {
      const entries = [
        createEntry({ type: 'work', amount: 1000, date: '2026-11-25', site: 'Sharma ji' }).entry,
        createEntry({ type: 'work', amount: 500, date: '2026-11-26', site: 'शर्मा जी' }).entry,
        createEntry({ type: 'payment', amount: 400, date: '2026-11-27', site: 'Sharma' }).entry,
        createEntry({ type: 'advance', amount: 100, date: '2026-11-27', site: 'sharma jee' }).entry,
        createEntry({ type: 'work', amount: 700, date: '2026-11-28', site: 'Verma ji' }).entry,
        createEntry({ type: 'payment', amount: 200, date: '2026-11-28', site: 'वर्मा जी' }).entry,
      ];

      expect(totalEarned(entries, { site: 'शर्मा जी' })).toBe(1500);
      expect(totalReceived(entries, { site: 'शर्मा जी' })).toBe(500);
      expect(pending(entries, { site: 'शर्मा जी' })).toBe(1000);

      expect(totalEarned(entries, { site: 'Verma ji' })).toBe(700);
      expect(totalReceived(entries, { site: 'Verma ji' })).toBe(200);
      expect(pending(entries, { site: 'Verma ji' })).toBe(500);
    });
  });

  describe('Inclusive Date Range Filter', () => {
    it('includes both boundary dates and combines the range with the contractor filter', () => {
      const entries = [
        createEntry({ type: 'work', amount: 100, date: '2024-02-28', site: 'Sharma ji' }).entry,
        createEntry({ type: 'work', amount: 200, date: '2024-02-29', site: 'शर्मा जी' }).entry,
        createEntry({ type: 'payment', amount: 50, date: '2024-03-01', site: 'Sharma' }).entry,
        createEntry({ type: 'work', amount: 900, date: '2024-03-02', site: 'Sharma ji' }).entry,
        createEntry({ type: 'work', amount: 800, date: '2024-02-29', site: 'Verma ji' }).entry,
      ];
      const filter = {
        site: 'Sharma ji',
        dateRange: { start: '2024-02-29', end: '2024-03-01' },
      };

      expect(totalEarned(entries, filter)).toBe(200);
      expect(totalReceived(entries, filter)).toBe(50);
      expect(pending(entries, filter)).toBe(150);
      expect(daysWorked(entries, filter)).toBe(1);
    });

    it('returns no matches for an invalid or reversed range', () => {
      const entries = [
        createEntry({ type: 'work', amount: 100, date: '2024-02-29' }).entry,
      ];
      expect(totalEarned(entries, { dateRange: { start: '2024-03-01', end: '2024-02-29' } })).toBe(0);
      expect(totalEarned(entries, { dateRange: { start: '2024-02-29' } })).toBe(0);
    });
  });

  describe('Immutability and Sorting', () => {
    it('never mutates the original entries array on add, update, remove, or sort', () => {
      const originalEntry = createEntry({ type: 'work', amount: 400, date: '2026-11-20' }).entry;
      const initialList = Object.freeze([originalEntry]);

      // Add
      const newEntry = createEntry({ type: 'payment', amount: 200, date: '2026-11-21' }).entry;
      const addedList = addEntry(initialList, newEntry);
      expect(initialList.length).toBe(1);
      expect(addedList.length).toBe(2);

      // Update
      const updatedList = updateEntry(addedList, originalEntry.id, { amount: 500 });
      expect(addedList[0].amount).toBe(400);
      expect(updatedList[0].amount).toBe(500);

      // Remove
      const removedList = removeEntry(updatedList, originalEntry.id);
      expect(updatedList.length).toBe(2);
      expect(removedList.length).toBe(1);

      // Sort
      const unsorted = [
        createEntry({ type: 'work', amount: 100, date: '2026-11-15' }).entry,
        createEntry({ type: 'work', amount: 200, date: '2026-11-25' }).entry,
        createEntry({ type: 'work', amount: 300, date: '2026-11-20' }).entry
      ];
      const copy = [...unsorted];
      const sorted = sortedByDateDesc(unsorted);

      expect(unsorted).toEqual(copy);
      expect(sorted[0].date).toBe('2026-11-25');
      expect(sorted[1].date).toBe('2026-11-20');
      expect(sorted[2].date).toBe('2026-11-15');
    });
  });

  describe('Duplicate Detection (findPossibleDuplicate)', () => {
    it('compares days and rate for agreed work duplicates', () => {
      const existing = createEntry({
        type: 'work',
        amount: 3000,
        days: 6,
        rate: 500,
        date: '2026-11-28',
        site: 'Sharma ji',
      }).entry;
      expect(findPossibleDuplicate([existing], {
        type: 'work',
        amount: 3000,
        days: 6,
        rate: 500,
        date: '2026-11-28',
        site: 'शर्मा जी',
      })).toEqual(existing);
      expect(findPossibleDuplicate([existing], {
        type: 'work',
        amount: 3000,
        days: 5,
        rate: 600,
        date: '2026-11-28',
        site: 'Sharma ji',
      })).toBeNull();
    });
    it('returns matching entry for identical type, amount, date, and matching site variants or empty sites', () => {
      const existing = createEntry({
        type: 'work',
        amount: 500,
        date: '2026-11-28',
        site: 'Sharma ji',
      }).entry;
      const emptySiteExisting = createEntry({
        type: 'payment',
        amount: 300,
        date: '2026-11-28',
        site: '',
      }).entry;
      const entries = [existing, emptySiteExisting];

      expect(
        findPossibleDuplicate(entries, {
          type: 'work',
          amount: 500,
          date: '2026-11-28',
          site: 'शर्मा जी',
        })
      ).toEqual(existing);

      expect(
        findPossibleDuplicate(entries, {
          type: 'payment',
          amount: 300,
          date: '2026-11-28',
          site: '',
        })
      ).toEqual(emptySiteExisting);
    });

    it('returns null when type, amount, date, or contractor differs, or when ledger is empty', () => {
      const existing = createEntry({
        type: 'work',
        amount: 500,
        date: '2026-11-28',
        site: 'Sharma ji',
      }).entry;
      const entries = [existing];

      expect(findPossibleDuplicate([], { type: 'work', amount: 500, date: '2026-11-28', site: 'Sharma ji' })).toBeNull();
      expect(findPossibleDuplicate(entries, { type: 'payment', amount: 500, date: '2026-11-28', site: 'Sharma ji' })).toBeNull();
      expect(findPossibleDuplicate(entries, { type: 'work', amount: 600, date: '2026-11-28', site: 'Sharma ji' })).toBeNull();
      expect(findPossibleDuplicate(entries, { type: 'work', amount: 500, date: '2026-11-27', site: 'Sharma ji' })).toBeNull();
      expect(findPossibleDuplicate(entries, { type: 'work', amount: 500, date: '2026-11-28', site: 'Verma ji' })).toBeNull();
      expect(findPossibleDuplicate(entries, { type: 'work', amount: 500, date: '2026-11-28', site: '' })).toBeNull();
    });
  });

  describe('Hours Clear in updateEntry (Milestone 6)', () => {
    it('removes hours when explicitly cleared, keeps hours when updating other fields, and rejects invalid amounts', () => {
      const original = createEntry({
        type: 'work',
        amount: 500,
        date: '2026-11-28',
        site: 'शर्मा जी',
        hours: 8,
      }).entry;
      const entries = [original];

      // Updating other fields preserves hours
      const updatedAmount = updateEntry(entries, original.id, { amount: 650 });
      expect(updatedAmount[0].amount).toBe(650);
      expect(updatedAmount[0].hours).toBe(8);

      // Explicit hours clear removes the hours key
      const clearedHours = updateEntry(entries, original.id, { hours: null });
      expect('hours' in clearedHours[0]).toBe(false);
      expect(clearedHours[0].hours).toBeUndefined();
      expect(clearedHours[0].amount).toBe(500);

      // Invalid amount still rejects update and keeps original entry intact
      const invalidUpdate = updateEntry(entries, original.id, { amount: -50, hours: null });
      expect(invalidUpdate[0].amount).toBe(500);
      expect(invalidUpdate[0].hours).toBe(8);
    });
  });
});
