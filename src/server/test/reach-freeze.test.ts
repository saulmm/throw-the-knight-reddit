import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateField } from '../../shared/sim/field';
import { simulate } from '../../shared/sim/sim';
import { throwField } from '../../shared/sim/vary';
import { REACH2_SINCE, REACH_SINCE, zoneOrder } from '../../shared/sim/zones';
import type { ThrowRecord } from '../../shared/sim/types';

/**
 * The days before REACH_SINCE fly exactly their fields from before the reach hero places: fixtures/reach-days.json holds,
 * per day of 2026-12-06..08, generated on 787731b5 by scripts/reach-fixture.ts (2026-12-09..15 on 51d87912, before reach2): the zone order, a hash of the field, of
 * the field of throws 2 to 5 (vary.ts), of six throws with taps on the generated field, and of the same six on the
 * fields of throws 1 and 3 (distance, ticks, events).
 */
type Day = { order: string; field: string; vary: string[]; throws: string[]; flown: string[] };
const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/reach-days.json', import.meta.url), 'utf8')) as Record<string, Day>;
const h = (v: unknown): string => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
const run = (r: ThrowRecord, f: ReturnType<typeof generateField>): string => {
  const s = simulate(r, f);
  return `${s.distance}/${s.ticks}/${h(s.events)}`;
};

function records(day: string): ThrowRecord[] {
  return [[1000, 260], [1000, 400], [900, 520], [850, 300], [950, 460], [1000, 700]].map(([power, angle]) => ({
    day,
    flier: 'knight',
    power: power!,
    angle: angle!,
    inputs: [80, 200, 420, 900, 1500, 2200].map((tick) => ({ tick, kind: 'flap' as const })),
  }));
}

/** From REACH2_SINCE these days' themes keep their reach1 or plain places (King's, Giant, Moon, Stampede, Balloon, Golden). */
const KEPT_AFTER_REACH2 = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15'];

describe('reach freeze: days before REACH_SINCE and REACH2_SINCE, and the themes reach2 keeps, keep their fields and throws', () => {
  it('covers the three days before REACH_SINCE, the day before REACH2_SINCE and six kept days after it', () => {
    const days = Object.keys(FIXTURE);
    expect(days.slice(0, 3)).toEqual(['2026-12-06', '2026-12-07', '2026-12-08']);
    for (const d of days.slice(0, 3)) expect(d < REACH_SINCE).toBe(true);
    // 2026-12-09 (Lava Day) and the days after REACH2_SINCE: generated on 51d87912, before reach2.
    expect(days[3]).toBe('2026-12-09');
    expect(days[3]! < REACH2_SINCE).toBe(true);
    expect(days.slice(4)).toEqual(KEPT_AFTER_REACH2);
    for (const d of KEPT_AFTER_REACH2) expect(d >= REACH2_SINCE).toBe(true);
  });

  for (const [day, want] of Object.entries(FIXTURE)) {
    it(`${day}: the same order, field, throw fields and throws as before`, () => {
      expect(zoneOrder(day).join(',')).toBe(want.order);
      const f = generateField(day);
      expect(h(f)).toBe(want.field);
      expect([1, 2, 3, 4].map((k) => h(throwField(f, k)))).toEqual(want.vary);
      expect(records(day).map((r) => run(r, f))).toEqual(want.throws);
      expect([0, 2].flatMap((k) => records(day).map((r) => run(r, throwField(f, k))))).toEqual(want.flown);
    });
  }
});
