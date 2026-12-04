/**
 * Bolti Diary - Deterministic Contractor / Site Phonetic Matching
 *
 * Pure JavaScript, zero dependencies, no LLM, no network.
 * Normalizes Devanagari and Latin/Hinglish contractor names to a conservative
 * phonetic key for exact-key matching across script and honorific variants.
 */

const HONORIFIC_TOKENS = new Set([
  'जी', 'ji', 'jee',
  'saheb', 'sahab', 'sahib', 'साहब', 'साहिब', 'साहेब',
  'seth', 'सेठ',
  'ठेकेदार', 'thekedar', 'contractor',
  'भाई', 'bhai',
  'के', 'ke', 'का', 'ka',
]);

const DEVANAGARI_VOWELS = {
  'अ': 'a',
  'आ': 'a',
  'इ': 'i',
  'ई': 'i',
  'उ': 'u',
  'ऊ': 'u',
  'ऋ': 'ri',
  'ए': 'e',
  'ऐ': 'ai',
  'ओ': 'o',
  'औ': 'au',
};

const DEVANAGARI_MATRAS = {
  '\u093E': 'a',  // ा
  '\u093F': 'i',  // ि
  '\u0940': 'i',  // ी
  '\u0941': 'u',  // ु
  '\u0942': 'u',  // ू
  '\u0943': 'ri', // ृ
  '\u0947': 'e',  // े
  '\u0948': 'ai', // ै
  '\u094B': 'o',  // ो
  '\u094C': 'au', // ौ
};

const DEVANAGARI_CONSONANTS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'ch', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
};

const LABIAL_CONSONANTS = new Set(['प', 'फ', 'ब', 'भ', 'म']);

function normalizeDevanagariNuktasAndDigits(text) {
  return text
    .replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/\u0958/g, 'क')
    .replace(/\u0959/g, 'ख')
    .replace(/\u095A/g, 'ग')
    .replace(/\u095B/g, 'ज')
    .replace(/\u095C/g, 'ड')
    .replace(/\u095D/g, 'ढ')
    .replace(/\u095E/g, 'फ')
    .replace(/\u095F/g, 'य')
    .replace(/\u093C/g, '');
}

function transliterateDevanagariWord(word) {
  let out = '';
  for (let i = 0; i < word.length; i += 1) {
    const ch = word[i];
    const next = word[i + 1] || '';

    // Special conjunct: ज्ञ -> gy
    if (ch === 'ज' && next === '\u094D' && word[i + 2] === 'ञ') {
      const afterConj = word[i + 3] || '';
      if (afterConj === '\u094D') {
        out += 'gy';
        i += 3;
      } else if (DEVANAGARI_MATRAS[afterConj]) {
        out += 'gy' + DEVANAGARI_MATRAS[afterConj];
        i += 3;
      } else if (i + 2 === word.length - 1) {
        out += 'gy';
        i += 2;
      } else {
        out += 'gya';
        i += 2;
      }
      continue;
    }

    if (DEVANAGARI_CONSONANTS[ch]) {
      const base = DEVANAGARI_CONSONANTS[ch];
      if (next === '\u094D') {
        // Halant suppresses inherent 'a'
        out += base;
        i += 1;
      } else if (DEVANAGARI_MATRAS[next]) {
        out += base + DEVANAGARI_MATRAS[next];
        i += 1;
      } else if (i === word.length - 1) {
        // Word-final schwa deletion in Hindi (e.g. रमेश -> ramesh, राम -> ram)
        out += base;
      } else {
        out += base + 'a';
      }
      continue;
    }

    if (DEVANAGARI_VOWELS[ch]) {
      out += DEVANAGARI_VOWELS[ch];
      continue;
    }

    if (ch === '\u0902') {
      // Anusvara: 'm' before labials (प/फ/ब/भ/म), 'n' otherwise
      out += LABIAL_CONSONANTS.has(next) ? 'm' : 'n';
      continue;
    }

    if (ch === '\u0901') {
      out += 'n';
      continue;
    }

    if (ch === '\u0903') {
      out += 'h';
      continue;
    }

    if (ch === '\u094D' || DEVANAGARI_MATRAS[ch]) {
      continue;
    }

    out += ch;
  }
  return out;
}

function collapsePhoneticLatin(latin) {
  return latin
    .replace(/w/g, 'v')
    .replace(/([bcdfghjklmnpqrstvwxyz])er([bcdfghjklmnpqrstvwxyz])/g, '$1ar$2')
    .replace(/a+/g, 'a')
    .replace(/ee+/g, 'i')
    .replace(/i+/g, 'i')
    .replace(/oo+/g, 'u')
    .replace(/u+/g, 'u')
    .replace(/([a-z])\1+/g, '$1');
}

function extractCleanTokens(name) {
  if (typeof name !== 'string') return [];
  const base = normalizeDevanagariNuktasAndDigits(name.normalize('NFC').trim().toLowerCase())
    .replace(/[^\w\s\u0900-\u097F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return [];

  return base
    .split(' ')
    .filter((token) => token && !HONORIFIC_TOKENS.has(token));
}

/**
 * Returns a normalized conservative phonetic key for a contractor or site name.
 *
 * @param {string} name
 * @returns {string}
 */
export function siteKey(name) {
  const tokens = extractCleanTokens(name);
  if (tokens.length === 0) return '';

  const rawStem = tokens.join('');
  // Guard against one-character names (including single Devanagari letters like "श" -> "sh")
  if (rawStem.length < 2) {
    return rawStem.toLowerCase();
  }

  const transliterated = tokens.map(transliterateDevanagariWord).join('');
  return collapsePhoneticLatin(transliterated);
}

/**
 * Returns true only if both names produce non-empty phonetic keys of length >= 2
 * and those keys are exactly equal.
 *
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function sitesMatch(a, b) {
  const tokensA = extractCleanTokens(a);
  const tokensB = extractCleanTokens(b);
  if (tokensA.join('').length < 2 || tokensB.join('').length < 2) {
    return false;
  }
  const keyA = siteKey(a);
  const keyB = siteKey(b);
  if (!keyA || !keyB || keyA.length < 2 || keyB.length < 2) {
    return false;
  }
  return keyA === keyB;
}

/**
 * Finds the stored canonical spelling in `entries` matching `spokenSite` via `sitesMatch`.
 * If multiple distinct spellings match, returns the most recently used one (by date,
 * then createdAt, then later array position). Returns trimmed `spokenSite` if none match.
 *
 * @param {string} spokenSite
 * @param {Array<object>} entries
 * @returns {string}
 */
export function resolveCanonicalSite(spokenSite, entries = []) {
  const cleanSpoken = typeof spokenSite === 'string' ? spokenSite.trim() : '';
  if (!cleanSpoken) return '';
  if (!Array.isArray(entries) || entries.length === 0) return cleanSpoken;

  const matching = [];
  for (let idx = 0; idx < entries.length; idx += 1) {
    const entry = entries[idx];
    const stored = (entry?.site || '').trim();
    if (stored && sitesMatch(cleanSpoken, stored)) {
      matching.push({ stored, date: entry.date || '', createdAt: entry.createdAt || '', idx });
    }
  }

  if (matching.length === 0) return cleanSpoken;

  matching.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    if (a.createdAt !== b.createdAt) return b.createdAt.localeCompare(a.createdAt);
    return b.idx - a.idx;
  });

  return matching[0].stored;
}
