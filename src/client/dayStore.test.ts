import { describe, expect, it } from 'vitest';
import { checkThrow } from '../shared/api';
import { dailyMissions, evaluateMissions } from '../shared/missions';
import { generateField } from '../shared/sim/field';
import { LAUNCH } from '../shared/sim/tuning';
import type { ThrowRecord } from '../shared/sim/types';
import { throwField } from '../shared/sim/vary';
import { DayStore } from './dayStore';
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
