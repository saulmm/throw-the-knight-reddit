import { describe, expect, it } from 'vitest';
import { generateField } from '../../shared/sim/field';
import { createState, distanceOf, simulate, step } from '../../shared/sim/sim';
import { forkSim } from './simFork';

describe('forkSim', () => {
  it('keeps every look-ahead off the live throw', () => {
    // A throw that meets a creature: a look-ahead into one once marked it used on the live state. The first of a few
    // launches that meets one (tuning moves the paths).
    const field = generateField('2026-11-20');
    const recs = [350, 450, 550, 650, 750, 850, 950].flatMap((power) => [300, 380, 460].map((angle) => ({ day: '2026-11-20', flier: 'knight' as const, power, angle, inputs: [] })));
    const rec = recs.find((r) => simulate(r, field).events.some((e) => e.type === 'creature' || e.type === 'creatureRide'));
    expect(rec).toBeDefined();
    if (rec === undefined) return;
    const s = createState(rec, field);
    while (!s.atRest && s.tick < 120 * 60) {
      step(s, { input: null });
      // As the DIVE ring and the BOOST ghost do: a copy stepped ahead, with a flap or a dive.
      if (!s.atRest && s.tick % 3 === 0) {
        const c = forkSim(s);
        step(c, { input: s.tick % 2 === 0 ? 'flap' : 'diveStart' });
        for (let i = 0; i < 90 && !c.atRest; i++) step(c, { input: null });
      }
    }
    expect(distanceOf(s)).toBe(simulate(rec, field).distance);
  });

  it('copies the creature state, the craters and the near misses', () => {
    const s = createState({ day: '2026-11-20', flier: 'knight', power: 350, angle: 380, inputs: [] }, generateField('2026-11-20'));
    const c = forkSim(s);
    expect(c.crit).not.toBe(s.crit);
    expect(c.crit.used).not.toBe(s.crit.used);
    expect(c.craters).not.toBe(s.craters);
    expect(c.nearMiss).not.toBe(s.nearMiss);
    expect(c.field).toBe(s.field);
    expect(c.events).toEqual([]);
  });
});
