/**
 * Writes src/server/test/fixtures/release12-days.json: per day of 2026-11-12..28, on release12 (dc9275e0), the zone
 * order, a hash of the field, of the throw fields 2 to 5, and of six throws with taps. The early freeze test
 * (early-freeze.test.ts) checks every day before EARLY_SINCE against it. Run once, on release12: npx tsx scripts/early-fixture.ts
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
for (let i = 0; i < 17; i++) {
  const day = new Date(Date.UTC(2026, 10, 12 + i)).toISOString().slice(0, 10);
  const f = generateField(day);
  out[day] = {
    order: zoneOrder(day).join(','),
    field: h(f),
    vary: [1, 2, 3, 4].map((k) => h(throwField(f, k))),
    throws: records(day).map((r) => { const s = simulate(r, f); return `${s.distance}/${s.ticks}/${h(s.events)}`; }),
  };
}
writeFileSync(new URL('../src/server/test/fixtures/release12-days.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(Object.keys(out).length, 'days');
