import { describe, expect, it } from 'vitest';
import { generateField } from './field';
import { FORM_PICKUPS, isFormPickup } from './forms';
import { createState, step } from './sim';
import { FORMS, OBJECTS } from './tuning';
import { tierAt } from './zones';
import type { Field, FieldObject, FormPickup, SimEvent } from './types';

const DAY = '2026-11-12';
const emptyField = (objects: FieldObject[]): Field => ({ day: DAY, wind: 0, length: 3000, objects, terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [] });

/** Flies through a bubble at (60, 8) from (50, 8) at 40 m/s, then `then` ticks more. */
function take(kind: FormPickup, objects: FieldObject[] = [], input?: (t: number) => 'flap' | null) {
  const bubble: FieldObject = { kind, x: 60, y: 8, owner: null };
  const s = createState({ day: DAY, flier: 'balanced', power: 0, angle: 0, inputs: [] }, emptyField([bubble, ...objects].sort((a, b) => a.x - b.x)));
  s.drive = 1;
  s.x = 50;
  s.y = 8;
  s.vx = 40;
  s.vy = 0;
  s.charges = 0;
  const seen: { tick: number; vx: number; vy: number; y: number; form: string | null; charges: number }[] = [];
  while (!s.atRest && s.tick < 1500) {
    step(s, { input: input?.(s.tick) ?? null });
    seen.push({ tick: s.tick, vx: s.vx, vy: s.vy, y: s.y, form: s.form, charges: s.charges });
  }
  return { events: s.events as SimEvent[], seen };
}

describe('transformations', () => {
  it('places at most one bubble per zone, of the four forms, past the first-drop band', () => {
    const forms = new Set<string>();
    for (let d = 0; d < 20; d++) {
      const day = new Date(Date.UTC(2026, 10, 12 + d)).toISOString().slice(0, 10);
      const f = generateField(day);
      // The comet (grand 3, RARE) is an extra far bubble on top of the one per zone.
      const bubbles = f.objects.filter((o) => isFormPickup(o) && o.x < 2800 && (o.grand ?? 0) < 3);
      const tiers = bubbles.map((b) => tierAt(b.x));
      expect(new Set(tiers).size).toBe(tiers.length);
      for (const b of bubbles) {
        forms.add(b.kind);
        expect(tierAt(b.x)).toBeGreaterThanOrEqual(FORMS.fromTier);
      }
    }
    expect([...forms].sort()).toEqual([...FORM_PICKUPS].sort());
  });

  it('turns him into the form for its ticks, as a combo step, then back', () => {
    const r = take('formBouncy');
    const start = r.events.find((e) => e.type === 'formStart');
    const end = r.events.find((e) => e.type === 'formEnd');
    expect(start?.type === 'formStart' && start.combo).toBe(1);
    expect((end?.tick ?? 0) - (start?.tick ?? 0)).toBe(FORMS.bouncy.ticks);
  });

  it('the rubber ball bounces high off every contact while it lasts', () => {
    const r = take('formBouncy');
    const startTick = r.events.find((e) => e.type === 'formStart')?.tick ?? 0;
    const ups = r.seen.filter((s, i) => s.form === 'bouncy' && i > 0 && (r.seen[i - 1]?.vy ?? 0) < 0 && s.vy > 0);
    expect(ups.length).toBeGreaterThan(0);
    for (const u of ups) expect(u.vy).toBeGreaterThanOrEqual(FORMS.bouncy.minUp * 0.9);
    expect(startTick).toBeGreaterThan(0);
  });

  it('the bird pushes for free', () => {
    const r = take('formBird', [], (t) => (t % 40 === 0 ? 'flap' : null));
    const taps = r.events.filter((e) => e.type === 'tap');
    expect(taps.length).toBeGreaterThan(3);
  });

  it('the cannonball smashes through a bomb, keeping its line', () => {
    const pot: FieldObject = { kind: 'pot', x: 90, y: OBJECTS.pot.r + 6.2, owner: null };
    const r = take('formBall', [pot]);
    const blast = r.events.find((e) => e.type === 'blast');
    expect(blast).toBeDefined();
    const i = r.seen.findIndex((s) => s.tick === blast?.tick);
    const before = r.seen[i - 1];
    const after = r.seen[i];
    expect(Math.atan2(after?.vy ?? 0, after?.vx ?? 1)).toBeCloseTo(Math.atan2(before?.vy ?? 0, before?.vx ?? 1), 1);
    expect(Math.hypot(after?.vx ?? 0, after?.vy ?? 0)).toBeGreaterThan(Math.hypot(before?.vx ?? 0, before?.vy ?? 0));
  });

  it('the rocket knight flies a rising line', () => {
    const r = take('formRocket');
    // From the tick after the pickup (the bubble acts at the end of its tick).
    const flying = r.seen.filter((s, i) => s.form === 'rocket' && r.seen[i - 1]?.form === 'rocket');
    expect(flying.length).toBeGreaterThan(100);
    for (const s of flying) expect(s.vy / s.vx).toBeCloseTo(FORMS.rocket.tan, 5);
  });
});
