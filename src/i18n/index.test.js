import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import hi from './hi';
import { t } from './index';

const sourceRoot = join(process.cwd(), 'src');

function getSourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return getSourceFiles(path);
    return /\.(?:js|jsx)$/.test(entry.name) ? [path] : [];
  });
}

describe('Hindi translations', () => {
  it('defines a Hindi string for every literal t() key in src', () => {
    const missingKeys = new Set();
    const translationCall = /\bt\s*\(\s*(['"])([^'"]+)\1/g;

    for (const path of getSourceFiles(sourceRoot)) {
      const source = readFileSync(path, 'utf8');
      for (const match of source.matchAll(translationCall)) {
        const key = match[2];
        if (!Object.prototype.hasOwnProperty.call(hi, key)) {
          missingKeys.add(key);
        }
      }
    }

    expect([...missingKeys]).toEqual([]);
  });

  it('returns a Hindi fallback instead of an unknown translation key', () => {
    const unknownKey = ['missing', 'key'].join('_');
    expect(t(unknownKey)).toBe('समझ नहीं आया, फिर से बोलिए');
    expect(t(unknownKey)).not.toBe(unknownKey);
  });

  it('uses एडवांस in user-facing advance strings', () => {
    const advanceStrings = [
      hi.confirm_title_advance,
      hi.readback_advance,
      hi.clarify_intent_unclear,
      hi.clarify_btn_advance,
      hi.type_advance,
      hi.card_received_sub,
    ];

    expect(advanceStrings.join(' ')).not.toContain('पेशगी');
    expect(advanceStrings.join(' ')).toContain('एडवांस');
  });
});
