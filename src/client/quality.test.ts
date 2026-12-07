import { beforeEach, describe, expect, it, vi } from 'vitest';

type Q = typeof import('./quality');

/** A fresh module each test: the quality state is a module singleton. */
async function load(): Promise<Q> {
  vi.resetModules();
  return import('./quality');
}

/** Feeds frames of `ms` for `total` ms of play. */
function feed(g: InstanceType<Q['FrameGuard']>, ms: number, total: number, watched = true): void {
  for (let t = 0; t < total; t += ms) g.sample(ms, watched);
}

describe('the low-end guard', () => {
  let q: Q;
  beforeEach(async () => {
    q = await load();
  });

  it('starts at full quality', () => {
    expect(q.quality).toEqual({ low: false, particles: 1, decor: true });
    expect(q.fewer(10)).toBe(10);
  });

  it('steps down after a second of slow frames at the aim or in flight, past the start-up grace', () => {
    const g = new q.FrameGuard();
    feed(g, 8, 2100);
    expect(q.quality.low).toBe(false);
    feed(g, 25, 1100);
    expect(q.quality.low).toBe(true);
    expect(q.quality.particles).toBe(0.5);
    expect(q.quality.decor).toBe(false);
    expect(q.fewer(10)).toBe(5);
    expect(q.fewer(1)).toBe(1);
  });

  it('ignores slow frames outside the aim and the flight, stalls, and short slow stretches', () => {
    const g = new q.FrameGuard();
    feed(g, 8, 2100);
    feed(g, 25, 3000, false);
    feed(g, 8, 600);
    for (let i = 0; i < 20; i++) g.sample(400, true);
    feed(g, 8, 600);
    for (let i = 0; i < 10; i++) {
      feed(g, 25, 500);
      feed(g, 8, 400);
    }
    expect(q.quality.low).toBe(false);
  });

  it('never steps back up in the session', () => {
    const g = new q.FrameGuard();
    feed(g, 8, 2100);
    feed(g, 30, 1200);
    feed(g, 8, 10000);
    expect(q.quality.low).toBe(true);
  });
});
