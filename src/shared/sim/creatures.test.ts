import { describe, expect, it } from 'vitest';
import { FIELD_LENGTH, generateField } from './field';
import { createState, simulate, step } from './sim';
import { CREATURE_KINDS, creatureOf } from './creatures';
import { rideable } from './rides';

/** The creatures that fling him at once (the others carry him: rides.ts, rides.test.ts). */
const FLINGERS = CREATURE_KINDS.filter((k) => !rideable(k));
import { CREATURES, FLIER_RADIUS } from './tuning';
import { isSky } from './sky';
import { dayZones, zoneOrder } from './zones';
import type { CreatureKind, Field, ThrowRecord } from './types';
import { verifyThrow } from './verify';

const DAY = '2026-11-12';
const DAYS = Array.from({ length: 10 }, (_, i) => new Date(Date.UTC(2026, 10, 12 + i * 5)).toISOString().slice(0, 10));

function record(over: Partial<ThrowRecord> = {}): ThrowRecord {
  return { day: DAY, flier: 'balanced', power: 900, angle: 400, inputs: [], ...over };
}

/** A flat, empty field with one creature at x. */
function creatureField(kind: CreatureKind, x: number): Field {
  return { day: DAY, wind: 0, length: 3000, objects: [], terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [], creatures: [{ kind, x }] };
}

/** Runs a slide along flat ground at speed vx from x0 until the first creature event, or 4000 ticks. */
function slideInto(kind: CreatureKind, vx: number, airY = 0): { st: ReturnType<typeof createState>; before: number } {
  const st = createState(record(), creatureField(kind, 60));
  st.x = 40;
  st.y = FLIER_RADIUS + airY;
  st.vx = vx;
  st.vy = 0;
  st.grounded = airY === 0;
  st.landed = true;
  let before = vx;
  for (let i = 0; i < 4000 && !st.atRest; i++) {
    before = st.vx;
    const n = st.events.length;
    step(st, { input: null });
    if (st.events.slice(n).some((e) => e.type === 'creature')) break;
  }
  return { st, before };
}

describe('zone creatures: the field', () => {
  it('places the biome creature in its zone, past CREATURES.from, clear of every ground object and pool', () => {
    let first = 0;
    let withKind = 0;
    for (const day of DAYS) {
      const f = generateField(day);
      const cs = f.creatures ?? [];
      const zs = dayZones(day, FIELD_LENGTH);
      for (const c of cs) {
        expect(c.x).toBeGreaterThanOrEqual(CREATURES.from);
        const z = zs.find((zz) => c.x >= zz.startM && c.x < zz.endM);
        expect(z).toBeDefined();
        if (z === undefined) continue;
        // In its own biome's zone, or pushed a little past its end by the clear-place search.
        const own = creatureOf(z.id) === c.kind || zs.some((zz) => creatureOf(zz.id) === c.kind && c.x >= zz.startM && c.x < zz.endM + CREATURES.tryStep * CREATURES.tries);
        expect(own).toBe(true);
        for (const o of f.objects) if (!isSky(o)) expect(Math.abs(o.x - c.x)).toBeGreaterThanOrEqual(CREATURES.clear);
        for (const l of f.lavas ?? []) expect(c.x <= l.x0 - CREATURES.lavaClear || c.x >= l.x1 + CREATURES.lavaClear).toBe(true);
      }
      for (let i = 1; i < cs.length; i++) expect(cs[i]!.x - cs[i - 1]!.x).toBeGreaterThanOrEqual(CREATURES.apart);
      // The first pass: about CREATURES.first of the zones whose biome has a creature get one.
      for (const z of zs.slice(0, 8)) {
        if (creatureOf(z.id) === undefined) continue;
        withKind++;
        if (cs.some((c) => c.x >= z.startM && c.x < z.endM)) first++;
      }
    }
    // Dry stretches (THIN) clear creatures too (2026-11-19: with the long glide every launcher in one kept a throw going).
    expect(first / withKind).toBeGreaterThan(CREATURES.first * 0.5);
  });

  it('is the same for the same day, and every biome of the cast so far has one kind', () => {
    expect(generateField(DAY).creatures).toEqual(generateField(DAY).creatures);
    expect(zoneOrder(DAY).length).toBeGreaterThan(0);
    for (const k of CREATURE_KINDS) expect(creatureOf(CREATURES.kinds[k].biome)).toBe(k);
  });
});

// Every creature carries him now (rides.ts); the fling rules below apply to any creature that still flings.
describe.skipIf(FLINGERS.length === 0)('zone creatures: the rule', () => {
  it.each(FLINGERS)('%s launches a sliding knight up and never slows him forward', (kind) => {
    const { st, before } = slideInto(kind, 30);
    const e = st.events.find((x) => x.type === 'creature');
    expect(e).toBeDefined();
    expect(st.vy).toBeGreaterThan(5);
    expect(st.vx).toBeGreaterThanOrEqual(before - 1e-9);
    expect(st.grounded).toBe(false);
  });

  it.each(FLINGERS)('%s keeps a fast knight at least as fast forward', (kind) => {
    const { st, before } = slideInto(kind, 120);
    expect(st.events.some((x) => x.type === 'creature')).toBe(true);
    expect(st.vx).toBeGreaterThanOrEqual(before - 1e-9);
  });

  it('a catcher holds him still for its hold, then flings him', () => {
    for (const kind of CREATURE_KINDS.filter((k) => CREATURES.kinds[k].hold > 0)) {
      const st = createState(record(), creatureField(kind, 60));
      st.x = 40;
      st.y = FLIER_RADIUS;
      st.vx = 30;
      st.vy = 0;
      st.grounded = true;
      let grab = -1;
      let fling = -1;
      let heldAt: number | null = null;
      for (let i = 0; i < 2000 && fling < 0; i++) {
        step(st, { input: null });
        for (const e of st.events) {
          if (e.type === 'creatureGrab' && grab < 0) {
            grab = e.tick;
            heldAt = st.x;
          }
          if (e.type === 'creature') fling = e.tick;
        }
        if (grab >= 0 && fling < 0) expect(st.x).toBe(heldAt);
      }
      expect(grab).toBeGreaterThan(0);
      expect(fling - grab).toBe(CREATURES.kinds[kind].hold);
      expect(st.vy).toBeGreaterThan(5);
    }
  });

  it('never slows him and keeps him low along the bomb band (review 6, defect 3)', () => {
    for (const kind of FLINGERS) {
      for (const vx of [10, 40, 80]) {
        const st = createState(record(), creatureField(kind, 60));
        Object.assign(st, { x: 50, y: FLIER_RADIUS, vx, vy: 0, grounded: true });
        let out: { vx: number; vy: number } | null = null;
        for (let i = 0; i < 2000 && out === null && !st.atRest; i++) {
          const n = st.events.length;
          step(st, { input: null });
          if (st.events.slice(n).some((e) => e.type === 'creature')) out = { vx: st.vx, vy: st.vy };
        }
        expect(out, `${kind} at ${vx} m/s`).not.toBeNull();
        if (out === null) continue;
        expect(out.vx, `${kind} at ${vx} m/s`).toBeGreaterThanOrEqual(vx * 0.98);
        expect(out.vy, `${kind} at ${vx} m/s`).toBeLessThanOrEqual(out.vx * CREATURES.maxTan + 1e-9);
      }
    }
  });

  it('acts once per throw, and a flier passing high over it is not touched', () => {
    const { st } = slideInto('pony', 30);
    for (let i = 0; i < 3000 && !st.atRest; i++) step(st, { input: null });
    expect(st.events.filter((e) => e.type === 'creature').length).toBe(1);
    const high = slideInto('pony', 120, 12);
    expect(high.st.events.some((e) => e.type === 'creature')).toBe(false);
  });

  it('replays the same and verifies on a generated field', () => {
    for (const day of DAYS.slice(0, 4)) {
      const rec = record({ day, power: 950, angle: 380, inputs: [{ tick: 300, kind: 'flap' }] });
      const f = generateField(day);
      expect(simulate(rec, f)).toEqual(simulate(rec, generateField(day)));
      expect(verifyThrow([rec], f).ok).toBe(true);
    }
  });
});
