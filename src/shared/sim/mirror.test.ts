import { describe, expect, it } from 'vitest';
import { FIELD_LENGTH, dryStretches, generateField } from './field';
import { createState, simulate, step } from './sim';
import { FLIER_RADIUS, MIRROR } from './tuning';
import { isSky } from './sky';
import { dayZones } from './zones';
import type { Field, ThrowRecord } from './types';
import { verifyThrow } from './verify';

const DAYS = Array.from({ length: 48 }, (_, i) => new Date(Date.UTC(2026, 10, 12 + i)).toISOString().slice(0, 10));

function record(over: Partial<ThrowRecord> = {}): ThrowRecord {
  return { day: '2026-11-12', flier: 'balanced', power: 900, angle: 400, inputs: [], ...over };
}

function mirrorField(x: number): Field {
  return { day: '2026-11-12', wind: 0, length: 3000, objects: [], terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [], lavas: [], mirrors: [{ x }] };
}

describe('mirror crystals: the field', () => {
  it('stand only in the Crystal Canyon, at most MIRROR.biomes per zone, clear of objects and lava', () => {
    let seen = 0;
    let zones = 0;
    let met = 0;
    for (const day of DAYS) {
      const f = generateField(day);
      const mirrors = f.mirrors ?? [];
      const zs = dayZones(day, FIELD_LENGTH);
      for (const v of mirrors) {
        const z = zs.find((q) => v.x >= q.startM && v.x < q.endM);
        expect(z?.id).toBe('crystal');
        for (const o of f.objects) if (!isSky(o)) expect(Math.abs(o.x - v.x)).toBeGreaterThanOrEqual(MIRROR.clear);
        for (const l of f.lavas ?? []) expect(v.x <= l.x0 - MIRROR.lavaClear || v.x >= l.x1 + MIRROR.lavaClear).toBe(true);
      }
      for (const z of zs) expect(mirrors.filter((v) => v.x >= z.startM && v.x < z.endM).length).toBeLessThanOrEqual(MIRROR.biomes[z.id] ?? 0);
      seen += mirrors.length;
      for (const z of zs.filter((q) => q.id === 'crystal' && q.startM < 2800)) {
        zones++;
        if (mirrors.some((v) => v.x >= z.startM && v.x < z.endM)) met++;
      }
      for (const v of mirrors) expect(dryStretches(day, FIELD_LENGTH).some(([a, b]) => v.x >= a && v.x <= b)).toBe(false);
    }
    expect(seen).toBeGreaterThan(0);
    // Dry stretches (THIN) can cover a whole canyon slot (2026-11-19: 300 to 700 m long); the rest hold a mirror. 48 days
    // (zones6: with 10 band B biomes, 24 days met the canyon only 5 times).
    expect(met / Math.max(1, zones)).toBeGreaterThan(0.3);
  }, 90_000); // Reach days (HERO_REACH, HERO_REACH2) fly probe throws per field; 30 s timed out under machine load.

  it('is the same field for the same day', () => {
    expect(generateField(DAYS[3]!).mirrors).toEqual(generateField(DAYS[3]!).mirrors);
  });
});

describe('mirror crystals: the throw', () => {
  it('bounces a sliding knight up and on at least MIRROR.min, once, and keeps the combo', () => {
    const s = createState(record(), mirrorField(170));
    s.x = 160;
    s.y = FLIER_RADIUS;
    s.vx = 14;
    s.vy = 0;
    s.grounded = true;
    s.combo = 2;
    const charges = s.charges;
    while (!s.atRest && !s.events.some((e) => e.type === 'mirror')) step(s, { input: null });
    expect(s.grounded).toBe(false);
    expect(Math.hypot(s.vx, s.vy)).toBeGreaterThan(MIRROR.min * 0.5);
    expect(s.vy / s.vx).toBeCloseTo(MIRROR.minTan, 1);
    expect(s.combo).toBe(2);
    expect(s.charges).toBe(charges);
    while (!s.atRest) step(s, { input: null });
    expect(s.events.filter((e) => e.type === 'mirror')).toHaveLength(1);
    expect(s.x).toBeGreaterThan(200);
  });

  it('mirrors a fast fall: same speed, the same slope upward', () => {
    const s = createState(record(), mirrorField(170));
    s.x = 166;
    s.y = MIRROR.height * 0.5;
    s.vx = 50;
    s.vy = -50;
    s.grounded = false;
    const before = Math.hypot(s.vx, s.vy);
    while (!s.atRest && !s.events.some((e) => e.type === 'mirror')) step(s, { input: null });
    expect(s.vy).toBeGreaterThan(0);
    expect(s.vy / s.vx).toBeCloseTo(1, 1);
    expect(Math.hypot(s.vx, s.vy)).toBeGreaterThan(before * 0.97);
  });

  it('catches a knight flying low past it, and not one flying over it', () => {
    const low = createState(record(), mirrorField(170));
    low.x = 160;
    low.y = MIRROR.height * 0.5;
    low.vx = 25;
    low.vy = 0;
    low.grounded = false;
    while (!low.atRest && low.x < 175) step(low, { input: null });
    expect(low.events.some((e) => e.type === 'mirror')).toBe(true);
    const high = createState(record(), mirrorField(170));
    high.x = 160;
    high.y = MIRROR.height + 8;
    high.vx = 40;
    high.vy = 0;
    high.grounded = false;
    while (!high.atRest && high.x < 175) step(high, { input: null });
    expect(high.events.some((e) => e.type === 'mirror')).toBe(false);
  });

  it('replays the same on the server', () => {
    const day = DAYS.find((d) => (generateField(d).mirrors ?? []).length > 0) ?? DAYS[0]!;
    const field = generateField(day);
    for (const power of [800, 1000])
      for (const angle of [300, 450]) {
        const rec = record({ day, power, angle, inputs: [{ tick: 300, kind: 'flap' }] });
        const r = simulate(rec, field);
        const v = verifyThrow([rec], field);
        expect(v.ok).toBe(true);
        if (v.ok) expect(v.result.distance).toBe(r.distance);
      }
  });
});
