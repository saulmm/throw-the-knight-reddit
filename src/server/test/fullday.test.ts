import { describe, expect, it } from 'vitest';
import type { ThrowRecord } from '../../shared/sim/types';
import { dailyCast } from '../../shared/sim/fliers';
import { THROWS_PER_DAY } from '../../shared/api';
import { makeHarness, playAs } from './harness';

const DAY = '2026-11-16';

describe('a full day on the server', () => {
  it("scores five throws with the day's flier, then init and practice still answer", async () => {
    const h = makeHarness(`${DAY}T12:00:00Z`);
    playAs(h, 't2_full', 'fullday', DAY, 't3_daily');
    const flier = dailyCast(DAY)[0] ?? 'knight';
    for (let i = 0; i < THROWS_PER_DAY; i++) {
      const record: ThrowRecord = {
        day: DAY,
        flier,
        power: 700 + i * 50,
        angle: 400 + i * 20,
        inputs: [],
      };
      const r = await h.request('POST', '/api/throw', { record });
      expect(
        r.status,
        `throw ${i + 1}: ${JSON.stringify(r.body).slice(0, 300)}`
      ).toBe(200);
    }
    const init = await h.request('GET', '/api/init');
    expect(init.status, JSON.stringify(init.body).slice(0, 300)).toBe(200);
    const extra: ThrowRecord = {
      day: DAY,
      flier,
      power: 800,
      angle: 450,
      inputs: [],
    };
    const p = await h.request('POST', '/api/practice', { record: extra });
    expect(
      [200, 404].includes(p.status),
      `practice ${p.status}: ${JSON.stringify(p.body).slice(0, 300)}`
    ).toBe(true);
  });
});
