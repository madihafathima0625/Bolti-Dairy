import { describe, it, expect } from 'vitest';
import {
  buildFullStatementSummary,
  buildFullStatementDetails,
} from './fullStatement';
import {
  createEntry,
  totalEarned,
  totalPayments,
  totalAdvances,
  totalReceived,
  daysWorked,
  pendingStatus,
} from './ledger';

function entry(type, amount, date, site = '', createdAt = `${date}T12:00:00.000Z`) {
  const result = createEntry({ type, amount, date, site });
  if (!result.ok) throw new Error(result.error);
  return { ...result.entry, createdAt };
}

describe('full statement summary', () => {
  it('mentions recorded agreed rates neutrally and without averaging differing rates', () => {
    const entries = [
      createEntry({
        type: 'work', amount: 3000, days: 6, rate: 500,
        date: '2026-11-01', site: 'Sharma ji',
      }).entry,
      createEntry({
        type: 'work', amount: 2400, days: 4, rate: 600,
        date: '2026-11-02', site: 'Sharma ji',
      }).entry,
      entry('payment', 2000, '2026-11-03', 'Sharma ji'),
    ];
    const summary = buildFullStatementSummary(entries, { site: 'Sharma ji' });

    expect(summary.workDays).toBe(10);
    expect(summary.totalEarned).toBe(5400);
    expect(summary.spokenText).toContain('रोज़ की दरें दर्ज हैं');
    expect(summary.spokenText).toContain('500 और 600');
    expect(summary.spokenText).not.toMatch(/underpaid|cheated|कम वेतन|ठगा|कम भुगतान/i);
  });

  it('uses the ledger selectors for work-only totals and distinct work days', () => {
    const entries = [
      entry('work', 500, '2026-11-01', 'Sharma ji'),
      entry('work', 300, '2026-11-01', 'शर्मा जी'),
      entry('work', 400, '2026-11-03', 'Sharma ji'),
      entry('work', 900, '2026-11-02', 'Verma ji'),
    ];
    const summary = buildFullStatementSummary(entries, { site: 'शर्मा जी' });

    expect(summary.workDays).toBe(daysWorked(entries, { site: 'शर्मा जी' }));
    expect(summary.totalEarned).toBe(totalEarned(entries, { site: 'शर्मा जी' }));
    expect(summary.totalPayments).toBe(totalPayments(entries, { site: 'शर्मा जी' }));
    expect(summary.totalAdvances).toBe(totalAdvances(entries, { site: 'शर्मा जी' }));
    expect(summary.totalReceived).toBe(totalReceived(entries, { site: 'शर्मा जी' }));
    expect(summary.balance).toEqual(pendingStatus(entries, { site: 'शर्मा जी' }));
    expect(summary).toMatchObject({
      workDays: 2,
      totalEarned: 1200,
      totalPayments: 0,
      totalAdvances: 0,
      balance: { state: 'owed_to_worker', amount: 1200 },
      coveredRange: { start: '2026-11-01', end: '2026-11-03' },
      hasRecords: true,
    });
  });

  it('separates payments and advances, and reports settled and advance-outstanding balances', () => {
    const settledEntries = [
      entry('work', 800, '2026-11-01'),
      entry('payment', 500, '2026-11-02'),
      entry('advance', 300, '2026-11-03'),
    ];
    const settled = buildFullStatementSummary(settledEntries);
    expect(settled).toMatchObject({
      totalEarned: 800,
      totalPayments: 500,
      totalAdvances: 300,
      balance: { state: 'settled', rawAmount: 0 },
    });

    const overpaid = buildFullStatementSummary([
      ...settledEntries,
      entry('advance', 100, '2026-11-04'),
    ]);
    expect(overpaid.balance).toEqual({
      amount: 100,
      state: 'advance_outstanding',
      rawAmount: -100,
    });
  });

  it('filters both period boundaries inclusively and picks the last payment date, not an advance date', () => {
    const entries = [
      entry('work', 400, '2026-10-31'),
      entry('work', 500, '2026-11-01', 'Sharma ji'),
      entry('payment', 100, '2026-11-01', 'Sharma ji', '2026-11-01T10:00:00.000Z'),
      entry('payment', 200, '2026-11-02', 'Sharma ji', '2026-11-02T10:00:00.000Z'),
      entry('payment', 300, '2026-11-02', 'शर्मा जी', '2026-11-02T11:00:00.000Z'),
      entry('advance', 50, '2026-11-03'),
      entry('work', 600, '2026-11-03'),
    ];
    const summary = buildFullStatementSummary(entries, {
      site: 'Sharma ji',
      dateRange: { start: '2026-11-01', end: '2026-11-02' },
    });

    expect(summary).toMatchObject({
      totalEarned: 500,
      totalPayments: 600,
      totalAdvances: 0,
      lastPaymentDate: '2026-11-02',
      dateRange: { start: '2026-11-01', end: '2026-11-02' },
      coveredRange: { start: '2026-11-01', end: '2026-11-02' },
    });
    expect(summary.spokenText).toContain('आखिरी भुगतान 2 नवंबर 2026 को मिला।');
    expect(summary.spokenText).toContain('Sharma ji का हिसाब 1 नवंबर 2026 से 2 नवंबर 2026 तक।');
  });

  it('returns no-records text for an empty period or unknown contractor without inventing totals', () => {
    const entries = [entry('work', 700, '2026-11-01', 'Sharma ji')];
    const emptyPeriod = buildFullStatementSummary(entries, {
      dateRange: { start: '2026-10-01', end: '2026-10-31' },
    });
    const unknownSite = buildFullStatementSummary(entries, { site: 'Unknown ji' });

    expect(emptyPeriod.hasRecords).toBe(false);
    expect(emptyPeriod.totalEarned).toBe(0);
    expect(emptyPeriod.spokenText).toContain('इस अवधि में कोई रिकॉर्ड नहीं है');
    expect(unknownSite.hasRecords).toBe(false);
    expect(unknownSite.totalEarned).toBe(0);
    expect(unknownSite.spokenText).toContain('Unknown ji के लिए कोई रिकॉर्ड नहीं है');
  });

  it.each([
    {
      label: 'work only',
      entries: [entry('work', 500, '2026-11-01', 'शर्मा जी')],
      options: { site: 'शर्मा जी' },
      expected: [
        'शर्मा जी का हिसाब',
        'कुल कमाई 500 रुपये।',
        'आपको कुल 0 रुपये मिले।',
        'आपके ₹500 बाकी हैं।',
        'ठेकेदार को आपको ये पैसे देने हैं।',
        'आपने 1 दिन काम किया।',
        'ये आपके अपने दर्ज रिकॉर्ड हैं, किसी ने इनकी जाँच नहीं की।',
        'तारीख़ वार बताऊँ?',
      ],
    },
    {
      label: 'work, payment, and advance',
      entries: [
        entry('work', 800, '2026-11-01', 'शर्मा जी'),
        entry('payment', 500, '2026-11-02', 'शर्मा जी'),
        entry('advance', 300, '2026-11-03', 'शर्मा जी'),
      ],
      options: { site: 'शर्मा जी' },
      expected: [
        'शर्मा जी का हिसाब',
        'कुल कमाई 800 रुपये।',
        'आपको कुल 800 रुपये मिले।',
        'इनमें 300 रुपये एडवांस हैं।',
        'हिसाब पूरा है।',
        'कोई पैसा बाकी नहीं।',
        'आपने 1 दिन काम किया।',
        'आखिरी भुगतान 2 नवंबर 2026 को मिला।',
        'ये आपके अपने दर्ज रिकॉर्ड हैं, किसी ने इनकी जाँच नहीं की।',
        'तारीख़ वार बताऊँ?',
      ],
    },
    {
      label: 'advance outstanding',
      entries: [
        entry('work', 500, '2026-11-01'),
        entry('payment', 100, '2026-11-02'),
        entry('advance', 600, '2026-11-03'),
      ],
      options: {},
      expected: [
        'कुल कमाई 500 रुपये।',
        'आपको कुल 700 रुपये मिले।',
        'इनमें 600 रुपये एडवांस हैं।',
        'आपने ₹200 एडवांस ज़्यादा लिया है।',
        'ये आपकी आगे की कमाई से कटेगा।',
        'आपने 1 दिन काम किया।',
        'आखिरी भुगतान 2 नवंबर 2026 को मिला।',
        'ये आपके अपने दर्ज रिकॉर्ड हैं, किसी ने इनकी जाँच नहीं की।',
        'तारीख़ वार बताऊँ?',
      ],
    },
    {
      label: 'settled balance',
      entries: [
        entry('work', 500, '2026-11-01'),
        entry('payment', 300, '2026-11-02'),
        entry('advance', 200, '2026-11-03'),
      ],
      options: {},
      expected: [
        'कुल कमाई 500 रुपये।',
        'आपको कुल 500 रुपये मिले।',
        'इनमें 200 रुपये एडवांस हैं।',
        'हिसाब पूरा है।',
        'कोई पैसा बाकी नहीं।',
        'आपने 1 दिन काम किया।',
        'आखिरी भुगतान 2 नवंबर 2026 को मिला।',
        'ये आपके अपने दर्ज रिकॉर्ड हैं, किसी ने इनकी जाँच नहीं की।',
        'तारीख़ वार बताऊँ?',
      ],
    },
    {
      label: 'empty period',
      entries: [entry('work', 500, '2026-11-01')],
      options: { dateRange: { start: '2026-10-01', end: '2026-10-31' } },
      expected: [
        'आपका हिसाब',
        'इस अवधि में कोई रिकॉर्ड नहीं है।',
        'ये आपके अपने दर्ज रिकॉर्ड हैं, किसी ने इनकी जाँच नहीं की।',
        'तारीख़ वार बताऊँ?',
      ],
    },
    {
      label: 'unknown contractor',
      entries: [entry('work', 500, '2026-11-01', 'Verma ji')],
      options: { site: 'शर्मा जी' },
      expected: [
        'शर्मा जी का हिसाब अब तक।',
        'शर्मा जी के लिए कोई रिकॉर्ड नहीं है।',
        'ये आपके अपने दर्ज रिकॉर्ड हैं, किसी ने इनकी जाँच नहीं की।',
        'तारीख़ वार बताऊँ?',
      ],
    },
  ])('speaks ordered, short parts for $label', ({ entries, options, expected }) => {
    const summary = buildFullStatementSummary(entries, options);
    const positions = expected.map((fragment) =>
      summary.spokenParts.findIndex((part) => part.includes(fragment))
    );

    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(summary.spokenText).toBe(summary.spokenParts.join(' '));
    expect(summary.spokenParts.every((part) => part.trim().split(/\s+/).length <= 15)).toBe(true);
    if (!summary.hasRecords) {
      expect(summary.spokenParts.some((part) => /(?:\d+ रुपये|₹\d+)/.test(part))).toBe(false);
    }
  });

  it('reports at most five newest entries followed by the older-entry count', () => {
    const entries = Array.from({ length: 7 }, (_, index) => (
      entry('work', (index + 1) * 100, `2026-11-${String(index + 1).padStart(2, '0')}`)
    ));
    const summary = buildFullStatementSummary(entries);
    const details = buildFullStatementDetails(summary);

    expect(details.match(/ रुपये/g)).toHaveLength(5);
    expect(details.match(/ को काम: .*? रुपये।/g)).toHaveLength(5);
    expect(details.indexOf('7 नवंबर')).toBeLessThan(details.indexOf('6 नवंबर'));
    expect(details.indexOf('6 नवंबर')).toBeLessThan(details.indexOf('5 नवंबर'));
    expect(details).toContain('2 पुरानी एंट्री हैं');
    expect(details).toContain('पूरी सूची स्क्रीन पर है');
  });

  it('keeps wording neutral with the disclaimer immediately before the final offer', () => {
    const summary = buildFullStatementSummary([
      entry('work', 500, '2026-11-01'),
      entry('payment', 200, '2026-11-02'),
    ]);
    const empty = buildFullStatementSummary([]);
    const detail = buildFullStatementDetails(summary);
    const forbidden = /\b(?:verified|proof|evidence|cheated|underpaid)\b/i;

    expect(summary.spokenParts.at(-2)).toBe(
      'ये आपके अपने दर्ज रिकॉर्ड हैं, किसी ने इनकी जाँच नहीं की।'
    );
    expect(summary.spokenParts.at(-1)).toBe('तारीख़ वार बताऊँ?');
    expect(empty.spokenParts.at(-2)).toBe(
      'ये आपके अपने दर्ज रिकॉर्ड हैं, किसी ने इनकी जाँच नहीं की।'
    );
    expect(empty.spokenParts.at(-1)).toBe('तारीख़ वार बताऊँ?');
    expect(`${summary.spokenText} ${empty.spokenText} ${detail}`).not.toMatch(forbidden);
  });
});
