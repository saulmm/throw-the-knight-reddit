import { describe, expect, it } from 'vitest';
import { CAST_SIZE, dailyCast, isFlierId, LEGACY_FLIERS, ROSTER, TRAIT } from './fliers';
import { generateField } from './field';
import { createState, simulate, step, type SimState } from './sim';
import { FLIER_RADIUS, OBJECTS } from './tuning';
import { verifyThrow } from './verify';
import type { Field, FieldObject, FlierId, ThrowRecord } from './types';

const DAY = '2026-11-20';

function emptyField(objects: FieldObject[] = []): Field {
  return { day: DAY, wind: 0, length: 3000, objects, terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [] };
}

function rec(flier: FlierId, over: Partial<ThrowRecord> = {}): ThrowRecord {
  return { day: DAY, flier, power: 900, angle: 400, inputs: [], ...over };
}

/** A flier dropped from (x, y) at (vx, vy), stepped until rest or `ticks`; `each` sees every state. */
function drop(flier: FlierId, x: number, y: number, vx: number, vy: number, objects: FieldObject[] = [], each?: (s: SimState) => void, ticks = 6000): SimState {
  const s = createState(rec(flier), emptyField(objects));
  Object.assign(s, { x, y, vx, vy, grounded: false });
  for (let i = 0; i < ticks && !s.atRest; i++) {
    step(s, { input: null });
    each?.(s);
  }
  return s;
}

describe('daily cast', () => {
  it('picks three distinct roster fliers, the same for the same day', () => {
    for (let d = 1; d <= 60; d++) {
      const day = `2027-01-${String((d % 28) + 1).padStart(2, '0')}`;
      const cast = dailyCast(day);
      expect(cast).toHaveLength(CAST_SIZE);
      expect(new Set(cast).size).toBe(CAST_SIZE);
      for (const id of cast) expect(ROSTER).toContain(id);
      expect(cast[0]).toBe('knight');
      expect(dailyCast(day)).toEqual(cast);
    }
  });

  it('changes the two fliers after the knight from day to day', () => {
    const pairs = new Set<string>();
    for (let d = 0; d < 30; d++) pairs.add(dailyCast(new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10)).slice(1).join(','));
    expect(pairs.size).toBeGreaterThan(10);
  });

  it('gives every roster flier days over a year', () => {
    const seen = new Set<string>();
    for (let d = 0; d < 365; d++) for (const id of dailyCast(new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10))) seen.add(id);
    expect([...seen].sort()).toEqual([...ROSTER].sort());
  });

  it('keeps the first three knights valid, and every roster id verifies', () => {
    const field = generateField(DAY);
    for (const id of [...LEGACY_FLIERS, ...ROSTER]) {
      expect(isFlierId(id)).toBe(true);
      expect(verifyThrow([rec(id)], field).ok).toBe(true);
      expect(TRAIT[id]).toBeDefined();
    }
    expect(isFlierId('snail')).toBe(false);
  });
});

describe('traits', () => {
  it('glide: the dragon takes longer to fall than the knight', () => {
    const t = (f: FlierId): number => drop(f, 0, 60, 20, 0).events.find((e) => e.type === 'groundHit')?.tick ?? 0;
    expect(t('dragon')).toBeGreaterThan(t('knight') * 1.25);
  });

  it('heavy: the pig bounces higher than the knight', () => {
    const top = (f: FlierId): number => {
      let first = false;
      let best = 0;
      drop(f, 0, 30, 20, -10, [], (s) => {
        if (s.events.some((e) => e.type === 'groundHit')) first = true;
        if (first) best = Math.max(best, s.y);
      });
      return best;
    };
    expect(top('pig')).toBeGreaterThan(top('knight') * 1.3);
  });

  it('slide: the monk slides further than the knight from the same speed', () => {
    const slide = (f: FlierId): number => {
      const s = createState(rec(f), emptyField());
      Object.assign(s, { x: 30, y: FLIER_RADIUS, vx: 40, vy: 0, grounded: true });
      while (!s.atRest) step(s, { input: null });
      return s.x - 30;
    };
    expect(slide('monk')).toBeGreaterThan(slide('knight') * 1.2);
  });

  it('float: the priest hangs in the air after a blast', () => {
    const pot: FieldObject = { kind: 'pot', x: 40, y: OBJECTS.pot.r, owner: null };
    const air = (f: FlierId): number => {
      let hit = -1;
      let land = -1;
      drop(f, 30, 3, 25, -2, [pot], (s) => {
        if (hit < 0 && s.events.some((e) => e.type === 'blast')) hit = s.tick;
        if (hit >= 0 && land < 0 && s.events.some((e) => e.type === 'groundHit' && e.tick > hit)) land = s.tick;
      });
      return land - hit;
    };
    expect(air('priest')).toBeGreaterThan(air('knight') * 1.2);
  });

  it('bounce: the jester bounces differently on each bounce, the same on every run', () => {
    const hops = (): number[] => {
      const ups: number[] = [];
      let prevVy = 0;
      drop('jester', 0, 30, 30, -10, [], (s) => {
        if (prevVy < 0 && s.vy > 0) ups.push(Math.round(s.vy * 10) / 10);
        prevVy = s.vy;
      });
      return ups;
    };
    const a = hops();
    expect(a.length).toBeGreaterThanOrEqual(3);
    expect(hops()).toEqual(a);
  });

  it('boost: the wizard\'s push lifts more than the knight\'s', () => {
    const lift = (f: FlierId): number => {
      const s = createState(rec(f), emptyField());
      Object.assign(s, { x: 30, y: 30, vx: 30, vy: -5, grounded: false });
      step(s, { input: 'flap' });
      return s.vy;
    };
    expect(lift('wizard')).toBeGreaterThan(lift('knight') * 1.3);
  });

  it('blast: the king leaves a blast faster than the knight', () => {
    const pot: FieldObject = { kind: 'pot', x: 40, y: OBJECTS.pot.r, owner: null };
    const after = (f: FlierId): number => {
      let v = 0;
      drop(f, 30, 3, 25, -2, [pot], (s) => {
        if (v === 0 && s.events.some((e) => e.type === 'blast')) v = Math.hypot(s.vx, s.vy);
      });
      return v;
    };
    expect(after('king')).toBeGreaterThan(after('knight') * 1.1);
  });

  it('all roster fliers fly a real throw on a real field', () => {
    const field = generateField(DAY);
    for (const id of ROSTER) expect(simulate(rec(id, { power: 950, angle: 380 }), field).distance).toBeGreaterThan(80);
  });
});
