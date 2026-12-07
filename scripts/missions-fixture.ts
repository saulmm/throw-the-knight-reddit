/**
 * Writes src/server/test/fixtures/missions-days.json: per day of 2026-12-06..08 (and the Golden Day 2026-11-25), on the tip before the Golden Day
 * mission fix, the day's missions and their evaluation over the summaries of the reach-freeze throws (on the fields of
 * throws 1 to 5). missions-freeze.test.ts checks those days against it. Run once: npx tsx scripts/missions-fixture.ts
 */
import { writeFileSync } from 'node:fs';
import { generateField } from '../src/shared/sim/field';
import { simulate } from '../src/shared/sim/sim';
import { throwField } from '../src/shared/sim/vary';
import { dailyMissions, evaluateMissions, perfectAngleBand, summarizeThrow } from '../src/shared/missions';
import type { ThrowRecord } from '../src/shared/sim/types';

export const missionRecords = (day: string): ThrowRecord[] =>
  [[1000, 260], [1000, 400], [900, 520], [850, 300], [950, 460]].map(([power, angle]) => ({
    day, flier: 'knight', power: power!, angle: angle!,
    inputs: [80, 200, 420, 900, 1500, 2200].map((tick) => ({ tick, kind: 'flap' as const })),
  }));

export function missionsOf(day: string): unknown {
  const f = generateField(day);
  const summaries = missionRecords(day).map((r, k) => {
    const tf = throwField(f, k);
    return summarizeThrow(r, simulate(r, tf), perfectAngleBand(tf, r.flier));
  });
  return { missions: dailyMissions(day), summaries, evaluated: evaluateMissions(dailyMissions(day), summaries) };
}

if (process.argv[1]?.endsWith('missions-fixture.ts')) {
  const out: Record<string, unknown> = {};
  for (const day of ['2026-11-25', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']) out[day] = missionsOf(day);
  writeFileSync(new URL('../src/server/test/fixtures/missions-days.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
  console.log(Object.keys(out).length, 'days');
}
