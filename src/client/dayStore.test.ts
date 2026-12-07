import { describe, expect, it } from 'vitest';
import { checkThrow } from '../shared/api';
import { dailyMissions, evaluateMissions } from '../shared/missions';
import { generateField } from '../shared/sim/field';
import { LAUNCH } from '../shared/sim/tuning';
import type { ThrowRecord } from '../shared/sim/types';
import { throwField } from '../shared/sim/vary';
import { earlierThan } from '../shared/api';
import { simulate } from '../shared/sim/sim';
import { DayStore, replaySetup } from './dayStore';
import { perfectAngleBand } from './scene/arc';

describe('DayStore missions agree with the server', () => {
  it('finds PERFECT on each throw’s own field, as checkThrow does, for throws 1 to 4', () => {
    for (const day of ['2026-11-14', '2026-11-21', '2026-12-03']) {
      const field = generateField(day);
      const records: ThrowRecord[] = [];
      for (let i = 0; i < 5; i++) {
        // Aim into the gold band of this throw's field (or the base band when it has none).
        const band = perfectAngleBand(throwField(field, i), 'knight') ?? perfectAngleBand(field, 'knight');
        const angle = band === null ? 450 : Math.round((band.lo + band.hi) / 2);
        records.push({ day, flier: 'knight', power: LAUNCH.goldPowerFrom + 20, angle, inputs: [] });
      }
      const server = records.map((r, i) => {
        const c = checkThrow(records.slice(0, i), r, field);
        if (!c.ok) throw new Error(c.reason);
        return c.summary;
      });
      // The band comes from each throw's own field (on real days the aim bomb seldom moves, so check the field too).
      const asked: unknown[] = [];
      const store = new DayStore(field, false, (f, flier) => (asked.push(f), perfectAngleBand(f, flier)), records);
      expect(asked).toEqual(records.map((_, i) => throwField(field, i)));
      const client = store.summaries();
      expect(client).toEqual(server);
      const missions = dailyMissions(day);
      expect(evaluateMissions(missions, client)).toEqual(evaluateMissions(missions, server));
    }
  });
});

describe('replaySetup: a board row replays as the server scored it', () => {
  // Days from EARLY_SINCE (2026-11-29): throwField differs by throw index.
  const DAYS = ['2026-11-29', '2026-12-03', '2026-12-07'];
  const SHOTS: Pick<ThrowRecord, 'power' | 'angle'>[] = [
    { power: 300, angle: 300 },
    { power: 520, angle: 380 },
    { power: 700, angle: 520 },
    { power: 860, angle: 420 },
    { power: 1000, angle: 450 },
  ];

  it('ends at the stored distance with the earlier throws, and elsewhere without them', () => {
    let later = 0;
    let oldWayWrong = 0;
    for (const day of DAYS) {
      const field = generateField(day);
      const records: ThrowRecord[] = SHOTS.map((s) => ({ day, flier: 'knight', ...s, inputs: [{ tick: 90, kind: 'flap' }] }));
      // The server's distances: each throw after the ones before it (checkThrow).
      const stored = records.map((r, i) => {
        const c = checkThrow(records.slice(0, i), r, field);
        if (!c.ok) throw new Error(c.reason);
        return c.summary.distance;
      });
      // Each throw from the second on, as if it were the row's best: the board sends the throws before it.
      for (let i = 1; i < records.length; i++) {
        const best = records[i];
        if (best === undefined) continue;
        const earlier = earlierThan(records, best);
        expect(earlier).toEqual(records.slice(0, i));
        const setup = replaySetup(field, earlier ?? []);
        expect(setup.index).toBe(i);
        expect(simulate(best, throwField(field, setup.index), setup.craters).distance).toBe(stored[i]);
        later++;
        // The old watch: the day's first field and no craters.
        if (simulate(best, throwField(field, 0), []).distance !== stored[i]) oldWayWrong++;
      }
    }
    expect(later).toBe(DAYS.length * (SHOTS.length - 1));
    expect(oldWayWrong).toBeGreaterThan(0);
  });

  it('takes a row with no earlier throws as the day’s first throw', () => {
    const field = generateField('2026-12-03');
    expect(replaySetup(field, [])).toEqual({ index: 0, craters: [] });
  });
});
