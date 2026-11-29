/**
 * Bolti Diary — Tiny i18n helper
 *
 * Reads strings from the active locale table (currently Hindi 'hi-IN')
 * and interpolates `{param}` placeholders.
 */

import hi from './hi';

const dictionaries = {
  hi,
  'hi-IN': hi,
};

let currentLocale = 'hi';
const MISSING_TRANSLATION_FALLBACK = 'समझ नहीं आया, फिर से बोलिए';

/**
 * Translates a key using the active locale dictionary.
 * Falls back to a Hindi prompt if the key is missing.
 *
 * @param {string} key
 * @param {Record<string, string | number>} [params]
 * @returns {string}
 */
export function t(key, params = {}) {
  const dict = dictionaries[currentLocale] || hi;
  let template = dict[key];
  if (typeof template !== 'string' || template === key) {
    return MISSING_TRANSLATION_FALLBACK;
  }

  for (const [paramKey, paramValue] of Object.entries(params)) {
    const val = paramValue === undefined || paramValue === null ? '' : String(paramValue);
    template = template.replaceAll(`{${paramKey}}`, val);
  }

  return template;
}

export function getLocale() {
  return currentLocale;
}
