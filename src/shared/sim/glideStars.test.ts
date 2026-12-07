import { describe, expect, it } from 'vitest';
import { FIELD_LENGTH, dryStretches, generateField } from './field';
import { simulate } from './sim';
import { GLIDE_STARS, POST_GOAL } from './tuning';
import { isSky } from './sky';
import type { Field, ThrowRecord } from './types';
import { verifyThrow } from './verify';
import { throwField } from './vary';

const DAYS = ['2026-11-20', '2026-11-27', '2026-12-04'];

describe('glide trails (GLIDE_STARS)', () => {
  it('stand only in dry stretches, from GLIDE_STARS.from m in, on the beat between posts, just over the ground, clear of low objects', () => {
    const beat = POST_GOAL.every / (GLIDE_STARS.perPost + 1);
    for (const day of DAYS) {
      const f = generateField(day);
      const dry = dryStretches(day, FIELD_LENGTH);
      const trail = f.stars.filter((s) => s.ground === true);
      expect(trail.length).toBeGreaterThan(100);
      for (const s of trail) {
        expect(dry.some(([a, b]) => s.x >= a + GLIDE_STARS.from - 1e-9 && s.x <= b)).toBe(true);
        const k = Math.round(s.x / beat);
        expect(Math.abs(s.x - k * beat)).toBeLessThan(1e-6);
        // Never on a post: the post is the run's last beat.
        expect(k % (GLIDE_STARS.perPost + 1)).not.toBe(0);
        expect(f.objects.every((o) => isSky(o) || Math.abs(o.x - s.x) >= GLIDE_STARS.clear)).toBe(true);
      }
      // The field's stars stay sorted by x (sim.ts collectStars searches them).
      for (let i = 1; i < f.stars.length; i++) expect(f.stars[i]!.x).toBeGreaterThanOrEqual(f.stars[i - 1]!.x);
    }
  });

  it('pay stars only: the same throw without them goes exactly as far, with the same events and charges', () => {
    let checked = 0;
    for (const day of DAYS) {
      // The field the first throw flies (vary.ts); the server replays it from the day's.
      const base = generateField(day);
      const f = throwField(base, 0);
      const bare: Field = { ...f, stars: f.stars.filter((s) => s.ground !== true) };
      for (let i = 0; i < 12; i++) {
        const rec: ThrowRecord = { day, flier: 'knight', power: 880 + i * 10, angle: 260 + i * 20, inputs: [] };
        const r = simulate(rec, f);
        const got = r.events.filter((e) => e.type === 'star' && e.ground === true);
        if (got.length === 0) continue;
        checked++;
        const b = simulate(rec, bare);
        expect(r.distance).toBe(b.distance);
        expect(r.ticks).toBe(b.ticks);
        const strip = (es: typeof r.events) => es.filter((e) => e.type !== 'star');
        expect(strip(r.events)).toEqual(strip(b.events));
        // The server's replay counts them: the same stars, from the same field.
        const v = verifyThrow([rec], base);
        expect(v.ok && v.result.events.filter((e) => e.type === 'star' && e.ground === true).length).toBe(got.length);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
