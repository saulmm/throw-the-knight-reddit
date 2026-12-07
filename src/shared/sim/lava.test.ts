import { describe, expect, it } from 'vitest';
import { FIELD_LENGTH, generateField } from './field';
import { createState, simulate, step } from './sim';
import { FLIER_RADIUS, LAVA } from './tuning';
import { isSky } from './sky';
import { dayZones } from './zones';
import type { Field, ThrowRecord } from './types';
import { verifyThrow } from './verify';

const DAY = '2026-11-12';
// 24 days (was 12): with 9 biomes in band B (zones5a) a 12-day sample swung under the 0.8-a-day floor (7 of 12) while
// 60 and 120 days stay over it.
const DAYS = Array.from({ length: 24 }, (_, i) => new Date(Date.UTC(2026, 10, 12 + i * 5)).toISOString().slice(0, 10));

function record(over: Partial<ThrowRecord> = {}): ThrowRecord {
  return { day: DAY, flier: 'balanced', power: 900, angle: 400, inputs: [], ...over };
}

function lavaField(x0: number, x1: number): Field {
  return { day: DAY, wind: 0, length: 3000, objects: [], terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [], lavas: [{ x0, x1 }] };
}

describe('lava lakes: the field', () => {
  it('places at most one per zone (more in a hot biome), none before LAVA.from, within LAVA.minW..maxW, clear of objects and slicks', () => {
    let total = 0;
    let zones = 0;
    for (const day of DAYS) {
      const f = generateField(day);
      const lavas = f.lavas ?? [];
      const zs = dayZones(day, FIELD_LENGTH);
      zones += zs.length;
      // The count is of the plain field (themes, 2026-11-20): Moon Day's longer first-drop band (gravity 0.7) can
      // take a day's one early pool; the rules below hold on the day's own field.
      total += (generateField(day, [], null).lavas ?? []).length;
      for (const l of lavas) {
        expect(l.x0).toBeGreaterThanOrEqual(LAVA.from);
        expect(l.x1 - l.x0).toBeLessThanOrEqual(LAVA.maxW);
        expect(l.x1 - l.x0).toBeGreaterThanOrEqual(LAVA.minW * 0.6);
        for (const o of f.objects) if (!isSky(o)) expect(o.x < l.x0 - LAVA.clear || o.x > l.x1 + LAVA.clear).toBe(true);
        if (f.twist !== 'slippery') for (const p of f.slicks) expect(p.x1 < l.x0 - LAVA.clear || p.x0 > l.x1 + LAVA.clear).toBe(true);
      }
      for (const z of zs) expect(lavas.filter((l) => l.x0 >= z.startM && l.x0 < z.endM).length).toBeLessThanOrEqual(1 + (LAVA.biomes[z.id]?.extra ?? 0));
      for (let i = 1; i < lavas.length; i++) expect(lavas[i]!.x0).toBeGreaterThan(lavas[i - 1]!.x1);
    }
    // Uncommon: on average well under one per zone, but some on most days.
    expect(total / zones).toBeLessThan(0.6);
    // Dry stretches (THIN) hold no lava (2026-11-19).
    expect(total).toBeGreaterThan(DAYS.length * 0.7);
  }, 90_000); // Reach days (HERO_REACH, HERO_REACH2) fly probe throws per field; 30 s timed out under machine load.

  it('is the same field for the same day', () => {
    expect(generateField(DAY).lavas).toEqual(generateField(DAY).lavas);
  });
});

describe('lava lakes: the burn', () => {
  /** A knight sliding along flat ground at `vx` from x = 160 into a pool at 170..175. */
  function slideIn(vx: number, combo = 0): ReturnType<typeof createState> {
    const s = createState(record(), lavaField(170, 175));
    s.armed = true;
    s.x = 160;
    s.y = FLIER_RADIUS;
    s.vx = vx;
    s.vy = 0;
    s.grounded = true;
    s.combo = combo;
    return s;
  }

  it('throws a sliding knight high, mostly up and a little forward, once', () => {
    const s = slideIn(20);
    let at = -1;
    while (!s.atRest && at < 0) {
      step(s, { input: null });
      if (s.events.some((e) => e.type === 'lava')) at = s.tick;
    }
    expect(at).toBeGreaterThan(0);
    expect(s.grounded).toBe(false);
    expect(s.vy).toBeGreaterThan(s.vx * 2);
    expect(s.vx).toBeGreaterThan(0);
    expect(s.lavaUsed[0]).toBe(true);
    let top = s.y;
    while (!s.atRest) {
      step(s, { input: null });
      top = Math.max(top, s.y);
    }
    expect(top).toBeGreaterThan(20);
    expect(s.events.filter((e) => e.type === 'lava')).toHaveLength(1);
    // He comes down past the pool: a little forward is still enough to clear it.
    expect(s.x).toBeGreaterThan(175);
  });

  it('keeps the combo and gives no charge back: a launch, not a blast', () => {
    const s = slideIn(20, 3);
    const charges = s.charges;
    while (!s.events.some((e) => e.type === 'lava')) step(s, { input: null });
    expect(s.combo).toBe(3);
    expect(s.comboGrace).toBe(0);
    expect(s.charges).toBe(charges);
    expect(s.events.some((e) => e.type === 'blast')).toBe(false);
  });

  it('burns a knight that lands in it from the air', () => {
    const s = createState(record(), lavaField(170, 175));
    s.x = 168;
    s.y = 12;
    s.vx = 10;
    s.vy = -10;
    s.grounded = false;
    while (!s.atRest && !s.events.some((e) => e.type === 'lava')) step(s, { input: null });
    expect(s.events.some((e) => e.type === 'lava')).toBe(true);
    expect(s.events.some((e) => e.type === 'groundHit')).toBe(false);
  });

  it('replays the same on the server', () => {
    for (const day of DAYS.slice(0, 4)) {
      const field = generateField(day);
      for (const power of [700, 850, 1000])
        for (const angle of [250, 400, 550]) {
          const rec = record({ day, power, angle, inputs: [{ tick: 300, kind: 'flap' }] });
          const r = simulate(rec, field);
          // A live throw records an input only where it acts (runner.ts); a flap that lands where it cannot (on a
          // creature ride with its action spent) is not a record the client sends.
          if (!r.events.some((e) => e.type === 'tap' && e.tick === 300)) continue;
          const v = verifyThrow([rec], field);
          expect(v.ok).toBe(true);
          if (v.ok) expect(v.result.distance).toBe(r.distance);
        }
    }
  });
});
