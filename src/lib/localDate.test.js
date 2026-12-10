import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getLocalDateString } from './localDate';

function getDatesInTimeZone(timeZone, dates) {
  const source = readFileSync(resolve(process.cwd(), 'src/lib/localDate.js'), 'utf8');
  const moduleUrl = `data:text/javascript,${encodeURIComponent(source)}`;
  const script = `
    const { getLocalDateString } = await import(${JSON.stringify(moduleUrl)});
    const dates = ${JSON.stringify(dates)};
    console.log(JSON.stringify(dates.map((date) => getLocalDateString(new Date(date)))));
  `;
  const output = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', script],
    {
      encoding: 'utf8',
      env: { ...process.env, TZ: timeZone },
    }
  );
  return JSON.parse(output);
}

describe('getLocalDateString', () => {
  it('uses the device-local date at 23:59 and 00:01 in Asia/Kolkata', () => {
    expect(getDatesInTimeZone('Asia/Kolkata', [
      '2026-03-10T18:29:00.000Z',
      '2026-03-10T18:31:00.000Z',
    ])).toEqual(['2026-03-10', '2026-03-11']);
  });

  it('keeps early-morning Asia/Kolkata time on its local calendar date', () => {
    expect(getDatesInTimeZone('Asia/Kolkata', [
      '2026-03-10T20:00:00.000Z',
    ])).toEqual(['2026-03-11']);
  });

  it('uses the device-local date in a UTC-minus timezone', () => {
    expect(getDatesInTimeZone('America/Los_Angeles', [
      '2026-03-11T00:30:00.000Z',
    ])).toEqual(['2026-03-10']);
  });

  it('rejects an invalid Date instead of returning a malformed date string', () => {
    expect(() => getLocalDateString(new Date(Number.NaN))).toThrow(TypeError);
  });
});
