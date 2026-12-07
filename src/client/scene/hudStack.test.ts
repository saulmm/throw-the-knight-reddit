import { describe, expect, it } from 'vitest';
import type { GameScene } from './GameScene';
import { laneAlpha, laneSubAlpha, laneTop, recordHolds, setKeepBox, slotAlpha } from './hudStack';

let next = 1000;

/** A scene stub with just the frame counter and the clock that laneAlpha reads. */
function stub(): { gs: GameScene; step: (ms: number) => void } {
  const s = { game: { loop: { frame: next } }, time: { now: 50000 } };
  next += 100;
  return {
    gs: s as unknown as GameScene,
    step: (ms) => {
      s.game.loop.frame += 1;
      s.time.now += ms;
    },
  };
}

describe('big-word lane', () => {
  it('lets the newest word win and fades the older one out', () => {
    const { gs, step } = stub();
    expect(laneAlpha(gs, 'combo', 50000)).toBe(1);
    step(16);
    expect(laneAlpha(gs, 'combo', 50000)).toBe(1);
    expect(laneAlpha(gs, 'hero', 50016)).toBe(1);
    for (let i = 0; i < 12; i++) step(16);
    expect(laneAlpha(gs, 'hero', 50016)).toBe(1);
    expect(laneAlpha(gs, 'combo', 50000)).toBe(0);
  });

  it('shows one word when two are born on the same frame (FEVER! with the theme word)', () => {
    const { gs, step } = stub();
    // A moment that the first test did not use: the lane keeps its claims between calls.
    const born = 50016;
    step(16);
    const combo0 = laneAlpha(gs, 'combo', born);
    const hero0 = laneAlpha(gs, 'hero', born);
    expect(hero0).toBe(1);
    expect(combo0).toBe(1);
    for (let i = 0; i < 12; i++) {
      step(16);
      laneAlpha(gs, 'combo', born);
      laneAlpha(gs, 'hero', born);
    }
    expect(laneAlpha(gs, 'hero', born)).toBe(1);
    expect(laneAlpha(gs, 'combo', born)).toBe(0);
  });
});

describe('record ribbon holds the lane (REVIEW-14 #3)', () => {
  it('keeps a combo word born during NEW RECORD! out until the ribbon ends', () => {
    const { gs, step } = stub();
    step(16);
    expect(laneAlpha(gs, 'record', 50016)).toBe(1);
    expect(recordHolds(gs)).toBe(true);
    for (let i = 0; i < 20; i++) {
      step(16);
      // The combo word, born later, never takes the lane while the record ribbon claims it.
      expect(laneAlpha(gs, 'combo', 50100)).toBe(0);
      expect(laneAlpha(gs, 'record', 50016)).toBe(1);
    }
    // The ribbon is gone: it no longer holds the lane.
    step(16);
    step(16);
    expect(recordHolds(gs)).toBe(false);
    expect(laneAlpha(gs, 'combo', 50500)).toBe(1);
  });
});

describe('big-word lane ties', () => {
  it('lets the hero word beat a combo word born a frame later', () => {
    const { gs, step } = stub();
    step(16);
    expect(laneAlpha(gs, 'hero', 50016)).toBe(1);
    step(16);
    expect(laneAlpha(gs, 'combo', 50032)).toBeLessThan(0.5);
    expect(laneAlpha(gs, 'hero', 50016)).toBe(1);
  });
});

describe('lane sub-words', () => {
  it('shows "FULL POWER!" with its own set-piece word and drops it when a later word takes the lane', () => {
    const { gs, step } = stub();
    step(16);
    const kick = 50016;
    expect(laneAlpha(gs, 'hero', 50016)).toBe(1);
    expect(laneSubAlpha(gs, kick)).toBe(1);
    for (let i = 0; i < 30; i++) {
      step(16);
      laneAlpha(gs, 'hero', 50016);
    }
    expect(laneSubAlpha(gs, kick)).toBe(1);
    step(16);
    laneAlpha(gs, 'combo', 50528);
    expect(laneSubAlpha(gs, kick)).toBeLessThan(0.5);
    for (let i = 0; i < 12; i++) {
      step(16);
      laneAlpha(gs, 'combo', 50528);
      laneSubAlpha(gs, kick);
    }
    expect(laneSubAlpha(gs, kick)).toBe(0);
  });
});

describe('ending label slot (REVIEW-13 #4)', () => {
  it('shows one label: the higher rank wins, the stars give way and come back', () => {
    const { gs, step } = stub();
    const t0 = gs.time.now;
    expect(slotAlpha(gs, 'stars', t0)).toBe(1);
    step(16);
    // The countdown (rank 2) starts: it takes the slot; the stars fade out and are gone in a few frames.
    expect(slotAlpha(gs, 'stars', t0)).toBe(1);
    expect(slotAlpha(gs, 'goal', t0 + 16)).toBe(1);
    for (let i = 0; i < 12; i++) {
      step(16);
      slotAlpha(gs, 'goal', t0 + 16);
    }
    expect(slotAlpha(gs, 'stars', t0)).toBe(0);
    // TAP! (rank 4) outranks the countdown, even though the countdown is not older.
    expect(slotAlpha(gs, 'tap', t0 - 5000)).toBe(1);
    step(16);
    expect(slotAlpha(gs, 'goal', t0 + 16)).toBeLessThan(1);
    expect(slotAlpha(gs, 'tap', t0 - 5000)).toBe(1);
    // TAP! goes (no claim for two frames): the countdown holds the slot again.
    step(16);
    step(16);
    expect(slotAlpha(gs, 'goal', t0 + 16)).toBe(1);
  });

  it('gives the slot to the newest of equal rank', () => {
    const { gs, step } = stub();
    const t0 = gs.time.now;
    expect(slotAlpha(gs, 'goal', t0)).toBe(1);
    step(16);
    slotAlpha(gs, 'goal', t0);
    expect(slotAlpha(gs, 'trait', t0 + 16)).toBe(1);
    step(16);
    expect(slotAlpha(gs, 'goal', t0)).toBeLessThan(1);
  });
});

describe('a big word dropped under the knight (laneTop)', () => {
  /** 1280x800, HUD texel 2 px, the knight in the lane band at 220-280 px. */
  const scene = (): GameScene =>
    ({
      hudT: () => 2,
      scale: { width: 1280, height: 800 },
      hudLines: 150,
      sKnight: { visible: true, getBounds: () => ({ top: 220, bottom: 280 }) },
      phase: { kind: 'flight' },
    }) as unknown as GameScene;

  it('also clears the tutorial ring and label (first1: "LAVA DAY!" on the ringed bomb, 1280x800)', () => {
    const gs = scene();
    const free = laneTop(gs, 90, 300, 640);
    expect(free).toBeGreaterThanOrEqual(280);
    setKeepBox('tutorial', { l: 450, t: 310, b: 490, r: 650 });
    expect(laneTop(gs, 90, 300, 640)).toBeGreaterThanOrEqual(490);
    // A word clear of the box sideways keeps its place under the knight.
    expect(laneTop(gs, 90, 200, 1000)).toBe(free);
    setKeepBox('tutorial', null);
    expect(laneTop(gs, 90, 300, 640)).toBe(free);
  });
});
