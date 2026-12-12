import { describe, it, expect, vi } from 'vitest';
import {
  normalize,
  normalizeRecognitionText,
  parseAmounts,
  parseConfirmation,
  parseUtterance,
  parseAgreedWorkDetails
} from './parser';

const FIXED_TODAY = '2026-11-28';

describe('Bolti Diary - Hindi Utterance Parser Module', () => {
  it('uses the device-local date when no today value is supplied', () => {
    const RealDate = Date;
    const fixedTime = RealDate.parse('2026-03-10T20:00:00.000Z');
    class DeviceLocalDate extends RealDate {
      constructor(...args) {
        super(...(args.length ? args : [fixedTime]));
      }
      getFullYear() {
        return 2026;
      }
      getMonth() {
        return 2;
      }
      getDate() {
        return 11;
      }
    }
    vi.stubGlobal('Date', DeviceLocalDate);

    try {
      expect(parseUtterance('आज 500 रुपये काम किया').date).toBe('2026-03-11');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe('agreed work days and rate', () => {
    it('recognizes day count in Hindi, Hinglish and English', () => {
      expect(parseAgreedWorkDetails('छह दिन काम किया')).toMatchObject({ days: 6, rate: null });
      expect(parseAgreedWorkDetails('6 din kaam kiya')).toMatchObject({ days: 6, rate: null });
      expect(parseAgreedWorkDetails('worked 6 days')).toMatchObject({ days: 6, rate: null });
    });

    it('recognizes explicit daily rate and does not reuse it as the total', () => {
      expect(parseAgreedWorkDetails('रोज़ 500')).toMatchObject({ days: null, rate: 500 });
      expect(parseAgreedWorkDetails('500 per day')).toMatchObject({ days: null, rate: 500 });
      expect(parseAgreedWorkDetails('दिन का 500')).toMatchObject({ days: null, rate: 500 });
    });

    it.each([
      ['रोज़ पाँच सौ', 500],
      ['रोज़ पांच सौ', 500],
      ['रोज़ डेढ़ सौ', 150],
      ['रोज़ तीन सौ पचास', 350],
      ['दिन के पाँच सौ', 500],
      ['रोज़ 500', 500],
    ])('parses complete daily rate phrase "%s"', (phrase, rate) => {
      expect(parseAgreedWorkDetails(phrase)).toMatchObject({ rate });
    });

    it('parses a Hindi number-word rate in an agreed-work utterance', () => {
      const utterance = 'शर्मा जी के यहाँ छह दिन काम किया रोज़ पाँच सौ';
      expect(parseAgreedWorkDetails(utterance)).toMatchObject({
        days: 6,
        rate: 500,
        total: null,
      });
      expect(parseUtterance(utterance, { today: FIXED_TODAY }))
        .toMatchObject({ intent: 'work', days: 6, rate: 500, amount: 3000 });
    });

    it('parses exact days/rate and missing-field flows', () => {
      expect(parseUtterance('छह दिन रोज़ 500 काम किया', { today: FIXED_TODAY }))
        .toMatchObject({ intent: 'work', days: 6, rate: 500, amount: 3000 });
      expect(parseUtterance('छह दिन काम किया', { today: FIXED_TODAY }))
        .toMatchObject({ intent: 'work', days: 6, rate: null, needsClarification: 'rate_missing' });
      expect(parseUtterance('रोज़ 500 काम किया', { today: FIXED_TODAY }))
        .toMatchObject({ intent: 'work', days: null, rate: 500, needsClarification: 'days_missing' });
    });

    it('computes even totals and asks for uneven totals', () => {
      expect(parseAgreedWorkDetails('छह दिन के तीन हज़ार')).toEqual({
        days: 6,
        rate: null,
        total: 3000,
      });
      expect(parseUtterance('छह दिन के तीन हज़ार', { today: FIXED_TODAY }))
        .toMatchObject({ intent: 'work', days: 6, rate: 500, amount: 3000 });
      expect(parseUtterance('छह दिन के दो हज़ार रुपये', { today: FIXED_TODAY }))
        .toMatchObject({ intent: 'work', days: 6, needsClarification: 'amount_days_division' });
    });

    it('keeps legacy dihadi and ordinary work phrases unchanged', () => {
      expect(parseUtterance('दिहाड़ी 500', { today: FIXED_TODAY }))
        .toMatchObject({ intent: 'work', amount: 500, days: null, rate: null });
      expect(parseUtterance('आज 500 रुपये काम किया', { today: FIXED_TODAY }))
        .toMatchObject({ intent: 'work', amount: 500, days: null, rate: null });
      expect(parseUtterance('8 घंटे काम किया 600 रुपये', { today: FIXED_TODAY }))
        .toMatchObject({ intent: 'work', amount: 600, hours: 8, days: null, rate: null });
    });
  });
  describe('normalize()', () => {
    it('handles NFC, lowercase Latin, Devanagari numerals, commas, and nukta variations', () => {
      // Nuktas: ज़->ज, ड़->ड, ढ़->ढ
      expect(normalize('मज़दूरी और दिहाड़ी')).toBe('मजदूरी और दिहाडी');
      expect(normalize('साढ़े तीन सौ')).toBe('साढे तीन सौ');
      expect(normalize('डेढ़ सौ')).toBe('डेढ सौ');

      // Chandrabindu / Anusvara: हाँ -> हां
      expect(normalize('हाँ ठीक है')).toBe('हां ठीक है');

      // Currency variations: रुपए / रुपया / रूपये -> रुपये
      expect(normalize('350 रुपए दिए')).toBe('350 रुपये दिए');
      expect(normalize('200 रुपया मिला')).toBe('200 रुपये मिला');
      expect(normalize('Rs. 500')).toBe('rs 500');

      // Devanagari digits to ASCII 0-9
      expect(normalize('१२०० रुपये')).toBe('1200 रुपये');
      expect(normalize('३५०')).toBe('350');

      // Commas inside numbers removed
      expect(normalize('₹1,200 दिए')).toBe('₹1200 दिए');
      expect(normalize('1,50,000')).toBe('150000');

      // Punctuation stripped while keeping ₹, alphanumeric, spaces
      expect(normalize('आज, शर्मा जी ने 500 रुपये दिए! क्या?')).toBe('आज शर्मा जी ने 500 रुपये दिए क्या');

      // Empty and null handling
      expect(normalize('')).toBe('');
      expect(normalize(null)).toBe('');
    });
  });

  describe('normalizeRecognitionText()', () => {
    it('normalizes only tested Latin variants of common Hindi action words', () => {
      expect(normalizeRecognitionText('Aaj Sharma ji site pe kaam kiya, 500 rupees'))
        .toBe('Aaj Sharma ji site pe काम किया, 500 rupees');
      expect(normalizeRecognitionText('Sharma ji ne 200 rupees diye'))
        .toBe('Sharma ji ne 200 rupees दिए');
      expect(normalizeRecognitionText('200 rupees mile'))
        .toBe('200 rupees मिले');
    });

    it('does not merge spaced digits or alter Hindi number words', () => {
      expect(normalizeRecognitionText('आज 5 00 रुपये')).toBe('आज 5 00 रुपये');
      expect(parseAmounts(normalizeRecognitionText('आज 5 00 रुपये'))).not.toContainEqual(
        expect.objectContaining({ value: 500 })
      );
      expect(parseUtterance('आज पाँच सौ रुपये काम किया', { today: FIXED_TODAY }))
        .toMatchObject({ intent: 'work', amount: 500, needsClarification: false });
    });

    it('parses normalized Latin action words without changing the amount', () => {
      expect(parseUtterance(
        normalizeRecognitionText('Aaj 500 rupees kaam kiya'),
        { today: FIXED_TODAY }
      )).toMatchObject({ intent: 'work', amount: 500, needsClarification: false });
      expect(parseUtterance(
        normalizeRecognitionText('Sharma ji ne 200 rupees diye'),
        { today: FIXED_TODAY }
      )).toMatchObject({ intent: 'payment', amount: 200, needsClarification: false });
    });
  });

  describe('parseAmounts() table-driven numbers and fractions', () => {
    const amountCases = [
      { text: '350', expected: 350, hasCurrency: false, unit: false },
      { text: '₹350', expected: 350, hasCurrency: true, unit: false },
      { text: '350 रुपये', expected: 350, hasCurrency: true, unit: false },
      { text: 'Rs 350', expected: 350, hasCurrency: true, unit: false },
      { text: 'rs. 350', expected: 350, hasCurrency: true, unit: false },
      { text: '₹1,200', expected: 1200, hasCurrency: true, unit: false },
      { text: '१२०० रुपये', expected: 1200, hasCurrency: true, unit: false },
      // Compound numbers
      { text: 'तीन सौ पचास रुपये', expected: 350, hasCurrency: true, unit: false },
      { text: 'बारह सौ रुपये', expected: 1200, hasCurrency: true, unit: false },
      { text: 'पंद्रह सौ रुपये', expected: 1500, hasCurrency: true, unit: false },
      { text: 'एक हज़ार दो सौ', expected: 1200, hasCurrency: false, unit: false },
      { text: 'दो हज़ार रुपये', expected: 2000, hasCurrency: true, unit: false },
      // Fractions
      { text: 'सवा सौ रुपये', expected: 125, hasCurrency: true, unit: false },
      { text: 'डेढ़ सौ रुपये', expected: 150, hasCurrency: true, unit: false },
      { text: 'ढाई सौ रुपये', expected: 250, hasCurrency: true, unit: false },
      { text: 'साढ़े तीन सौ रुपये', expected: 350, hasCurrency: true, unit: false },
      { text: 'डेढ़ हज़ार रुपये', expected: 1500, hasCurrency: true, unit: false },
      { text: 'ढाई हज़ार रुपये', expected: 2500, hasCurrency: true, unit: false },
      // Units check (should mark followedByUnit: true)
      { text: '8 घंटे', expected: 8, hasCurrency: false, unit: true },
      { text: '2 दिन', expected: 2, hasCurrency: false, unit: true },
      { text: '5 बजे', expected: 5, hasCurrency: false, unit: true }
    ];

    amountCases.forEach(({ text, expected, hasCurrency, unit }) => {
      it(`parses "${text}" -> ${expected} (hasCurrency: ${hasCurrency}, unit: ${unit})`, () => {
        const candidates = parseAmounts(text);
        expect(candidates).toHaveLength(1);
        expect(candidates[0].value).toBe(expected);
        expect(Number.isInteger(candidates[0].value)).toBe(true);
        expect(candidates[0].hasCurrencyWord).toBe(hasCurrency);
        expect(candidates[0].followedByUnit).toBe(unit);
      });
    });
  });

  describe('parseConfirmation()', () => {
    const yesPhrases = [
      'हाँ', 'हां', 'हा', 'हान', 'haan', 'han', 'ha', 'haa',
      'जी', 'जी हाँ', 'जी हां', 'हाँ जी', 'हां जी',
      'ठीक', 'ठीक है', 'ठीक है जी', 'सही', 'सही है',
      'बिल्कुल', 'बिलकुल', 'पक्का', 'ओके', 'ओके जी',
      'ok', 'okay', 'yes', 'yep', 'yup',
      'कर दो', 'करदो', 'कर दीजिए', 'दर्ज करो', 'दर्ज कर दो', 'दर्ज करें',
      'सेव', 'save', 'हो गया', 'चलेगा', 'चलो', 'अच्छा', 'अच्छा जी',
      'हाँ भैया', 'okay सर',
    ];
    const noPhrases = [
      'नहीं', 'नही', 'नहि', 'नही जी', 'नहीं जी', 'जी नहीं', 'जी नही',
      'ना', 'ना ना', 'नाही', 'नइ', 'नई', 'nahi', 'nahin', 'nhi', 'nahi ji',
      'na', 'no', 'nope', 'मत', 'मत करो', 'मत करना', 'रहने दो', 'छोड़ो',
      'छोड़ दो', 'गलत', 'ग़लत', 'गलत है', 'रद्द', 'रद्द करो', 'कैंसिल',
      'cancel', 'बंद करो', 'नहीं भाई',
    ];

    it.each(yesPhrases)('recognizes affirmative phrase "%s"', (text) => {
      expect(parseConfirmation(text)).toBe('yes');
    });

    it.each(noPhrases)('recognizes negative phrase "%s"', (text) => {
      expect(parseConfirmation(text)).toBe('no');
    });

    it.each([
      ['ठीक नहीं', 'no'],
      ['हाँ नहीं', 'no'],
      ['सही नहीं है', 'no'],
      ['पता नहीं क्या', 'no'],
      ['बनाना', 'unclear'],
      ['रहा', 'unclear'],
      ['नमस्ते', 'unclear'],
      ['शायद', 'unclear'],
      ['सोचता हूँ', 'unclear'],
      ['', 'unclear'],
    ])('evaluates mixed/unclear reply "%s"', (text, expected) => {
      expect(parseConfirmation(text)).toBe(expected);
    });
  });

  describe('parseUtterance() - Required Core Specs (Today fixed to 2026-11-28)', () => {
    it('parses work statement with site and amount: "आज शर्मा जी के साइट पे काम किया, 350 रुपये"', () => {
      const res = parseUtterance('आज शर्मा जी के साइट पे काम किया, 350 रुपये', { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.amount).toBe(350);
      expect(res.site).toBe('शर्मा जी');
      expect(res.date).toBe('2026-11-28');
      expect(res.needsClarification).toBe(false);
    });

    it('parses payment statement: "शर्मा जी ने 200 रुपये दिए"', () => {
      const res = parseUtterance('शर्मा जी ने 200 रुपये दिए', { today: FIXED_TODAY });
      expect(res.intent).toBe('payment');
      expect(res.amount).toBe(200);
      expect(res.site).toBe('शर्मा जी');
      expect(res.date).toBe('2026-11-28');
      expect(res.warnings).toContain('date_defaulted_today');
      expect(res.needsClarification).toBe(false);
    });

    it.each([
      'दिहाड़ी 350 रुपये मिले',
      'दिहाड़ी मिली 350',
      'आज की दिहाड़ी 350 मिली',
      'दिहाड़ी बन गई 350',
      'मज़दूरी 350 रुपये मिले',
      'काम 350 मिले',
    ])('treats wage/day-work phrases as work: "%s"', (phrase) => {
      const res = parseUtterance(phrase, { today: '2026-11-28' });
      expect(res).toMatchObject({
        intent: 'work',
        amount: 350,
        needsClarification: false,
      });
    });

    it.each([
      ['500 मिले', 'payment', false],
      ['शर्मा जी से 500 मिले', 'payment', false],
      ['काम नहीं मिला', 'unknown', 'intent_unclear'],
      ['मैंने 200 दिए', 'unknown', 'direction_unclear'],
      ['500 एडवांस मिले', 'advance', false],
    ])('preserves payment direction and negation for "%s"', (phrase, intent, clarification) => {
      const res = parseUtterance(phrase, { today: '2026-11-28' });
      expect(res.intent).toBe(intent);
      expect(res.needsClarification).toBe(clarification);
      if (intent === 'payment' || intent === 'advance') {
        expect(res.amount).toBe(500);
      }
    });

    it('resolves work and received cues to work while retaining hours: "आज 8 घंटे काम किया, 700 रुपये मिले"', () => {
      const res = parseUtterance('आज 8 घंटे काम किया, 700 रुपये मिले', { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.needsClarification).toBe(false);
      expect(res.hours).toBe(8);
      expect(res.amount).toBe(700);
      expect(res.date).toBe('2026-11-28');
    });

    it('parses yesterday date with warning: "कल 400 रुपये की दिहाड़ी की"', () => {
      const res = parseUtterance('कल 400 रुपये की दिहाड़ी की', { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.amount).toBe(400);
      expect(res.date).toBe('2026-11-27');
      expect(res.warnings).toContain('date_assumed_yesterday');
      expect(res.needsClarification).toBe(false);
    });

    it('parses advance cue winning over payment cue: "डेढ़ सौ रुपये एडवांस मिले"', () => {
      const res = parseUtterance('डेढ़ सौ रुपये एडवांस मिले', { today: FIXED_TODAY });
      expect(res.intent).toBe('advance');
      expect(res.amount).toBe(150);
      expect(res.needsClarification).toBe(false);
    });

    it('parses currency symbols and Devanagari numerals: "₹1,200 दिए" and "१२०० रुपये दिए"', () => {
      const res1 = parseUtterance('₹1,200 दिए', { today: FIXED_TODAY });
      expect(res1.intent).toBe('payment');
      expect(res1.amount).toBe(1200);

      const res2 = parseUtterance('१२०० रुपये दिए', { today: FIXED_TODAY });
      expect(res2.intent).toBe('payment');
      expect(res2.amount).toBe(1200);
    });

    it('parses compound number words: "बारह सौ रुपये मिले"', () => {
      const res = parseUtterance('बारह सौ रुपये मिले', { today: FIXED_TODAY });
      expect(res.intent).toBe('payment');
      expect(res.amount).toBe(1200);
      expect(res.needsClarification).toBe(false);
    });

    it('requests clarification when amount is missing: "आज काम किया"', () => {
      const res = parseUtterance('आज काम किया', { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.amount).toBeNull();
      expect(res.needsClarification).toBe('amount_missing');
    });

    it('requests clarification when multiple distinct amounts appear: "300 या 400 रुपये की दिहाड़ी"', () => {
      const res = parseUtterance('300 या 400 रुपये की दिहाड़ी', { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.amount).toBeNull();
      expect(res.needsClarification).toBe('amount_multiple');
    });

    it('parses the four query phrasings cleanly with no amount needed', () => {
      // 1. query_earned
      const qEarned = parseUtterance('कुल कमाई कितनी हुई', { today: FIXED_TODAY });
      expect(qEarned.intent).toBe('query_earned');
      expect(qEarned.amount).toBeNull();
      expect(qEarned.needsClarification).toBe(false);

      // 2. query_received
      const qReceived = parseUtterance('कितने पैसे मिले', { today: FIXED_TODAY });
      expect(qReceived.intent).toBe('query_received');
      expect(qReceived.amount).toBeNull();
      expect(qReceived.needsClarification).toBe(false);

      // 3. query_pending
      const qPending1 = parseUtterance('मेरे कितने पैसे बाकी हैं', { today: FIXED_TODAY });
      expect(qPending1.intent).toBe('query_pending');
      expect(qPending1.amount).toBeNull();
      expect(qPending1.needsClarification).toBe(false);

      const qPending2 = parseUtterance('कितने पैसे बाकी', { today: FIXED_TODAY });
      expect(qPending2.intent).toBe('query_pending');

      // 4. query_days
      const qDays = parseUtterance('कितने दिन काम किया', { today: FIXED_TODAY });
      expect(qDays.intent).toBe('query_days');
      expect(qDays.amount).toBeNull();
      expect(qDays.needsClarification).toBe(false);
    });

    it('handles empty string, null and gibberish without crashing', () => {
      const emptyRes = parseUtterance('', { today: FIXED_TODAY });
      expect(emptyRes.intent).toBe('unknown');
      expect(emptyRes.amount).toBeNull();
      expect(emptyRes.needsClarification).toBe('intent_unclear');

      const nullRes = parseUtterance(null, { today: FIXED_TODAY });
      expect(nullRes.intent).toBe('unknown');
      expect(nullRes.needsClarification).toBe('intent_unclear');

      const gibberishRes = parseUtterance('qwerty zxcvb 987654???', { today: FIXED_TODAY });
      expect(gibberishRes.intent).toBe('unknown');
      expect(gibberishRes.needsClarification).toBe('intent_unclear');
    });
  });

  describe('parseUtterance() - 12 Additional Realistic Variants', () => {
    it('1. Mixed Hindi-English line: "Aaj Sharma ji site pe full day kaam kiya, 600 rupees"', () => {
      const res = parseUtterance('Aaj Sharma ji site pe full day kaam kiya, 600 rupees', { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.amount).toBe(600);
      expect(res.site).toBe('Sharma ji');
      expect(res.date).toBe('2026-11-28');
      expect(res.needsClarification).toBe(false);
    });

    it('2. Hinglish advance: "Contractor ne 500 advance diya"', () => {
      const res = parseUtterance('Contractor ne 500 advance diya', { today: FIXED_TODAY });
      expect(res.intent).toBe('advance');
      expect(res.amount).toBe(500);
      expect(res.needsClarification).toBe(false);
    });

    it('3. Two days ago (परसों) date: "परसों 500 रुपये मजदूरी की"', () => {
      const res = parseUtterance('परसों 500 रुपये मजदूरी की', { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.amount).toBe(500);
      expect(res.date).toBe('2026-11-26');
      expect(res.warnings).toContain('date_assumed_past');
    });

    it('4. Days ago relative date: "तीन दिन पहले 450 रुपये की दिहाड़ी की"', () => {
      const res = parseUtterance('तीन दिन पहले 450 रुपये की दिहाड़ी की', { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.amount).toBe(450);
      expect(res.date).toBe('2026-11-25');
    });

    it('5. Large amount warning (> 50,000): "ठेकेदार ने 60000 रुपये दिए"', () => {
      const res = parseUtterance('ठेकेदार ने 60000 रुपये दिए', { today: FIXED_TODAY });
      expect(res.intent).toBe('payment');
      expect(res.amount).toBe(60000);
      expect(res.warnings).toContain('large_amount');
    });

    it('6. Bare number with no currency word warning: "आज काम किया 400"', () => {
      const res = parseUtterance('आज काम किया 400', { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.amount).toBe(400);
      expect(res.warnings).toContain('no_currency_word');
    });

    it('7. Fraction ढाई सौ (250): "ढाई सौ रुपये पेशगी ली"', () => {
      const res = parseUtterance('ढाई सौ रुपये पेशगी ली', { today: FIXED_TODAY });
      expect(res.intent).toBe('advance');
      expect(res.amount).toBe(250);
    });

    it('8. Fraction सवा सौ (125): "सवा सौ रुपये दिए"', () => {
      const res = parseUtterance('सवा सौ रुपये दिए', { today: FIXED_TODAY });
      expect(res.intent).toBe('payment');
      expect(res.amount).toBe(125);
    });

    it('9. Compound thousands fraction: "ढाई हजार रुपये मिले"', () => {
      const res = parseUtterance('ढाई हजार रुपये मिले', { today: FIXED_TODAY });
      expect(res.intent).toBe('payment');
      expect(res.amount).toBe(2500);
    });

    it('10. Contractor name with "ने": "रमेश ठेकेदार ने 1000 रुपये दिए"', () => {
      const res = parseUtterance('रमेश ठेकेदार ने 1000 रुपये दिए', { today: FIXED_TODAY });
      expect(res.intent).toBe('payment');
      expect(res.amount).toBe(1000);
      expect(res.site).toBe('रमेश ठेकेदार');
    });

    it('11. Sector site with address number: "सेक्टर 62 साइट पे काम किया, 500 रुपये"', () => {
      const res = parseUtterance('सेक्टर 62 साइट पे काम किया, 500 रुपये', { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.amount).toBe(500);
      expect(res.site).toBe('सेक्टर 62');
      expect(res.needsClarification).toBe(false);
    });

    it('12. Workday with hours: "आज 10 घंटे काम किया, 650 रुपये"', () => {
      const res = parseUtterance('आज 10 घंटे काम किया, 650 रुपये', { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.hours).toBe(10);
      expect(res.amount).toBe(650);
      expect(res.needsClarification).toBe(false);
    });
  });

  describe('parseUtterance() - Contractor / Site-scoped queries (Milestone 2)', () => {
    it.each([
      // query_pending (Hindi, Hinglish, English)
      ['शर्मा जी का कितना बाकी है?', 'query_pending', 'शर्मा जी'],
      ['रमेश ठेकेदार के कितने पैसे बाकी हैं?', 'query_pending', 'रमेश ठेकेदार'],
      ['Sharma ji ka kitna baaki hai', 'query_pending', 'Sharma ji'],
      ['how much does Sharma ji owe me', 'query_pending', 'Sharma ji'],
      // query_earned (Hindi, Hinglish, English)
      ['शर्मा जी के यहाँ कितनी कमाई हुई?', 'query_earned', 'शर्मा जी'],
      ['Sharma ji ke yahan kitni kamai hui', 'query_earned', 'Sharma ji'],
      ['how much did I earn from Verma ji?', 'query_earned', 'Verma ji'],
      // query_received (Hindi, Hinglish, English)
      ['शर्मा जी से कितने पैसे मिले?', 'query_received', 'शर्मा जी'],
      ['Sharma ji ne kitne paise diye?', 'query_received', 'Sharma ji'],
      ['how much did Verma pay me?', 'query_received', 'Verma'],
      // query_days (Hindi, Hinglish, English)
      ['शर्मा जी के यहाँ कितने दिन काम किया?', 'query_days', 'शर्मा जी'],
      ['Verma ji ke yahan kitne din kaam kiya', 'query_days', 'Verma ji'],
      ['how many days did I work at Site Alpha?', 'query_days', 'Site Alpha'],
    ])('extracts site for query "%s" -> %s (%s)', (text, expectedIntent, expectedSite) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe(expectedIntent);
      expect(res.site).toBe(expectedSite);
      expect(res.needsClarification).toBe(false);
    });

    it.each([
      ['कुल कमाई कितनी हुई', 'query_earned'],
      ['how much did I earn', 'query_earned'],
      ['कितने पैसे मिले', 'query_received'],
      ['how much payment received', 'query_received'],
      ['मेरे कितने पैसे बाकी हैं', 'query_pending'],
      ['kitna baaki hai', 'query_pending'],
      ['कितने दिन काम किया', 'query_days'],
      ['how many days did I work', 'query_days'],
    ])('returns null site for general query "%s" (%s)', (text, expectedIntent) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe(expectedIntent);
      expect(res.site).toBeNull();
      expect(res.needsClarification).toBe(false);
    });
  });

  describe('M8 period-aware financial queries', () => {
    it.each([
      ['पिछले हफ्ते शर्मा जी की कमाई कितनी हुई?', 'query_earned', 'शर्मा जी'],
      ['pichhle hafte Sharma ji ki kitni kamai hui', 'query_earned', 'Sharma ji'],
      ['how much did I earn from Sharma ji last week', 'query_earned', 'Sharma ji'],
      ['इस महीने शर्मा जी से कितने पैसे मिले?', 'query_received', 'शर्मा जी'],
      ['iss mahine Sharma ji se kitne paise mile', 'query_received', 'Sharma ji'],
      ['how much did Sharma ji pay me this month', 'query_received', 'Sharma ji'],
      ['पिछले महीने शर्मा जी का कितना बाकी है?', 'query_pending', 'शर्मा जी'],
      ['pichhle mahine Sharma ji ka kitna baaki hai', 'query_pending', 'Sharma ji'],
      ['how much is pending from Sharma ji last month', 'query_pending', 'Sharma ji'],
      ['इस हफ्ते शर्मा जी के यहाँ कितने दिन काम किया?', 'query_days', 'शर्मा जी'],
      ['iss hafte Sharma ji ke yahan kitne din kaam kiya', 'query_days', 'Sharma ji'],
      ['how many days did I work at Sharma ji this week', 'query_days', 'Sharma ji'],
      ['पिछले महीने शर्मा जी से पिछली बार कितना एडवांस लिया?', 'query_last_advance', 'शर्मा जी'],
      ['pichhle mahine pichhli baar Sharma ji se kitna advance liya', 'query_last_advance', 'Sharma ji'],
      ['what was my last advance from Sharma ji last month', 'query_last_advance', 'Sharma ji'],
      ['पिछले महीने किस ठेकेदार से सबसे ज्यादा बाकी है?', 'query_ranking', null],
      ['last month kis thekedar se sabse zyada baaki', 'query_ranking', null],
      ['which contractor has the most pending this month', 'query_ranking', null],
      ['शर्मा जी के यहाँ किस ठेकेदार से सबसे ज्यादा बाकी पिछले महीने?', 'query_ranking', 'शर्मा जी'],
      ['Sharma ji ke yahan kis thekedar se sabse zyada baaki last month', 'query_ranking', 'Sharma ji'],
      ['which contractor has most pending for Sharma ji last month', 'query_ranking', 'Sharma ji'],
    ])('parses "%s" as %s for site %s', (text, intent, site) => {
      const result = parseUtterance(text, { today: FIXED_TODAY });
      expect(result.intent).toBe(intent);
      expect(result.site).toBe(site);
      expect(result.needsClarification).toBe(false);
      if (text.match(/हफ्ते|hafte|week|महीने|mahine|month/)) {
        expect(result.dateRange).toBeTruthy();
      }
    });

    it.each(['how much did I earn this year', 'how much did I earn tomorrow'])(
      'asks for an unsupported explicit period instead of silently using all records: %s',
      (text) => {
        const result = parseUtterance(text, { today: FIXED_TODAY });
        expect(result.intent).toBe('query_earned');
        expect(result.dateRange).toBeNull();
        expect(result.needsClarification).toBe('period_unknown');
      }
    );
  });

  describe('M9 full-statement query intent', () => {
    it.each([
      ['शर्मा जी का पूरा हिसाब बताओ', 'शर्मा जी', null],
      ['Sharma ji ka poora hisaab', 'Sharma ji', null],
      ['पिछले महीने का हिसाब बताओ', null, { start: '2026-10-01', end: '2026-10-31' }],
      ['Sharma ji ka poora hisaab pichhle mahine', 'Sharma ji', { start: '2026-10-01', end: '2026-10-31' }],
      ['full statement', null, null],
    ])('parses "%s" with optional site and period', (text, site, dateRange) => {
      const result = parseUtterance(text, { today: FIXED_TODAY });
      expect(result.intent).toBe('query_full_statement');
      expect(result.site).toBe(site);
      expect(result.dateRange || null).toEqual(dateRange);
      expect(result.needsClarification).toBe(false);
    });
  });

  describe('Milestone 3: amounts', () => {
    it.each([
      ['आज 500 रुपये काम किया', 500, false],
      ['aaj 500 rupaye kaam kiya', 500, false],
      ['worked today, 500 rupees', 500, false],
      ['काम किया 1000', 1000, false],
      ['काम किया एक हज़ार', 1000, false],
      ['काम किया ek hazaar', 1000, false],
      ['काम किया 2 हज़ार 500', 2500, false],
      ['काम किया dhai hazaar', 2500, false],
      ['काम किया डेढ़ हज़ार', 1500, false],
      ['काम किया dedh hazaar', 1500, false],
      ['काम किया साढ़े तीन हज़ार', 3500, false],
      ['काम किया 5k', 5000, false],
      ['काम किया ढाई सौ', 250, false],
      ['काम किया dhai sau', 250, false],
      ['काम किया डेढ़ सौ', 150, false],
      ['काम किया paune do sau', 175, false],
      ['काम किया सवा सौ', 125, false],
      ['काम किया 1 लाख', 100000, true],
      ['काम किया ek lakh', 100000, true],
      ['काम किया डेढ़ लाख', 150000, true],
      ['काम किया 1.5 lakh', 150000, true],
      ['काम किया 1,200', 1200, false],
      ['काम किया ₹800', 800, false],
      ['काम किया Rs 800', 800, false],
      ['काम किया 800/-', 800, false],
      ['काम किया ५००', 500, false],
      ['काम किया १२००', 1200, false],
      ['काम किया तीन सौ पचास', 350, false],
      ['काम किया teen sau pachas', 350, false],
      ['काम किया दो हज़ार पाँच सौ', 2500, false],
      ['आज 1,00,000 रुपये काम किया', 100000, true],
    ])('parses "%s" as integer %i (largeAmount=%s)', (text, expectedAmount, expectLarge) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.amount).toBe(expectedAmount);
      expect(Number.isInteger(res.amount)).toBe(true);
      expect(res.needsClarification).toBe(false);
      if (expectLarge) {
        expect(res.warnings).toContain('large_amount');
      } else {
        expect(res.warnings).not.toContain('large_amount');
      }
    });

    it.each([
      'काम किया 0 रुपये',
      'काम किया -500',
      'काम किया रुपये',
    ])('rejects zero, negative, or missing amount in "%s" with amount_missing', (text) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.amount).toBeNull();
      expect(res.needsClarification).toBe('amount_missing');
    });
  });

  describe('Milestone 3: hours-vs-amount', () => {
    it.each([
      ['8 घंटे काम किया 600 रुपये', 8, 600],
      ['worked 8 hours for 600', 8, 600],
    ])('does not treat hours as money in "%s"', (text, expectedHours, expectedAmount) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.hours).toBe(expectedHours);
      expect(res.amount).toBe(expectedAmount);
      expect(res.needsClarification).toBe(false);
    });
  });

  describe('Milestone 3: dates-vs-amount', () => {
    it.each([
      ['आज की तारीख क्या है', 'unknown', FIXED_TODAY],
      ['शर्मा जी से कितना बाकी', 'query_pending', FIXED_TODAY],
      ['15 तारीख को शर्मा जी से कितना मिला', 'query_received', '2026-11-15'],
    ])('does not turn "%s" into a missing-date clarification', (text, expectedIntent, expectedDate) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe(expectedIntent);
      expect(res.date).toBe(expectedDate);
      expect(res.needsClarification).not.toBe('date_missing');
    });

    it.each([
      ['पंद्रह तारीख को 500 मिले', '2026-11-15'],
      ['पन्द्रह तारीख को 500 मिले', '2026-11-15'],
      ['15वीं तारीख को 500 मिले', '2026-11-15'],
      ['15th को 500 मिले', '2026-11-15'],
      ['15 तारीख को 500 मिले', '2026-11-15'],
    ])('resolves ordinal date "%s" to %s', (text, expectedDate) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe('payment');
      expect(res.amount).toBe(500);
      expect(res.date).toBe(expectedDate);
      expect(res.needsClarification).toBe(false);
    });

    it.each([
      'उस तारीख को 500 मिले',
      'बत्तीस तारीख को 500 मिले',
    ])('asks for a date when "%s" has no valid day number', (text) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe('payment');
      expect(res.amount).toBeNull();
      expect(res.date).toBeNull();
      expect(res.needsClarification).toBe('date_missing');
    });

    it.each([
      ['15 तारीख को 500 रुपये मिले', 'payment', 500, '2026-11-15'],
      ['kal 500 mile', 'payment', 500, '2026-11-27'],
    ])('does not treat calendar date numbers as money in "%s"', (text, expectedIntent, expectedAmount, expectedDate) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe(expectedIntent);
      expect(res.amount).toBe(expectedAmount);
      expect(res.date).toBe(expectedDate);
      expect(res.days).toBeNull();
      expect(res.needsClarification).toBe(false);
    });

    it.each([
      ['15 तारीख को 500 मिले', FIXED_TODAY, 'payment', 500, '2026-11-15'],
      ['28 तारीख को 500 मिले', FIXED_TODAY, 'payment', 500, '2026-11-28'],
      ['30 तारीख को 500 मिले', FIXED_TODAY, 'payment', 500, '2026-10-30'],
      ['15 तारीख को काम किया 500', FIXED_TODAY, 'work', 500, '2026-11-15'],
      ['15 tarikh ko 500 mile', FIXED_TODAY, 'payment', 500, '2026-11-15'],
      ['15 tareekh ko 500 mile', FIXED_TODAY, 'payment', 500, '2026-11-15'],
      ['31 तारीख को 500 मिले', '2026-12-01', 'payment', 500, '2026-10-31'],
    ])('resolves "%s" (today=%s) to %s %i on %s', (text, todayStr, expectedIntent, expectedAmount, expectedDate) => {
      const res = parseUtterance(text, { today: todayStr });
      expect(res.intent).toBe(expectedIntent);
      expect(res.amount).toBe(expectedAmount);
      expect(res.date).toBe(expectedDate);
      expect(res.days).toBeNull();
      expect(res.warnings).not.toContain('date_defaulted_today');
      expect(res.needsClarification).toBe(false);
    });

    it.each([
      ['0 तारीख को 500 मिले', FIXED_TODAY],
      ['32 तारीख को 500 मिले', FIXED_TODAY],
      ['32 tarikh ko 500 mile', FIXED_TODAY],
    ])('flags invalid day in "%s" as date_missing without defaulting to today', (text, todayStr) => {
      const res = parseUtterance(text, { today: todayStr });
      expect(res.date).toBeNull();
      expect(res.warnings).not.toContain('date_defaulted_today');
      expect(res.needsClarification).toBe('date_missing');
    });
  });

  describe('Milestone 3: multiple-amounts', () => {
    it('requests clarification for "500 काम और 200 मिले" instead of guessing', () => {
      const res = parseUtterance('500 काम और 200 मिले', { today: FIXED_TODAY });
      expect(res.amount).toBeNull();
      expect(res.needsClarification).toBe('amount_multiple');
    });
  });

  describe('Milestone 3: intent', () => {
    it.each([
      ['काम किया', 'work', null, 'amount_missing'],
      ['kaam kiya', 'work', null, 'amount_missing'],
      ['dihaadi', 'work', null, 'amount_missing'],
      ['दिहाड़ी बनी', 'work', null, 'amount_missing'],
      ['I worked', 'work', null, 'amount_missing'],
      ['mazdoori 500', 'work', 500, false],
      ['मिले', 'payment', null, 'amount_missing'],
      ['mile', 'payment', null, 'amount_missing'],
      ['दिए', 'payment', null, 'amount_missing'],
      ['diye', 'payment', null, 'amount_missing'],
      ['paid me', 'payment', null, 'amount_missing'],
      ['received', 'payment', null, 'amount_missing'],
      ['payment mili', 'payment', null, 'amount_missing'],
      ['paisa mila', 'payment', null, 'amount_missing'],
      ['एडवांस', 'advance', null, 'amount_missing'],
      ['advance liya', 'advance', null, 'amount_missing'],
      ['पेशगी', 'advance', null, 'amount_missing'],
      ['udhaar liya', 'advance', null, 'amount_missing'],
      ['ठेकेदार ने 200 दिए', 'payment', 200, false],
    ])('classifies "%s" -> %s (amount=%s, clarify=%s)', (text, intent, amount, clarify) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe(intent);
      expect(res.amount).toBe(amount);
      expect(res.needsClarification).toBe(clarify);
    });

    it('resolves Hindi work and received cues to work', () => {
      const res = parseUtterance('आज 500 मिले काम के', { today: FIXED_TODAY });
      expect(res.intent).toBe('work');
      expect(res.amount).toBe(500);
      expect(res.needsClarification).toBe(false);
    });

    it('keeps mixed English work and payment wording ambiguous', () => {
      const res = parseUtterance('got 500 for work', { today: FIXED_TODAY });
      expect(res.intent).toBe('ambiguous');
      expect(res.amount).toBeNull();
      expect(res.needsClarification).toBe('intent_ambiguous');
    });

    it.each([
      'आज काम नहीं किया',
      "didn't get paid",
      'मेरा फ़ोन नंबर 9876543210 है',
      'तीन दिन से काम नहीं मिला',
      'तीन दिन काम नहीं मिला',
      '500 नहीं मिले',
      'पैसे नहीं मिले',
    ])('does not create a ledger draft for negated or unrelated speech "%s"', (text) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(['work', 'payment', 'advance']).not.toContain(res.intent);
      expect(res.intent).toBe('unknown');
      expect(res.amount).toBeNull();
      expect(res.needsClarification).toBe('intent_unclear');
    });

    it.each([
      ['6 din kaam kiya 500 per day', 'work', 3000, FIXED_TODAY],
      ['शर्मा जी ने 500 एडवांस दिए', 'advance', 500, FIXED_TODAY],
      ['15 तारीख को 500 मिले', 'payment', 500, '2026-11-15'],
      ['आज शर्मा जी के यहाँ काम किया 350', 'work', 350, FIXED_TODAY],
    ])('preserves positive parsing with date for "%s"', (text, expectedIntent, expectedAmount, expectedDate) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe(expectedIntent);
      expect(res.amount).toBe(expectedAmount);
      expect(res.date).toBe(expectedDate);
      expect(res.needsClarification).toBe(false);
    });

    it.each([
      'मैंने 200 दिए',
      'main ne 200 diye',
      'maine 200 diye',
      'I gave 200',
      'मैंने 6 दिन के 3000 दिए',
      'maine 6 din 500 roz diye',
    ])('flags first-person giver phrase "%s" with direction_unclear and no saveable draft', (text) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe('unknown');
      expect(res.amount).toBeNull();
      expect(res.needsClarification).toBe('direction_unclear');
    });

    it.each([
      ['ठेकेदार ने 200 दिए', 200],
      ['शर्मा जी ने 300 दिए', 300],
      ['sharma ji ne 200 diye', 200],
      ['owner ne 200 diye', 200],
      ['मुझे 200 दिए', 200],
      ['mujhe 200 diye', 200],
    ])('keeps third-party or received-by-me payment "%s" as payment (%i)', (text, expectedAmount) => {
      const res = parseUtterance(text, { today: FIXED_TODAY });
      expect(res.intent).toBe('payment');
      expect(res.amount).toBe(expectedAmount);
      expect(res.needsClarification).toBe(false);
    });

    it('keeps "मुझे मिले" as payment intent needing amount clarification', () => {
      const res = parseUtterance('मुझे मिले', { today: FIXED_TODAY });
      expect(res.intent).toBe('payment');
      expect(res.amount).toBeNull();
      expect(res.needsClarification).toBe('amount_missing');
    });
  });
});
