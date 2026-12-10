import {
  pending,
  totalEarned,
  totalReceived,
  validateEntry,
} from './ledger';

const APP_NAME = 'bolti-diary';
const FORMAT_VERSION = 1;
const MAX_BACKUP_LENGTH = 1000000;
const MAX_ENTRY_COUNT = 5000;

function invalidResult(reason, meta = {}) {
  return {
    valid: [],
    invalid: [{ index: -1, reason }],
    duplicateIdsInFile: [],
    meta: {
      format: 'unknown',
      app: null,
      formatVersion: null,
      exportedAt: null,
      entryCount: null,
      ...meta,
    },
  };
}

function stableContent(entry) {
  const content = {};
  for (const key of Object.keys(entry || {}).filter((key) => key !== 'id').sort()) {
    content[key] = entry[key];
  }
  return stableStringify(content);
}

function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const properties = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`);
    return `{${properties.join(',')}}`;
  }
  return JSON.stringify(value);
}

function assertEntryArrays(current, incoming) {
  if (!Array.isArray(current) || !Array.isArray(incoming)) {
    throw new TypeError('Current and incoming entries must be arrays.');
  }
  const ids = new Set();
  for (const entry of incoming) {
    if (!entry || typeof entry.id !== 'string' || !entry.id) {
      throw new TypeError('Incoming entries must have an ID.');
    }
    if (ids.has(entry.id)) {
      throw new TypeError('Incoming entries must not contain duplicate IDs.');
    }
    ids.add(entry.id);
  }
}

function isProbableDuplicate(left, right) {
  return left.id !== right.id &&
    left.type === right.type &&
    left.date === right.date &&
    left.amount === right.amount &&
    (left.site || '') === (right.site || '');
}

function totals(entries) {
  return {
    earned: totalEarned(entries),
    received: totalReceived(entries),
    pending: pending(entries),
  };
}

export function buildBackup(entries, now = new Date()) {
  const list = Array.isArray(entries) ? entries : [];
  return {
    app: APP_NAME,
    formatVersion: FORMAT_VERSION,
    exportedAt: new Date(now).toISOString(),
    entryCount: list.length,
    entries: list,
  };
}

export function parseBackup(text) {
  try {
    if (typeof text !== 'string') {
      return invalidResult('Backup content must be a JSON string.');
    }
    if (text.length > MAX_BACKUP_LENGTH) {
      return invalidResult('Backup file is too large.');
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return invalidResult('Invalid JSON syntax.');
    }

    let records;
    let meta;
    if (Array.isArray(parsed)) {
      records = parsed;
      meta = {
        format: 'legacy',
        app: null,
        formatVersion: null,
        exportedAt: null,
        entryCount: records.length,
      };
    } else if (parsed && typeof parsed === 'object') {
      meta = {
        format: 'v1',
        app: parsed.app ?? null,
        formatVersion: parsed.formatVersion ?? null,
        exportedAt: parsed.exportedAt ?? null,
        entryCount: parsed.entryCount ?? null,
      };
      if (parsed.app !== APP_NAME) {
        return invalidResult('Backup app name is not supported.', meta);
      }
      if (parsed.formatVersion !== FORMAT_VERSION) {
        return invalidResult('Backup format version is not supported.', meta);
      }
      if (
        typeof parsed.exportedAt !== 'string' ||
        Number.isNaN(Date.parse(parsed.exportedAt))
      ) {
        return invalidResult('Backup export time is invalid.', meta);
      }
      if (!Array.isArray(parsed.entries)) {
        return invalidResult('Backup entries must be an array.', meta);
      }
      records = parsed.entries;
      if (
        !Number.isSafeInteger(parsed.entryCount) ||
        parsed.entryCount !== records.length
      ) {
        return invalidResult('Backup entry count does not match its contents.', meta);
      }
    } else {
      return invalidResult('Backup must be an array or a v1 backup envelope.');
    }

    if (records.length > MAX_ENTRY_COUNT) {
      return invalidResult('Backup contains too many entries.', meta);
    }

    const valid = [];
    const invalid = [];
    const seenIds = new Set();
    const duplicateIds = new Set();
    records.forEach((record, index) => {
      const check = validateEntry(record);
      if (!check.ok) {
        invalid.push({ index, reason: check.error });
        return;
      }
      if (seenIds.has(check.entry.id)) duplicateIds.add(check.entry.id);
      seenIds.add(check.entry.id);
      valid.push(check.entry);
    });

    return {
      valid,
      invalid,
      duplicateIdsInFile: Array.from(duplicateIds),
      meta,
    };
  } catch (error) {
    return invalidResult(
      error instanceof Error ? `Unable to parse backup: ${error.message}` : 'Unable to parse backup.'
    );
  }
}

export function classify(current = [], incoming = []) {
  const currentEntries = Array.isArray(current) ? current : [];
  const incomingEntries = Array.isArray(incoming) ? incoming : [];
  const currentById = new Map();
  for (const entry of currentEntries) {
    if (entry && typeof entry.id === 'string' && !currentById.has(entry.id)) {
      currentById.set(entry.id, entry);
    }
  }

  const result = {
    new: [],
    exactDuplicates: [],
    conflicts: [],
    probableDuplicates: [],
  };

  for (const entry of incomingEntries) {
    const existing = currentById.get(entry?.id);
    if (existing) {
      const match = { incoming: entry, current: existing };
      if (stableContent(existing) === stableContent(entry)) {
        result.exactDuplicates.push(match);
      } else {
        result.conflicts.push(match);
      }
      continue;
    }

    result.new.push(entry);
    for (const candidate of currentEntries) {
      if (candidate && isProbableDuplicate(candidate, entry)) {
        result.probableDuplicates.push({ incoming: entry, current: candidate });
      }
    }
  }

  return result;
}

export function applyReplace(current = [], incoming = [], options = {}) {
  assertEntryArrays(current, incoming);
  if (!options.skipProbableDuplicates) return [...incoming];

  const probableIds = new Set(
    classify(current, incoming).probableDuplicates.map(({ incoming: entry }) => entry.id)
  );
  return incoming.filter((entry) => !probableIds.has(entry.id));
}

export function applyMerge(current = [], incoming = [], options = {}) {
  assertEntryArrays(current, incoming);
  const result = [...current];
  const currentIds = new Set(current.map((entry) => entry?.id));
  const probableIds = options.skipProbableDuplicates
    ? new Set(classify(current, incoming).probableDuplicates.map(({ incoming: entry }) => entry.id))
    : new Set();

  for (const entry of incoming) {
    if (currentIds.has(entry.id) || probableIds.has(entry.id)) continue;
    result.push(entry);
    currentIds.add(entry.id);
  }
  return result;
}

export function previewTotals(mode, current = [], incoming = [], options = {}) {
  const afterEntries = mode === 'replace'
    ? applyReplace(current, incoming, options)
    : mode === 'merge'
      ? applyMerge(current, incoming, options)
      : null;
  if (!afterEntries) {
    throw new RangeError('Backup mode must be "replace" or "merge".');
  }
  return {
    before: totals(current),
    after: totals(afterEntries),
  };
}
