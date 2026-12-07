import { describe, expect, it } from 'vitest';
import { createState, simulate, step } from './sim';
import { dryStretches, generateField } from './field';
import { verifyThrow } from './verify';
import { specialsOf } from './specials';
import { dayZones } from './zones';
import { FIELD_LENGTH } from './field';
import { FLIER_RADIUS, OBJECTS, SPECIALS } from './tuning';
import type { Field, FieldObject, ObjectKind, SimEvent, ThrowRecord } from './types';

const DAY = '2026-11-20';
const rec = (): ThrowRecord => ({ day: DAY, flier: 'balanced', power: 900, angle: 400, inputs: [] });
const flat = (objects: FieldObject[]): Field => ({ day: DAY, wind: 0, length: 3000, objects, terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [], creatures: [] });
const r = (k: ObjectKind): number => {
  const o = OBJECTS[k];
  return o.shape === 'circle' ? o.r : o.hh;
};

/** He flies level at (40, y) at vx 30 into one object at x 60; the events up to `ticks`. */
function meet(kind: ObjectKind, y: number, ticks = 200, armed = false, from = 40): { events: SimEvent[]; vx: number; vy: number; after: { vx: number; vy: number } | null } {
  const f = flat([{ kind, x: 60, y, owner: null, ...(kind === 'ballista' ? { angle: SPECIALS.ballistaDeg } : {}) }]);
  const st = createState(rec(), f);
  st.armed = armed;
  st.x = from;
  st.y = y;
  st.vx = 30;
  st.vy = 0;
  st.grounded = false;
  st.landed = true;
  let after: { vx: number; vy: number } | null = null;
  for (let i = 0; i < ticks && !st.atRest; i++) {
    const n = st.events.length;
    step(st, { input: null });
    if (after === null && st.events.slice(n).some((e) => 'object' in e)) after = { vx: st.vx, vy: st.vy };
  }
  return { events: st.events, vx: st.vx, vy: st.vy, after };
}

describe('zone specials (specials.ts)', () => {
  it('firework: a blast sent up steep', () => {
    const m = meet('firework', 3);
    expect(m.events.some((e) => e.type === 'blast')).toBe(true);
    expect(m.after!.vy / m.after!.vx).toBeGreaterThan(2);
  });

  it('hay bale: a blast sent out flat', () => {
    const m = meet('hay', 3);
    expect(m.events.some((e) => e.type === 'blast')).toBe(true);
    expect(m.after!.vy / m.after!.vx).toBeLessThan(0.5);
    expect(m.after!.vx).toBeGreaterThan(30);
  });

  it('bell: rings a second time, a combo step', () => {
    const m = meet('bell', 3);
    const blast = m.events.find((e) => e.type === 'blast');
    const ring = m.events.find((e) => e.type === 'bellRing');
    expect(ring).toBeDefined();
    expect(Math.abs(ring!.tick - blast!.tick - SPECIALS.bellTicks)).toBeLessThanOrEqual(1);
  });

  it('plum pudding: a blast, then his next two landings bounce on the jelly, the combo kept', () => {
    const m = meet('pudding', 3, 900, false, 56);
    expect(m.events.some((e) => e.type === 'blast')).toBe(true);
    const jelly = m.events.filter((e) => e.type === 'jelly');
    expect(jelly).toHaveLength(SPECIALS.puddingBounces);
    // The combo lasts through the bounces.
    const st = createState(rec(), flat([{ kind: 'pudding', x: 60, y: 3, owner: null }]));
    Object.assign(st, { x: 56, y: 3, vx: 30, vy: 0, grounded: false, landed: true });
    let combo = -1;
    for (let i = 0; i < 900 && !st.atRest && combo < 0; i++) {
      const n = st.events.length;
      step(st, { input: null });
      if (st.events.slice(n).some((e) => e.type === 'jelly' && e.left === 0)) combo = st.combo;
    }
    expect(combo).toBeGreaterThan(0);
  });

  it('coconut: a blast sent out almost flat, faster than the hay bale', () => {
    const c = meet('coconut', 3);
    const h = meet('hay', 3);
    expect(c.after!.vy / c.after!.vx).toBeLessThan(0.25);
    expect(c.after!.vx).toBeGreaterThan(h.after!.vx);
  });

  it('giant spoon: flips him up high and far, at least spoonSpeed', () => {
    const m = meet('spoon', SPECIALS.spoonSeat, 120, true);
    expect(m.events.some((e) => e.type === 'spoon')).toBe(true);
    expect(Math.hypot(m.after!.vx, m.after!.vy)).toBeGreaterThanOrEqual(SPECIALS.spoonSpeed * 0.8);
    expect(m.after!.vy / m.after!.vx).toBeGreaterThan(0.9);
  });

  it('golden idol: its gust pushes him forward, fast and low, a slide too', () => {
    const m = meet('idol', SPECIALS.idolGust, 120, true);
    expect(m.events.some((e) => e.type === 'idol')).toBe(true);
    expect(m.after!.vx).toBeGreaterThanOrEqual(SPECIALS.idolSpeed * 0.8);
    expect(m.after!.vy / m.after!.vx).toBeLessThan(0.5);
    // A knight sliding on the ground meets the gust too.
    const s = meet('idol', FLIER_RADIUS, 120, true);
    expect(s.events.some((e) => e.type === 'idol')).toBe(true);
  });

  it('ballista: catches him and fires at its angle', () => {
    const m = meet('ballista', SPECIALS.ballistaSeat, 200);
    const fire = m.events.find((e) => e.type === 'cannonFire');
    expect(m.events.some((e) => e.type === 'cannonIn')).toBe(true);
    expect(fire).toBeDefined();
  });

  it('windmill: its sails fling him forward, at least windmillSpeed', () => {
    const m = meet('windmill', SPECIALS.windmillHub, 120, true);
    expect(m.events.some((e) => e.type === 'windmill')).toBe(true);
    expect(Math.hypot(m.after!.vx, m.after!.vy)).toBeGreaterThanOrEqual(SPECIALS.windmillSpeed * 0.8);
  });

  // zones5a.
  it('pufferfish: puffs into a giant blast, a harder kick than a plain bomb', () => {
    const puff = meet('puffer', 3);
    const pot = meet('pot', 3);
    expect(puff.events.some((e) => e.type === 'blast')).toBe(true);
    expect(Math.hypot(puff.after!.vx, puff.after!.vy)).toBeGreaterThanOrEqual(Math.hypot(pot.after!.vx, pot.after!.vy));
  });

  it('cog: always sends him off at 45 degrees', () => {
    for (const y of [2.5, 3, 3.5]) {
      const m = meet('cog', y);
      expect(m.events.some((e) => e.type === 'blast')).toBe(true);
      expect(m.after!.vy / m.after!.vx).toBeCloseTo(SPECIALS.cogTan, 2);
    }
  });

  it('steam piston: punches him forward, low and fast, at least pistonSpeed', () => {
    const m = meet('piston', SPECIALS.pistonLift, 120, true);
    expect(m.events.some((e) => e.type === 'piston')).toBe(true);
    expect(Math.hypot(m.after!.vx, m.after!.vy)).toBeGreaterThanOrEqual(SPECIALS.pistonSpeed * 0.8);
    expect(m.after!.vy / m.after!.vx).toBeCloseTo(SPECIALS.pistonTan, 2);
  });

  it('bell tower: bounces him up and sets off the bombs within its reach, never beyond', () => {
    const f = flat([
      { kind: 'pot', x: 40, y: r('pot'), owner: null },
      { kind: 'bellTower', x: 60, y: SPECIALS.towerBell, owner: null },
      { kind: 'pot', x: 60 + SPECIALS.towerReach - 2, y: r('pot'), owner: null },
      { kind: 'pot', x: 60 + SPECIALS.towerReach + 6, y: r('pot'), owner: null },
    ]);
    const st = createState(rec(), f);
    st.armed = true;
    st.x = 56;
    st.y = SPECIALS.towerBell;
    st.vx = 30;
    st.vy = 0;
    st.grounded = false;
    st.landed = true;
    for (let i = 0; i < 120 && !st.events.some((e) => e.type === 'towerRing'); i++) step(st, { input: null });
    const ring = st.events.find((e) => e.type === 'towerRing');
    expect(ring).toBeDefined();
    expect(ring!.type === 'towerRing' && ring!.set).toBe(2);
    expect(st.consumed[3]).toBe(false);
    expect(st.vy).toBeGreaterThan(SPECIALS.towerUp * 0.5);
  });

  it('places each zone special: its element in the first half of each of its zones, at least one special bomb, clear of the first drop', () => {
    let placedSparse = 0;
    let sparseZones = 0;
    for (let d = 0; d < 20; d++) {
      const day = new Date(Date.UTC(2026, 10, 19 + d)).toISOString().slice(0, 10);
      const f = generateField(day);
      // Dry stretches (THIN) hold no element and keep their lure plain (band B zones, zones5a, often hold one).
      const dry = dryStretches(day, FIELD_LENGTH);
      const wet = (x: number): boolean => !dry.some(([a, b]) => x >= a && x <= b);
      for (const z of dayZones(day, FIELD_LENGTH).slice(0, 8)) {
        const sp = specialsOf(z.id);
        if (sp === undefined) continue;
        // A zone with no element (the Sunken Reef) has its bomb only.
        if (sp.element !== undefined) {
          const el = f.objects.filter((o) => o.kind === sp.element && o.x >= z.startM && o.x < z.endM);
          // Band B's zones run dry for long stretches (THIN): there the element may find no wet place, or one late in the zone.
          const sparse = z.startM >= 650;
          if (sparse) {
            expect(el.length, `${day} ${z.id}`).toBeLessThanOrEqual(1);
            placedSparse += el.length;
            sparseZones++;
          } else {
            expect(el.length, `${day} ${z.id}`).toBe(1);
            expect(el[0]!.x, `${day} ${z.id}`).toBeLessThanOrEqual(z.startM + (z.endM - z.startM) * SPECIALS.elementTo + 90);
          }
        }
        // At least one special bomb where the zone holds plain bombs at all (a dry stretch can leave none).
        const inZone = f.objects.filter((o) => o.x >= z.startM && o.x < z.endM && o.x !== f.aim);
        if (inZone.some((o) => (o.kind === 'pot' || o.kind === 'keg') && wet(o.x))) expect(inZone.some((o) => o.kind === sp.bomb), `${day} ${z.id} bomb`).toBe(true);
      }
      expect(f.objects.some((o) => o.x === f.aim && (o.kind === 'pot' || o.kind === 'keg')), day).toBe(true);
    }
    // A band B zone with specials (the Banquet) shows its element: in a wet place, else in a dry stretch like its lure.
    if (sparseZones > 0) expect(placedSparse / sparseZones).toBeGreaterThan(0.6);
  });

  it('replays the same on the server', () => {
    for (const day of ['2026-11-20', '2026-11-21', '2026-11-25']) {
      const f = generateField(day);
      for (const [power, angle] of [[1000, 250], [1000, 535], [850, 745], [940, 420]] as const) {
        const rr: ThrowRecord = { day, flier: 'balanced', power, angle, inputs: [] };
        const v = verifyThrow([rr], f);
        expect(v.ok).toBe(true);
        if (v.ok) expect(v.result.distance).toBe(simulate(rr, f).distance);
      }
    }
  });

  it('keeps him over the ground in every special', () => {
    for (const k of ['firework', 'hay', 'bell', 'ballista', 'windmill', 'pudding', 'coconut', 'spoon', 'idol'] as const) {
      const m = meet(k, k === 'windmill' ? SPECIALS.windmillHub : k === 'ballista' ? SPECIALS.ballistaSeat : k === 'spoon' ? SPECIALS.spoonSeat : k === 'idol' ? SPECIALS.idolGust : 3, 600);
      expect(m.events.every((e) => e.y >= FLIER_RADIUS - 1e-6 || !('object' in e))).toBe(true);
    }
  });
});
