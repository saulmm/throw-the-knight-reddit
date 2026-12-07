/**
 * Writes src/server/test/fixtures/reach-days.json: per day of 2026-12-06..08, on the tip before the reach hero places
 * (787731b5), the zone order, a hash of the field, of the throw fields 2 to 5, and of six throws with taps. The reach
 * freeze test (reach-freeze.test.ts) checks every day before REACH_SINCE against it. Run once: npx tsx scripts/reach-fixture.ts
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { generateField } from '../src/shared/sim/field';
import { simulate } from '../src/shared/sim/sim';
import { throwField } from '../src/shared/sim/vary';
import { zoneOrder } from '../src/shared/sim/zones';
import type { ThrowRecord } from '../src/shared/sim/types';
const h = (v: unknown): string => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
const records = (day: string): ThrowRecord[] =>
  [[1000, 260], [1000, 400], [900, 520], [850, 300], [950, 460], [1000, 700]].map(([power, angle]) => ({
    day, flier: 'knight', power: power!, angle: angle!,
    inputs: [80, 200, 420, 900, 1500, 2200].map((tick) => ({ tick, kind: 'flap' as const })),
  }));
const out: Record<string, unknown> = {};
// 2026-12-06..15: the days before REACH_SINCE, its first day, and the reach2 freeze (REACH2_SINCE): 12-09 and the days
// 12-10..15 whose themes reach2 does not change, all as on 51d87912.
for (let i = 0; i < 10; i++) {
  const day = new Date(Date.UTC(2026, 11, 6 + i)).toISOString().slice(0, 10);
  const f = generateField(day);
  out[day] = {
    order: zoneOrder(day).join(','),
    field: h(f),
    vary: [1, 2, 3, 4].map((k) => h(throwField(f, k))),
    throws: records(day).map((r) => { const s = simulate(r, f); return `${s.distance}/${s.ticks}/${h(s.events)}`; }),
    // The fields players fly (throw 1 and throw 3): the same throws on throwField(f, 0) and throwField(f, 2).
    flown: [0, 2].flatMap((k) => records(day).map((r) => { const s = simulate(r, throwField(f, k)); return `${s.distance}/${s.ticks}/${h(s.events)}`; })),
  };
}
writeFileSync(new URL('../src/server/test/fixtures/reach-days.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(Object.keys(out).length, 'days');
