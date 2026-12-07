/**
 * The low-end guard (docs/perf.md, perf5). When the game measures slow frames for a second at the aim or in flight,
 * it steps quality down once and never steps back up in that session:
 * - half the particles (celebrate's sparkles, coins and confetti) and half the smoke puffs (rocket, lava, forms);
 * - no backdrop wisps, high streaks and thin-air wind lines (pure decoration in the far plane);
 * - on the next load, the sprite sheets are enlarged one step less (art.ts UPSCALE), which cuts texture memory.
 * The choice is remembered in localStorage, so a slow phone starts low on its next visit.
 *
 * Forced for measuring (a DEV or VITE_PERF build): ?lowend=1 is the low level from the start, sheets included;
 * ?lowend=fx is the effects only (sheets at full size); ?lowend=0 ignores the stored level.
 */

const KEY = 'moe:quality';

/** A frame slower than this (ms) counts as slow. */
const SLOW_MS = 20;
/** Slow frames must fill this much of the last second... */
const WINDOW_MS = 1000;
/** ...at this share of the frames (a single fast frame does not reset it). */
const SLOW_SHARE = 0.8;
/** Frames longer than this are a stall (a tab switch, a shader compile), not a steady low rate: ignored. */
const STALL_MS = 250;

function readStored(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(KEY) === 'low';
  } catch {
    return false;
  }
}

function forced(): string | null {
  if (!(import.meta.env.DEV || import.meta.env.VITE_PERF === '1') || typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('lowend');
}

const force = forced();
const startLow = force === '1' || force === 'fx' || (force !== '0' && readStored());

/** The quality now: read by the effects each time they draw. */
export const quality = {
  /** True once stepped down (or low from the start). */
  low: startLow,
  /** Share of optional particles and smoke puffs drawn (1 or 0.5). */
  particles: startLow ? 0.5 : 1,
  /** Backdrop wisps, high streaks and thin-air wind lines. */
  decor: !startLow,
};

/** Whether the sheets are enlarged one step less this load (the stored low level, or ?lowend=1). */
export const lowSheets = force === '1' || (force !== '0' && force !== 'fx' && readStored());

/** n scaled by the particle share, at least 1 when n is at least 1. */
export function fewer(n: number): number {
  return n <= 0 ? 0 : Math.max(1, Math.round(n * quality.particles));
}

let skip = 0;
/** For one-at-a-time spawns (smoke puffs on a timer): false for every other call at the low level. */
export function keepPuff(): boolean {
  if (quality.particles >= 1) return true;
  skip++;
  return skip % 2 === 0;
}

/** Steps down now (effects) and for the next load (sheets). Never steps back up. */
export function stepDown(): void {
  if (quality.low) return;
  quality.low = true;
  quality.particles = 0.5;
  quality.decor = false;
  try {
    localStorage.setItem(KEY, 'low');
  } catch {
    // Storage blocked (a private window): the step holds for this session only.
  }
}

/**
 * Watches frame times while the game is at the aim or in flight; steps down after a second of mostly slow frames.
 * Frames outside those phases, stalls, and the first moments after a phase change are not counted.
 */
export class FrameGuard {
  private readonly times: number[] = [];
  private readonly slow: boolean[] = [];
  private sum = 0;
  private slowSum = 0;
  /** The first 2 s of the scene are not counted (sheets still enlarging, first uploads). */
  private settle = 2000;

  /** Called once per frame with the frame's length and whether the phase is the aim or the flight. */
  sample(frameMs: number, watched: boolean): void {
    if (quality.low) return;
    if (!watched || frameMs > STALL_MS) {
      this.clear();
      // A phase change or a stall is often followed by a few slow frames (uploads, compiles): wait them out.
      this.settle = 500;
      return;
    }
    if (this.settle > 0) {
      this.settle -= frameMs;
      return;
    }
    const s = frameMs > SLOW_MS;
    this.times.push(frameMs);
    this.slow.push(s);
    this.sum += frameMs;
    if (s) this.slowSum += frameMs;
    while (this.sum - (this.times[0] ?? 0) >= WINDOW_MS) {
      const t = this.times.shift() ?? 0;
      this.sum -= t;
      if (this.slow.shift() === true) this.slowSum -= t;
    }
    if (this.sum >= WINDOW_MS && this.slowSum >= this.sum * SLOW_SHARE) {
      stepDown();
      this.clear();
    }
  }

  private clear(): void {
    this.times.length = 0;
    this.slow.length = 0;
    this.sum = 0;
    this.slowSum = 0;
  }
}
