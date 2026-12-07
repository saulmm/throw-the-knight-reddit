import { throwField } from './vary';
import { describe, expect, it } from 'vitest';
import { heightAt } from './terrain';
import { generateField } from './field';
import { createState, distanceOf, launchDrive, lateShare, simulate, step } from './sim';
import { COMBO, DRIVE, FEVER, FLIER_RADIUS, FLIERS, GROUND, LATE, LAUNCH, MAX_INPUTS, MAX_TICKS, OBJECTS, POST_GOAL, POT, RIDES, SPECIAL, STARS, TAP, TICKS_PER_SECOND, TRIGGER_PAD } from './tuning';
import type {
  Field,
  FieldObject,
  FlierId,
  SimEvent,
  ThrowRecord,
} from './types';
import { verifyThrow } from './verify';
import { THEME_ANCHOR, THEME_IDS, TWIST_IDS, twistForDay } from './twist';

const DAY = '2026-11-12';
const FLIER_IDS = Object.keys(FLIERS) as FlierId[];
import { LEGACY_FLIERS } from './fliers';

function record(over: Partial<ThrowRecord> = {}): ThrowRecord {
  return {
    day: DAY,
    flier: 'balanced',
    power: 900,
    angle: 400,
    inputs: [],
    ...over,
  };
}

function emptyField(objects: FieldObject[] = [], wind = 0): Field {
  return { day: DAY, wind, length: 3000, objects, terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [] };
}

/**
 * Bombs hanging just over a sliding knight's head (bottom 2.9 m up, clear of
 * him, within GROUND.lonelyClear): something always lies in reach of the
 * slide, so it is the long "almost" slide, not the empty tail.
 */
function overhead(terrain: Field['terrain'] = { xs: [0], hs: [0] }): FieldObject[] {
  const out: FieldObject[] = [];
  for (let x = 20; x < 600; x += 15) out.push({ kind: 'pot', x, y: heightAt(terrain, [], x) + OBJECTS.pot.r + 2.9, owner: null });
  return out;
}

function ground(kind: 'pot' | 'drum' | 'snail' | 'rocket' | 'spring', x: number): FieldObject {
  return { kind, x, y: OBJECTS[kind].r, owner: null };
}

/**
 * Runs a flier that rolls along the ground from `x` at speed `vx` into the
 * given objects. Independent of launch tuning, so object tests stay stable.
 */
function rollInto(
  objects: FieldObject[],
  x = 30,
  vx = 40
): { events: SimEvent[]; distance: number } {
  const state = createState(record(), emptyField(objects));
  state.x = x;
  state.y = FLIER_RADIUS;
  state.vx = vx;
  state.vy = 0;
  state.grounded = true;
  while (!state.atRest) step(state, { input: null });
  return { events: state.events, distance: distanceOf(state) };
}

describe('determinism', () => {
  it('gives an identical result on repeat runs', () => {
    const field = generateField(DAY);
    for (const flier of FLIER_IDS) {
      const rec = record({ flier, inputs: [{ tick: 300, kind: 'flap' }] });
      const a = simulate(rec, field);
      const b = simulate(rec, generateField(DAY));
      expect(b).toEqual(a);
    }
  });

  it('matches golden distances', () => {
    const cases: ThrowRecord[] = [
      record(),
      record({ flier: 'heavy', power: 1000, angle: 340 }),
      record({ flier: 'light', power: 750, angle: 500, inputs: [{ tick: 200, kind: 'flap' }] }),
      record({ power: 0, angle: 0 }),
      record({ power: 1000, angle: 1000, inputs: [{ tick: 600, kind: 'flap' }] }),
      record({
        day: '2026-12-01',
        flier: 'heavy',
        power: 950,
        angle: 250,
        inputs: [{ tick: 400, kind: 'flap' }],
      }),
    ];
    // Without the day's twist: the base field (a day without a twist gives exactly this field).
    const got = cases.map((c) => {
      const r = simulate(c, generateField(c.day, [], null));
      return [r.distance, r.ticks];
    });
    expect(got).toMatchInlineSnapshot(`
      [
        [
          523.3,
          1947,
        ],
        [
          561,
          1976,
        ],
        [
          810.1,
          3085,
        ],
        [
          128,
          734,
        ],
        [
          237.7,
          1641,
        ],
        [
          799.6,
          2087,
        ],
      ]
    `);
  });

  it('returns events sorted by tick, from launch to rest', () => {
    const r = simulate(record({ inputs: [{ tick: 250, kind: 'flap' }] }), generateField(DAY));
    expect(r.events[0]?.type).toBe('launch');
    expect(r.events.at(-1)?.type).toBe('rest');
    for (let i = 1; i < r.events.length; i++)
      expect(r.events[i]!.tick).toBeGreaterThanOrEqual(r.events[i - 1]!.tick);
  });
});

describe('daily twist', () => {
  it('starts Boost Day with one more boost, within the maximum', () => {
    expect(createState(record(), generateField('2026-11-12', [], 'boostDay')).charges).toBe(Math.min(TAP.maxCharges, TAP.startCharges + 1));
    for (const id of TWIST_IDS.filter((t) => t !== 'boostDay')) expect(createState(record(), generateField('2026-11-12', [], id)).charges).toBe(TAP.startCharges);
    expect(createState(record(), generateField('2026-11-12', [], null)).charges).toBe(TAP.startCharges);
  });

  it('matches golden distances with each theme on a theme day', () => {
    const got = THEME_IDS.map((id) => {
      const field = generateField(THEME_ANCHOR, [], id);
      return [id, ...[record({ day: THEME_ANCHOR }), record({ day: THEME_ANCHOR, flier: 'light', power: 980, angle: 420, inputs: [{ tick: 300, kind: 'flap' }] })].map((c) => simulate(c, field).distance)];
    });
    expect(got).toMatchInlineSnapshot(`
      [
        [
          "giantDay",
          888.9,
          891.6,
        ],
        [
          "lowGravity",
          1120.7,
          842.2,
        ],
        [
          "stampede",
          1122.2,
          1127.3,
        ],
        [
          "bombRain",
          935.8,
          849.2,
        ],
        [
          "goldenDay",
          745.2,
          1140,
        ],
        [
          "bouncy",
          1140.1,
          746.6,
        ],
        [
          "redDragon",
          730.8,
          1155.6,
        ],
        [
          "gooseDay",
          730.8,
          1132.7,
        ],
        [
          "rocketDay",
          1168.6,
          1125.9,
        ],
        [
          "slippery",
          1151.9,
          1154.5,
        ],
        [
          "cannonDay",
          903,
          717.6,
        ],
        [
          "starShower",
          725.7,
          876.4,
        ],
        [
          "fireworkNight",
          881.5,
          713.1,
        ],
        [
          "tailwind",
          1147,
          1167.7,
        ],
        [
          "springDay",
          1120.3,
          1107.6,
        ],
        [
          "meteorDay",
          1134.4,
          1139.8,
        ],
        [
          "bellDay",
          1132.8,
          1137.8,
        ],
        [
          "boostDay",
          730.8,
          866.2,
        ],
        [
          "lavaDay",
          907.2,
          910.9,
        ],
        [
          "kingsDay",
          898.5,
          891.1,
        ],
      ]
    `);
  });

  it('matches golden distances with each twist', () => {
    const got = TWIST_IDS.map((id) => {
      const field = generateField('2026-11-12', [], id);
      return [id, ...[record(), record({ flier: 'light', power: 980, angle: 420, inputs: [{ tick: 300, kind: 'flap' }] })].map((c) => simulate(c, field).distance)];
    });
    expect(got).toMatchInlineSnapshot(`
      [
        [
          "lowGravity",
          799.9,
          645.8,
        ],
        [
          "tailwind",
          1135.5,
          800.1,
        ],
        [
          "bombRain",
          745.3,
          839.1,
        ],
        [
          "giantDay",
          839.1,
          1157.6,
        ],
        [
          "boostDay",
          523.3,
          839.1,
        ],
        [
          "slippery",
          641.4,
          1873.3,
        ],
        [
          "bouncy",
          607.3,
          837.5,
        ],
      ]
    `);
  });

  it('gives a day without a twist the same field as the base field', () => {
    for (let i = 0; i < 40; i++) {
      const day = new Date(Date.UTC(2026, 10, 12 + i)).toISOString().slice(0, 10);
      if (twistForDay(day) !== null) continue;
      expect(generateField(day)).toEqual(generateField(day, [], null));
      expect(generateField(day).twist).toBeUndefined();
    }
  });

  it('carries the day\'s twist on its field and applies the physics overrides', () => {
    const base = generateField('2026-11-12', [], null);
    const low = { ...base, twist: 'lowGravity' as const };
    const r0 = simulate(record({ power: 600, angle: 500 }), { ...base, objects: [], stars: [], gems: [] });
    const r1 = simulate(record({ power: 600, angle: 500 }), { ...low, objects: [], stars: [], gems: [] });
    expect(r1.maxHeight).toBeGreaterThan(r0.maxHeight);
    for (let i = 0; i < 20; i++) {
      const day = new Date(Date.UTC(2026, 10, 12 + i)).toISOString().slice(0, 10);
      expect(generateField(day).twist).toBe(twistForDay(day)?.id);
    }
  });
});

describe('bombs in earlier craters', () => {
  it('stands a ground bomb on the floor of an earlier crater, and the touch test uses that floor', () => {
    // A giant keg's crater from an earlier throw, 3 m deep, with a small bomb standing inside its footprint.
    const crater = { x: 62, half: 8, depth: 3 };
    const pot = ground('pot', 60);
    const field = emptyField([pot]);
    const state = createState(record(), field, [crater]);
    const settled = state.field.objects[0]!;
    expect(settled.y).toBeCloseTo(heightAt(field.terrain, [crater], 60) + OBJECTS.pot.r, 9);
    expect(settled.y).toBeLessThan(pot.y - 1);
    // The base field is untouched: the next throw settles it again from the baseline.
    expect(field.objects[0]!.y).toBe(pot.y);
    // Sliding along the crater floor, the knight touches the bomb where it is drawn.
    state.x = 57;
    state.y = heightAt(field.terrain, [crater], 57) + FLIER_RADIUS;
    state.vx = 12;
    state.vy = 0;
    state.grounded = true;
    while (!state.atRest && state.tick < 600) step(state, { input: null });
    expect(state.events.some((e) => e.type === 'blast')).toBe(true);
  });

  it('settles bombs the same way in a replay of the day, so the records verify', () => {
    const day = '2026-11-01';
    const field = generateField(day, [], null);
    // The first launch of a small grid that blasts a ground bomb (tuning moves which one does).
    const grid = [600, 700, 800, 900, 1000].flatMap((power) => [300, 450, 600].map((angle) => ({ day, flier: 'balanced' as const, power, angle, inputs: [] })));
    const first: ThrowRecord = grid.find((r) => simulate(r, field).craters.length > 0) ?? grid[0]!;
    const a = simulate(first, field);
    expect(a.craters.length).toBeGreaterThan(0);
    const second: ThrowRecord = { day, flier: 'heavy', power: 700, angle: 300, inputs: [] };
    // The second throw of the day flies on its own field (vary.ts).
    const b = simulate(second, throwField(field, 1), a.craters);
    const v = verifyThrow([first, second], field);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.result.distance).toBe(b.distance);
  });
});

describe('special items', () => {
  const fly = (objects: FieldObject[], inputs: ThrowRecord['inputs'] = []) => {
    const s = createState(record({ power: 0, angle: 0, inputs }), emptyField(objects));
    // Placed mid-flight below: full drive, as a good launch has (tuning DRIVE).
    s.drive = 1;
    return s;
  };
  /** Starts the knight just before an object, moving at (vx, vy). */
  const runFrom = (o: FieldObject, x: number, y: number, vx: number, vy: number, inputs: ThrowRecord['inputs'] = []) => {
    const s = fly([o], inputs);
    // A played chain (COMBO.passiveCap and fever need an input).
    s.chainInput = true;
    s.x = x;
    s.y = y;
    s.vx = vx;
    s.vy = vy;
    let cursor = 0;
    while (!s.atRest && s.tick < 1200) {
      const next = inputs[cursor];
      const input = next !== undefined && next.tick === s.tick + 1 ? next.kind : null;
      if (input !== null) cursor++;
      step(s, { input });
    }
    return s;
  };

  it('holds the knight in a cannon for its fuse, then fires along its angle; a push fires at once', () => {
    const cannon: FieldObject = { kind: 'cannon', x: 60, y: 8, owner: null, angle: 40 };
    const s = runFrom(cannon, 55, 8, 30, 0);
    const inn = s.events.find((e) => e.type === 'cannonIn');
    const fire = s.events.find((e) => e.type === 'cannonFire');
    expect(inn).toBeDefined();
    expect(fire).toMatchObject({ early: false });
    expect(fire!.tick - inn!.tick).toBe(RIDES.cannonFuseTicks);
    expect(s.x).toBeGreaterThan(200);
    const early = runFrom(cannon, 55, 8, 30, 0, [{ tick: 20, kind: 'flap' }]);
    const f2 = early.events.find((e) => e.type === 'cannonFire');
    expect(f2).toMatchObject({ early: true });
    expect(f2!.tick).toBe(20);
  });

  it('bounces higher from a higher fall on the spring pad, up to its cap', () => {
    const pad: FieldObject = { kind: 'pad', x: 60, y: OBJECTS.pad.hh, owner: null };
    const top = (fall: number): number => {
      const s = runFrom(pad, 60, 3, 0, -fall);
      expect(s.events.some((e) => e.type === 'padBounce')).toBe(true);
      return s.topY;
    };
    expect(top(30)).toBeGreaterThan(top(10));
    expect(top(200)).toBeCloseTo(top(400), 5);
  });

  it('pops five small bombs under the knight after a cluster bomb, each a combo step', () => {
    const cluster: FieldObject = { kind: 'cluster', x: 60, y: 6, owner: null };
    const s = runFrom(cluster, 55, 6, 30, 0);
    const pops = s.events.filter((e) => e.type === 'clusterPop');
    expect(pops).toHaveLength(RIDES.clusterPops);
    const combos = pops.map((e) => (e.type === 'clusterPop' ? e.combo : 0));
    for (let i = 1; i < combos.length; i++) expect(combos[i]).toBeGreaterThan(combos[i - 1] ?? 0);
  });
});

describe('rest in craters', () => {
  it('ends a knight rocking in an earlier crater (review 2, defect 1)', () => {
    // Before the creep limit this second throw rocked in the first throw's crater at 170 m until the 60 s cap.
    const day = '2026-11-01';
    const field = generateField(day);
    const first = simulate({ day, flier: 'balanced', power: 900, angle: 450, inputs: [] }, field);
    const r = simulate({ day, flier: 'balanced', power: 40, angle: 168, inputs: [] }, field, first.craters);
    expect(r.ticks).toBeLessThan(25 * TICKS_PER_SECOND);
    expect(r.events.at(-1)?.type).toBe('rest');
  });

  it('never runs a throw on earlier craters to the cap, and stops soon once he makes no progress', () => {
    const fliers: FlierId[] = ['balanced', 'heavy', 'light'];
    for (let d = 0; d < 12; d++) {
      const day = new Date(Date.UTC(2026, 9, 20) + d * 86_400_000).toISOString().slice(0, 10);
      const field = generateField(day);
      for (let k = 0; k < 10; k++) {
        const first = simulate({ day, flier: fliers[k % 3]!, power: 900 + 10 * k, angle: 300 + 40 * k, inputs: [] }, field);
        for (const power of [40, 140, 400]) {
          const rec: ThrowRecord = { day, flier: fliers[(k + 1) % 3]!, power, angle: 100 + 85 * k, inputs: [] };
          const s = createState(rec, field, first.craters);
          // The last tick at which he got half a metre further: a knight rocking in place makes no progress.
          let mark = s.x;
          let progressAt = 0;
          while (!s.atRest) {
            step(s, { input: null });
            if (s.x > mark + 0.5) {
              mark = s.x;
              progressAt = s.tick;
            }
          }
          expect(s.tick, `${day} ${JSON.stringify(rec)}`).toBeLessThan(MAX_TICKS);
          // Without progress he is at rest within the creep limit plus the slow-down before it.
          expect(s.tick - progressAt, `${day} ${JSON.stringify(rec)}`).toBeLessThan(GROUND.creepTicks + 2 * TICKS_PER_SECOND);
        }
      }
    }
  }, 30_000);
});

describe('fliers', () => {
  it('reach the same maximum distance within 3% on an empty field (the first three knights)', () => {
    const field = emptyField();
    const best = LEGACY_FLIERS.map((flier) => {
      let max = 0;
      for (let angle = 0; angle <= 1000; angle += 5) {
        max = Math.max(
          max,
          simulate(record({ flier, power: 1000, angle }), field).distance
        );
      }
      return max;
    });
    expect(Math.max(...best) / Math.min(...best)).toBeLessThan(1.03);
  });

  it('flies further with a tailwind than with a headwind', () => {
    const rec = record();
    expect(simulate(rec, emptyField([], 3)).distance).toBeGreaterThan(
      simulate(rec, emptyField([], -3)).distance
    );
  });

  it("blows Tail Wind Day's added wind only up in the air, never on a low hop (REVIEW-13 #1)", () => {
    // A theme day (on or after THEME_ANCHOR): the day's wind 10 m/s, all of it Tail Wind's.
    const at = (tail: boolean, h: number): number => {
      const f: Field = { ...emptyField([], tail ? 10 : 0), day: '2026-12-04' };
      const s = createState(record({ day: '2026-12-04' }), tail ? { ...f, twist: 'tailwind' } : f);
      Object.assign(s, { x: 100, y: h, vx: 4, vy: 0, grounded: false, landed: true });
      step(s, { input: null });
      return s.vx;
    };
    expect(at(true, 2)).toBeCloseTo(at(false, 2), 9);
    expect(at(true, 30)).toBeGreaterThan(at(false, 30) + 1e-3);
  });
});

describe('slide', () => {
  it('glides from 15 m/s for about 5 s and 40 m (the long soft glide, 2026-11-19)', () => {
    const state = createState(record(), emptyField(overhead()));
    state.x = 30;
    state.y = FLIER_RADIUS;
    state.vx = 14.99;
    state.vy = 0;
    state.grounded = true;
    const startTick = state.tick;
    while (!state.atRest) step(state, { input: null });
    const seconds = (state.tick - startTick) / 120;
    expect(state.x - 30).toBeGreaterThan(30);
    expect(state.x - 30).toBeLessThan(55);
    expect(seconds).toBeGreaterThan(4.5);
    expect(seconds).toBeLessThan(6.5);
  });

  it('blasts a bomb from a near stop, hard', () => {
    // Rolling at 2 m/s, the knight just reaches the bomb's trigger and is thrown far.
    const { events, distance } = rollInto([ground('pot', 34)], 31.85, 2);
    expect(events.some((e) => e.type === 'blast')).toBe(true);
    expect(distance).toBeGreaterThan(80);
  });
});

describe('field objects', () => {
  it('never ignites a neighbour pot', () => {
    // The flier rolls into the pot at 49 from just past the pot at 46; the blast throws him forward, away from it.
    const r = rollInto([ground('pot', 46), ground('pot', 49)], 46 + OBJECTS.pot.r + TRIGGER_PAD + FLIER_RADIUS + 0.12, 40);
    expect(r.events.filter((e) => e.type === 'blast')).toHaveLength(1);
  });

  it('throws a steep dive up steeply and a shallow skim long and flat', () => {
    const after = (vx: number, vy: number): number => {
      const state = createState(record(), emptyField([ground('pot', 30)]));
      state.x = 30 - 1.2;
      state.y = OBJECTS.pot.r + 0.3;
      state.vx = vx;
      state.vy = vy;
      while (!state.events.some((e) => e.type === 'blast')) step(state, { input: null });
      return state.vy / state.vx;
    };
    // Fast arrivals (POT.slowFrom and up): a slow one relaunches like an early blast instead (tested below).
    const dive = after(30, -60);
    const skim = after(70, -4);
    // The zone's forward-speed floor flattens both a little; the dive must still leave clearly steeper.
    expect(dive).toBeGreaterThan(1.3 * skim);
    expect(dive).toBeLessThanOrEqual(POT.maxPushTan + 1e-9);
    // A shallow skim snaps up to the low-entry angle, never steeper.
    expect(skim).toBeLessThanOrEqual(POT.lowLiftTan + 1e-9);
  });

  it('gives the same blast the same arc, push and bounce at 2 s and at 25 s (user, 2026-11-18)', () => {
    const arc = (seconds: number): { apex: number; air: number; land: number; hop: number } => {
      const state = createState(record(), emptyField([ground('pot', 30)]));
      state.tick = seconds * 120;
      state.lateClock = seconds * 120;
      state.x = 30 - 1.2;
      state.y = OBJECTS.pot.r + 0.3;
      state.vx = 30;
      state.vy = -8;
      state.charges = 1;
      while (!state.events.some((e) => e.type === 'blast')) step(state, { input: null });
      const t0 = state.tick;
      const y0 = state.y;
      let apex = 0;
      let air = 0;
      let land = 0;
      let hop = 0;
      // A push 0.3 s after the blast, then the first landing and the bounce's upward speed (its height).
      const hits = (): number => state.events.filter((e) => e.type === 'groundHit' && e.tick > t0).length;
      while (!state.atRest && state.tick < t0 + 120 * 8 && air === 0) {
        step(state, { input: state.tick === t0 + 36 ? 'flap' : null });
        apex = Math.max(apex, state.y - y0);
        if (hits() > 0) {
          air = state.tick - t0;
          land = state.x;
          hop = state.vy;
        }
      }
      return { apex, air, land, hop };
    };
    const early = arc(2);
    const late = arc(25);
    expect(early.air).toBeGreaterThan(0);
    for (const k of ['apex', 'air', 'land', 'hop'] as const) expect(Math.abs(late[k] - early[k])).toBeLessThanOrEqual(Math.abs(early[k]) * 0.01);
  });

  it('relaunches a slow arrival as fast and as steep as an early blast', () => {
    const state = createState(record(), emptyField([ground('pot', 30)]));
    state.x = 30 - 1.2;
    state.y = OBJECTS.pot.r + 0.3;
    state.vx = 12;
    state.vy = -1;
    while (!state.events.some((e) => e.type === 'blast')) step(state, { input: null });
    expect(Math.hypot(state.vx, state.vy)).toBeGreaterThanOrEqual((POT.slowBase + POT.slowCarry * 12) * 0.99);
    expect(state.vy / state.vx).toBeGreaterThanOrEqual(POT.slowLiftTan - 1e-9);
  });

  it('aims a slow relaunch at the next bomb in reach, armed or not; only an armed one is marked aimed (ARMED)', () => {
    const run = (armed: boolean): { blasts: number; aimed: boolean } => {
      const state = createState(record(), emptyField([ground('pot', 30), ground('pot', 90)]));
      state.x = 30 - 1.2;
      state.y = OBJECTS.pot.r + 0.3;
      state.vx = 12;
      state.vy = -1;
      state.armed = armed;
      let blasts = 0;
      while (!state.atRest && state.tick < 120 * 20 && blasts < 2) {
        step(state, { input: null });
        blasts = state.events.filter((e) => e.type === 'blast').length;
      }
      const first = state.events.find((e) => e.type === 'blast');
      return { blasts, aimed: first !== undefined && first.type === 'blast' && first.aimed === true };
    };
    expect(run(true)).toEqual({ blasts: 2, aimed: true });
    expect(run(false)).toEqual({ blasts: 2, aimed: false });
  });

  it('arms on a BOOST and spends the arm on the next blast', () => {
    const state = createState(record(), emptyField([ground('pot', 30)]));
    state.x = 30 - 4;
    state.y = OBJECTS.pot.r + 3;
    state.vx = 12;
    state.vy = -1;
    expect(state.armed).toBe(false);
    step(state, { input: 'flap' });
    expect(state.armed).toBe(true);
    state.vy = -8;
    while (!state.atRest && !state.events.some((e) => e.type === 'blast')) step(state, { input: null });
    expect(state.events.some((e) => e.type === 'blast')).toBe(true);
    expect(state.armed).toBe(false);
  });

  it('counts boosts in a combo and ends it on the ground', () => {
    const r = rollInto([ground('pot', 40)]);
    const blast = r.events.find((e) => e.type === 'blast');
    expect(blast?.type === 'blast' ? blast.combo : -1).toBe(1);
  });

  it('hits a small object at a speed that crosses it in less than one tick', () => {
    const field = emptyField([ground('pot', 30)]);
    const state = createState(record(), field);
    // About 18 m per tick after drag: the end position is 8 m past the pot, so only a swept test sees the hit.
    state.x = 20;
    state.y = OBJECTS.pot.r;
    state.vx = 2400;
    state.vy = 0;
    step(state, { input: null });
    expect(state.events.some((e) => e.type === 'blast')).toBe(true);
    expect(state.x).toBeLessThan(30);
  });

  it('stops the flier at a snail', () => {
    // Rolling into it, independent of where the launch puts the flier.
    const r = rollInto([ground('snail', 45)], 30, 20);
    expect(r.events.some((e) => e.type === 'stop')).toBe(true);
    expect(r.distance).toBeLessThan(46);
  });

  it('throws the flier up from a drum', () => {
    // Rolling into it, independent of where the launch puts the flier.
    const r = rollInto([ground('drum', 45)], 30, 20);
    expect(r.events.some((e) => e.type === 'bounce')).toBe(true);
  });
});

describe('terrain', () => {
  it('replays a day: craters from earlier throws shape later ones', () => {
    const field = generateField(DAY);
    // The first throw of the day that digs a crater.
    const r1 = [600, 700, 800, 900, 1000]
      .flatMap((power) => [200, 300, 420, 500, 600, 700].map((angle) => record({ power, angle })))
      .find((r) => simulate(r, field).craters.length > 0);
    if (r1 === undefined) throw new Error('no test throw digs a crater');
    const r2 = record({ power: 900, angle: 380 });
    const first = simulate(r1, field);
    expect(first.craters.length).toBeGreaterThan(0);
    const direct = simulate(r2, throwField(field, 1), first.craters);
    const v = verifyThrow([r1, r2], field);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.result).toEqual(direct);
  });

  it('digs one crater per spot: a bomb blasted again on a later throw leaves its hole as it was', () => {
    const field = generateField(DAY);
    const r1 = [600, 700, 800, 900, 1000]
      .flatMap((power) => [200, 300, 420, 500, 600, 700].map((angle) => record({ power, angle })))
      .find((r) => simulate(r, field).craters.length > 0);
    if (r1 === undefined) throw new Error('no test throw digs a crater');
    const first = simulate(r1, field);
    // The same throw again over its own craters: no spot holds two.
    const again = simulate(r1, field, first.craters);
    for (const c of again.craters) expect(again.craters.filter((d) => Math.abs(d.x - c.x) < Math.max(c.half, d.half)).length).toBe(1);
  });

  it('never leaves the flier inside the ground, even fast on steep slopes', () => {
    const field = generateField(DAY);
    for (const flier of FLIER_IDS)
      for (const angle of [100, 300, 500, 800]) {
        const s = createState(record({ flier, power: 1000, angle }), field);
        while (!s.atRest) {
          step(s, { input: null });
          expect(s.y - FLIER_RADIUS).toBeGreaterThanOrEqual(heightAt(field.terrain, s.craters, s.x) - 1e-9);
        }
      }
  });

  it('slides further down a slope than on the flat', () => {
    const run = (terrain: Field['terrain']): number => {
      const state = createState(record(), { ...emptyField(overhead(terrain)), terrain });
      state.x = 10;
      state.y = heightAt(terrain, [], 10) + FLIER_RADIUS;
      state.vx = 8;
      state.vy = 0;
      state.grounded = true;
      while (!state.atRest) step(state, { input: null });
      return state.x;
    };
    expect(run({ xs: [0, 200], hs: [30, 0] })).toBeGreaterThan(run({ xs: [0], hs: [0] }) + 5);
  });
});

describe('records', () => {
  it('rejects bad input lists', () => {
    const field = generateField(DAY);
    const bad: ThrowRecord['inputs'][] = [
      [{ tick: 0, kind: 'flap' }],
      [{ tick: MAX_TICKS, kind: 'flap' }],
      [{ tick: 1.5, kind: 'flap' }],
      [{ tick: 20, kind: 'flap' }, { tick: 20, kind: 'flap' }],
      Array.from({ length: MAX_INPUTS + 1 }, (_, i) => ({ tick: 10 + i, kind: 'flap' as const })),
    ];
    for (const inputs of bad) {
      expect(() => simulate(record({ inputs }), field)).toThrow();
      expect(verifyThrow([record({ inputs })], field).ok).toBe(false);
    }
  });

  it('rejects power and angle outside 0 to 1000 or not integers', () => {
    const field = generateField(DAY);
    for (const bad of [{ power: -1 }, { power: 1001 }, { angle: 2.5 }]) {
      expect(verifyThrow([record(bad)], field).ok).toBe(false);
    }
  });

  it('rejects a record for another day', () => {
    expect(
      verifyThrow([record({ day: '2026-11-13' })], generateField(DAY)).ok
    ).toBe(false);
  });
});

describe('verifyThrow', () => {
  it('returns the replayed distance', () => {
    const field = generateField(DAY);
    const rec = record({ inputs: [{ tick: 300, kind: 'flap' }] });
    const v = verifyThrow([rec], field);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.result).toEqual(simulate(rec, field));
  });

  it('rejects an input that did not act (a flap with no charge left)', () => {
    const field = emptyField();
    const flaps = Array.from({ length: TAP.startCharges + 1 }, (_, i) => ({ tick: 10 + i * 10, kind: 'flap' as const }));
    expect(verifyThrow([record({ inputs: flaps })], field).ok).toBe(false);
  });

  it('hops on a push on the ground, for a charge', () => {
    const state = createState(record(), emptyField());
    state.x = 60;
    state.y = FLIER_RADIUS;
    state.vx = 10;
    state.vy = 0;
    state.grounded = true;
    state.charges = 1;
    step(state, { input: 'flap' });
    expect(state.grounded).toBe(false);
    expect(state.vy).toBeGreaterThan(10);
    expect(state.charges).toBe(0);
  });

  it('spends charges on flaps and stops when none are left', () => {
    const field = emptyField();
    const r = simulate(record({ inputs: [10, 20, 30].map((tick) => ({ tick, kind: 'flap' as const })) }), field);
    expect(r.events.filter((e) => e.type === 'tap').length).toBe(TAP.startCharges);
  });

  it('starts fever at a combo of five and forgives one ground contact', () => {
    const state = createState(record(), emptyField());
    state.combo = FEVER.fromCombo - 1;
    state.chainInput = true;
    state.x = 50;
    state.y = 20;
    state.vx = 30;
    state.vy = 0;
    // A bomb right ahead in the air: the fifth blast of the combo.
    state.field = emptyField([{ kind: 'pot', x: 52, y: 20, owner: null }]);
    state.consumed = [false];
    while (!state.events.some((e) => e.type === 'blast')) step(state, { input: null });
    expect(state.fever).toBe(true);
    expect(state.events.some((e) => e.type === 'feverStart')).toBe(true);
    while (!state.events.some((e) => e.type === 'feverEnd') && !state.atRest) step(state, { input: null });
    // The first ground contact was forgiven, so fever ends on a later one (or never, if he stuck at the first).
    const contacts = state.events.filter((e) => e.type === 'groundHit').length;
    if (state.events.some((e) => e.type === 'feverEnd')) expect(contacts).toBeGreaterThanOrEqual(1);
  });

  it('collects stars along the path, and a full line gives a charge', () => {
    // Stars along the flier's own falling path, so the test does not depend on gravity tuning.
    const probe = createState(record(), emptyField());
    probe.x = 35;
    probe.y = 10;
    probe.vx = 80;
    probe.vy = 0;
    const path: { x: number; y: number }[] = [];
    while (probe.x < 55) {
      step(probe, { input: null });
      path.push({ x: probe.x, y: probe.y });
    }
    const line = [0, 1, 2, 3, 4].map((k) => {
      const p = path[Math.floor(((k + 1) * path.length) / 6)] ?? { x: 40, y: 10 };
      return { x: p.x, y: p.y, line: 0, index: k, lineSize: 5 };
    });
    const state = createState(record(), { ...emptyField(), stars: line });
    state.x = 35;
    state.y = 10;
    state.vx = 80;
    state.vy = 0;
    state.charges = 0;
    while (state.x < 55) step(state, { input: null });
    expect(state.events.filter((e) => e.type === 'star').length).toBe(5);
    expect(state.events.some((e) => e.type === 'starLine')).toBe(true);
    expect(state.charges).toBe(STARS.lineCharges);
  });

  it('seeds star lines with the field, the same for everyone', () => {
    const a = generateField(DAY).stars;
    expect(a.length).toBeGreaterThan(20);
    expect(generateField(DAY).stars).toEqual(a);
  });

  it('slams a bomb from a dive harder than a plain hit', () => {
    const speedAfter = (dive: boolean): number => {
      const state = createState(record(), emptyField([ground('pot', 30)]));
      state.x = 28;
      state.y = OBJECTS.pot.r + 1.5;
      // A fast arrival: a slow one relaunches at POT.slowBase (plus its carry) either way.
      state.vx = 55;
      state.vy = -25;
      if (dive) step(state, { input: 'diveStart' });
      while (!state.events.some((e) => e.type === 'blast')) step(state, { input: null });
      const blast = state.events.find((e) => e.type === 'blast');
      expect(blast?.type === 'blast' ? blast.slam : null).toBe(dive);
      return Math.hypot(state.vx, state.vy);
    };
    expect(speedAfter(true)).toBeGreaterThan(speedAfter(false) * 1.15);
  });
});

describe('special bombs', () => {
  function rollState(objects: FieldObject[]) {
    const state = createState(record(), emptyField(objects));
    state.x = 30;
    state.y = FLIER_RADIUS;
    state.vx = 40;
    state.vy = 0;
    state.grounded = true;
    return state;
  }

  it('throws the knight almost straight up from a blue spring', () => {
    const state = rollState([ground('spring', 40)]);
    let top = 0;
    let xAtSpring = 0;
    while (!state.atRest) {
      step(state, { input: null });
      if (xAtSpring === 0 && state.events.some((e) => e.type === 'spring')) xAtSpring = state.x;
      top = Math.max(top, state.y);
    }
    expect(xAtSpring).toBeGreaterThan(0);
    expect(top).toBeGreaterThan(40);
  });

  it('rides a red rocket flat and fast, then bursts forward', () => {
    const state = rollState([ground('rocket', 40)]);
    let rideTicks = 0;
    while (!state.atRest) {
      step(state, { input: null });
      if (state.ride > 0) {
        rideTicks++;
        expect(state.vx).toBe(SPECIAL.rocketSpeed);
      }
    }
    const types = state.events.map((e) => e.type);
    expect(types).toContain('rocketStart');
    const end = state.events.find((e) => e.type === 'rocketEnd');
    expect(end?.type === 'rocketEnd' && end.burst).toBe(true);
    expect(rideTicks).toBeGreaterThanOrEqual(SPECIAL.rocketTicks - 1);
    expect(distanceOf(state)).toBeGreaterThan(40 + (SPECIAL.rocketSpeed * SPECIAL.rocketTicks) / 120);
  });

  it('jumps off the rocket early on a flap', () => {
    const state = rollState([ground('rocket', 40)]);
    while (state.ride === 0) step(state, { input: null });
    for (let i = 0; i < 30; i++) step(state, { input: null });
    step(state, { input: 'flap' });
    expect(state.ride).toBe(0);
    const end = state.events.find((e) => e.type === 'rocketEnd');
    expect(end?.type === 'rocketEnd' && !end.burst).toBe(true);
    expect(state.vy).toBeGreaterThan(0);
  });
});

describe('push gems and height', () => {
  it('gives a push charge for a gem on the path, up to the maximum', () => {
    const field = { ...emptyField(), gems: [{ x: 40, y: 10 }] };
    const state = createState(record(), field);
    state.x = 30;
    state.y = 10;
    state.vx = 40;
    state.vy = 0;
    state.grounded = false;
    state.charges = 1;
    for (let i = 0; i < 60; i++) step(state, { input: null });
    expect(state.events.some((e) => e.type === 'gem')).toBe(true);
    expect(state.gemsTaken[0]).toBe(true);
    expect(state.charges).toBe(2);
  });

  it('reports the highest point of a throw', () => {
    const r = simulate(record(), generateField(DAY));
    expect(r.maxHeight).toBeGreaterThan(5);
    const again = simulate(record(), generateField(DAY));
    expect(again.maxHeight).toBe(r.maxHeight);
  });

  it('places gems sorted by x and spread out', () => {
    const f = generateField(DAY);
    expect(f.gems.length).toBeGreaterThan(5);
    for (let i = 1; i < f.gems.length; i++) expect(f.gems[i]!.x).toBeGreaterThanOrEqual(f.gems[i - 1]!.x);
  });
});

describe('slick patches', () => {
  it('carries a sliding knight much further over a slick patch', () => {
    const slide = (slicks: { x0: number; x1: number }[]): number => {
      const state = createState(record(), { ...emptyField(), slicks });
      state.x = 30;
      state.y = FLIER_RADIUS;
      state.vx = 12;
      state.vy = 0;
      state.grounded = true;
      while (!state.atRest) step(state, { input: null });
      return state.x - 30;
    };
    const plain = slide([]);
    const slick = slide([{ x0: 30, x1: 60 }]);
    // The plain ground already glides far (GROUND.slideDecel), so a 30 m patch adds about half again.
    expect(slick).toBeGreaterThan(plain * 1.4);
  });

  it('places patches sorted and apart from the start', () => {
    const f = generateField(DAY);
    expect(f.slicks.length).toBeGreaterThan(3);
    for (const p of f.slicks) expect(p.x0).toBeGreaterThanOrEqual(70);
    for (let i = 1; i < f.slicks.length; i++) expect(f.slicks[i]!.x0).toBeGreaterThan(f.slicks[i - 1]!.x1);
  });
});

describe('review 4: the end of a throw and the drive', () => {
  /** A knight sliding on flat ground from x = 100 at speed vx; returns the ticks to rest and where he stopped. */
  const slide = (vx: number, objects: FieldObject[] = []) => {
    const s = createState(record(), emptyField(objects));
    s.x = 100;
    s.y = FLIER_RADIUS;
    s.vx = vx;
    s.vy = 0;
    s.grounded = true;
    const t0 = s.tick;
    while (!s.atRest && s.tick < 20 * TICKS_PER_SECOND) step(s, { input: null });
    return { ticks: s.tick - t0, x: s.x, s };
  };

  it('stops a slow knight within about a second when no bomb is within reach ahead (defect 7)', () => {
    const r = slide(GROUND.lonelySpeed - 0.1);
    expect(r.s.atRest).toBe(true);
    expect(r.ticks).toBeLessThanOrEqual(GROUND.lonelyTicks + 1);
  });


  it('brakes a slide at 25 s like a slide at 3 s: no late ground grip (user, 2026-11-19)', () => {
    const run = (seconds: number): { x: number; ticks: number } => {
      const s = createState(record(), emptyField());
      s.tick = s.lateClock = seconds * TICKS_PER_SECOND;
      Object.assign(s, { x: 100, y: FLIER_RADIUS, vx: 20, vy: 0, grounded: true });
      const t0 = s.tick;
      while (!s.atRest) step(s, { input: null });
      return { x: s.x, ticks: s.tick - t0 };
    };
    const early = run(3);
    const late = run(25);
    expect(late.x).toBeCloseTo(early.x, 6);
    expect(late.ticks).toBe(early.ticks);
    expect(lateShare(LATE.from + 5 * LATE.span)).toBe(1);
  });

  it('ends a 12 m/s glide in 4 to 5.5 s and 25 to 35 m on flat ground, and a 6 m/s one in at least 2.5 s (user, 2026-11-19)', () => {
    const twelve = slide(12);
    expect(twelve.ticks / TICKS_PER_SECOND).toBeGreaterThan(4);
    expect(twelve.ticks / TICKS_PER_SECOND).toBeLessThan(5.5);
    expect(twelve.x - 100).toBeGreaterThan(25);
    expect(twelve.x - 100).toBeLessThan(35);
    expect(slide(6).ticks / TICKS_PER_SECOND).toBeGreaterThanOrEqual(2.5);
  });

  it('ends a Slippery day\'s slide from 12 m/s like the normal glide, but slides faster above it (pace dump, 2026-11-20)', () => {
    const icy = (vx: number): { ticks: number; x: number } => {
      const s = createState(record(), { ...emptyField(), twist: 'slippery', slicks: [{ x0: 0, x1: 3000 }] });
      Object.assign(s, { x: 100, y: FLIER_RADIUS, vx, vy: 0, grounded: true });
      const t0 = s.tick;
      while (!s.atRest && s.tick < 120 * TICKS_PER_SECOND) step(s, { input: null });
      return { ticks: s.tick - t0, x: s.x };
    };
    // Below glideTop: the normal glide's end (4 to 5.5 s from 12 m/s), not the old 20-48 s crawl on ice.
    const twelve = icy(12);
    expect(twelve.ticks / TICKS_PER_SECOND).toBeGreaterThan(4);
    expect(twelve.ticks / TICKS_PER_SECOND).toBeLessThan(6);
    // Above it the ice keeps its grip-free run: a 30 m/s slide goes further than on normal ground.
    expect(icy(30).x).toBeGreaterThan(slide(30).x);
  });

  it('glides the same whether or not something lies within reach: pace comes from the field, not the ground', () => {
    expect(slide(14, overhead()).x).toBeCloseTo(slide(14).x, 1);
  });

  it('never grabs: the braking changes smoothly with speed, with no step at any speed', () => {
    const s = createState(record(), emptyField());
    Object.assign(s, { x: 100, y: FLIER_RADIUS, vx: 40, vy: 0, grounded: true });
    let last = s.vx;
    let lastDrop = -1;
    while (!s.atRest) {
      step(s, { input: null });
      const drop = last - s.vx;
      // Each tick's speed loss stays close to the one before it (no sudden grab), until the rest.
      if (lastDrop >= 0 && !s.atRest) expect(Math.abs(drop - lastDrop)).toBeLessThan(0.02);
      lastDrop = drop;
      last = s.vx;
    }
  });

  it('ignores a bomb hanging out of reach and a sky bomb when it decides he is alone', () => {
    const high: FieldObject = { kind: 'pot', x: 115, y: OBJECTS.pot.r + GROUND.lonelyClear + 3, owner: null };
    const gull: FieldObject = { kind: 'gull', x: 112, y: 30, owner: null };
    expect(slide(GROUND.lonelySpeed - 0.1, [gull, high]).ticks).toBeLessThanOrEqual(GROUND.lonelyTicks + 1);
  });




  it('climbs past COMBO.passiveCap only with a player input in the chain, and catches fire only with one (review 6, defect 2)', () => {
    const blastCombo = (input: boolean): { combo: number; fever: boolean } => {
      const s = createState(record(), emptyField([{ kind: 'pot', x: 104, y: 20, owner: null }]));
      Object.assign(s, { x: 100, y: 20, vx: 30, vy: 0, combo: COMBO.passiveCap, chainInput: input });
      while (!s.events.some((e) => e.type === 'blast')) step(s, { input: null });
      return { combo: s.combo, fever: s.fever };
    };
    expect(blastCombo(false)).toEqual({ combo: COMBO.passiveCap, fever: false });
    expect(blastCombo(true)).toEqual({ combo: COMBO.passiveCap + 1, fever: true });
  });

  it('marks the chain as played on a push', () => {
    const s = createState(record(), emptyField());
    step(s, { input: 'flap' });
    expect(s.chainInput).toBe(true);
  });

  it('kicks as hard from a bomb reached slowly at 30 s as at 5 s, and at least POT.minKick (user, 2026-11-17)', () => {
    const out = (seconds: number): number => {
      const s = createState(record(), emptyField([ground('pot', 103)]));
      s.tick = seconds * TICKS_PER_SECOND;
      Object.assign(s, { x: 100, y: FLIER_RADIUS, vx: 3, vy: 0, grounded: true });
      while (!s.events.some((e) => e.type === 'blast')) step(s, { input: null });
      return Math.sqrt(s.vx * s.vx + s.vy * s.vy);
    };
    const early = out(5);
    expect(out(30)).toBeCloseTo(early, 6);
    // record() is the balanced knight: the floor is POT.minKick in tier 0 at drive 1 or more.
    expect(early).toBeGreaterThanOrEqual(POT.minKick - 1e-9);
  });


  it('gives drive 1 to a gold launch at a good angle, less to a weak or a steep one', () => {
    expect(launchDrive(LAUNCH.goldPowerFrom, 400)).toBe(1);
    expect(launchDrive(1000, DRIVE.goodAngle[0])).toBe(1);
    expect(launchDrive(500, 400)).toBeCloseTo(1 - DRIVE.span * 0.5);
    expect(launchDrive(1000, 1000)).toBeCloseTo(1 - DRIVE.angleSpan);
    expect(launchDrive(0, 0)).toBeCloseTo(1 - DRIVE.span - DRIVE.angleSpan);
  });

  it('kicks a weak launch less at the same bomb, and a bullseye on the aim bomb more', () => {
    const kick = (power: number, aim?: number) => {
      const pot = ground('pot', 60);
      const field = { ...emptyField([pot]), ...(aim === undefined ? {} : { aim }) };
      const s = createState(record({ power, angle: 400 }), field);
      // Slow enough that the blast's own push, not 1.5 times his speed, sets the kick.
      s.x = 58;
      s.y = 2;
      s.vx = 8;
      s.vy = -2;
      while (!s.events.some((e) => e.type === 'blast')) step(s, { input: null });
      return Math.sqrt(s.vx * s.vx + s.vy * s.vy);
    };
    expect(kick(300)).toBeLessThan(kick(1000));
    expect(kick(1000, 60)).toBeGreaterThan(kick(1000));
  });

  // Bounce heights never fade (user, 2026-11-18) and early boosts have targets (R8-2): a full PERFECT chain may run
  // about 45 s, a creature ride adds about 2.5 s; the field thins (THIN) to end it.
  it('ends skilled throws in good time on many days', () => {
    for (let d = 0; d < 6; d++) {
      const day = new Date(Date.UTC(2026, 10, 1) + d * 3 * 86_400_000).toISOString().slice(0, 10);
      const field = generateField(day);
      // A passive PERFECT-power throw ends within 55 s (the advisor's pace limit with the long glide, 2026-11-19).
      for (const angle of [300, 400, 500]) expect(simulate({ day, flier: 'knight', power: 1000, angle, inputs: [] }, field).ticks).toBeLessThan(55 * TICKS_PER_SECOND);
    }
  }, 30_000);
});

describe('every landing slides (user, 2026-11-16)', () => {
  /** Steps a throw to rest; the slide is from where he last stuck to the ground to where he stopped. */
  const finalSlide = (rec: ThrowRecord, field: Field): number => {
    const s = createState(rec, field);
    let landX = s.x;
    let cursor = 0;
    let was = false;
    while (!s.atRest) {
      const next = rec.inputs[cursor];
      const input = next !== undefined && next.tick === s.tick + 1 ? next.kind : null;
      if (input !== null) cursor++;
      step(s, { input });
      if (s.grounded && !was) landX = s.x;
      was = s.grounded;
    }
    return s.x - landX;
  };

  it('ends no sampled throw with a final slide under 1.5 m, over a range of days, launches, and dives', () => {
    for (let d = 0; d < 10; d++) {
      const day = new Date(Date.UTC(2026, 10, 1) + d * 5 * 86_400_000).toISOString().slice(0, 10);
      const field = generateField(day);
      for (let k = 0; k < 30; k++) {
        const power = (k * 337 + d * 101) % 1001;
        const angle = (k * 211 + d * 53) % 1001;
        const flier = FLIER_IDS[(k + d) % FLIER_IDS.length]!;
        const plain: ThrowRecord = { day, flier, power, angle, inputs: [] };
        expect(finalSlide(plain, field), JSON.stringify(plain)).toBeGreaterThanOrEqual(1.5);
        // A dive held into the ground: the thud still slides on.
        const dive: ThrowRecord = { ...plain, inputs: [{ tick: 60 + k, kind: 'diveStart' }] };
        if (verifyThrow([dive], field).ok) expect(finalSlide(dive, field), JSON.stringify(dive)).toBeGreaterThanOrEqual(1.5);
      }
    }
  }, 60_000);

  it('slides forward from a straight drop onto flat ground, easing out', () => {
    const s = createState(record(), emptyField());
    // A drop that sticks at once: under GROUND.minBounceSpeed, no bounce.
    s.x = 100;
    s.y = FLIER_RADIUS + 2;
    s.vx = 0;
    s.vy = -14;
    const xs: number[] = [];
    while (!s.atRest) {
      step(s, { input: null });
      if (s.grounded) xs.push(s.x);
    }
    expect(s.x - 100).toBeGreaterThanOrEqual(1.5);
    expect(s.x - 100).toBeLessThan(7);
    // Eases out: each step on the ground moves no further than the one before.
    for (let i = 2; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeLessThanOrEqual(xs[i - 1]! - xs[i - 2]! + 1e-9);
  });
});

describe('the glide\'s goal (POST_GOAL, 2026-11-19)', () => {
  it('pays stars for sliding slowly past a distance post, more on a 100 m flag, never for a fast pass', () => {
    const pass = (x: number, vx: number): { post: number; stars: number }[] => {
      const s = createState(record(), emptyField());
      Object.assign(s, { x, y: FLIER_RADIUS, vx, vy: 0, grounded: true });
      while (!s.atRest) step(s, { input: null });
      return s.events.filter((e) => e.type === 'postPass').map((e) => (e.type === 'postPass' ? { post: e.post, stars: e.stars } : { post: 0, stars: 0 }));
    };
    const slow = pass(LAUNCH.x + 145, 8);
    expect(slow.map((p) => p.post)).toEqual([150]);
    expect(slow[0]!.stars).toBe(POST_GOAL.starsPost);
    expect(pass(LAUNCH.x + 196, 6)[0]).toEqual({ post: 200, stars: POST_GOAL.starsFlag });
    expect(pass(LAUNCH.x + 496, 6)[0]).toEqual({ post: 500, stars: POST_GOAL.starsMark });
    // Faster than POST_GOAL.speed at the post: no pass is paid (the glide's end, not a fast run).
    const fast = pass(LAUNCH.x + 99, POST_GOAL.speed + 10);
    expect(fast.some((p) => p.post === 100)).toBe(false);
  });
});
