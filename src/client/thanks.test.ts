import { describe, expect, it } from 'vitest';
import type { PublicPlacement } from '../shared/api';
import { ANON_NAME } from '../shared/placements';
import type { Field, FieldObject, SimEvent } from '../shared/sim/types';
import { placedKicks, thanksPick, thanksSuffix } from './thanks';

const obj = (x: number, owner: string | null): FieldObject => ({ kind: 'pot', x, y: 0, owner });
/** Objects 0 and 2 are generated; 1 is p1 (ann), 3 is p2 (bo), 4 is p3 (the player's own), 5 is p4 (hidden name). */
const field = {
  objects: [obj(100, null), obj(300, 'p1'), obj(500, null), obj(700, 'p2'), obj(900, 'p3'), obj(1100, 'p4')],
} as unknown as Field;
const placements: PublicPlacement[] = [
  { id: 'p1', kind: 'bomb', x: 300, name: 'ann', avatarUrl: 'https://i.redd.it/a.png' },
  { id: 'p2', kind: 'bomb', x: 700, name: 'bo' },
  { id: 'p3', kind: 'bomb', x: 900, name: 'me' },
  { id: 'p4', kind: 'bomb', x: 1100, name: ANON_NAME },
];
const base = { tick: 0, y: 0, tier: 0 };
const blast = (object: number, x: number): SimEvent => ({ ...base, type: 'blast', object, x, combo: 1, slam: false });
const ground = (x: number): SimEvent => ({ ...base, type: 'groundHit', x });
const rest = (x: number): SimEvent => ({ ...base, type: 'rest', x });

describe('thanksPick', () => {
  it('is null when no placed bomb launched him', () => {
    expect(thanksPick(field, [blast(0, 100), ground(200), rest(260)], placements, 'me')).toBeNull();
    expect(thanksPick(field, [], placements, 'me')).toBeNull();
  });

  it('names the one bomb that launched him, with its snoovatar', () => {
    expect(thanksPick(field, [blast(1, 300), ground(420), rest(500)], placements, 'me')).toEqual({ id: 'p1', name: 'ann', avatarUrl: 'https://i.redd.it/a.png', more: 0 });
  });

  it('picks the biggest kick and counts the others once each', () => {
    // p1 kicks 50 m (to the next blast), p2 kicks 300 m, p1 again 20 m: p2 wins, p1 is "+1 more".
    const events = [blast(1, 300), blast(3, 350), ground(650), blast(1, 660), ground(680), rest(700)];
    expect(placedKicks(field, events)).toEqual(new Map([['p1', 50], ['p2', 300]]));
    expect(thanksPick(field, events, placements, 'me')).toEqual({ id: 'p2', name: 'bo', more: 1 });
  });

  it("leaves out the player's own bomb and hidden names", () => {
    const events = [blast(4, 900), ground(1200), blast(5, 1200), ground(1500), rest(1600)];
    expect(thanksPick(field, events, placements, 'me')).toBeNull();
    // Without a known name the own bomb is a normal bomb (local dev before init).
    expect(thanksPick(field, events, placements, undefined)?.name).toBe('me');
  });

  it('measures a kick with no later end event to the last event', () => {
    expect(placedKicks(field, [blast(1, 300)])).toEqual(new Map([['p1', 0]]));
    expect(placedKicks(field, [blast(1, 300), { ...base, type: 'tap', x: 380 }])).toEqual(new Map([['p1', 80]]));
  });

  it('gives ties to the first launch', () => {
    const events = [blast(1, 300), ground(400), blast(3, 700), ground(800)];
    expect(thanksPick(field, events, placements, 'me')?.id).toBe('p1');
  });
});

describe('thanksSuffix', () => {
  it('words the count', () => {
    expect(thanksSuffix(0)).toBe('');
    expect(thanksSuffix(null)).toBe('');
    expect(thanksSuffix(1)).toBe(' · 1 thank-you');
    expect(thanksSuffix(1200)).toBe(' · 1,200 thanks');
  });
});
