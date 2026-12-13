/**
 * Bolti Diary — Tiny i18n helper
 *
 * Reads strings from the active locale table ('hi' or 'en')
 * and interpolates `{param}` placeholders.
 */

import hi from './hi';
import en from './en';

const dictionaries = {
  hi,
  'hi-IN': hi,
  en,
  'en-IN': en,
};

const SUPPORTED_LOCALES = new Set(['hi', 'en']);
let currentLocale = 'hi';
const MISSING_TRANSLATION_FALLBACK = {
  hi: 'समझ नहीं आया, फिर से बोलिए',
  en: 'Sorry, I did not understand. Please speak again.',
};

export function normalizeLocale(locale) {
  if (typeof locale !== 'string') return 'hi';
  const base = locale.trim().toLowerCase().split('-')[0];
  return SUPPORTED_LOCALES.has(base) ? base : 'hi';
}

/**
 * Translates a key using the active locale dictionary.
 * Falls back to a localized prompt if the key is missing.
 *
 * @param {string} key
 * @param {Record<string, string | number>} [params]
 * @returns {string}
 */
export function t(key, params = {}) {
  const dict = dictionaries[currentLocale] || hi;
  let template = dict[key];
  if (typeof template !== 'string' || template === key) {
    return MISSING_TRANSLATION_FALLBACK[currentLocale] || MISSING_TRANSLATION_FALLBACK.hi;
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

export function setLocale(locale) {
  currentLocale = normalizeLocale(locale);
  return currentLocale;
}

export function getSpeechLang(locale = currentLocale) {
  return normalizeLocale(locale) === 'en' ? 'en-IN' : 'hi-IN';
}
