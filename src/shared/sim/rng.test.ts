import { describe, expect, it } from 'vitest';
import { polyCos, polySin } from './math';
import { createRng, dailyRng, isValidDay, nextFloat, nextU32 } from './rng';

describe('daily seed', () => {
  it('accepts real dates and rejects malformed ones', () => {
    expect(isValidDay('2026-11-12')).toBe(true);
    expect(isValidDay('2028-02-29')).toBe(true);
    expect(isValidDay('2026-02-29')).toBe(false);
    expect(isValidDay('2100-02-29')).toBe(false);
    expect(isValidDay('2026-13-01')).toBe(false);
    expect(isValidDay('2026-11-31')).toBe(false);
    expect(isValidDay('2026-1-12')).toBe(false);
    expect(isValidDay('2026-11-12T00:00')).toBe(false);
    expect(() => dailyRng('nope', 'field')).toThrow();
  });

  it('gives the same sequence for the same day and purpose', () => {
    const a = dailyRng('2026-11-12', 'field');
    const b = dailyRng('2026-11-12', 'field');
    for (let i = 0; i < 100; i++) expect(nextU32(a)).toBe(nextU32(b));
  });

  it('gives different sequences for different days and purposes', () => {
    const first = (day: string, purpose: string) =>
      nextU32(dailyRng(day, purpose));
    expect(first('2026-11-12', 'field')).not.toBe(first('2026-11-13', 'field'));
    expect(first('2026-11-12', 'field')).not.toBe(
      first('2026-11-12', 'placed/1')
    );
  });

  it('matches a frozen sequence, so a change to the generator is visible', () => {
    const r = createRng('golden');
    expect([nextU32(r), nextU32(r), nextU32(r)]).toMatchInlineSnapshot(`
      [
        71701747,
        4173383067,
        3517055692,
      ]
    `);
  });

  it('stays in [0, 1)', () => {
    const r = createRng('range');
    for (let i = 0; i < 10000; i++) {
      const v = nextFloat(r);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('polynomial trigonometry', () => {
  it('matches Math.sin and Math.cos on the launch range', () => {
    for (let i = 0; i <= 1000; i++) {
      const x = (i / 1000) * (Math.PI / 2);
      expect(Math.abs(polySin(x) - Math.sin(x))).toBeLessThan(1e-10);
      expect(Math.abs(polyCos(x) - Math.cos(x))).toBeLessThan(1e-10);
    }
  });
});
