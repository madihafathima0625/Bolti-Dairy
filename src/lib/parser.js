/**
 * Bolti Diary - Hindi Utterance Parser Module
 * 
 * Parses natural Hindi speech / text utterances into structured intent,
 * amounts, hours, dates, sites, and clarification requests.
 * 
 * Pure JavaScript: No LLM, no network, no UI dependencies.
 */

// Comprehensive table of Hindi number words from 0 to 100 with common spelling variants
const HINDI_NUMBER_WORDS = Object.freeze({
  // 0
  'शून्य': 0, 'सिफर': 0,
  // 1-10
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5,
  'छह': 6, 'छः': 6, 'छ': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
  // 11-20
  'ग्यारह': 11, 'बारह': 12, 'तेरह': 13, 'चौदह': 14, 'पंद्रह': 15, 'पन्द्रह': 15,
  'सोलह': 16, 'सत्रह': 17, 'अठारह': 18, 'अट्ठारह': 18, 'उन्नीस': 19, 'बीस': 20,
  // 21-30
  'इक्कीस': 21, 'इकीस': 21, 'बाईस': 22, 'बाइस': 22, 'तेईस': 23, 'तेइस': 23,
  'चौबीस': 24, 'चौबिस': 24, 'पच्चीस': 25, 'पचीस': 25, 'छब्बीस': 26, 'छबिस': 26,
  'सत्ताईस': 27, 'सताइस': 27, 'अट्ठाईस': 28, 'अठाईस': 28, 'अट्ठाइस': 28, 'अठाइस': 28,
  'उनतीस': 29, 'तीस': 30,
  // 31-40
  'इकत्तीस': 31, 'इकतीस': 31, 'बत्तीस': 32, 'बतिस': 32, 'तैंतीस': 33, 'तंतीस': 33,
  'चौंतीस': 34, 'चौतीस': 34, 'पैंतीस': 35, 'पंतीस': 35, 'छत्तीस': 36, 'छतिस': 36,
  'सैंतीस': 37, 'संतीस': 37, 'अड़तीस': 38, 'अडतीस': 38, 'उनतालीस': 39, 'उनचालीस': 39, 'चालीस': 40,
  // 41-50
  'इकतालीस': 41, 'इकचालीस': 41, 'बयालीस': 42, 'तैंतालीस': 43, 'तंतालीस': 43,
  'चवालीस': 44, 'चौवालीस': 44, 'पैंतालीस': 45, 'पंतालीस': 45, 'छियालीस': 46,
  'सैंतालीस': 47, 'संतालीस': 47, 'अड़तालीस': 48, 'अडतालीस': 48, 'उनचास': 49, 'पचास': 50,
  // 51-60
  'इक्यावन': 51, 'इक्याउन': 51, 'बावन': 52, 'तिरपन': 53, 'तिरेपन': 53,
  'चौवन': 54, 'पचपन': 55, 'छप्पन': 56, 'सत्तावन': 57, 'सतावन': 57,
  'अट्ठावन': 58, 'अठावन': 58, 'उनसठ': 59, 'साठ': 60,
  // 61-70
  'इकसठ': 61, 'बासठ': 62, 'तिरसठ': 63, 'चौंसठ': 64, 'चौसठ': 64,
  'पैंसठ': 65, 'पेंसठ': 65, 'छियासठ': 66, 'सड़सठ': 67, 'सरसठ': 67,
  'अड़सठ': 68, 'अरसठ': 68, 'उनहत्तर': 69, 'उनहतर': 69, 'सत्तर': 70,
  // 71-80
  'इकहत्तर': 71, 'इकहतर': 71, 'बहत्तर': 72, 'बहतर': 72, 'तिहत्तर': 73, 'तिहतर': 73,
  'चौहत्तर': 74, 'चौहतर': 74, 'पचहत्तर': 75, 'पचहतर': 75, 'छिहत्तर': 76, 'छिहतर': 76,
  'सतहत्तर': 77, 'सतहतर': 77, 'अठहत्तर': 78, 'अठहतर': 78, 'उन्यासी': 79, 'उनासी': 79, 'अस्सी': 80,
  // 81-90
  'इक्यासी': 81, 'इयासी': 81, 'बयासी': 82, 'तिरयासी': 83, 'तिरासी': 83,
  'चौरासी': 84, 'पचासी': 85, 'छियासी': 86, 'सत्तासी': 87, 'सतासी': 87,
  'अट्ठासी': 88, 'अठासी': 88, 'नवासी': 89, 'नब्बे': 90,
  // 91-100
  'इक्यानवे': 91, 'इक्यानबे': 91, 'बयानवे': 92, 'बयानबे': 92,
  'तिर्यानवे': 93, 'तिरानवे': 93, 'तिरानबे': 93, 'चौरानवे': 94, 'चौरानबे': 94,
  'पचानवे': 95, 'पचानबे': 95, 'छियानवे': 96, 'छियानबे': 96,
  'सत्तानवे': 97, 'सत्तानबे': 97, 'अट्ठानवे': 98, 'अट्ठानबे': 98,
  'निन्यानवे': 99, 'निन्यानबे': 99, 'सौ': 100
});

// Currency tokens in normalized text
const CURRENCY_WORDS = ['रुपये', 'रुपए', 'रुपया', 'रूपये', 'रूपए', 'रूपया', '₹', 'rs', 'rupees', 'rupee', 'inr'];

// Unit words indicating non-money quantities
const UNIT_WORDS = ['घंटे', 'घंटा', 'घण्टे', 'घण्टा', 'hour', 'hours', 'hr', 'hrs', 'दिन', 'day', 'days', 'बजे', 'am', 'pm'];

// Address/location prefix tokens where following number is not money (e.g. सेक्टर 62)
const LOCATION_PREFIXES = ['सेक्टर', 'sector', 'वार्ड', 'ward', 'प्लॉट', 'plot', 'गली', 'gali', 'फेज', 'phase', 'नंबर', 'number', 'no'];

/**
 * Normalizes input text:
 * - Unicode NFC
 * - Lowercase Latin
 * - Map Devanagari digits (०-९) to ASCII 0-9
 * - Remove commas inside numbers ("1,200" -> "1200")
 * - Strip nuktas (ज़->ज, ड़->ड, ढ़->ढ, etc.)
 * - Standardize chandrabindu/anusvara (हाँ -> हां) and currency variants
 * - Strip punctuation while preserving ₹, letters, digits, and spaces
 * - Collapse spaces
 *
 * @param {string} text
 * @returns {string}
 */
export function normalize(text) {
  if (!text || typeof text !== 'string') return '';

  // 1. Unicode NFC
  let s = text.normalize('NFC').trim();

  // 2. Lowercase Latin
  s = s.toLowerCase();

  // 3. Remove commas inside numbers (e.g. 1,200 or 1,50,000)
  s = s.replace(/(\d),(\d)/g, '$1$2').replace(/(\d),(\d)/g, '$1$2');

  // 4. Map Devanagari numerals ०-९ to 0-9
  s = s.replace(/[\u0966-\u096F]/g, (char) => String(char.charCodeAt(0) - 0x0966));

  // 5. Normalize precomposed nuktas and combining nukta (\u093C)
  s = s.replace(/\u0958/g, 'क')
       .replace(/\u0959/g, 'ख')
       .replace(/\u095A/g, 'ग')
       .replace(/\u095B/g, 'ज')
       .replace(/\u095C/g, 'ड')
       .replace(/\u095D/g, 'ढ')
       .replace(/\u095E/g, 'फ')
       .replace(/\u095F/g, 'य')
       .replace(/\u093C/g, '');

  // 6. Normalize chandrabindu / anusvara on common words
  s = s.replace(/हाँ/g, 'हां');

  // 7. Standardize currency terms (रूपये, रुपया, रुपए -> रुपये)
  s = s.replace(/rs\./g, 'rs ');
  s = s.replace(/(?:^|\s)(रुपए|रुपया|रूपये|रूपए|रूपया|rupees|rupee)(?=\s|$)/g, ' रुपये');

  // 8. Strip punctuation (keep ₹, alphanumeric, Devanagari characters, and spaces)
  // Devanagari block: \u0900-\u097F
  s = s.replace(/[^\w\s\u0900-\u097F₹]/g, ' ');

  // 9. Collapse multiple spaces
  s = s.replace(/\s+/g, ' ').trim();

  return s;
}

/**
 * Checks if a token matches any Hindi number word from 0-100.
 */
function getWordValue(word) {
  if (!word) return null;
  const w = word.trim();
  if (Object.prototype.hasOwnProperty.call(HINDI_NUMBER_WORDS, w)) {
    return HINDI_NUMBER_WORDS[w];
  }
  return null;
}

/**
 * Parses all amount candidates from text.
 * Handles digits, Hindi compound number words, fractions (सवा सौ, डेढ़ सौ, ढाई सौ, etc.)
 *
 * Each candidate: { value: number, hasCurrencyWord: boolean, followedByUnit: boolean, raw: string }
 *
 * @param {string} text
 * @returns {Array<{ value: number, hasCurrencyWord: boolean, followedByUnit: boolean, raw: string }>}
 */
export function parseAmounts(text) {
  const norm = normalize(text);
  if (!norm) return [];

  const tokens = norm.split(' ');
  const candidates = [];
  const consumedIndices = new Set();

  /**
   * Helper to inspect context around a range of tokens [startIdx, endIdx]
   */
  function checkContext(startIdx, endIdx) {
    let hasCurrencyWord = false;
    let followedByUnit = false;
    let unit = null;

    // Check token before
    if (startIdx > 0) {
      const prev = tokens[startIdx - 1];
      if (CURRENCY_WORDS.includes(prev) || prev === '₹') {
        hasCurrencyWord = true;
      }
      if (LOCATION_PREFIXES.includes(prev)) {
        followedByUnit = true; // Mark location/address numbers (e.g. सेक्टर 62)
        unit = prev;
      }
    }

    // Check tokens after (up to 2 tokens)
    for (let k = endIdx + 1; k < Math.min(tokens.length, endIdx + 3); k++) {
      const next = tokens[k];
      if (UNIT_WORDS.includes(next)) {
        followedByUnit = true;
        unit = next;
        break;
      }
      if (CURRENCY_WORDS.includes(next) || next === '₹') {
        hasCurrencyWord = true;
      }
    }

    return { hasCurrencyWord, followedByUnit, unit };
  }

  // 1. Scan for multi-word Hindi numbers and fractions
  let i = 0;
  while (i < tokens.length) {
    if (consumedIndices.has(i)) {
      i++;
      continue;
    }

    const t0 = tokens[i];
    const t1 = tokens[i + 1] || '';
    const t2 = tokens[i + 2] || '';
    const t3 = tokens[i + 3] || '';

    // Check fractions:
    // सवा सौ = 125
    if (t0 === 'सवा' && t1 === 'सौ') {
      const ctx = checkContext(i, i + 1);
      candidates.push({ value: 125, ...ctx, raw: `${t0} ${t1}` });
      consumedIndices.add(i); consumedIndices.add(i + 1);
      i += 2;
      continue;
    }

    // डेढ़ सौ / डेढ सौ = 150
    if ((t0 === 'डेढ़' || t0 === 'डेढ') && t1 === 'सौ') {
      const ctx = checkContext(i, i + 1);
      candidates.push({ value: 150, ...ctx, raw: `${t0} ${t1}` });
      consumedIndices.add(i); consumedIndices.add(i + 1);
      i += 2;
      continue;
    }

    // ढाई सौ = 250
    if (t0 === 'ढाई' && t1 === 'सौ') {
      const ctx = checkContext(i, i + 1);
      candidates.push({ value: 250, ...ctx, raw: `${t0} ${t1}` });
      consumedIndices.add(i); consumedIndices.add(i + 1);
      i += 2;
      continue;
    }

    // डेढ़ हज़ार / हजार / डेढ हजार = 1500
    if ((t0 === 'डेढ़' || t0 === 'डेढ') && (t1 === 'हज़ार' || t1 === 'हजार')) {
      const ctx = checkContext(i, i + 1);
      candidates.push({ value: 1500, ...ctx, raw: `${t0} ${t1}` });
      consumedIndices.add(i); consumedIndices.add(i + 1);
      i += 2;
      continue;
    }

    // ढाई हज़ार / हजार = 2500
    if (t0 === 'ढाई' && (t1 === 'हज़ार' || t1 === 'हजार')) {
      const ctx = checkContext(i, i + 1);
      candidates.push({ value: 2500, ...ctx, raw: `${t0} ${t1}` });
      consumedIndices.add(i); consumedIndices.add(i + 1);
      i += 2;
      continue;
    }

    // साढ़े <num> सौ / साढे <num> सौ = num * 100 + 50 (e.g. साढ़े तीन सौ = 350)
    if (t0 === 'साढ़े' || t0 === 'साढे') {
      const n1 = getWordValue(t1);
      if (n1 !== null && t2 === 'सौ') {
        const val = n1 * 100 + 50;
        const ctx = checkContext(i, i + 2);
        candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2}` });
        consumedIndices.add(i); consumedIndices.add(i + 1); consumedIndices.add(i + 2);
        i += 3;
        continue;
      }
      if (n1 !== null && (t2 === 'हज़ार' || t2 === 'हजार')) {
        const val = n1 * 1000 + 500;
        const ctx = checkContext(i, i + 2);
        candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2}` });
        consumedIndices.add(i); consumedIndices.add(i + 1); consumedIndices.add(i + 2);
        i += 3;
        continue;
      }
    }

    // Compound: [X] हज़ार/हजार [Y] सौ [Z]
    // e.g. "एक हज़ार दो सौ पचास" -> 1250
    const n0 = getWordValue(t0);
    if (n0 !== null && (t1 === 'हज़ार' || t1 === 'हजार')) {
      const ny = getWordValue(t2);
      if (ny !== null && t3 === 'सौ') {
        const t4 = tokens[i + 4] || '';
        const nz = getWordValue(t4);
        if (nz !== null) {
          const val = n0 * 1000 + ny * 100 + nz;
          const ctx = checkContext(i, i + 4);
          candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2} ${t3} ${t4}` });
          for (let c = i; c <= i + 4; c++) consumedIndices.add(c);
          i += 5;
          continue;
        } else {
          // [X] हज़ार [Y] सौ (e.g. एक हज़ार दो सौ = 1200)
          const val = n0 * 1000 + ny * 100;
          const ctx = checkContext(i, i + 3);
          candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2} ${t3}` });
          for (let c = i; c <= i + 3; c++) consumedIndices.add(c);
          i += 4;
          continue;
        }
      } else {
        // [X] हज़ार [Z] or just [X] हज़ार (e.g. दो हज़ार = 2000, दो हज़ार पचास = 2050)
        const nz = getWordValue(t2);
        if (nz !== null) {
          const val = n0 * 1000 + nz;
          const ctx = checkContext(i, i + 2);
          candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2}` });
          consumedIndices.add(i); consumedIndices.add(i + 1); consumedIndices.add(i + 2);
          i += 3;
          continue;
        } else {
          const val = n0 * 1000;
          const ctx = checkContext(i, i + 1);
          candidates.push({ value: val, ...ctx, raw: `${t0} ${t1}` });
          consumedIndices.add(i); consumedIndices.add(i + 1);
          i += 2;
          continue;
        }
      }
    }

    // Compound: [X] सौ [Z]
    // e.g. "तीन सौ पचास" -> 350, "बारह सौ" -> 1200, "पंद्रह सौ" -> 1500
    if (n0 !== null && t1 === 'सौ') {
      const nz = getWordValue(t2);
      if (nz !== null) {
        const val = n0 * 100 + nz;
        const ctx = checkContext(i, i + 2);
        candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2}` });
        consumedIndices.add(i); consumedIndices.add(i + 1); consumedIndices.add(i + 2);
        i += 3;
        continue;
      } else {
        const val = n0 * 100;
        const ctx = checkContext(i, i + 1);
        candidates.push({ value: val, ...ctx, raw: `${t0} ${t1}` });
        consumedIndices.add(i); consumedIndices.add(i + 1);
        i += 2;
        continue;
      }
    }

    // Standalone number word from 0-100 (e.g. पचास, अस्सी, सौ)
    // Only if not followed by सौ/हजार (which would have been matched above)
    if (n0 !== null && t1 !== 'सौ' && t1 !== 'हज़ार' && t1 !== 'हजार') {
      const ctx = checkContext(i, i);
      candidates.push({ value: n0, ...ctx, raw: t0 });
      consumedIndices.add(i);
      i++;
      continue;
    }

    // Digit string check (e.g. "350", "₹350")
    const digitMatch = /^(?:₹|rs)?(\d+)$/.exec(t0);
    if (digitMatch) {
      const val = parseInt(digitMatch[1], 10);
      let hasCurrencyWord = t0.startsWith('₹') || t0.startsWith('rs');
      const ctx = checkContext(i, i);
      candidates.push({
        value: val,
        hasCurrencyWord: hasCurrencyWord || ctx.hasCurrencyWord,
        followedByUnit: ctx.followedByUnit,
        raw: t0
      });
      consumedIndices.add(i);
    }

    i++;
  }

  return candidates;
}

const YES_CONFIRMATION_PHRASES = [
  'हाँ', 'हां', 'हा', 'हान', 'haan', 'han', 'ha', 'haa',
  'जी', 'जी हाँ', 'जी हां', 'हाँ जी', 'हां जी',
  'ठीक', 'ठीक है', 'ठीक है जी', 'सही', 'सही है',
  'बिल्कुल', 'बिलकुल', 'पक्का', 'ओके', 'ओके जी',
  'ok', 'okay', 'yes', 'yep', 'yup',
  'कर दो', 'करदो', 'कर दीजिए', 'दर्ज करो', 'दर्ज कर दो', 'दर्ज करें',
  'सेव', 'save', 'हो गया', 'चलेगा', 'चलो', 'अच्छा', 'अच्छा जी',
].map((phrase) => normalize(phrase).split(/\s+/));

const NO_CONFIRMATION_PHRASES = [
  'नहीं', 'नही', 'नहि', 'नही जी', 'नहीं जी', 'जी नहीं', 'जी नही',
  'ना', 'ना ना', 'नाही', 'नइ', 'नई', 'nahi', 'nahin', 'nhi', 'nahi ji',
  'na', 'no', 'nope', 'मत', 'मत करो', 'मत करना', 'रहने दो', 'छोड़ो',
  'छोड़ दो', 'गलत', 'ग़लत', 'गलत है', 'रद्द', 'रद्द करो', 'कैंसिल',
  'cancel', 'बंद करो',
].map((phrase) => normalize(phrase).split(/\s+/));

const CONFIRMATION_FILLER_WORDS = new Set(['जी', 'भैया', 'भाई', 'सर']);

function containsWordPhrase(tokens, phrases) {
  return phrases.some((phrase) => {
    for (let start = 0; start <= tokens.length - phrase.length; start += 1) {
      if (phrase.every((word, offset) => tokens[start + offset] === word)) {
        return true;
      }
    }
    return false;
  });
}

/**
 * Parses whole-word affirmative and negative cues; negation takes precedence.
 *
 * @param {string} text
 * @returns {'yes' | 'no' | 'unclear'}
 */
export function parseConfirmation(text) {
  const norm = normalize(text);
  if (!norm) return 'unclear';

  const tokens = norm.split(/\s+/);
  while (tokens.length > 1 && CONFIRMATION_FILLER_WORDS.has(tokens[tokens.length - 1])) {
    tokens.pop();
  }

  const hasNo = containsWordPhrase(tokens, NO_CONFIRMATION_PHRASES);
  const hasYes = containsWordPhrase(tokens, YES_CONFIRMATION_PHRASES);

  // Negation wins if both appear
  if (hasNo) return 'no';
  if (hasYes) return 'yes';

  return 'unclear';
}

/**
 * Helper to calculate shifted YYYY-MM-DD string from a base date.
 */
function shiftDateStr(baseDateStr, daysDelta) {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysDelta));
  return dt.toISOString().slice(0, 10);
}

/**
 * Formats a Date object to YYYY-MM-DD.
 */
function toDateStr(dateOrStr) {
  if (typeof dateOrStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateOrStr)) {
    return dateOrStr;
  }
  if (dateOrStr instanceof Date && !isNaN(dateOrStr)) {
    return dateOrStr.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

/**
 * Extracts raw site / person name from patterns like:
 * - "<X> जी के साइट / साइट पे / यहाँ / ठेकेदार"
 * - "<X> ने ... दिए/दिया"
 * - Latin "Sharma ji"
 *
 * @param {string} rawText
 * @returns {string | null}
 */
function extractSite(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;

  // 1. Pattern: "<X> जी के साइट / यहाँ / पास / ठेकेदार"
  // e.g. "आज शर्मा जी के साइट पे काम किया, 350 रुपये" -> "शर्मा जी"
  const keMatch = /(?:^|\s|,)(?:आज\s+|कल\s+|परसों\s+)?([^\s,]+(?:\s+जी|\s+ठेकेदार)?)\s+के\s+(?:साइट\s*पे|साइट\s*पर|साइट|यहाँ|यहा|पास|ठेकेदार)(?=\s|,|$)/i.exec(rawText);
  if (keMatch && keMatch[1]) {
    const s = keMatch[1].trim();
    if (!['आज', 'कल', 'परसों', 'काम', 'ने'].includes(s)) {
      return s;
    }
  }

  // 2. Pattern: "<X> ने [पैसे/रुपये/...] दिए"
  // e.g. "शर्मा जी ने 200 रुपये दिए", "रमेश ठेकेदार ने 500 दिए"
  const neMatch = /(?:^|\s|,)(?:आज\s+|कल\s+|परसों\s+)?([^\s,]+(?:\s+जी|\s+ठेकेदार)?)\s+ने(?=\s|,|$)/i.exec(rawText);
  if (neMatch && neMatch[1]) {
    const s = neMatch[1].trim();
    if (!['आज', 'कल', 'परसों', 'काम', 'उसने', 'मैने', 'मैंने'].includes(s)) {
      return s;
    }
  }

  // 3. Pattern: Latin name + ji, e.g. "Sharma ji"
  const latinJiMatch = /(?:^|\s|,)([a-zA-Z]+\s+ji)(?=\s|,|$)/i.exec(rawText);
  if (latinJiMatch && latinJiMatch[1]) {
    return latinJiMatch[1].trim();
  }

  // 4. Pattern: "<X> साइट पे / साइट पर"
  const sitePeMatch = /(?:^|\s|,)(?:आज\s+|कल\s+|परसों\s+)?([^\s,]+(?:\s+[^\s,]+)?)\s+साइट(?:\s+पे|\s+पर|\s+में)?(?=\s|,|$)/i.exec(rawText);
  if (sitePeMatch && sitePeMatch[1]) {
    const s = sitePeMatch[1].trim();
    if (!['के', 'की', 'पर', 'पे', 'आज', 'कल', 'परसों', 'काम'].includes(s)) {
      return s;
    }
  }

  return null;
}

/**
 * Parses a natural Hindi / Hinglish utterance.
 * 
 * @param {string} text Raw spoken utterance
 * @param {object} [options]
 * @param {Date | string} [options.today] Base date for relative date resolution
 * @returns {{
 *   transcript: string,
 *   intent: 'work' | 'payment' | 'advance' | 'query_earned' | 'query_received' | 'query_pending' | 'query_days' | 'unknown' | 'ambiguous',
 *   amount: number | null,
 *   hours: number | null,
 *   date: string,
 *   site: string | null,
 *   warnings: string[],
 *   needsClarification: false | string
 * }}
 */
export function parseUtterance(text, options = {}) {
  const transcript = typeof text === 'string' ? text : '';
  const baseToday = toDateStr(options.today);
  const norm = normalize(transcript);

  const warnings = [];
  let intent = 'unknown';
  let needsClarification = false;
  let amount = null;
  let hours = null;
  let date = baseToday;
  let site = extractSite(transcript);

  if (!norm) {
    return {
      transcript,
      intent: 'unknown',
      amount: null,
      hours: null,
      date: baseToday,
      site: null,
      warnings: [],
      needsClarification: 'intent_unclear'
    };
  }

  // ----------------------------------------------------
  // 1. DATE EXTRACTION
  // ----------------------------------------------------
  if (/(?:^|\s)(?:आज|aaj)(?=\s|$)/i.test(norm)) {
    date = baseToday;
  } else if (/(?:^|\s)(?:कल|kal)(?=\s|$)/i.test(norm)) {
    date = shiftDateStr(baseToday, -1);
    warnings.push('date_assumed_yesterday');
  } else if (/(?:^|\s)(?:परसों|parson|parso)(?=\s|$)/i.test(norm)) {
    date = shiftDateStr(baseToday, -2);
    warnings.push('date_assumed_past');
  } else {
    // Check "N दिन पहले" pattern (e.g. 2 दिन पहले, तीन दिन पहले)
    const nDaysMatch = /(?:^|\s)(\d+|एक|दो|तीन|चार|पांच)\s+दिन\s+पहले(?=\s|$)/.exec(norm);
    if (nDaysMatch) {
      let daysCount = parseInt(nDaysMatch[1], 10);
      if (isNaN(daysCount)) {
        daysCount = getWordValue(nDaysMatch[1]) || 1;
      }
      date = shiftDateStr(baseToday, -daysCount);
    } else {
      // Default to today if no date keyword present
      date = baseToday;
      warnings.push('date_defaulted_today');
    }
  }

  // ----------------------------------------------------
  // 2. QUERY DETECTION
  // ----------------------------------------------------
  // query_earned: कितनी कमाई / कुल कमाई / कितनी कमाई हुई
  if (/(?:कितनी|कुल)\s*(?:कमाई|कमाया|मजदूरी)|(?:कमाई|कमाया)\s*(?:कितनी|कुल)/.test(norm)) {
    return {
      transcript,
      intent: 'query_earned',
      amount: null,
      hours: null,
      date,
      site,
      warnings,
      needsClarification: false
    };
  }

  // query_received: कितने पैसे मिले / कितना मिला / कितना पैसा मिला
  if (/(?:कितने|कितना)\s*(?:पैसे|रुपये)?\s*(?:मिले|मिला|प्राप्त)/.test(norm)) {
    return {
      transcript,
      intent: 'query_received',
      amount: null,
      hours: null,
      date,
      site,
      warnings,
      needsClarification: false
    };
  }

  // query_pending: कितने पैसे बाकी / बकाया / pending
  if (/(?:बाकी|बकाया|बचा|pending)/.test(norm) && !/(?:काम किया|दिए|मिला)/.test(norm)) {
    return {
      transcript,
      intent: 'query_pending',
      amount: null,
      hours: null,
      date,
      site,
      warnings,
      needsClarification: false
    };
  }

  // query_days: कितने दिन काम / कितने दिन काम किया
  if (/कितने\s+दिन\s*(?:काम|हाजिरी)?/.test(norm)) {
    return {
      transcript,
      intent: 'query_days',
      amount: null,
      hours: null,
      date,
      site,
      warnings,
      needsClarification: false
    };
  }

  // ----------------------------------------------------
  // 3. INTENT DETECTION (work, payment, advance)
  // ----------------------------------------------------
  const hasAdvanceCue = /(?:^|\s)(एडवांस|एडवान्स|अग्रिम|पेशगी|advance)(?=\s|$)/i.test(norm);
  const hasWorkCue = /(?:^|\s)(काम किया|काम पर गया|काम पर गई|काम पे गया|काम पे गई|काम करा|काम हुआ|दिहाडी|दिहाड़ी|दिहाड़ी|मजदूरी|मज़दूरी|हाजिरी|कमाई|kaam kiya|kam kiya|work)(?=\s|$)/i.test(norm);
  const hasPaymentCue = /(?:^|\s)(मिले|मिला|मिली|दिए|दिया|दी|भुगतान|पैसे दिए|रुपये दिए|पेमेंट|payment|diya|diye|mila|mile)(?=\s|$)/i.test(norm);

  if (hasAdvanceCue) {
    // Advance cue wins over payment cue
    intent = 'advance';
  } else if (hasWorkCue && hasPaymentCue) {
    // Both work and payment cues present -> ambiguous!
    intent = 'ambiguous';
    needsClarification = 'intent_ambiguous';
  } else if (hasWorkCue) {
    intent = 'work';
  } else if (hasPaymentCue) {
    intent = 'payment';
  } else {
    intent = 'unknown';
    needsClarification = 'intent_unclear';
  }

  // ----------------------------------------------------
  // 4. AMOUNT AND HOURS EXTRACTION
  // ----------------------------------------------------
  const allCandidates = parseAmounts(transcript);

  // Separate hours from money candidates
  const moneyCandidates = [];
  for (const cand of allCandidates) {
    if (cand.followedByUnit) {
      if (hours === null && cand.unit && /^(?:घंटे|घंटा|घण्टे|घण्टा|hour|hours|hr|hrs)$/i.test(cand.unit)) {
        hours = cand.value;
      }
    } else {
      moneyCandidates.push(cand);
    }
  }

  // Fallback regex for hours if not picked up by tokens (e.g. "8घंटे" or "8 hrs")
  if (hours === null) {
    const hrMatch = /(?:^|\s)(\d+)\s*(?:घंटे|घंटा|घण्टे|घण्टा|hour|hours|hr|hrs)(?=\s|$)/i.exec(norm);
    if (hrMatch) {
      hours = parseInt(hrMatch[1], 10);
    }
  }

  // If intent requires clarification (like ambiguous or unknown), amount is null
  if (needsClarification) {
    return {
      transcript,
      intent,
      amount: null,
      hours,
      date,
      site,
      warnings,
      needsClarification
    };
  }

  // Validation of money amount for work, payment, and advance
  if (moneyCandidates.length === 0) {
    needsClarification = 'amount_missing';
    amount = null;
  } else {
    // Check distinct amount values
    const distinctValues = Array.from(new Set(moneyCandidates.map((c) => c.value)));

    if (distinctValues.length > 1) {
      needsClarification = 'amount_multiple';
      amount = null;
    } else {
      const selectedCand = moneyCandidates[0];
      amount = selectedCand.value;

      // Check currency word presence
      if (!selectedCand.hasCurrencyWord) {
        // A bare number with no currency word is accepted only if it is the single non-unit number
        warnings.push('no_currency_word');
      }

      // Check large amount threshold (> 50,000)
      if (amount > 50000) {
        warnings.push('large_amount');
      }
    }
  }

  return {
    transcript,
    intent,
    amount,
    hours,
    date,
    site,
    warnings,
    needsClarification
  };
}
