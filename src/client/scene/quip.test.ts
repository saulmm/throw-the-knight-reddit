import { describe, expect, it } from 'vitest';
import { quipAfter, quipLine } from './quip';
import { THROWS_PER_DAY } from '../tuning';

const base = { distance: 400, practice: false, bestBefore: 600, newRecord: false, scored: 2, tapped: true, firstEver: false };

describe('quipAfter (the commander remark on the last throw)', () => {
  it('says nothing after the first throw ever or the day\'s last scored throw', () => {
    expect(quipAfter({ ...base, firstEver: true })).toBeNull();
    expect(quipAfter({ ...base, scored: THROWS_PER_DAY })).toBeNull();
  });

  it('puts a record and a new best first, then the last throw, then the BOOST tip', () => {
    expect(quipAfter({ ...base, distance: 900, newRecord: true, scored: THROWS_PER_DAY - 1 })).toBe('record');
    expect(quipAfter({ ...base, distance: 900, scored: THROWS_PER_DAY - 1 })).toBe('best');
    expect(quipAfter({ ...base, scored: THROWS_PER_DAY - 1, tapped: false })).toBe('last');
    expect(quipAfter({ ...base, tapped: false })).toBe('tip');
  });

  it('grades the rest: a dud, near the best, good, or middling', () => {
    expect(quipAfter({ ...base, distance: 60 })).toBe('dud');
    expect(quipAfter({ ...base, distance: 560 })).toBe('near');
    expect(quipAfter({ ...base, distance: 520, bestBefore: 1200 })).toBe('good');
    expect(quipAfter({ ...base, distance: 300 })).toBe('meh');
  });

  it('keeps practice quiet except for a best or a dud', () => {
    expect(quipAfter({ ...base, practice: true })).toBeNull();
    expect(quipAfter({ ...base, practice: true, tapped: false })).toBeNull();
    expect(quipAfter({ ...base, practice: true, distance: 50 })).toBe('dud');
    expect(quipAfter({ ...base, practice: true, distance: 700 })).toBe('best');
  });
});

describe('quipLine', () => {
  it('fills the number and stays short enough for one line', () => {
    expect(quipLine('yesterday', '2026-11-21', 0, 1204.6)).toMatch(/1,205 m/);
    for (const cat of ['record', 'best', 'last', 'tip', 'dud', 'meh', 'near', 'good', 'streak', 'yesterday'] as const)
      for (let s = 0; s < 12; s++) expect(quipLine(cat, '2026-11-21', s, 1888).length).toBeLessThanOrEqual(30);
  });
});
