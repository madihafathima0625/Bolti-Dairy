/**
 * Bolti Diary - Hindi Utterance Parser Module
 * 
 * Parses natural Hindi speech / text utterances into structured intent,
 * amounts, hours, dates, sites, and clarification requests.
 * 
 * Pure JavaScript: No LLM, no network, no UI dependencies.
 */

import { hasPeriodCue, resolvePeriod } from './periodResolver';
import { getLocalDateString } from './localDate';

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

// Hinglish number words 0-100 (used only with scales, fractions, or compound phrases to avoid word collisions like "do")
const HINGLISH_NUMBER_WORDS = Object.freeze({
  'shunya': 0, 'zero': 0,
  'ek': 1, 'one': 1, 'do': 2, 'two': 2, 'teen': 3, 'three': 3,
  'char': 4, 'chaar': 4, 'four': 4, 'panch': 5, 'paanch': 5, 'five': 5,
  'chhe': 6, 'che': 6, 'six': 6, 'saat': 7, 'seven': 7,
  'aath': 8, 'eight': 8, 'nau': 9, 'nine': 9, 'das': 10, 'ten': 10,
  'gyarah': 11, 'barah': 12, 'terah': 13, 'chaudah': 14, 'pandrah': 15,
  'solah': 16, 'satrah': 17, 'atharah': 18, 'unnees': 19, 'unnis': 19, 'bees': 20, 'bis': 20,
  'pachees': 25, 'pachis': 25, 'tees': 30, 'tis': 30, 'chalis': 40, 'chaalis': 40,
  'pachas': 50, 'pachaas': 50, 'saath': 60, 'sattar': 70, 'assi': 80, 'nabbe': 90, 'sau': 100
});

// Currency tokens in normalized text
const CURRENCY_WORDS = ['रुपये', 'रुपए', 'रुपया', 'रूपये', 'रूपए', 'रूपया', '₹', 'rs', 'rupees', 'rupee', 'rupaye', 'rupaya', 'rupay', 'inr'];

// Unit words indicating non-money quantities
const UNIT_WORDS = [
  'घंटे', 'घंटा', 'घण्टे', 'घण्टा', 'hour', 'hours', 'hr', 'hrs',
  'दिन', 'day', 'days', 'बजे', 'am', 'pm',
  'रोज़', 'रोज', 'roz', 'daily', 'per', 'दिनका', 'din',
  'तारीख', 'ता', 'tarikh', 'tareekh'
];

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

  // 7. Standardize currency terms (रूपये, रुपया, रुपए, rupaye -> रुपये)
  s = s.replace(/rs\./g, 'rs ');
  s = s.replace(/(?:^|\s)(रुपए|रुपया|रूपये|रूपए|रूपया|rupees|rupee|rupaye|rupaya|rupay)(?=\s|$)/g, ' रुपये');

  // Preserve decimal dot only in numbers directly followed by a scale word (e.g. "1.5 lakh", "1.5k")
  const DECIMAL_DOT_MARKER = '__BOLTI_DEC__';
  s = s.replace(/(\d)\.(\d+)(?=\s*(?:लाख|lakh|lac|हजार|हज़ार|hazaar|hazar|k)\b)/gi, `$1${DECIMAL_DOT_MARKER}$2`);

  // 8. Strip punctuation (keep ₹, alphanumeric, Devanagari characters, and spaces)
  // Devanagari block: \u0900-\u097F
  s = s.replace(/[^\w\s\u0900-\u097F₹]/g, ' ');
  s = s.replace(new RegExp(DECIMAL_DOT_MARKER, 'g'), '.');

  // 9. Collapse multiple spaces
  s = s.replace(/\s+/g, ' ').trim();

  return s;
}

export function normalizeRecognitionText(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/\bkaam\s+kiya\b/gi, 'काम किया')
    .replace(/\bkaam\s+ke\b/gi, 'काम के')
    .replace(/\bkaam\s+ka\b/gi, 'काम का')
    .replace(/\bkaam\s+ki\b/gi, 'काम की')
    .replace(/\bkaam\b/gi, 'काम')
    .replace(/\bmile\b/gi, 'मिले')
    .replace(/\bdiye\b/gi, 'दिए');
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

function getHinglishWordValue(word) {
  if (!word) return null;
  const w = word.trim();
  if (Object.prototype.hasOwnProperty.call(HINGLISH_NUMBER_WORDS, w)) {
    return HINGLISH_NUMBER_WORDS[w];
  }
  return null;
}

/**
 * Extracts optional agreed work days/rate fields without converting them into
 * money, hours, or dates. This helper is deterministic and never guesses.
 */
export function parseAgreedWorkDetails(text) {
  if (!text || typeof text !== 'string') return { days: null, rate: null, total: null };
  const norm = normalize(text);

  let days = null;
  const dayMatch =
    /(?:^|\s)(\d+|एक|दो|दोनों|तीन|चार|पांच|पाँच|छह|छः|सात|आठ|नौ|दस|gyaarah|gyarah|barah|tera|chaudah|pandrah|solah|satrah|atharah|unnis|bees|six|seven|eight|nine|ten|one|two|three|four|five)\s*(?:दिन|दिनों|din|day|days)(?=\s|$)/i.exec(norm);
  if (dayMatch) {
    const raw = dayMatch[1];
    days = /^\d+$/.test(raw)
      ? Number(raw)
      : (getWordValue(raw) ?? getHinglishWordValue(raw));
  }

  let rate = null;
  const rateCueMatch =
    /(?:^|\s)(per\s+day|रोज़|रोज|daily|roz|दिन\s+का|दिन\s+के|din\s+ka|din\s+ke)(?=\s|$)/i.exec(norm);
  if (rateCueMatch) {
    const cue = rateCueMatch[1];
    const cueIndex = rateCueMatch.index + rateCueMatch[0].indexOf(cue);
    const isDayCountCue = /^(?:दिन का|दिन के|din ka|din ke)$/i.test(cue);
    const isDayCountTotal = isDayCountCue && dayMatch && dayMatch.index < cueIndex;
    if (!isDayCountTotal) {
      const afterCue = norm.slice(cueIndex + cue.length);
      const afterCandidates = parseAmounts(afterCue).filter((candidate) => !candidate.followedByUnit);
      if (afterCandidates.length === 1 && afterCandidates[0].value > 0) {
        rate = afterCandidates[0].value;
      } else if (afterCandidates.length === 0) {
        const beforeCue = norm.slice(0, cueIndex).trimEnd();
        const beforeCandidates = parseAmounts(beforeCue).filter((candidate) => !candidate.followedByUnit);
        const nearestCandidate = beforeCandidates[beforeCandidates.length - 1];
        if (nearestCandidate && beforeCue.endsWith(nearestCandidate.raw) && nearestCandidate.value > 0) {
          rate = nearestCandidate.value;
        }
      }
    }
  }

  const totalCandidates = parseAmounts(text).filter((candidate) =>
    !candidate.followedByUnit && candidate.value !== rate
  );
  let total = days && totalCandidates.length === 1
    ? totalCandidates[0].value
    : null;
  if (days && total === null) {
    const afterKe = /(?:के|ke)\s+(.+?)(?:काम|work|kaam|kam)?$/i.exec(norm);
    if (afterKe) {
      const candidates = parseAmounts(afterKe[1]).filter((candidate) =>
        !candidate.followedByUnit && candidate.value !== rate
      );
      if (candidates.length === 1) total = candidates[0].value;
    }
  }

  return { days, rate, total };
}

function getAnyWordValue(word) {
  const hiVal = getWordValue(word);
  if (hiVal !== null) return hiVal;
  return getHinglishWordValue(word);
}

function getScaleMultiplier(word) {
  if (word === 'सौ' || word === 'sau') return 100;
  if (word === 'हज़ार' || word === 'हजार' || word === 'hazaar' || word === 'hazar') return 1000;
  if (word === 'लाख' || word === 'lakh' || word === 'lac') return 100000;
  return null;
}

function getNumericPrefixValue(word) {
  const wordVal = getAnyWordValue(word);
  if (wordVal !== null) return wordVal;
  if (/^\d+(?:\.\d+)?$/.test(word)) {
    return Number(word);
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
  if (!text || typeof text !== 'string') return [];
  // Drop negative numbers (e.g. "-500") before normalization strips "-" so negatives never become positive amounts
  const sanitized = text.replace(
    /(^|[\s₹])-\s*[\d\u0966-\u096F,]+(?:\.\d+)?\s*(?:k|लाख|lakh|lac|हज़ार|हजार|hazaar|hazar|सौ|sau)?/gi,
    '$1 '
  );
  const norm = normalize(sanitized);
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
    const s1 = getScaleMultiplier(t1);
    const s2 = getScaleMultiplier(t2);

    // Check fractions (Hindi + Hinglish):
    // सवा / sawa / sava + सौ/sau (125), हज़ार/hazaar (1250), लाख/lakh (125000)
    if ((t0 === 'सवा' || t0 === 'sava' || t0 === 'sawa') && s1 !== null) {
      const val = Math.round(1.25 * s1);
      const ctx = checkContext(i, i + 1);
      candidates.push({ value: val, ...ctx, raw: `${t0} ${t1}` });
      consumedIndices.add(i); consumedIndices.add(i + 1);
      i += 2;
      continue;
    }

    // डेढ़ / डेढ / dedh + सौ/sau (150), हज़ार/hazaar (1500), लाख/lakh (150000)
    if ((t0 === 'डेढ़' || t0 === 'डेढ' || t0 === 'dedh') && s1 !== null) {
      const val = Math.round(1.5 * s1);
      const ctx = checkContext(i, i + 1);
      candidates.push({ value: val, ...ctx, raw: `${t0} ${t1}` });
      consumedIndices.add(i); consumedIndices.add(i + 1);
      i += 2;
      continue;
    }

    // ढाई / dhai + सौ/sau (250), हज़ार/hazaar (2500), लाख/lakh (250000)
    if ((t0 === 'ढाई' || t0 === 'dhai') && s1 !== null) {
      const val = Math.round(2.5 * s1);
      const ctx = checkContext(i, i + 1);
      candidates.push({ value: val, ...ctx, raw: `${t0} ${t1}` });
      consumedIndices.add(i); consumedIndices.add(i + 1);
      i += 2;
      continue;
    }

    // पौने / paune <num?> <scale>: e.g. "paune do sau" = 175, "पौने दो हज़ार" = 1750, "paune sau" = 75
    if (t0 === 'पौने' || t0 === 'paune') {
      if (s1 !== null) {
        const val = Math.round(0.75 * s1);
        const ctx = checkContext(i, i + 1);
        candidates.push({ value: val, ...ctx, raw: `${t0} ${t1}` });
        consumedIndices.add(i); consumedIndices.add(i + 1);
        i += 2;
        continue;
      }
      const n1 = getNumericPrefixValue(t1);
      if (n1 !== null && s2 !== null) {
        const val = Math.round((n1 - 0.25) * s2);
        if (val > 0) {
          const ctx = checkContext(i, i + 2);
          candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2}` });
          consumedIndices.add(i); consumedIndices.add(i + 1); consumedIndices.add(i + 2);
          i += 3;
          continue;
        }
      }
    }

    // साढ़े / साढे / sadhe / saadhe <num> <scale> (e.g. साढ़े तीन सौ = 350, साढ़े तीन हज़ार = 3500)
    if (t0 === 'साढ़े' || t0 === 'साढे' || t0 === 'sadhe' || t0 === 'saadhe') {
      const n1 = getNumericPrefixValue(t1);
      if (n1 !== null && s2 !== null) {
        const val = Math.round((n1 + 0.5) * s2);
        const ctx = checkContext(i, i + 2);
        candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2}` });
        consumedIndices.add(i); consumedIndices.add(i + 1); consumedIndices.add(i + 2);
        i += 3;
        continue;
      }
    }

    // Compound: [X] लाख/lakh [Y हज़ार/hazaar]? (e.g. "1 लाख", "ek lakh", "1.5 lakh", "1 लाख 50 हज़ार")
    const prefixVal = getNumericPrefixValue(t0);
    if (prefixVal !== null && s1 === 100000) {
      const ny = getNumericPrefixValue(t2);
      const s3 = getScaleMultiplier(t3);
      if (ny !== null && s3 === 1000) {
        const val = Math.round(prefixVal * 100000 + ny * 1000);
        const ctx = checkContext(i, i + 3);
        candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2} ${t3}` });
        for (let c = i; c <= i + 3; c++) consumedIndices.add(c);
        i += 4;
        continue;
      }
      const val = Math.round(prefixVal * 100000);
      const ctx = checkContext(i, i + 1);
      candidates.push({ value: val, ...ctx, raw: `${t0} ${t1}` });
      consumedIndices.add(i); consumedIndices.add(i + 1);
      i += 2;
      continue;
    }

    // Compound: [X] हज़ार/हजार/hazaar [Y सौ/sau [Z] | digit-hundreds | Z]
    // e.g. "एक हज़ार दो सौ पचास" -> 1250, "2 हज़ार 500" -> 2500
    if (prefixVal !== null && s1 === 1000) {
      const nyWord = getAnyWordValue(t2);
      const nyNum = nyWord !== null ? nyWord : (/^\d+$/.test(t2) ? parseInt(t2, 10) : null);
      const s3 = getScaleMultiplier(t3);
      if (nyNum !== null && s3 === 100) {
        const t4 = tokens[i + 4] || '';
        const nz = getAnyWordValue(t4);
        if (nz !== null) {
          const val = Math.round(prefixVal * 1000) + nyNum * 100 + nz;
          const ctx = checkContext(i, i + 4);
          candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2} ${t3} ${t4}` });
          for (let c = i; c <= i + 4; c++) consumedIndices.add(c);
          i += 5;
          continue;
        } else {
          // [X] हज़ार [Y] सौ (e.g. एक हज़ार दो सौ = 1200)
          const val = Math.round(prefixVal * 1000) + nyNum * 100;
          const ctx = checkContext(i, i + 3);
          candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2} ${t3}` });
          for (let c = i; c <= i + 3; c++) consumedIndices.add(c);
          i += 4;
          continue;
        }
      } else {
        // [X] हज़ार [Z] (word 0-99 or 3-digit remainder like "2 हज़ार 500") or just [X] हज़ार
        const nz = nyWord !== null ? nyWord : (/^\d{1,3}$/.test(t2) ? parseInt(t2, 10) : null);
        if (nz !== null) {
          const val = Math.round(prefixVal * 1000) + nz;
          const ctx = checkContext(i, i + 2);
          candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2}` });
          consumedIndices.add(i); consumedIndices.add(i + 1); consumedIndices.add(i + 2);
          i += 3;
          continue;
        } else {
          const val = Math.round(prefixVal * 1000);
          const ctx = checkContext(i, i + 1);
          candidates.push({ value: val, ...ctx, raw: `${t0} ${t1}` });
          consumedIndices.add(i); consumedIndices.add(i + 1);
          i += 2;
          continue;
        }
      }
    }

    // Compound: [X] सौ/sau [Z]
    // e.g. "तीन सौ पचास" -> 350, "teen sau pachas" -> 350, "बारह सौ" -> 1200
    if (prefixVal !== null && s1 === 100) {
      const nz = getAnyWordValue(t2);
      if (nz !== null) {
        const val = Math.round(prefixVal * 100) + nz;
        const ctx = checkContext(i, i + 2);
        candidates.push({ value: val, ...ctx, raw: `${t0} ${t1} ${t2}` });
        consumedIndices.add(i); consumedIndices.add(i + 1); consumedIndices.add(i + 2);
        i += 3;
        continue;
      } else {
        const val = Math.round(prefixVal * 100);
        const ctx = checkContext(i, i + 1);
        candidates.push({ value: val, ...ctx, raw: `${t0} ${t1}` });
        consumedIndices.add(i); consumedIndices.add(i + 1);
        i += 2;
        continue;
      }
    }

    // Standalone Hindi number word from 0-100 (e.g. पचास, अस्सी, सौ)
    // Only if not followed by सौ/हजार/लाख (which would have been matched above)
    const n0 = getWordValue(t0);
    if (n0 !== null && s1 === null) {
      const ctx = checkContext(i, i);
      candidates.push({ value: n0, ...ctx, raw: t0 });
      consumedIndices.add(i);
      i++;
      continue;
    }

    // Shorthand thousands like "5k" or "1.5k"
    const kMatch = /^(?:₹|rs)?(\d+(?:\.\d+)?)k$/i.exec(t0);
    if (kMatch) {
      const val = Math.round(parseFloat(kMatch[1]) * 1000);
      const hasCurrencyWord = t0.startsWith('₹') || t0.startsWith('rs');
      const ctx = checkContext(i, i);
      candidates.push({
        value: val,
        hasCurrencyWord: hasCurrencyWord || ctx.hasCurrencyWord,
        followedByUnit: ctx.followedByUnit,
        raw: t0
      });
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
 * Resolves a day-of-month (1..31) to the most recent valid calendar date
 * on or before baseToday ('YYYY-MM-DD'), skipping months that lack that day.
 * Returns null if day is outside 1..31.
 */
function resolveDayOfMonth(day, baseToday) {
  if (!Number.isSafeInteger(day) || day < 1 || day > 31) return null;
  const [y, m, todayDay] = baseToday.split('-').map(Number);
  let year = y;
  let month = m;
  if (day > todayDay) {
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  for (let i = 0; i < 12; i += 1) {
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (day <= daysInMonth) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  return null;
}

/**
 * Formats a Date object to YYYY-MM-DD.
 */
function toDateStr(dateOrStr) {
  if (typeof dateOrStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateOrStr)) {
    return dateOrStr;
  }
  if (dateOrStr instanceof Date && !isNaN(dateOrStr)) {
    return getLocalDateString(dateOrStr);
  }
  return getLocalDateString();
}

const QUERY_SITE_STOPWORDS = new Set([
  'आज', 'कल', 'परसों', 'अब', 'अभी', 'यहाँ', 'यहा', 'वहाँ', 'वहा', 'घर',
  'काम', 'मजदूरी', 'मज़दूरी', 'दिहाड़ी', 'दिहाड़ी', 'दिहाडी', 'कमाई', 'कमाया',
  'पैसा', 'पैसे', 'रुपया', 'रुपये', 'रुपए', 'रूपये', 'रूपए', 'रूपया',
  'एडवांस', 'एडवान्स', 'पेशगी', 'दिन', 'घंटे', 'घंटा', 'बजे', 'पहले', 'बाद',
  'मेरे', 'मेरा', 'मेरी', 'मुझे', 'मुझको', 'हमें', 'हमको', 'हम', 'तुम', 'तुम्हारा',
  'आप', 'आपका', 'आपकी', 'आपके', 'अपना', 'अपनी', 'अपने', 'खुद', 'कुल', 'टोटल',
  'सब', 'सारा', 'कितना', 'कितने', 'कितनी', 'क्या', 'कौन', 'किस', 'किसका',
  'किसकी', 'किसके', 'किसने', 'किससे', 'यह', 'ये', 'वह', 'वो', 'इस', 'उस',
  'उसका', 'उसकी', 'उसके', 'पिछले', 'इसने', 'उसने', 'मैंने', 'मैने', 'महीने',
  'महीना', 'हफ्ते', 'सप्ताह', 'साल', 'हिसाब', 'बाकी', 'बकाया', 'बचा',
  'मिले', 'मिला', 'मिली', 'दिए', 'दिया', 'दी', 'ली', 'लिया', 'हुई', 'हुआ',
  'aaj', 'kal', 'parso', 'parson', 'ab', 'abhi', 'yahan', 'wahan', 'ghar',
  'kaam', 'kam', 'majdoori', 'mazdoori', 'dihari', 'dihadi', 'kamai', 'kamaya',
  'paisa', 'paise', 'rupaya', 'rupaye', 'rupee', 'rupees', 'rs', 'inr',
  'advance', 'peshgi', 'din', 'day', 'days', 'hour', 'hours', 'hr', 'hrs',
  'pehle', 'baad', 'mera', 'meri', 'mere', 'mujhe', 'hum', 'hume', 'tum',
  'aap', 'aapka', 'aapki', 'aapke', 'apna', 'khud', 'kul', 'total', 'sab',
  'kitna', 'kitne', 'kitni', 'kya', 'kaun', 'kis', 'kiska', 'kiske', 'kisne',
  'kisse', 'ye', 'yeh', 'wo', 'woh', 'is', 'us', 'pichle', 'maine', 'usne',
  'mahine', 'mahina', 'week', 'month', 'year', 'hisab', 'baaki', 'baki',
  'bakaya', 'pending', 'balance', 'owe', 'owes', 'owed', 'due', 'earn',
  'earned', 'earnings', 'receive', 'received', 'pay', 'paid', 'payment',
  'work', 'worked', 'how', 'much', 'many', 'did', 'do', 'does', 'are',
  'was', 'were', 'have', 'has', 'had', 'i', 'me', 'my', 'you', 'your',
  'he', 'him', 'his', 'she', 'her', 'they', 'them', 'their', 'it', 'its',
  'we', 'our', 'all', 'remaining', 'left', 'money', 'amount', 'the', 'a', 'an',
]);

function cleanQuerySiteCandidate(rawCandidate) {
  if (!rawCandidate) return null;
  const tokens = rawCandidate
    .trim()
    .replace(/[?!.।,]+$/g, '')
    .split(/\s+/)
    .filter(Boolean);

  while (tokens.length > 0 && QUERY_SITE_STOPWORDS.has(tokens[0].toLowerCase())) {
    tokens.shift();
  }
  while (tokens.length > 0 && QUERY_SITE_STOPWORDS.has(tokens[tokens.length - 1].toLowerCase())) {
    tokens.pop();
  }
  if (tokens.length === 0) return null;

  const joined = tokens.join(' ');
  if (/^\d+$/.test(joined)) return null;
  if (tokens.every((tok) => QUERY_SITE_STOPWORDS.has(tok.toLowerCase()))) return null;
  return joined;
}

/**
 * Extracts raw site / person name from patterns like:
 * - "<X> जी के साइट / साइट पे / यहाँ / ठेकेदार"
 * - "<X> जी का / की / के / से / को"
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
  const keMatch = /(?:^|\s|,)(?:आज\s+|कल\s+|परसों\s+)?([^\s,?!.।]+(?:\s+जी|\s+ठेकेदार)?)\s+के\s+(?:साइट\s*पे|साइट\s*पर|साइट|यहाँ|यहा|पास|ठेकेदार)(?=\s|,|[?!.।]|$)/i.exec(rawText);
  if (keMatch && keMatch[1]) {
    const s = keMatch[1].trim();
    if (!['आज', 'कल', 'परसों', 'काम', 'ने'].includes(s)) {
      return s;
    }
  }

  // 1b. Pattern: "<X> जी/ठेकेदार का/की/के/से/को/पर/पे"
  // e.g. "शर्मा जी का कितना बाकी है?", "रमेश ठेकेदार से कितने पैसे मिले?"
  const honorificMatch = /(?:^|\s|,)(?:आज\s+|कल\s+|परसों\s+)?([^\s,?!.।]+(?:\s+(?:जी|ठेकेदार)))\s+(?:का|की|के|से|को|पर|पे)(?=\s|,|[?!.।]|$)/i.exec(rawText);
  if (honorificMatch && honorificMatch[1]) {
    const s = cleanQuerySiteCandidate(honorificMatch[1]);
    if (s) return s;
  }

  // 2. Pattern: "<X> ने [पैसे/रुपये/...] दिए"
  // e.g. "शर्मा जी ने 200 रुपये दिए", "रमेश ठेकेदार ने 500 दिए"
  const neMatch = /(?:^|\s|,)(?:आज\s+|कल\s+|परसों\s+)?([^\s,?!.।]+(?:\s+जी|\s+ठेकेदार)?)\s+ने(?=\s|,|[?!.।]|$)/i.exec(rawText);
  if (neMatch && neMatch[1]) {
    const s = neMatch[1].trim();
    if (!['आज', 'कल', 'परसों', 'काम', 'उसने', 'मैने', 'मैंने'].includes(s)) {
      return s;
    }
  }

  // 3. Pattern: Latin name + ji, e.g. "Sharma ji"
  const latinJiMatch = /(?:^|\s|,)([a-zA-Z]+\s+ji)(?=\s|,|[?!.।]|$)/i.exec(rawText);
  if (latinJiMatch && latinJiMatch[1]) {
    return latinJiMatch[1].trim();
  }

  // 4. Pattern: "<X> साइट पे / साइट पर" or "<X> site pe / par / me"
  const sitePeMatch = /(?:^|\s|,)(?:आज\s+|कल\s+|परसों\s+)?([^\s,?!.।]+(?:\s+[^\s,?!.।]+)?)\s+(?:साइट(?:\s+(?:पे|पर|में))?|site\s+(?:पे|पर|में|pe|par|me))(?=\s|,|[?!.।]|$)/i.exec(rawText);
  if (sitePeMatch && sitePeMatch[1]) {
    const s = cleanQuerySiteCandidate(sitePeMatch[1]);
    if (s) {
      return s;
    }
  }

  // 5. Pattern: English "at <Name> site" or "from <Name>"
  const engSiteMatch = /(?:^|\s|,)(?:at|for)\s+([A-Za-z][A-Za-z0-9]*(?:\s+[A-Za-z][A-Za-z0-9]*)?)\s+site(?=\s|,|[?!.।]|$)/i.exec(rawText);
  if (engSiteMatch && engSiteMatch[1]) {
    const s = cleanQuerySiteCandidate(engSiteMatch[1]);
    if (s) {
      return s;
    }
  }

  const engFromMatch = /(?:^|\s|,)from\s+([A-Za-z\u0900-\u097F]+(?:\s+[A-Za-z\u0900-\u097F]+)?)(?=\s+(?:for|on|in|today|yesterday|rupees|rs|inr|\d)|\s*,|\s*[?!.।]|$)/i.exec(rawText);
  if (engFromMatch && engFromMatch[1]) {
    const s = cleanQuerySiteCandidate(engFromMatch[1]);
    if (s) {
      return s;
    }
  }

  return null;
}

/**
 * Fallback site/contractor extractor used ONLY for query_* utterances
 * when `extractSite` returned null (handles bare names without "जी",
 * Hindi/Hinglish postpositions, and English prepositions/subject verbs).
 *
 * @param {string} rawText
 * @returns {string | null}
 */
function extractQuerySite(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const cleaned = rawText.trim().replace(/[?!.।]+$/g, '').trim();
  if (!cleaned) return null;

  // 1. Hindi/Hinglish postpositions: "<Name> का/की/के/से/को/पर/पे/में/ka/ki/ke/se/ko/par/pe"
  const postMatch = /(?:^|\s|,)(?:आज\s+|कल\s+|परसों\s+|aaj\s+|kal\s+|parso\s+)?([^\s,?!.।]+(?:\s+[^\s,?!.।]+)?)\s+(?:का|की|के|से|को|पर|पे|में|ने|ka|ki|ke|se|ko|par|pe|me|mein|ne)(?=\s|,|[?!.।]|$)/i.exec(cleaned);
  if (postMatch && postMatch[1]) {
    const s = cleanQuerySiteCandidate(postMatch[1]);
    if (s) return s;
  }

  // 2. English subject before owe/pay/give: "how much does <Name> owe me"
  const engSubjMatch = /(?:does|did|has)\s+([A-Za-z0-9\u0900-\u097F]+(?:\s+[A-Za-z0-9\u0900-\u097F]+)?)\s+(?:owe|owes|pay|paid|give|gave)(?=\s|,|[?!.।]|$)/i.exec(cleaned);
  if (engSubjMatch && engSubjMatch[1]) {
    const s = cleanQuerySiteCandidate(engSubjMatch[1]);
    if (s) return s;
  }

  // 3. English preposition: "from/for/at/with/by <Name>"
  const engPrepMatch = /(?:from|for|at|with|by)\s+([A-Za-z0-9\u0900-\u097F]+(?:\s+[A-Za-z0-9\u0900-\u097F]+)?)(?=\s+(?:ka|ki|ke|in|on|this|last|today|yesterday|till|so|yet|total|owe|paid|earned|work|worked)\b|\s*,|\s*[?!.।]|$)/i.exec(cleaned);
  if (engPrepMatch && engPrepMatch[1]) {
    const s = cleanQuerySiteCandidate(engPrepMatch[1]);
    if (s) return s;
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
 *   intent: 'work' | 'payment' | 'advance' | 'query_earned' | 'query_received' | 'query_pending' | 'query_days' | 'query_last_advance' | 'query_ranking' | 'query_full_statement' | 'unknown' | 'ambiguous',
 *   amount: number | null,
 *   hours: number | null,
 *   days: number | null,
 *   rate: number | null,
 *   date: string,
 *   site: string | null,
 *   dateRange?: { start: string, end: string } | null,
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
  let days = null;
  let rate = null;
  let date = baseToday;
  let site = extractSite(transcript);

  if (!norm) {
    return {
      transcript,
      intent: 'unknown',
      amount: null,
      hours: null,
      days: null,
      rate: null,
      date: baseToday,
      site: null,
      warnings: [],
      needsClarification: 'intent_unclear'
    };
  }

  // ----------------------------------------------------
  // 1. DATE EXTRACTION
  // ----------------------------------------------------
  if (/(?:^|\s)(?:आज|aaj|today)(?=\s|$)/i.test(norm)) {
    date = baseToday;
  } else if (/(?:^|\s)(?:कल|kal|yesterday)(?=\s|$)/i.test(norm)) {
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
      // Resolve an explicit ordinal day or ask when a date was mentioned without a day.
      const tarikhMatch =
        /(?:^|\s)(\d+|[\u0900-\u097F]+?)(?:वीं)?\s*(?:तारीख|tarikh|tareekh)(?=\s|$)/i.exec(norm);
      const englishOrdinalMatch =
        /(?:^|\s)(\d+)(?:st|nd|rd|th)(?=\s|$)/i.exec(norm);
      const hasDateCue = /(?:तारीख|tarikh|tareekh)/i.test(norm);
      if (tarikhMatch || englishOrdinalMatch || hasDateCue) {
        const dayToken = tarikhMatch?.[1] ?? englishOrdinalMatch?.[1];
        const day = /^\d+$/.test(dayToken || '')
          ? Number(dayToken)
          : getWordValue(dayToken);
        const resolved = resolveDayOfMonth(day, baseToday);
        if (resolved) {
          date = resolved;
        } else {
          date = null;
          needsClarification = 'date_missing';
        }
      } else {
        // Default to today if no date keyword present
        date = baseToday;
        warnings.push('date_defaulted_today');
      }
    }
  }

  // ----------------------------------------------------
  // 2. QUERY DETECTION
  // ----------------------------------------------------
  const resolveQuerySite = () => {
    const candidate = site || extractQuerySite(transcript);
    return candidate ? cleanQuerySiteCandidate(candidate) : null;
  };
  const dateRange = resolvePeriod(transcript, baseToday);
  const needsPeriodClarification = !dateRange && hasPeriodCue(transcript);
  const queryResult = (queryIntent, querySite = resolveQuerySite()) => ({
    transcript,
    intent: queryIntent,
    amount: null,
    hours: null,
    date,
    site: querySite,
    dateRange,
    warnings,
    needsClarification: needsPeriodClarification ? 'period_unknown' : false
  });

  if (
    /\bfull\s+(?:statement|hisaab|account)\b|(?:पूरा|पूरे|पूरी)\s+हिसाब|(?:poora|poore|poori)\s+hisaab|(?:हिसाब|hisaab)\s+(?:बताओ|batao|दिखाओ|dikhao|show|tell)/i.test(norm)
  ) {
    return queryResult('query_full_statement');
  }

  // Ranking and last-advance questions must precede the broader balance/payment intents.
  if (
    /(?:(?:किस|kis)\s+(?:ठेकेदार|thekedar|contractor).*(?:सबसे|ज्यादा|ज़्यादा|अधिक|sabse|zyada|most)|(?:सबसे|ज्यादा|ज़्यादा|अधिक|sabse|zyada)\s+.*(?:बाकी|baaki).*?(?:किस|kis)\s+(?:ठेकेदार|thekedar|contractor)|which\s+contractor.*(?:most|highest).*pending|who\s+owes\s+me\s+the\s+most|who\s+is\s+owed\s+the\s+most)/i.test(norm)
  ) {
    const candidate = resolveQuerySite();
    const genericContractor = /^(?:ठेकेदार|thekedar|contractor)$/i.test(candidate || '');
    return queryResult('query_ranking', genericContractor ? null : candidate);
  }

  if (
    /(?:पिछली\s+बार.*(?:एडवांस|एडवान्स|अग्रिम|पेशगी)|(?:एडवांस|एडवान्स|अग्रिम|पेशगी).*(?:पिछली\s+बार)|pichhli?\s+baar.*advance|(?:last|pichhli?)\s+(?:time\s+)?advance|advance.*(?:last|pichhli?)\s+(?:time|baar)|what\s+was\s+my\s+last\s+advance)/i.test(norm)
  ) {
    return queryResult('query_last_advance');
  }

  // query_earned: कितनी कमाई / कुल कमाई / kitni kamai / how much earned
  if (/(?:कितनी|कितना|कुल|kitni|kitna|total)\s*(?:कमाई|कमाया|मजदूरी|kamai|kamaya|majdoori|mazdoori|earned|earn|earnings)|(?:कमाई|कमाया|kamai|kamaya)\s*(?:कितनी|कितना|कुल|kitni|kitna|total)|how\s+much\b.*\b(?:earn|earned|earnings)/i.test(norm)) {
    return queryResult('query_earned');
  }

  // query_received: कितने पैसे मिले / कितना मिला / kitne paise mile / how much paid or received
  if (/(?:कितने|कितना|kitne|kitna)\s*(?:पैसे|पैसा|रुपये|paise|paisa|rupaye|rupees|rs)?\s*(?:मिले|मिला|प्राप्त|दिए|दिया|mile|mila|diye|diya|received|paid)|(?:how\s+much|total)\b.*\b(?:received|receive|paid|pay)\b/i.test(norm)) {
    return queryResult('query_received');
  }

  // query_pending: कितने पैसे बाकी / बकाया / baaki / owe / pending / balance
  if (/(?:बाकी|बकाया|बचा|baaki|baki|bakaya|pending|owe|owes|owed|due|balance)/i.test(norm) && !/(?:काम किया|दिए|मिला|kaam kiya|diye|mila)/i.test(norm)) {
    return queryResult('query_pending');
  }

  // query_days: कितने दिन काम / kitne din kaam / how many days
  if (/(?:कितने|kitne)\s+(?:दिन|din)\s*(?:काम|हाजिरी|kaam|kam)?|how\s+many\s+days\b/i.test(norm)) {
    return queryResult('query_days');
  }

  // ----------------------------------------------------
  // 3. INTENT DETECTION (work, payment, advance)
  // ----------------------------------------------------
  const hasNegatedAction = /(?:^|\s)(?:काम\s+नहीं\s+किया|कााम\s+नहीं\s+किया|काम\s+नही\s+किया|नहीं\s+मिले|नही\s+मिले|नहीं\s+मिला|नही\s+मिला|didn\s+t\s+(?:get\s+paid|work)|did\s+not\s+(?:get\s+paid|work)|not\s+(?:paid|received)|nahi\s+mila|nahi\s+mile|kaam\s+nahi\s+kiya)(?=\s|$)/i.test(norm);
  const hasFirstPersonGiver =
    /(?:^|\s)(?:मैंने|मैने|मैं\s+ने|हमने|हम\s+ने)(?:\s+(?!ने(?:\s|$))\S+)*\s+(?:दिए|दिया|दी|दे\s+दिए|दे\s+दिया|लौटाए|लौटाया|वापस\s+दिए|वापस\s+किए)(?=\s|$)/i.test(norm) ||
    /(?:^|\s)(?:maine|main\s+ne|mai\s+ne|hamne|humne|hum\s+ne)(?:\s+(?!ne(?:\s|$))\S+)*\s+(?:diye|diya|di|de\s+diye|de\s+diya|wapas\s+diye|wapas\s+kiye)(?=\s|$)/i.test(norm) ||
    /(?:^|\s)i\s+(?:gave|paid|have\s+given|have\s+paid)(?=\s|$)/i.test(norm);
  const hasAdvanceCue = /(?:^|\s)(एडवांस|एडवान्स|अग्रिम|पेशगी|उधार|advance|udhaar|udhar)(?=\s|$)/i.test(norm);
  const hasWorkCue = /(?:^|\s)(काम किया|काम के|काम का|काम की|काम पर गया|काम पर गई|काम पे गया|काम पे गई|काम करा|काम हुआ|दिहाडी|दिहाड़ी|दिहाड़ी|दिहाड़ी मिली|दिहाड़ी बन गई|दिहाड़ी बनी|दहाड़ी|दहाडी|दहाड़ी बनी|मजदूरी|मज़दूरी|हाजिरी|कमाई|कमाए|kamay|kamaya|kaam kiya|kam kiya|kaam ke|kaam ka|kaam ki|dihaadi|dihadi|mazdoori|majdoori|work|worked|earn|earned)(?=\s|$)/i.test(norm);
  const hasPaymentCue = /(?:^|\s)(मिले|मिला|मिली|दिए|दिया|दी|भुगतान|पैसे दिए|रुपये दिए|पेमेंट|payment|diya|diye|mila|mile|paid|received|got)(?=\s|$)/i.test(norm);
  const hasWorkReceivedCue =
    (hasWorkCue || /(?:^|\s)काम(?=\s|$)/i.test(norm)) &&
    /(?:^|\s)(?:मिले|मिली|mile|mili)(?=\s|$)/i.test(norm);

  if (hasNegatedAction) {
    intent = 'unknown';
    needsClarification = 'intent_unclear';
  } else if (hasWorkReceivedCue) {
    intent = 'work';
  } else if (hasFirstPersonGiver) {
    intent = 'unknown';
    needsClarification = 'direction_unclear';
  } else if (hasAdvanceCue) {
    // Advance cue wins over payment cue
    intent = 'advance';
  } else if (hasWorkCue && hasPaymentCue) {
    // Both work and payment cues present -> ambiguous!
    intent = 'ambiguous';
    if (needsClarification !== 'date_missing') {
      needsClarification = 'intent_ambiguous';
    }
  } else if (hasWorkCue) {
    intent = 'work';
  } else if (hasPaymentCue) {
    intent = 'payment';
  } else {
    intent = 'unknown';
    if (needsClarification !== 'date_missing') {
      needsClarification = 'intent_unclear';
    }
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

  // Optional agreed work days/rate. Day counts and daily rates are kept out of
  // the generic amount extraction and are only accepted for work entries.
  let agreedDetails = { days: null, rate: null, total: null };
  if (intent === 'unknown' && !hasNegatedAction && !hasFirstPersonGiver) {
    const inferred = parseAgreedWorkDetails(transcript);
    if (inferred.days !== null || inferred.rate !== null || inferred.total !== null) {
      intent = 'work';
      if (needsClarification !== 'date_missing') {
        needsClarification = false;
      }
    }
  }
  if (intent === 'work') {
    agreedDetails = parseAgreedWorkDetails(transcript);
    days = agreedDetails.days;
    rate = agreedDetails.rate;
  }

  if (needsClarification !== 'date_missing') {
    if (intent === 'work' && days !== null && rate === null) {
      if (agreedDetails.total !== null) {
        if (agreedDetails.total % days === 0) {
          rate = agreedDetails.total / days;
          amount = agreedDetails.total;
        } else {
          needsClarification = 'amount_days_division';
        }
      } else {
        needsClarification = 'rate_missing';
      }
    } else if (intent === 'work' && rate !== null && days === null) {
      needsClarification = 'days_missing';
    } else if (intent === 'work' && days !== null && rate !== null) {
      amount = days * rate;
    }
  }

  const canExposeHourlyAmount =
    hours !== null &&
    moneyCandidates.length === 1 &&
    !hasNegatedAction &&
    !hasFirstPersonGiver &&
    (needsClarification === 'intent_unclear' ||
      (needsClarification === 'intent_ambiguous' && !moneyCandidates[0].hasCurrencyWord));

  // Keep a unique hourly amount visible while still requiring intent clarification.
  if (needsClarification) {
    if (canExposeHourlyAmount) amount = moneyCandidates[0].value;
    return {
      transcript,
      intent,
      amount,
      hours,
      date,
      site,
      days,
      rate,
      warnings,
      needsClarification
    };
  }

  // Validation of money amount for work, payment, and advance
  const hasAgreedWorkAmount = intent === 'work' && days !== null && rate !== null;
  if (!hasAgreedWorkAmount && moneyCandidates.length === 0) {
    needsClarification = 'amount_missing';
    amount = null;
  } else if (!hasAgreedWorkAmount) {
    // Check distinct amount values
    const distinctValues = Array.from(new Set(moneyCandidates.map((c) => c.value)));

    if (distinctValues.length > 1) {
      needsClarification = 'amount_multiple';
      amount = null;
    } else {
      const selectedCand = moneyCandidates[0];
      if (selectedCand.value <= 0) {
        needsClarification = 'amount_missing';
        amount = null;
      } else {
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
  }

  return {
    transcript,
    intent,
    amount,
    hours,
    days,
    rate,
    date,
    site,
    warnings,
    needsClarification
  };
}
