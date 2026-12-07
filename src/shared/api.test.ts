import { describe, expect, it } from 'vitest';
import {
  POST_DATA_MAX_BYTES,
  byteLength,
  checkThrow,
  decodeRecord,
  encodeRecord,
  parseThrowRecord,
  readPostData,
  sameRecord,
  THROWS_PER_DAY,
} from './api';
import type { ReplayPostData } from './api';
import { generateField } from './sim/field';
import { MAX_INPUTS, MAX_TICKS } from './sim/tuning';
import type { InputKind, ThrowRecord } from './sim/types';

const day = '2026-11-14';
const rec = (over: Partial<ThrowRecord> = {}): ThrowRecord => ({ day, flier: 'balanced', power: 900, angle: 450, inputs: [], ...over });

/** The largest record the rules allow: MAX_INPUTS inputs, the longest kind names, the largest ticks. */
function maximalRecord(): ThrowRecord {
  const kinds: InputKind[] = ['diveStart', 'diveEnd'];
  const inputs = Array.from({ length: MAX_INPUTS }, (_, i) => ({ tick: MAX_TICKS - MAX_INPUTS + i, kind: kinds[i % 2] ?? 'flap' }));
  return { day: '2026-12-31', flier: 'balanced', power: 1000, angle: 1000, inputs };
}

describe('parseThrowRecord', () => {
  it('accepts a clean record and returns a copy', () => {
    const r = rec({ inputs: [{ tick: 10, kind: 'flap' }] });
    const p = parseThrowRecord(JSON.parse(JSON.stringify(r)));
    expect(p).toEqual({ ok: true, record: r });
  });

  it('rejects extra or missing fields, a client distance, and bad values', () => {
    expect(parseThrowRecord({ ...rec(), distance: 9999 }).ok).toBe(false);
    const { inputs: _drop, ...noInputs } = rec();
    expect(parseThrowRecord(noInputs).ok).toBe(false);
    expect(parseThrowRecord(rec({ power: 1001 })).ok).toBe(false);
    expect(parseThrowRecord(rec({ angle: 1.5 })).ok).toBe(false);
    expect(parseThrowRecord(rec({ day: '2026-02-30' })).ok).toBe(false);
    expect(parseThrowRecord({ ...rec(), flier: 'snail' }).ok).toBe(false);
    expect(parseThrowRecord(rec({ inputs: [{ tick: 5, kind: 'flap', x: 1 } as never] })).ok).toBe(false);
    expect(parseThrowRecord(rec({ inputs: [{ tick: 5, kind: 'flap' }, { tick: 5, kind: 'flap' }] })).ok).toBe(false);
    expect(parseThrowRecord(null).ok).toBe(false);
    expect(parseThrowRecord([]).ok).toBe(false);
  });
});

describe('record encoding', () => {
  it('round-trips', () => {
    const r = rec({ flier: 'light', power: 0, angle: 1000, inputs: [{ tick: 1, kind: 'flap' }, { tick: 400, kind: 'diveStart' }, { tick: 401, kind: 'diveEnd' }] });
    expect(decodeRecord(encodeRecord(r))).toEqual(r);
    expect(decodeRecord(encodeRecord(rec()))).toEqual(rec());
    expect(decodeRecord(encodeRecord(maximalRecord()))).toEqual(maximalRecord());
  });

  it('rejects damaged strings', () => {
    expect(decodeRecord('2026-11-14|balanced|oo|ci|x5')).toBeNull();
    expect(decodeRecord('2026-11-14|balanced|oo')).toBeNull();
    expect(decodeRecord(42)).toBeNull();
    expect(decodeRecord('2026-11-14|balanced|-1|ci|')).toBeNull();
  });

  it('fits a maximal record in post data well under 2 KB', () => {
    const pd: ReplayPostData = { kind: 'replay', day: '2026-12-31', rec: encodeRecord(maximalRecord()), name: 'a'.repeat(20), distance: 2799.9 };
    expect(byteLength(pd)).toBeLessThan(POST_DATA_MAX_BYTES / 2);
    // The plain JSON record would not leave room for the rest: that is why it is encoded.
    expect(byteLength(maximalRecord())).toBeGreaterThan(POST_DATA_MAX_BYTES - 200);
    expect(readPostData(JSON.parse(JSON.stringify(pd)))).toEqual(pd);
  });
});

describe('readPostData', () => {
  it('reads daily, replay and the bare { day } form, and ignores junk', () => {
    expect(readPostData({ kind: 'daily', day })).toEqual({ kind: 'daily', day });
    expect(readPostData({ day })).toEqual({ kind: 'daily', day });
    expect(readPostData({ day: 'soon' })).toBeNull();
    expect(readPostData(undefined)).toBeNull();
    expect(readPostData({ kind: 'replay', day, rec: 1 })).toBeNull();
  });
});

describe('checkThrow', () => {
  const field = generateField(day);

  it('scores a valid throw from the replay', () => {
    const c = checkThrow([], rec(), field);
    expect(c.ok).toBe(true);
    if (c.ok) expect(c.summary.distance).toBeGreaterThan(0);
  });

  it('rejects a throw past the day\'s limit, another day, and an input that did not act', () => {
    const full = Array.from({ length: THROWS_PER_DAY }, (_, i) => rec({ power: 700 + i * 50 }));
    expect(checkThrow(full, rec({ power: 600 }), field)).toMatchObject({ ok: false, code: 'no_throws_left' });
    expect(checkThrow([], rec({ day: '2026-11-15' }), field)).toMatchObject({ ok: false, code: 'wrong_day' });
    expect(checkThrow([], rec({ inputs: [{ tick: MAX_TICKS - 1, kind: 'flap' }] }), field)).toMatchObject({ ok: false, code: 'invalid_throw' });
  });

  it('compares records by value', () => {
    expect(sameRecord(rec(), rec())).toBe(true);
    expect(sameRecord(rec(), rec({ angle: 451 }))).toBe(false);
  });
});
