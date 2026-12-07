import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REACH2_SINCE, REACH_SINCE } from '../../shared/sim/zones';
import { twistForDay } from '../../shared/sim/twist';
import { generateField } from '../../shared/sim/field';
import { simulate } from '../../shared/sim/sim';
import { throwField } from '../../shared/sim/vary';
import { dailyMissions, evaluateMissions, perfectAngleBand, summarizeThrow } from '../../shared/missions';
import type { ThrowRecord } from '../../shared/sim/types';

/**
 * The days before REACH_SINCE keep their missions and completion exactly (the Golden Day mission fix, missions.ts):
 * fixtures/missions-days.json, from scripts/missions-fixture.ts on the tip before the fix, holds per day the missions,
 * the summaries of five tapped throws on the fields of throws 1 to 5, and their evaluation.
 */
/** As scripts/missions-fixture.ts. */
const missionRecords = (day: string): ThrowRecord[] =>
  [[1000, 260], [1000, 400], [900, 520], [850, 300], [950, 460]].map(([power, angle]) => ({
    day,
    flier: 'knight',
    power: power!,
    angle: angle!,
    inputs: [80, 200, 420, 900, 1500, 2200].map((tick) => ({ tick, kind: 'flap' as const })),
  }));
function missionsOf(day: string): unknown {
  const f = generateField(day);
  const summaries = missionRecords(day).map((r, k) => {
    const tf = throwField(f, k);
    return summarizeThrow(r, simulate(r, tf), perfectAngleBand(tf, r.flier));
  });
  return { missions: dailyMissions(day), summaries, evaluated: evaluateMissions(dailyMissions(day), summaries) };
}
const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/missions-days.json', import.meta.url), 'utf8')) as Record<string, unknown>;

describe('missions freeze: days before REACH_SINCE', () => {
  it('holds a Golden Day, the three days before REACH_SINCE and the day before REACH2_SINCE', () => {
    expect(Object.keys(FIXTURE)).toEqual(['2026-11-25', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']);
    expect(twistForDay('2026-11-25')?.id).toBe('goldenDay');
  });
  for (const [day, want] of Object.entries(FIXTURE)) {
    it(`${day}: the same missions, summaries and completion`, () => {
      // 2026-12-09 (from 51d87912) is REACH_SINCE's first day and the day before REACH2_SINCE.
      expect(day < REACH_SINCE || day < REACH2_SINCE).toBe(true);
      expect(JSON.parse(JSON.stringify(missionsOf(day)))).toEqual(want);
    });
  }
});
