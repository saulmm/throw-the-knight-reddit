import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dryStretches, generateField } from '../../shared/sim/field';
import { profileHeight } from '../../shared/sim/terrain';
import { simulate } from '../../shared/sim/sim';
import { throwField } from '../../shared/sim/vary';
import { EARLY_SINCE, dayZones, zoneOrder } from '../../shared/sim/zones';
import { EARLY, ICE_LURE } from '../../shared/sim/tuning';
import type { ThrowRecord } from '../../shared/sim/types';

/**
 * The days before EARLY_SINCE fly exactly their release12 fields (early creatures, 2026-11-26): fixtures/release12-days.json
 * holds, per day of 2026-11-12..28, generated on release12 (dc9275e0) by scripts/early-fixture.ts: the zone order, a
 * hash of the field, of the field of throws 2 to 5 (vary.ts), and of six throws with taps (distance, ticks, events).
 */
type Day = { order: string; field: string; vary: string[]; throws: string[] };
const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/release12-days.json', import.meta.url), 'utf8')) as Record<string, Day>;
const h = (v: unknown): string => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

function records(day: string): ThrowRecord[] {
  return [[1000, 260], [1000, 400], [900, 520], [850, 300], [950, 460], [1000, 700]].map(([power, angle]) => ({
    day,
    flier: 'knight',
    power: power!,
    angle: angle!,
    inputs: [80, 200, 420, 900, 1500, 2200].map((tick) => ({ tick, kind: 'flap' as const })),
  }));
}

describe('early freeze: days before EARLY_SINCE keep their release12 fields', () => {
  it('covers 17 days, every one before EARLY_SINCE, up to the day before it', () => {
    const days = Object.keys(FIXTURE);
    expect(days).toHaveLength(17);
    for (const d of days) expect(d < EARLY_SINCE).toBe(true);
    expect(days.includes('2026-11-28')).toBe(true);
  });

  for (const [day, want] of Object.entries(FIXTURE)) {
    if (day >= EARLY_SINCE) continue;
    it(`${day}: the same order, field, throw fields and throws as release12`, () => {
      expect(zoneOrder(day).join(',')).toBe(want.order);
      const f = generateField(day);
      expect(h(f)).toBe(want.field);
      expect([1, 2, 3, 4].map((k) => h(throwField(f, k)))).toEqual(want.vary);
      expect(records(day).map((r) => {
        const s = simulate(r, f);
        return `${s.distance}/${s.ticks}/${h(s.events)}`;
      })).toEqual(want.throws);
    });
  }

  it('from EARLY_SINCE, band A zones have leaping creatures (not on Ice Day); no creature before it leaps', () => {
    for (let i = 0; i < 5; i++) {
      const day = new Date(Date.UTC(2026, 10, 29 + i)).toISOString().slice(0, 10);
      const f = generateField(day);
      if (day < EARLY_SINCE || f.twist === 'slippery') continue;
      const zones = dayZones(day, f.length);
      const [lo, hi] = [zones[EARLY.slots[0] ?? 1]!.startM, zones[EARLY.slots[1] ?? 3]!.endM];
      const leapers = (f.creatures ?? []).filter((c) => c.leap !== undefined);
      expect(leapers.length, day).toBeGreaterThan(0);
      for (const c of leapers) expect(c.x >= lo && c.x < hi, `${day} ${c.kind} ${c.x}`).toBe(true);
    }
    for (const day of Object.keys(FIXTURE)) expect((generateField(day).creatures ?? []).some((c) => c.leap !== undefined), day).toBe(false);
  });

  it('from EARLY_SINCE, Ice Day hangs its slide lures, on every throw\'s own field; never before it', () => {
    const f = generateField('2026-11-30', [], 'slippery');
    for (const field of [f, throwField(f, 0), throwField(f, 3)]) {
      const hung = field.objects.filter((o) => o.lure === true);
      expect(hung.length).toBeGreaterThan(0);
      for (const o of hung) expect(o.y - profileHeight(field.terrain, o.x)).toBeCloseTo(ICE_LURE.hang, 5);
      for (let i = 1; i < field.objects.length; i++) expect(field.objects[i]!.x).toBeGreaterThanOrEqual(field.objects[i - 1]!.x);
    }
    expect(generateField('2026-11-27', [], 'slippery').objects.some((o) => o.lure === true)).toBe(false);
  });

  it('from EARLY_SINCE, a traded field keeps the dry stretches as generated; before it, they turn with their zone', () => {
    const inDry = (f: ReturnType<typeof generateField>, dry: [number, number][]): string =>
      f.objects.filter((o) => o.owner === null && dry.some(([a, b]) => o.x >= a && o.x <= b)).map((o) => `${o.kind}@${o.x}`).join(',');
    const day = '2026-12-01';
    const f = generateField(day);
    const dry = dryStretches(day, f.length);
    for (const k of [1, 2, 3, 4]) expect(inDry(throwField(f, k), dry), `throw ${k + 1}`).toBe(inDry(f, dry));
    const old = generateField('2026-11-26');
    const oldDry = dryStretches('2026-11-26', old.length);
    expect([1, 2, 3, 4].some((k) => inDry(throwField(old, k), oldDry) !== inDry(old, oldDry))).toBe(true);
  });

  it('from EARLY_SINCE, the first throw flies a traded field too; before it, the generated one', () => {
    const f = generateField('2026-12-01');
    expect(throwField(f, 0)).not.toBe(f);
    expect(h(throwField(f, 0))).toBe(h(throwField(generateField('2026-12-01'), 0)));
    const old = generateField('2026-11-28');
    expect(throwField(old, 0)).toBe(old);
  });
});
