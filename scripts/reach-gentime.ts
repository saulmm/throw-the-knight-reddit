/**
 * Field generation time per reach2 theme (HERO_REACH2): generateField on DAYS_N days with the theme forced, without
 * the reach2 places (themes emptied) and with them, interleaved so machine load hits both alike; the median ms per
 * field. Run: npx tsx scripts/reach-gentime.ts [theme,...]
 */
import { generateField } from '../src/shared/sim/field';
import { HERO_REACH2 } from '../src/shared/sim/tuning';
import type { TwistId } from '../src/shared/sim/twist';

// REACH2_SET='{"probes":120}': try other HERO_REACH2 values.
if (process.env.REACH2_SET !== undefined) Object.assign(HERO_REACH2, JSON.parse(process.env.REACH2_SET));
const nDays = Number(process.env.DAYS_N ?? 8);
const days = Array.from({ length: nDays }, (_, i) => new Date(Date.UTC(2026, 11, 10 + i)).toISOString().slice(0, 10));
const on = [...HERO_REACH2.themes];
const only = process.argv[2]?.split(',') ?? on;
const med = (l: number[]): number => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)] ?? NaN;
generateField(days[0]!); // warm up
for (const id of only as TwistId[]) {
  const before: number[] = [];
  const after: number[] = [];
  for (const d of days) {
    for (const reach of [false, true]) {
      Object.assign(HERO_REACH2, { themes: reach ? on : [] });
      const t0 = performance.now();
      generateField(d, [], id);
      (reach ? after : before).push(performance.now() - t0);
    }
  }
  Object.assign(HERO_REACH2, { themes: on });
  console.log(`${id.padEnd(14)} field ms median before ${med(before).toFixed(0)}  after ${med(after).toFixed(0)}  max after ${Math.max(...after).toFixed(0)}`);
}
