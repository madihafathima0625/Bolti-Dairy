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
import { buildBackup, parseBackup } from './backup';

export const STORAGE_KEY = 'bolti-diary:v1';
const LEGACY_CORRUPT_BACKUP_KEY = 'bolti-diary:v1:corrupt';
export const CORRUPT_BACKUP_PREFIX = `${LEGACY_CORRUPT_BACKUP_KEY}:`;
export const CORRUPT_BACKUP_KEY = `${CORRUPT_BACKUP_PREFIX}${Date.now()}`;
const MAX_CORRUPT_COPIES = 3;

// In-memory fallback if localStorage is disabled, throws, or is unavailable
let memoryStore = null;
let lastLoadStatus = {
  corrupt: false,
  droppedInvalidCount: 0,
  corruptCopySaved: null,
};

function listCorruptCopyKeys(storage) {
  const keys = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (
      key === LEGACY_CORRUPT_BACKUP_KEY ||
      (typeof key === 'string' && key.startsWith(CORRUPT_BACKUP_PREFIX))
    ) {
      keys.push(key);
    }
  }
  return keys;
}

function corruptCopyTimestamp(key) {
  if (key === LEGACY_CORRUPT_BACKUP_KEY) return Number.NEGATIVE_INFINITY;
  const timestamp = Number(key.slice(CORRUPT_BACKUP_PREFIX.length).split('-')[0]);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function nextCorruptCopyKey(storage) {
  if (storage.getItem(CORRUPT_BACKUP_KEY) === null) return CORRUPT_BACKUP_KEY;

  const timestamp = Date.now();
  let suffix = 0;
  let key = `${CORRUPT_BACKUP_PREFIX}${timestamp}`;
  while (storage.getItem(key) !== null) {
    suffix += 1;
    key = `${CORRUPT_BACKUP_PREFIX}${timestamp}-${suffix}`;
  }
  return key;
}

function saveCorruptCopy(rawValue) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const storage = window.localStorage;
    storage.setItem(nextCorruptCopyKey(storage), rawValue);
    const copies = listCorruptCopyKeys(storage)
      .sort((left, right) => corruptCopyTimestamp(left) - corruptCopyTimestamp(right));
    while (copies.length > MAX_CORRUPT_COPIES) {
      storage.removeItem(copies.shift());
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Resets the in-memory fallback store (useful for testing).
 */
export function clearMemoryStore() {
  memoryStore = null;
}

export function getStorageStatus() {
  return { ...lastLoadStatus };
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
  lastLoadStatus = {
    corrupt: false,
    droppedInvalidCount: 0,
    corruptCopySaved: null,
  };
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
        lastLoadStatus = {
          corrupt: true,
          droppedInvalidCount: 0,
          corruptCopySaved: saveCorruptCopy(rawValue),
        };
        memoryStore = [];
        return [];
      }

      // Root must be an array
      if (!Array.isArray(parsed)) {
        lastLoadStatus = {
          corrupt: true,
          droppedInvalidCount: 0,
          corruptCopySaved: saveCorruptCopy(rawValue),
        };
        memoryStore = [];
        return [];
      }

      // Validate each item; drop invalid ones
      const validEntries = [];
      let droppedInvalidCount = 0;
      for (const item of parsed) {
        const result = validateEntry(item);
        if (result.ok) {
          validEntries.push(result.entry);
        } else {
          droppedInvalidCount += 1;
        }
      }

      if (droppedInvalidCount > 0) {
        lastLoadStatus = {
          corrupt: false,
          droppedInvalidCount,
          corruptCopySaved: saveCorruptCopy(rawValue),
        };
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
export function exportJson(entries, now = new Date()) {
  return JSON.stringify(buildBackup(entries, now), null, 2);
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

  const parsed = parseBackup(text);
  if (parsed.meta.entryCount > 5000) {
    return { ok: false, error: 'बैकअप में 5000 से ज़्यादा प्रविष्टियाँ नहीं हो सकतीं।' };
  }
  if (parsed.invalid.length > 0) {
    const invalid = parsed.invalid[0];
    return {
      ok: false,
      error: invalid.index >= 0
        ? `Invalid entry at index ${invalid.index}: ${invalid.reason}`
        : invalid.reason,
    };
  }
  if (parsed.duplicateIdsInFile.length > 0) {
    return { ok: false, error: 'बैकअप में एक ही प्रविष्टि की पहचान दो बार है।' };
  }

  return { ok: true, entries: parsed.valid };
}
