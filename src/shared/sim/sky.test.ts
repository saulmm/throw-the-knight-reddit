import { describe, expect, it } from 'vitest';
import { generateField } from './field';
import { createState, simulate, step } from './sim';
import { SKY_KINDS, altBandAt, isSky, skyOffset, smoothWave, streamAt } from './sky';
import { profileHeight } from './terrain';
import { ALT_BANDS, FIELD, FIRST_DROP, HIGH_SKY, OBJECTS, OPENING, RIDES, SKY, TAP } from './tuning';
import { TWIST_IDS } from './twist';
import type { Field, FieldObject, SimEvent } from './types';

const DAY = '2026-11-12';

function days(n: number): string[] {
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 10, 12 + i)).toISOString().slice(0, 10));
}

function emptyField(objects: FieldObject[]): Field {
  return { day: DAY, wind: 0, length: 3000, objects, terrain: { xs: [0], hs: [0] }, stars: [], gems: [], slicks: [] };
}

/** Flies from (x, y) with velocity (vx, vy) through one object, to rest. */
function flyInto(o: FieldObject, x: number, y: number, vx: number, vy: number, diving = false, armed = false): { events: SimEvent[]; after: { vx: number; vy: number } | null } {
  const s = createState({ day: DAY, flier: 'balanced', power: 0, angle: 0, inputs: [] }, emptyField([o]));
  s.drive = 1;
  s.armed = armed;
  s.x = x;
  s.y = y;
  s.vx = vx;
  s.vy = vy;
  s.diving = diving;
  s.charges = 0;
  let after: { vx: number; vy: number } | null = null;
  while (!s.atRest) {
    const n0 = s.events.length;
    step(s, { input: null });
    if (after === null && s.events.slice(n0).some((e) => e.type === 'blast')) after = { vx: s.vx, vy: s.vy };
  }
  return { events: s.events, after };
}

describe('sky bombs in the field', () => {
  it('places each kind in its altitude band, past the first-drop band, with more of them higher up', () => {
    const count = new Map<string, number>(SKY_KINDS.map((k) => [k, 0]));
    for (const day of days(20)) {
      const f = generateField(day);
      // The opening's climb gull (OPENING) is tested on its own below.
      for (const o of f.objects.filter((q) => isSky(q) && q.x > OPENING.climbX[1])) {
        count.set(o.kind, (count.get(o.kind) ?? 0) + 1);
        const band = o.kind === 'puff' || o.kind === 'geese' || o.kind === 'meteor' ? HIGH_SKY[o.kind] : SKY.bands[o.kind as 'gull' | 'mine' | 'cloud'];
        const h = o.y - profileHeight(f.terrain, o.x);
        expect(h).toBeGreaterThanOrEqual(band.minH - 1e-9);
        expect(h).toBeLessThanOrEqual(band.maxH + 1e-9);
        expect(o.x).toBeGreaterThanOrEqual(Math.max(SKY.from, FIRST_DROP.maxX + RIDES.bandGap));
        expect(o.phase).toBeGreaterThanOrEqual(0);
        expect(o.phase).toBeLessThanOrEqual(1);
      }
    }
    // Dry stretches (THIN) hold no sky bombs either.
    expect(count.get('gull')).toBeGreaterThan(65);
    expect(count.get('mine')).toBeGreaterThan(count.get('gull') ?? 0);
    expect(count.get('cloud')).toBeGreaterThan(count.get('mine') ?? 0);
    // Every higher band has its own things.
    // Longer dry stretches (THIN, 2026-11-19) hold none of them.
    for (const k of ['puff', 'geese', 'meteor']) expect(count.get(k), k).toBeGreaterThan(10);
  });

  it('puts each higher thing in its own band, and the streams in thin air', () => {
    for (const day of days(10)) {
      const f = generateField(day);
      for (const o of f.objects) {
        const h = o.y - profileHeight(f.terrain, o.x);
        if (o.kind === 'puff') expect(altBandAt(h)).toBe('clouds');
        if (o.kind === 'geese') expect(altBandAt(h)).toBe('thin');
        if (o.kind === 'meteor') expect(altBandAt(h)).toBe('space');
      }
      const st = f.streams ?? [];
      expect(st.length).toBeGreaterThan(2);
      for (let i = 0; i < st.length; i++) {
        const w = st[i]!;
        expect(w.x1).toBeGreaterThan(w.x0);
        if (i > 0) expect(w.x0).toBeGreaterThan(st[i - 1]!.x1);
        expect(altBandAt(w.y - profileHeight(f.terrain, (w.x0 + w.x1) / 2))).toBe('thin');
        expect(streamAt(st, (w.x0 + w.x1) / 2, w.y)).toBe(w);
        expect(streamAt(st, (w.x0 + w.x1) / 2, w.y + HIGH_SKY.streams.half + 1)).toBe(null);
      }
    }
  });

  it('never clusters: sky bombs keep the gap, and clear every other object', () => {
    for (const day of days(8)) {
      for (const twist of [null, ...TWIST_IDS]) {
        const f = generateField(day, [], twist);
        // The first 6 km: the first pass and the first loop (the rest repeats the same rules).
        const sky = f.objects.filter((o) => isSky(o) && o.x < 6000);
        for (let i = 0; i < sky.length; i++) {
          const a = sky[i]!;
          for (const b of sky.slice(i + 1)) if (Math.abs(a.y - b.y) < SKY.gapY) expect(Math.abs(a.x - b.x), `${day} ${twist}`).toBeGreaterThanOrEqual(SKY.gap);
          for (const o of f.objects) {
            if (isSky(o) || Math.abs(o.x - a.x) > SKY.clearX) continue;
            const s = OBJECTS[a.kind];
            const near = Math.abs(o.x - a.x) < SKY.clearX && Math.abs(o.y - a.y) < SKY.clearY + (s.shape === 'circle' ? s.r : s.hh);
            expect(near, `${day} ${twist} ${a.kind} at ${a.x.toFixed(0)} near ${o.kind}`).toBe(false);
          }
        }
        // Sorted by x, like every object.
        for (let i = 1; i < f.objects.length; i++) expect(f.objects[i]!.x).toBeGreaterThanOrEqual(f.objects[i - 1]!.x);
        for (const n of new Array<number>(FIELD.sections).fill(0).map((_, s) => f.objects.filter((o) => Math.floor(o.x / FIELD.sectionLength) === s).length)) expect(n).toBeLessThanOrEqual(FIELD.maxGenerated + 3);
      }
    }
  }, 60_000);
});

describe('sky bombs in the simulation', () => {
  it('bobs smoothly and the same way every time', () => {
    expect(smoothWave(0)).toBe(-1);
    expect(smoothWave(0.5)).toBe(1);
    expect(smoothWave(1.25)).toBeCloseTo(smoothWave(0.25), 12);
    const gull: FieldObject = { kind: 'gull', x: 100, y: 40, owner: null, phase: 0.3 };
    for (let t = 0; t < 400; t += 7) expect(Math.abs(skyOffset(gull, t))).toBeLessThanOrEqual(SKY.bob.gull.amp + 1e-12);
    expect(skyOffset({ kind: 'pot', x: 1, y: 1, owner: null }, 50)).toBe(0);
  });

  it('a gull bomb blasts him up along the rebound, as a combo step that gives a charge back', () => {
    const gull: FieldObject = { kind: 'gull', x: 60, y: 40, owner: null, phase: 0 };
    // Falling onto it from behind and above.
    const r = flyInto(gull, 50, 44 + skyOffset(gull, 1), 30, -10);
    const blast = r.events.find((e) => e.type === 'blast');
    expect(blast?.type === 'blast' && blast.combo).toBe(1);
    expect(r.after?.vy).toBeGreaterThan(0);
    expect(r.after?.vx).toBeGreaterThan(30);
  });

  it('a sky mine kicks harder than a gull', () => {
    const at = (kind: 'gull' | 'mine'): number => {
      const o: FieldObject = { kind, x: 60, y: 40, owner: null, phase: 0 };
      const r = flyInto(o, 50, 42 + skyOffset(o, 1), 30, -5);
      return Math.hypot(r.after?.vx ?? 0, r.after?.vy ?? 0);
    };
    expect(at('mine')).toBeGreaterThan(at('gull'));
  });

  it('a storm cloud zaps him forward, nearly flat and fast, and refills a charge', () => {
    const cloud: FieldObject = { kind: 'cloud', x: 60, y: 70, owner: null, phase: 0 };
    const s = createState({ day: DAY, flier: 'balanced', power: 0, angle: 0, inputs: [] }, emptyField([cloud]));
    s.drive = 1;
    s.armed = true;
    s.x = 54;
    s.y = 71 + skyOffset(cloud, 1);
    s.vx = 30;
    s.vy = -2;
    s.charges = 0;
    let hit = false;
    for (let t = 0; t < 120 && !hit; t++) {
      step(s, { input: null });
      hit = s.events.some((e) => e.type === 'blast');
    }
    expect(hit).toBe(true);
    expect(s.vx).toBeGreaterThan(90);
    expect(s.vy / s.vx).toBeCloseTo(SKY.zapTan, 1);
    expect(s.charges).toBe(TAP.refillPerBlast);
  });

  it('a bouncy cloud top throws him up again, higher the faster he fell', () => {
    const up = (vy: number): number => {
      const o: FieldObject = { kind: 'puff', x: 60, y: 70, owner: null, phase: 0 };
      const r = flyInto(o, 56, 71.5 + skyOffset(o, 1), 30, vy, false, true);
      expect(r.events.some((e) => e.type === 'blast')).toBe(true);
      return r.after?.vy ?? 0;
    };
    expect(up(-5)).toBeGreaterThan(HIGH_SKY.puff.base * 0.9);
    expect(up(-30)).toBeGreaterThan(up(-5));
  });

  it('a bouncy cloud lets him through from below', () => {
    const o: FieldObject = { kind: 'puff', x: 60, y: 70, owner: null, phase: 0 };
    const r = flyInto(o, 52, 66, 30, 12);
    expect(r.events.some((e) => e.type === 'blast')).toBe(false);
  });

  it('geese carry him forward fast', () => {
    const o: FieldObject = { kind: 'geese', x: 60, y: 100, owner: null, phase: 0 };
    const r = flyInto(o, 54, 100 + skyOffset(o, 1), 40, 0, false, true);
    expect(r.after?.vx).toBeGreaterThan(HIGH_SKY.geese.speed * 0.8);
    expect(r.after?.vy).toBeGreaterThan(0);
  });

  it('a tail-wind stream pushes him forward while he is in it', () => {
    const run = (withStream: boolean): number => {
      const f = emptyField([]);
      if (withStream) f.streams = [{ x0: 0, x1: 400, y: 100 }];
      const s = createState({ day: DAY, flier: 'balanced', power: 0, angle: 0, inputs: [] }, f);
      s.x = 10;
      s.y = 100;
      s.vx = 40;
      s.vy = 0;
      for (let t = 0; t < 30; t++) step(s, { input: null });
      return s.vx;
    };
    expect(run(true)).toBeGreaterThan(run(false) + 5);
  });

  it('gravity is lighter at the edge of space', () => {
    const fall = (h: number): number => {
      const s = createState({ day: DAY, flier: 'balanced', power: 0, angle: 0, inputs: [] }, emptyField([]));
      s.x = 10;
      s.y = h;
      s.vx = 20;
      s.vy = 0;
      for (let t = 0; t < 12; t++) step(s, { input: null });
      return h - s.y;
    };
    expect(fall(ALT_BANDS.space + HIGH_SKY.spaceBlend + 20)).toBeLessThan(fall(ALT_BANDS.space - 20) * 0.8);
  });

  it('a sky bomb acts once per throw and stays in the replay', () => {
    const f = generateField(DAY);
    const rec = { day: DAY, flier: 'light' as const, power: 1000, angle: 600, inputs: [] };
    expect(simulate(rec, f)).toEqual(simulate(rec, generateField(DAY)));
  });
});
