import { describe, expect, it } from 'vitest';
import { pickGoal } from './goalPick';

describe('pickGoal (R6-8: a goal in reach)', () => {
  const gates = [
    { name: 'The Old Wood', dist: 450 },
    { name: 'The Beyond', dist: 2800 },
  ];

  it('takes the nearest flag or gate within reach', () => {
    expect(pickGoal(400, [{ name: 'u/a', dist: 520 }], gates)).toEqual({ kind: 'gate', name: 'The Old Wood', dist: 450 });
    expect(pickGoal(460, [{ name: 'u/a', dist: 520 }], gates)).toEqual({ kind: 'flag', name: 'u/a', dist: 520 });
  });

  it('never goes past 400 m beyond the best', () => {
    // 1917 m best: The Beyond at 2800 m is 883 m on; the goal is the next 100 m flag.
    expect(pickGoal(1917, [], gates)).toEqual({ kind: 'mark', name: '', dist: 2000 });
  });

  it('never goes past 1.5 times the best', () => {
    expect(pickGoal(200, [{ name: 'u/a', dist: 320 }], [])).toEqual({ kind: 'mark', name: '', dist: 300 });
    expect(pickGoal(200, [{ name: 'u/a', dist: 300 }], [])).toEqual({ kind: 'flag', name: 'u/a', dist: 300 });
  });

  it('a 100 m mark is always ahead of the best', () => {
    expect(pickGoal(1999.8, [], []).dist).toBe(2100);
    expect(pickGoal(1900, [], []).dist).toBe(2000);
  });
});

import { closeMiss, closeMissText } from './goalPick';

describe('closeMiss (the end card "so close" line)', () => {
  const flags = [{ name: 'u/ann', dist: 500 }];
  const gates = [{ name: 'The Fen', dist: 900 }];
  it('picks the nearest target within 10%', () => {
    expect(closeMiss(488, flags, gates, 0)).toEqual({ kind: 'flag', name: 'u/ann', short: 12 });
    expect(closeMissText({ kind: 'flag', name: 'u/ann', short: 12 })).toBe('12 m short of u/ann!');
  });
  it('ignores targets further than 10% ahead, behind, or under 0.5 m', () => {
    expect(closeMiss(440, flags, gates, 0)).toBeNull();
    expect(closeMiss(500.2, flags, gates, 0)).toBeNull();
    expect(closeMiss(520, flags, gates, 0)).toBeNull();
  });
  it('the player best and a gate count too, the nearest wins', () => {
    expect(closeMiss(860, flags, gates, 870)).toEqual({ kind: 'best', name: '', short: 10 });
    expect(closeMissText({ kind: 'best', name: '', short: 2.25 })).toBe('2.3 m short of your best!');
    expect(closeMiss(850, flags, gates, 0)?.kind).toBe('gate');
  });
});
