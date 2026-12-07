import { describe, expect, it } from 'vitest';
import { FIELD_LENGTH, generateField } from './field';
import { createState, simulate, step } from './sim';
import { FLIER_RADIUS, VENT } from './tuning';
import { isSky } from './sky';
import { dayZones } from './zones';
import type { Field, ThrowRecord } from './types';
import { verifyThrow } from './verify';

const DAYS = Array.from({ length: 24 }, (_, i) => new Date(Date.UTC(2026, 10, 12 + i)).toISOString().slice(0, 10));

function record(over: Partial<ThrowRecord> = {}): ThrowRecord {
  return { day: '2026-11-12', flier: 'balanced', power: 900, angle: 400, inputs: [], ...over };
}

function ventField(x: number): Field {
  return { day: '2026-11-12', wind: 0, length: 3000, objects: [], terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [], lavas: [], vents: [{ x }] };
}

describe('lava vents: the field', () => {
  it('stand only in the Ember Foothills, one per zone, clear of objects and lava', () => {
    let seen = 0;
    for (const day of DAYS) {
      const f = generateField(day);
      const vents = f.vents ?? [];
      const zs = dayZones(day, FIELD_LENGTH);
      for (const v of vents) {
        const z = zs.find((q) => v.x >= q.startM && v.x < q.endM);
        expect(z?.id).toBe('ember');
        for (const o of f.objects) if (!isSky(o)) expect(Math.abs(o.x - v.x)).toBeGreaterThanOrEqual(VENT.clear);
        for (const l of f.lavas ?? []) expect(v.x <= l.x0 - VENT.lavaClear || v.x >= l.x1 + VENT.lavaClear).toBe(true);
      }
      for (const z of zs) expect(vents.filter((v) => v.x >= z.startM && v.x < z.endM).length).toBeLessThanOrEqual(VENT.biomes[z.id] ?? 0);
      seen += vents.length;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('is the same field for the same day', () => {
    expect(generateField(DAYS[3]!).vents).toEqual(generateField(DAYS[3]!).vents);
  });
});

describe('lava vents: the throw', () => {
  it('throws a sliding knight up and on, once, and keeps the combo', () => {
    const s = createState(record(), ventField(170));
    s.armed = true;
    s.x = 160;
    s.y = FLIER_RADIUS;
    s.vx = 14;
    s.vy = 0;
    s.grounded = true;
    s.combo = 2;
    const charges = s.charges;
    while (!s.atRest && !s.events.some((e) => e.type === 'vent')) step(s, { input: null });
    expect(s.grounded).toBe(false);
    expect(s.vy).toBeGreaterThan(VENT.up * 0.5);
    expect(s.vx).toBeGreaterThanOrEqual(14);
    expect(s.combo).toBe(2);
    expect(s.charges).toBe(charges);
    let top = s.y;
    while (!s.atRest) {
      step(s, { input: null });
      top = Math.max(top, s.y);
    }
    expect(top).toBeGreaterThan(20);
    expect(s.events.filter((e) => e.type === 'vent')).toHaveLength(1);
    expect(s.x).toBeGreaterThan(180);
  });

  it('catches a knight flying low through the column, and not one flying over it', () => {
    const low = createState(record(), ventField(170));
    low.x = 160;
    low.y = VENT.height * 0.5;
    low.vx = 25;
    low.vy = 0;
    low.grounded = false;
    while (!low.atRest && low.x < 175) step(low, { input: null });
    expect(low.events.some((e) => e.type === 'vent')).toBe(true);
    const high = createState(record(), ventField(170));
    high.x = 160;
    high.y = VENT.height + 8;
    high.vx = 40;
    high.vy = 0;
    high.grounded = false;
    while (!high.atRest && high.x < 175) step(high, { input: null });
    expect(high.events.some((e) => e.type === 'vent')).toBe(false);
  });

  it('replays the same on the server', () => {
    const day = DAYS.find((d) => (generateField(d).vents ?? []).length > 0) ?? DAYS[0]!;
    const field = generateField(day);
    for (const power of [800, 1000])
      for (const angle of [300, 450]) {
        // A BOOST at 2.5 s, or none where it would not act then (a ride's action already spent: the replay refuses it).
        const flap = record({ day, power, angle, inputs: [{ tick: 300, kind: 'flap' }] });
        const rec = verifyThrow([flap], field).ok ? flap : record({ day, power, angle });
        const r = simulate(rec, field);
        const v = verifyThrow([rec], field);
        expect(v.ok).toBe(true);
        if (v.ok) expect(v.result.distance).toBe(r.distance);
      }
  });
});
