import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateField } from '../../shared/sim/field';
import { simulate } from '../../shared/sim/sim';
import { throwField } from '../../shared/sim/vary';
import { ZONES6_SINCE, orderKey, zoneOrder } from '../../shared/sim/zones';
import type { ThrowRecord } from '../../shared/sim/types';

/**
 * The days before ZONES6_SINCE fly exactly their next12 fields (zones6, advisor 2026-11-26): fixtures/next12-days.json
 * holds, per day of 2026-11-12..27, generated on next12 (b834f75b): the zone order, a hash of the field, of the
 * field of throws 2 to 5 (vary.ts), and of six throws with taps (distance, ticks, events).
 */
type Day = { order: string; field: string; vary: string[]; throws: string[] };
const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/next12-days.json', import.meta.url), 'utf8')) as Record<string, Day>;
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

describe('zones6 freeze: days before ZONES6_SINCE keep their next12 fields', () => {
  it('covers 16 days, all before ZONES6_SINCE', () => {
    const days = Object.keys(FIXTURE);
    expect(days).toHaveLength(16);
    for (const d of days) expect(d < ZONES6_SINCE).toBe(true);
  });

  for (const [day, want] of Object.entries(FIXTURE)) {
    it(`${day}: the same order, field, throw fields and throws as next12`, () => {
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

  it('bakes the strip tiles of every pre-since order (assets/landscape/zones.json)', () => {
    const zones = JSON.parse(readFileSync(new URL('../../../assets/landscape/zones.json', import.meta.url), 'utf8')) as { tiles: string[]; orders: Record<string, Record<string, number[]>> };
    for (let i = 0; i < 112; i++) {
      const day = new Date(Date.UTC(2026, 7, 1 + i)).toISOString().slice(0, 10);
      const strips = zones.orders[orderKey(zoneOrder(day))];
      expect(strips, day).toBeDefined();
      for (const list of Object.values(strips!)) for (const t of list) expect(existsSync(new URL(`../../../assets/landscape/${zones.tiles[t]}`, import.meta.url)), `${day} ${zones.tiles[t]}`).toBe(true);
    }
  });

  it('uses the new walk from ZONES6_SINCE: the four new biomes appear', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) for (const b of zoneOrder(new Date(Date.UTC(2026, 10, 28 + i)).toISOString().slice(0, 10))) seen.add(b);
    for (const b of ['reef', 'forge', 'banquet', 'temple']) expect(seen.has(b), b).toBe(true);
  });
});
