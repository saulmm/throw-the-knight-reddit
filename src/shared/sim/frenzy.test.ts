import { describe, expect, it } from 'vitest';
import { generateField } from './field';
import { canPush, createState, simulate, step, type SimState } from './sim';
import { FRENZY, MAX_INPUTS, MAX_TICKS } from './tuning';
import type { Field, FieldObject, InputKind, SimEvent, ThrowRecord } from './types';
import { verifyThrow } from './verify';

const DAY = '2026-11-12';

function record(over: Partial<ThrowRecord> = {}): ThrowRecord {
  return { day: DAY, flier: 'balanced', power: 900, angle: 400, inputs: [], ...over };
}

function emptyField(objects: FieldObject[] = []): Field {
  return { day: DAY, wind: 0, length: 3000, objects, terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [] };
}

/** A knight in the air at (x, y), flying forward, with `combo` boosts since his last ground contact. */
function flying(combo: number, objects: FieldObject[] = [], y = 40): SimState {
  const s = createState(record(), emptyField(objects));
  s.x = 100;
  s.y = y;
  s.vx = 30;
  s.vy = 0;
  s.combo = combo;
  s.frenzyCombo = combo;
  // A played chain: past COMBO.passiveCap the combo climbs only with an input.
  s.chainInput = true;
  return s;
}

/** A knight that has just entered FRENZY high in the air (a combo of fromCombo set by hand). */
function inFrenzy(y = 400): SimState {
  const s = flying(FRENZY.fromCombo - 1, [], y);
  s.combo = FRENZY.fromCombo;
  step(s, { input: null });
  return s;
}

const hanging = (x: number, y: number): FieldObject => ({ kind: 'pot', x, y, owner: null });
const of = (s: SimState, type: SimEvent['type']): SimEvent[] => s.events.filter((e) => e.type === type);

describe('FRENZY', () => {
  it('starts when a blast takes the combo to x10, and not at x9', () => {
    for (const combo of [FRENZY.fromCombo - 1, FRENZY.fromCombo - 2]) {
      const s = flying(combo, [hanging(104, 40)]);
      while (of(s, 'blast').length === 0) step(s, { input: null });
      const blast = of(s, 'blast')[0];
      const start = of(s, 'frenzyStart');
      if (combo + 1 >= FRENZY.fromCombo) {
        expect(start).toHaveLength(1);
        expect(start[0]?.tick).toBe(blast?.tick);
        expect(s.frenzyLeft).toBe(FRENZY.ticks);
      } else {
        expect(start).toHaveLength(0);
        expect(s.frenzyLeft).toBe(0);
      }
    }
  });

  it('starts once per combo: a combo that runs past x10 after FRENZY ran out does not start it again', () => {
    const s = inFrenzy(2000);
    while (s.frenzyLeft > 0) step(s, { input: null });
    s.combo = FRENZY.fromCombo + 2;
    step(s, { input: null });
    expect(of(s, 'frenzyStart')).toHaveLength(1);
    expect(s.frenzyLeft).toBe(0);
  });

  it('makes pushes free and marks them; a free push surges forward, not up', () => {
    // Low over the ground, flying level: the push turns him FRENZY.turnDeg up, with more forward speed.
    const s = inFrenzy(20);
    s.charges = 0;
    const vx0 = s.vx;
    step(s, { input: 'flap' });
    const tap = of(s, 'tap');
    expect(tap).toHaveLength(1);
    expect(tap[0]).toMatchObject({ frenzy: true });
    expect(s.charges).toBe(0);
    expect(s.vx).toBeGreaterThan(vx0);
    expect(s.vy).toBeGreaterThan(5);
    expect(s.vy / s.vx).toBeLessThan(0.6);
  });

  it('points a free push a little down when he is high, back toward the bombs', () => {
    const s = inFrenzy(FRENZY.highY + 200);
    s.vy = 20;
    step(s, { input: 'flap' });
    expect(of(s, 'tap')[0]).toMatchObject({ frenzy: true });
    expect(s.vy).toBeLessThan(0);
    expect(s.vx).toBeGreaterThan(30);
  });

  it('holds the cool-down between free pushes: a push in it does nothing', () => {
    const s = inFrenzy();
    s.charges = 2;
    step(s, { input: 'flap' });
    let taps = 1;
    for (let t = 1; t < FRENZY.coolTicks; t++) {
      expect(canPush(s)).toBe(false);
      step(s, { input: 'flap' });
      expect(of(s, 'tap')).toHaveLength(taps);
    }
    // No charge was spent in the cool-down either.
    expect(s.charges).toBe(2);
    expect(canPush(s)).toBe(true);
    step(s, { input: 'flap' });
    taps++;
    expect(of(s, 'tap')).toHaveLength(taps);
    const t = of(s, 'tap');
    expect((t[1]?.tick ?? 0) - (t[0]?.tick ?? 0)).toBe(FRENZY.coolTicks);
  });

  it('keeps going on a ground contact, and the ground cannot break the combo in it', () => {
    const s = inFrenzy(40);
    const combo = s.combo;
    while (!s.grounded && !s.atRest) step(s, { input: null });
    expect(s.events.some((e) => e.type === 'groundHit')).toBe(true);
    for (let i = 0; i < 200 && !s.atRest; i++) step(s, { input: null });
    expect(of(s, 'frenzyEnd')).toHaveLength(s.frenzyLeft > 0 ? 0 : 1);
    expect(s.combo).toBe(combo);
  });

  it('flies a free push at the next bomb in reach', () => {
    const s = flying(FRENZY.fromCombo - 1, [hanging(120, 16)], 20);
    s.combo = FRENZY.fromCombo;
    step(s, { input: null });
    step(s, { input: 'flap' });
    expect(of(s, 'tap')[0]).toMatchObject({ frenzy: true });
    while (of(s, 'blast').length === 0 && !s.grounded) step(s, { input: null });
    expect(of(s, 'blast')).toHaveLength(1);
  });

  it('runs out after its time, and each later combo step extends it up to the cap', () => {
    const s = inFrenzy(5000);
    // One more combo step: +extendTicks.
    s.combo++;
    step(s, { input: null });
    expect(s.frenzyLeft).toBe(FRENZY.ticks + FRENZY.extendTicks - 1);
    // Many more steps at once: held to maxTicks in all.
    s.combo += 50;
    step(s, { input: null });
    expect(s.frenzyLeft).toBe(FRENZY.maxTicks - 2);
    let n = 0;
    while (s.frenzyLeft > 0) {
      step(s, { input: null });
      n++;
    }
    expect(n).toBe(FRENZY.maxTicks - 2);
    expect(of(s, 'frenzyEnd')).toHaveLength(1);
  });

  it('keeps one FRENZY under the input limit: maxTicks / coolTicks free pushes fit twice, with room left', () => {
    const perFrenzy = Math.ceil(FRENZY.maxTicks / FRENZY.coolTicks);
    expect(2 * perFrenzy + 40).toBeLessThanOrEqual(MAX_INPUTS);
  });
});

/**
 * A player who mashes BOOST in FRENZY and otherwise pushes when falling, on
 * generated days, booking inputs the way the client does (only inputs that
 * acted are kept). Returns the first throw that reaches FRENZY.
 */
function findFrenzyThrow(): { rec: ThrowRecord; field: Field } {
  for (let d = 0; d < 40; d++) {
    const day = new Date(Date.UTC(2026, 10, 12 + d)).toISOString().slice(0, 10);
    const field = generateField(day);
    for (let angle = 250; angle <= 500; angle += 25) {
      const base: ThrowRecord = { day, flier: 'balanced', power: 1000, angle, inputs: [] };
      const s = createState(base, field);
      const inputs: { tick: number; kind: InputKind }[] = [];
      while (!s.atRest) {
        const want = !s.grounded && inputs.length < MAX_INPUTS && s.tick + 1 < MAX_TICKS && canPush(s) && (s.frenzyLeft > 0 || s.vy < -15);
        const input: InputKind | null = want ? 'flap' : null;
        const n0 = s.events.length;
        step(s, { input });
        if (input !== null && s.events.slice(n0).some((e) => e.type === 'tap')) inputs.push({ tick: s.tick, kind: input });
      }
      if (s.events.some((e) => e.type === 'frenzyStart')) return { rec: { ...base, inputs }, field };
    }
  }
  throw new Error('no throw reached FRENZY');
}

describe('FRENZY replay', () => {
  it('replays to the same distance and events, and verifyThrow accepts it', () => {
    const { rec, field } = findFrenzyThrow();
    const a = simulate(rec, field);
    expect(a.events.some((e) => e.type === 'tap' && e.frenzy === true)).toBe(true);
    const v = verifyThrow([rec], field);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.result).toEqual(a);
  });

  it('rejects a forged record with a push inside the cool-down', () => {
    const { rec, field } = findFrenzyThrow();
    const free = simulate(rec, field).events.find((e) => e.type === 'tap' && e.frenzy === true);
    expect(free).toBeDefined();
    const tick = (free?.tick ?? 0) + 1;
    if (rec.inputs.some((i) => i.tick === tick)) return;
    const forged = { ...rec, inputs: [...rec.inputs, { tick, kind: 'flap' as const }].sort((p, q) => p.tick - q.tick) };
    expect(verifyThrow([forged], field)).toMatchObject({ ok: false });
  });
});
