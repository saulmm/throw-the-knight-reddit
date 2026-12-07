import { describe, expect, it } from 'vitest';
import { dragonAt, generateDragon } from './dragonRide';
import { generateField } from './field';
import { createState, simulate, step } from './sim';
import { generateTerrain, profileHeight } from './terrain';
import { SKY_DRAGON } from './tuning';
import { verifyThrow } from './verify';
import type { Field, ThrowRecord } from './types';

const DAYS = Array.from({ length: 120 }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10));

/** A field of `day` with its dragon placed so that it sits where the plain throw `rec` is at `tick`. */
function fieldWithDragonAt(rec: ThrowRecord, tick: number): Field {
  const base = generateField(rec.day, [], null);
  delete base.dragon;
  const s = createState(rec, base);
  while (s.tick < tick) step(s, { input: null });
  const off = dragonAt({ x: 0, y: 0, phase: 0 }, tick);
  return { ...base, dragon: { x: s.x - off.x, y: s.y - off.y, phase: 0 } };
}

const REC: ThrowRecord = { day: '2026-11-20', flier: 'knight', power: 1000, angle: 380, inputs: [] };

describe('dragon placement', () => {
  it('flies every day, never before SKY_DRAGON.from, and high over the ground', () => {
    let n = 0;
    for (const day of DAYS) {
      // The terrain alone: other objects only nudge its place, never its height over the ground.
      const terrain = generateTerrain(day);
      const d = generateDragon(day, [], terrain);
      if (d === undefined) continue;
      n++;
      expect(d.x).toBeGreaterThanOrEqual(SKY_DRAGON.from);
      const h = d.y - profileHeight(terrain, d.x);
      expect(h).toBeGreaterThanOrEqual(SKY_DRAGON.hMin - 1e-9);
      expect(h).toBeLessThanOrEqual(SKY_DRAGON.hMax + SKY_DRAGON.hJitter + 1e-9);
    }
    // Every day (user, 2026-11-18: creatures and the dragon must be easy to meet).
    expect(n).toBe(DAYS.length);
  });

  it('keeps its own seed: the rest of the field is the same with or without it', () => {
    for (const day of DAYS.slice(0, 8)) {
      const f = generateField(day);
      expect(generateField(day).dragon).toEqual(f.dragon);
      expect(generateDragon(day, f.objects, f.terrain)).toEqual(f.dragon);
    }
  });
});

describe('dragon ride', () => {
  const field = fieldWithDragonAt(REC, 150);

  it('boards, carries him far with no ground contact, then tosses him on', () => {
    const r = simulate(REC, field);
    const board = r.events.find((e) => e.type === 'dragonBoard');
    const toss = r.events.find((e) => e.type === 'dragonToss');
    expect(board).toBeDefined();
    expect(toss).toBeDefined();
    if (board === undefined || toss === undefined) return;
    expect(toss.tick - board.tick).toBe(SKY_DRAGON.ticks);
    expect(toss.x - board.x).toBeGreaterThan(150);
    // No ground and no blast of his own on its back: only the dragon's breath blasts the bombs below (breath: true).
    expect(r.events.some((e) => (e.type === 'groundHit' || (e.type === 'blast' && e.breath !== true)) && e.tick > board.tick && e.tick < toss.tick)).toBe(false);
    const without: Field = { ...field };
    delete without.dragon;
    // The ride carries him: at the toss he is further than the same throw without the dragon at that moment.
    // (The final distance after the toss is chaotic; tuning can flip it either way.)
    const plain = createState(REC, without);
    while (!plain.atRest && plain.tick < toss.tick) step(plain, { input: null });
    expect(toss.x).toBeGreaterThan(plain.x);
    // Only once per throw.
    expect(r.events.filter((e) => e.type === 'dragonBoard')).toHaveLength(1);
  });

  it('BOOST dashes once, free; later pushes and DIVE do nothing on its back', () => {
    const plain = simulate(REC, field);
    const board = plain.events.find((e) => e.type === 'dragonBoard');
    if (board === undefined) throw new Error('no ride');
    const s = createState(REC, field);
    const acted: string[] = [];
    while (!s.atRest && s.tick < board.tick + 200) {
      const t = s.tick + 1;
      const input = t === board.tick + 30 ? 'flap' : t === board.tick + 60 ? 'flap' : t === board.tick + 90 ? 'diveStart' : null;
      const before = s.events.length;
      const charges = s.charges;
      step(s, { input });
      const fresh = s.events.slice(before).map((e) => e.type);
      if (input !== null) acted.push(`${input}:${fresh.includes(input === 'flap' ? 'tap' : input) ? 'yes' : 'no'}`);
      if (input === 'flap') expect(s.charges).toBe(charges);
    }
    expect(acted).toEqual(['flap:yes', 'flap:no', 'diveStart:no']);
    const dashed = simulate({ ...REC, inputs: [{ tick: board.tick + 30, kind: 'flap' }] }, field);
    const tossA = plain.events.find((e) => e.type === 'dragonToss');
    const tossB = dashed.events.find((e) => e.type === 'dragonToss');
    expect((tossB?.x ?? 0) - (tossA?.x ?? 0)).toBeGreaterThan(20);
  });

  it('replays the same on the server', () => {
    const rec: ThrowRecord = { ...REC, inputs: [{ tick: 200, kind: 'flap' }] };
    const r = simulate(rec, field);
    const v = verifyThrow([rec], field);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.result).toEqual(r);
  });

  it('works for the dragon flier too', () => {
    const rec: ThrowRecord = { ...REC, flier: 'dragon' };
    const f = fieldWithDragonAt(rec, 150);
    expect(simulate(rec, f).events.some((e) => e.type === 'dragonBoard')).toBe(true);
  });
});
