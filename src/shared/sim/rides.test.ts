import { describe, expect, it } from 'vitest';
import { createState, step } from './sim';
import { ART_PX_PER_M, CRIDE_ARCS, CRIDES, DT, FLIER_RADIUS, GRAVITY, POT } from './tuning';
import { heightAt } from './terrain';
import { CREATURE_KINDS } from './creatures';
import { rideable, rideFeetY, type RideKind } from './rides';
import type { CreatureKind, Field, ThrowRecord } from './types';

const DAY = '2026-11-12';
const RIDES = CREATURE_KINDS.filter((k): k is CreatureKind & RideKind => rideable(k));

function record(): ThrowRecord {
  return { day: DAY, flier: 'balanced', power: 900, angle: 400, inputs: [] };
}

function field(kind: CreatureKind): Field {
  return { day: DAY, wind: 0, length: 3000, objects: [], terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [], creatures: [{ kind, x: 60 }] };
}

/** A slide at vx into the creature, then the whole ride; BOOST on the given ride ticks. */
function ride(kind: CreatureKind, vx: number, boostAt: number[] = []): { st: ReturnType<typeof createState>; mountVx: number; tossSpeed: number; taps: number; charges: number } {
  const st = createState(record(), field(kind));
  st.x = 40;
  st.y = FLIER_RADIUS;
  st.vx = vx;
  st.vy = 0;
  st.grounded = true;
  st.landed = true;
  const charges = st.charges;
  let mountVx = -1;
  let since = -1;
  let tossSpeed = -1;
  for (let i = 0; i < 4000 && !st.atRest && tossSpeed < 0; i++) {
    const n = st.events.length;
    const input = since >= 0 && boostAt.includes(since) ? 'flap' : null;
    step(st, { input });
    if (since >= 0) since++;
    for (const e of st.events.slice(n)) {
      if (e.type === 'creatureRide') {
        mountVx = st.cride.vin;
        since = 0;
      }
      if (e.type === 'creatureToss') tossSpeed = Math.hypot(st.vx, st.vy);
    }
  }
  return { st, mountVx, tossSpeed, taps: st.events.filter((e) => e.type === 'tap').length, charges };
}

describe('creature rides', () => {
  it('climbs on the monkey\'s swings: each arc higher than the last; the cat pounces once, high', () => {
    for (const kind of ['monkey', 'cat'] as const) {
      const st = createState(record(), field(kind));
      st.x = 40;
      st.y = FLIER_RADIUS;
      st.vx = 20;
      st.grounded = true;
      st.landed = true;
      const tops: number[] = [];
      let top = 0;
      let up = false;
      for (let i = 0; i < 1200 && !st.events.some((e) => e.type === 'creatureToss'); i++) {
        step(st, { input: null });
        if (st.cride.left <= 0) continue;
        if (st.vy > 0) {
          up = true;
          top = Math.max(top, st.y);
        } else if (up && st.vy <= 0) {
          tops.push(top);
          up = false;
          top = 0;
        }
      }
      expect(tops.length, kind).toBe(CRIDE_ARCS[kind]!.count);
      for (let k = 1; k < tops.length; k++) expect(tops[k]!).toBeGreaterThan(tops[k - 1]! + 1);
      if (kind === 'cat') expect(tops[0]!).toBeGreaterThan(10);
    }
  });

  it('gives every creature a ride', () => {
    expect([...RIDES].sort()).toEqual([...CREATURE_KINDS].sort());
  });

  it.each(RIDES)('%s mounts on a touch, carries him for its ride, and tosses at least as fast as he came', (kind) => {
    const r = ride(kind, 20);
    expect(r.mountVx).toBeGreaterThan(0);
    // The toss tick also runs that tick's gravity: one tick of fall at most.
    expect(r.tossSpeed).toBeGreaterThanOrEqual(20 - GRAVITY * DT - 1e-6);
    expect(r.st.events.some((e) => e.type === 'creature')).toBe(false);
    // The ride lasted its time; an arc ride (CRIDE_ARCS) until its last arc landed, within its time.
    const mount = r.st.events.find((e) => e.type === 'creatureRide');
    const toss = r.st.events.find((e) => e.type === 'creatureToss');
    const arc = CRIDE_ARCS[kind];
    if (arc === undefined) expect(toss!.tick - mount!.tick).toBeGreaterThanOrEqual(Math.round(CRIDES.kinds[kind].seconds / DT) - 1);
    else {
      expect(r.st.cride.arcs).toBe(arc.count);
      expect(toss!.tick - mount!.tick).toBeLessThan(Math.round(CRIDES.kinds[kind].seconds / DT));
      expect(toss!.tick - mount!.tick).toBeGreaterThan(Math.round((arc.crouch + 0.5 * arc.count) / DT));
    }
  });

  it.each(RIDES)('%s never leaves him slower forward than he came', (kind) => {
    for (const vx of [15, 40, 80]) {
      const r = ride(kind, vx);
      expect(r.mountVx, `${kind} at ${vx}`).toBeGreaterThan(0);
      // Against his speed when he mounted (the slide to the creature slows him a little).
      expect(r.st.vx).toBeGreaterThanOrEqual(Math.min(r.mountVx, POT.topSpeed) * CRIDES.forwardKeep - 1e-6);
      expect(Math.hypot(r.st.vx, r.st.vy)).toBeGreaterThanOrEqual(Math.min(r.mountVx, POT.topSpeed) - GRAVITY * DT - 1e-6);
    }
  });

  it.each(RIDES)('%s: BOOST on the ride is its action, free of charge, logged as a tap', (kind) => {
    // BOOST pressed all through the ride: it acts when it can (on the ground for ground actions), at most its acts.
    const r = ride(kind, 20, Array.from({ length: 60 }, (_, i) => 4 + i * 5));
    expect(r.taps).toBeGreaterThanOrEqual(1);
    expect(r.taps).toBeLessThanOrEqual(CRIDES.kinds[kind].acts);
    expect(r.st.events.some((e) => e.type === 'creatureAct')).toBe(true);
    expect(r.st.charges).toBe(r.charges);
  });

  it('keeps him on or over the ground for the whole ride', () => {
    for (const kind of RIDES) {
      const st = createState(record(), field(kind));
      st.x = 40;
      st.y = FLIER_RADIUS;
      st.vx = 25;
      st.grounded = true;
      st.landed = true;
      for (let i = 0; i < 1200 && !st.atRest; i++) {
        step(st, { input: i % 40 === 0 ? 'flap' : null });
        expect(st.y).toBeGreaterThanOrEqual(FLIER_RADIUS - 1e-6);
      }
    }
  });

  it('draws the creature\'s feet on the ground, never under it, on hills and dips, on 5 terrains (user, 2026-11-18)', () => {
    for (const kind of RIDES) {
      for (let seed = 0; seed < 5; seed++) {
        // A rolling profile: hills and dips, different per seed.
        const xs: number[] = [];
        const hs: number[] = [];
        for (let x = 0; x <= 400; x += 10) {
          xs.push(x);
          hs.push(x < 70 ? 0 : 3 * (((x * (7 + seed)) % 23) / 23 - 0.5) + ((x * (3 + seed)) % 11) / 11);
        }
        const f: Field = { ...field(kind), terrain: { xs, hs } };
        const st = createState(record(), f);
        st.x = 40;
        st.y = FLIER_RADIUS;
        st.vx = 30;
        st.grounded = true;
        st.landed = true;
        const half = 2.5;
        const h = (x: number): number => heightAt(f.terrain, st.craters, x);
        for (let i = 0; i < 1500 && !st.atRest; i++) {
          step(st, { input: i % 50 === 0 ? 'flap' : null });
          if (st.cride.left <= 0) continue;
          const feet = rideFeetY(h, st.x, st.y, half);
          const under = Math.max(h(st.x - half), h(st.x), h(st.x + half));
          expect(feet, `${kind} seed ${seed} tick ${st.tick}`).toBeGreaterThanOrEqual(under - 1 / ART_PX_PER_M);
          // On the run it stands on the surface, not floating over it.
          if (st.y <= h(st.x) + FLIER_RADIUS + 1e-6) expect(feet).toBeLessThanOrEqual(under + 1 / ART_PX_PER_M);
        }
      }
    }
  });
});
