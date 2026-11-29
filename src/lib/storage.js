/**
 * Bolti Diary - Ledger Storage & Persistence Module
 * 
 * Manages saving and loading of diary records to localStorage ('bolti-diary:v1').
 * Resilient against:
 * - Corrupted JSON (safely stored under backup key, returns [])
 * - Storage exceptions / quota / disabled localStorage (falls back to memory)
 * - Malformed records (validates entries and drops invalid ones)
 * - Import / export JSON functionality
 */

import { validateEntry } from './ledger';

export const STORAGE_KEY = 'bolti-diary:v1';
export const CORRUPT_BACKUP_KEY = 'bolti-diary:v1:corrupt';

// In-memory fallback if localStorage is disabled, throws, or is unavailable
let memoryStore = null;

/**
 * Resets the in-memory fallback store (useful for testing).
 */
export function clearMemoryStore() {
  memoryStore = null;
}

/**
 * Checks whether persistent localStorage is available and working.
 *
 * @returns {boolean}
 */
export function isPersistent() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    const probeKey = '__bolti_storage_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return true;
  } catch {
    return false;
  }
}

/**
 * Loads and validates entries from storage.
 * - Returns [] if empty.
 * - If JSON is corrupt, stores raw value in backup key and returns [].
 * - Validates each item; drops any invalid entries.
 * - Falls back to in-memory store if localStorage throws or is unavailable.
 *
 * @returns {Array<object>}
 */
export function loadEntries() {
  const canUseLocalStorage = isPersistent();

  if (canUseLocalStorage) {
    try {
      const rawValue = window.localStorage.getItem(STORAGE_KEY);
      if (rawValue === null) {
        memoryStore = [];
        return [];
      }

      let parsed = null;
      try {
        parsed = JSON.parse(rawValue);
      } catch {
        // Corrupt JSON: back up raw value and return empty array
        try {
          window.localStorage.setItem(CORRUPT_BACKUP_KEY, rawValue);
        } catch {}
        memoryStore = [];
        return [];
      }

      // Root must be an array
      if (!Array.isArray(parsed)) {
        try {
          window.localStorage.setItem(CORRUPT_BACKUP_KEY, rawValue);
        } catch {}
        memoryStore = [];
        return [];
      }

      // Validate each item; drop invalid ones
      const validEntries = [];
      for (const item of parsed) {
        const result = validateEntry(item);
        if (result.ok) {
          validEntries.push(result.entry);
        }
      }

      // Sync memory store
      memoryStore = validEntries.map((e) => ({ ...e }));
      return validEntries;
    } catch {
      // In case localStorage throws unexpectedly during access
    }
  }

  // Fallback to in-memory store when localStorage is unavailable / throwing
  if (memoryStore !== null && Array.isArray(memoryStore)) {
    return memoryStore.map((e) => ({ ...e }));
  }
  return [];
}

/**
 * Saves entries to localStorage (or in-memory store on failure).
 *
 * @param {Array<object>} entries
 * @returns {boolean} true if saved (either to storage or fallback)
 */
export function saveEntries(entries) {
  const safeEntries = Array.isArray(entries) ? entries : [];
  
  // Always update memory store
  memoryStore = safeEntries.map((e) => ({ ...e }));

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safeEntries));
      return true;
    }
  } catch {
    // Falls back to in-memory storage silently without crashing
  }

  return false;
}

/**
 * Serializes entries to a formatted JSON string for backup export.
 *
 * @param {Array<object>} entries
 * @returns {string}
 */
export function exportJson(entries) {
  const list = Array.isArray(entries) ? entries : [];
  return JSON.stringify(list, null, 2);
}

/**
 * Parses and validates an exported JSON string.
 *
 * @param {string} text
 * @returns {{ ok: true, entries: Array<object> } | { ok: false, error: string }}
 */
export function importJson(text) {
  if (typeof text !== 'string') {
    return { ok: false, error: 'Import content must be a JSON string.' };
  }
  if (text.length > 1000000) {
    return { ok: false, error: 'बैकअप फ़ाइल बहुत बड़ी है। 10 लाख अक्षरों से छोटी फ़ाइल चुनें।' };
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return { ok: false, error: `Invalid JSON syntax: ${err.message}` };
  }

  if (!Array.isArray(parsed)) {
    return { ok: false, error: 'Import data must be a JSON array of diary entries.' };
  }
  if (parsed.length > 5000) {
    return { ok: false, error: 'बैकअप में 5000 से ज़्यादा प्रविष्टियाँ नहीं हो सकतीं।' };
  }

  const validEntries = [];
  const seenIds = new Set();
  for (let i = 0; i < parsed.length; i++) {
    const check = validateEntry(parsed[i]);
    if (!check.ok) {
      return {
        ok: false,
        error: `Invalid entry at index ${i}: ${check.error}`
      };
    }
    if (seenIds.has(check.entry.id)) {
      return { ok: false, error: 'बैकअप में एक ही प्रविष्टि की पहचान दो बार है।' };
    }
    seenIds.add(check.entry.id);
    validEntries.push(check.entry);
  }

  return { ok: true, entries: validEntries };
}
