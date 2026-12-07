import { describe, expect, it } from 'vitest';
import { generateField } from './field';
import { simulate } from './sim';
import { OBJECTS, VARY } from './tuning';
import { cratersOff, cratersOn, profileHeight } from './terrain';
import { throwField } from './vary';
import { verifyThrow } from './verify';
import type { Field, FieldObject, ThrowRecord } from './types';

const DAYS = ['2026-11-12', '2026-11-15', '2026-11-18', '2026-11-21'];

/** An object's drawn box: [x0, x1, y0, y1]. */
const box = (f: Field, o: FieldObject): [number, number, number, number] => {
  if (o.kind === 'windmill' || o.kind === 'bellTower' || o.kind === 'ballista') {
    const e = VARY.element[o.kind];
    const g = profileHeight(f.terrain, o.x);
    return [o.x - e.hw, o.x + e.hw, g, g + e.top];
  }
  const s = OBJECTS[o.kind];
  const hw = s.shape === 'circle' ? s.r : s.hw;
  const hh = s.shape === 'circle' ? s.r : s.hh;
  return [o.x - hw, o.x + hw, o.y - hh, o.y + hh];
};
/** Whether objects i and j of the field touch. */
const meets = (f: Field, i: number, j: number): boolean => {
  const [a0, a1, b0, b1] = box(f, f.objects[i] as FieldObject);
  const [c0, c1, d0, d1] = box(f, f.objects[j] as FieldObject);
  return a0 < c1 && c0 < a1 && b0 < d1 && d0 < b1;
};

describe('throwField', () => {
  it('leaves the first throw on the generated field', () => {
    const f = generateField(DAYS[0] ?? '');
    expect(throwField(f, 0)).toBe(f);
  });

  it('keeps every slot: same x, same count, same owners, objects still sorted', () => {
    for (const day of DAYS) {
      const f = generateField(day);
      for (let k = 1; k < 6; k++) {
        const v = throwField(f, k);
        expect(v.objects.length).toBe(f.objects.length);
        // The opening keeps its slots; past it each zone turns round, so only the order by x holds.
        v.objects.forEach((o, i) => {
          const was = f.objects[i];
          if ((was?.x ?? 0) < VARY.until) {
            expect(o.x).toBe(was?.x);
            expect(o.owner).toBe(was?.owner);
          }
          if (i > 0) expect(o.x).toBeGreaterThanOrEqual(v.objects[i - 1]?.x ?? 0);
        });
        const xs = (l: readonly { x: number }[]): number[] => l.map((c) => c.x);
        expect(xs(v.creatures ?? []).filter((x) => x < VARY.until)).toEqual(xs(f.creatures ?? []).filter((x) => x < VARY.until));
        for (const l of [v.creatures ?? [], v.stars, v.gems]) xs(l).forEach((x, i, a) => i > 0 && expect(x).toBeGreaterThanOrEqual(a[i - 1] ?? 0));
        // Every line star stays; a glide-trail star a moved object stands on goes.
        const trail = (l: readonly { ground?: true }[]): number => l.filter((st) => st.ground === true).length;
        expect(v.stars.length - trail(v.stars)).toBe(f.stars.length - trail(f.stars));
        expect(trail(v.stars)).toBeLessThanOrEqual(trail(f.stars));
        expect(v.gems.length).toBe(f.gems.length);
        expect(v.objects.map((o) => o.owner).sort()).toEqual(f.objects.map((o) => o.owner).sort());
        // The same pieces, in another order.
        const kinds = (l: readonly { kind: string }[]): string[] => l.map((o) => o.kind).sort();
        expect(kinds(v.objects)).toEqual(kinds(f.objects));
        expect(kinds(v.creatures ?? [])).toEqual(kinds(f.creatures ?? []));
      }
    }
  });

  it('gives the second throw another opening element', () => {
    for (const day of DAYS) {
      const f = generateField(day);
      const elements = (k: number): string[] => throwField(f, k).objects.filter((o) => o.x < VARY.until && (o.kind === 'ballista' || o.kind === 'windmill' || o.kind === 'bellTower')).map((o) => o.kind);
      if (new Set(elements(0)).size < 2) continue;
      expect(elements(1)).not.toEqual(elements(0));
    }
  });

  it('is what the server replays: record i on throwField(field, i), on the craters before it', () => {
    const day = DAYS[1] ?? '';
    const f = generateField(day);
    const recs: ThrowRecord[] = [
      { day, flier: 'knight', power: 1000, angle: 380, inputs: [] },
      { day, flier: 'knight', power: 700, angle: 300, inputs: [] },
      { day, flier: 'knight', power: 900, angle: 450, inputs: [] },
    ];
    const v = verifyThrow(recs, f);
    expect(v.ok).toBe(true);
    let craters = simulate(recs[0] as ThrowRecord, f).craters;
    craters = simulate(recs[1] as ThrowRecord, throwField(f, 1), craters).craters;
    const third = simulate(recs[2] as ThrowRecord, throwField(f, 2), craters);
    if (v.ok) expect(v.result.distance).toBe(third.distance);
  });

  it('turns the field past the opening round on later throws (REVIEW-12 #7)', () => {
    let moved = 0;
    for (const day of DAYS) {
      const f = generateField(day);
      const far = (l: Field): string => l.objects.filter((o) => o.x >= VARY.until && o.owner === null).map((o) => `${o.kind}@${o.x.toFixed(1)}`).join();
      const seen = new Set([far(f)]);
      for (let k = 1; k < 5; k++) seen.add(far(throwField(f, k)));
      moved += seen.size;
    }
    // Five throws a day: (nearly) five different far fields.
    expect(moved).toBeGreaterThanOrEqual(DAYS.length * 4);
  });

  it('never makes two objects touch that did not touch on the generated field', () => {
    const days = Array.from({ length: 30 }, (_, d) => new Date(Date.UTC(2026, 10, 10) + d * 864e5).toISOString().slice(0, 10));
    const touching = (f: Field): number => {
      let n = 0;
      for (let i = 0; i < f.objects.length; i++)
        for (let j = i + 1; j < f.objects.length && (f.objects[j]?.x ?? 0) < (f.objects[i]?.x ?? 0) + 20; j++) if (meets(f, i, j)) n++;
      return n;
    };
    for (const day of days) {
      const f = generateField(day);
      const before = touching(f);
      for (let k = 1; k < 5; k++) expect(touching(throwField(f, k)), `${day} throw ${k + 1}`).toBeLessThanOrEqual(before);
    }
  });

  it('never moves a piece onto another object', () => {
    const days = Array.from({ length: 30 }, (_, d) => new Date(Date.UTC(2026, 10, 10) + d * 864e5).toISOString().slice(0, 10));
    for (const day of days) {
      const f = generateField(day);
      const n = f.objects.findIndex((o) => o.x >= VARY.until + 20);
      for (let k = 1; k < 5; k++) {
        const v = throwField(f, k);
        for (let i = 0; i < n; i++) {
          if (v.objects[i] === f.objects[i]) continue;
          for (let j = 0; j < n; j++) if (j !== i) expect(meets(v, i, j), `${day} throw ${k + 1}: ${v.objects[i]?.kind} at ${v.objects[i]?.x} meets ${v.objects[j]?.kind}`).toBe(false);
        }
      }
    }
  });

  it('generates no zone element on another object (throw 0)', () => {
    // The days whose element stood on a golden bomb, a ride, a bubble or a theme's thing before the generator checked.
    for (const day of ['2026-11-29', '2026-12-03', '2026-12-05', '2026-12-09', '2026-12-25', '2027-01-23', '2027-01-30']) {
      const f = generateField(day);
      f.objects.forEach((o, i) => {
        if (o.kind !== 'windmill' && o.kind !== 'bellTower' && o.kind !== 'ballista') return;
        f.objects.forEach((q, j) => {
          if (j !== i) expect(meets(f, i, j), `${day}: ${o.kind} at ${o.x} meets ${q.kind} at ${q.x}`).toBe(false);
        });
      });
    }
  });

  it('keeps each crater under the bomb that dug it on a later throw (bands)', () => {
    for (const day of DAYS) {
      const f = generateField(day);
      for (let k = 1; k < 5; k++) {
        const v = throwField(f, k);
        for (const b of v.bands ?? []) {
          // Each generated object in a turned band moves by its turn; a crater at it moves with it.
          const holes = f.objects.filter((o) => o.owner === null && o.x >= b.x0 && o.x < b.x0 + b.span).map((o) => ({ x: o.x, half: 2, depth: 1 }));
          const on = cratersOn(v.bands, holes);
          for (const c of on) expect(v.objects.some((o) => Math.abs(o.x - c.x) < 1e-6), `${day} throw ${k + 1}: crater at ${c.x}`).toBe(true);
          cratersOff(v.bands, on).forEach((c, n) => expect(c.x).toBeCloseTo(holes[n]?.x ?? 0, 6));
        }
      }
      expect(throwField(f, 0).bands).toBeUndefined();
    }
  });

  it('leaves no glide-trail star on a moved object', () => {
    for (const day of DAYS) {
      const f = generateField(day);
      for (let k = 1; k < 5; k++) {
        const v = throwField(f, k);
        for (const s of v.stars) {
          if (s.ground !== true || s.x < VARY.until) continue;
          const on = v.objects.find((o) => Math.abs(o.x - s.x) < 1 && o.y - profileHeight(v.terrain, o.x) < 6);
          expect(on, `${day} throw ${k + 1}: trail star at ${s.x} on ${on?.kind}`).toBeUndefined();
        }
      }
    }
  });

});
