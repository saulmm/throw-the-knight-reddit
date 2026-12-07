/**
 * The dragon ride (tuning SKY_DRAGON; user, 2026-11-16): a rare big friendly
 * dragon flies slowly along the cloud band. Touch it and the knight rides it
 * for a few seconds, much further, then gets tossed on. This file places the
 * day's dragon, says where it is at a tick, and tests the touch; sim.ts runs
 * the ride. Pure: seeded by the day only, + and * only for its motion.
 */
import { sweepBox } from './collide';
import { dailyRng, nextFloat } from './rng';
import { smoothWave } from './sky';
import { profileHeight, type Terrain } from './terrain';
import { DT, FLIER_RADIUS, SKY_DRAGON } from './tuning';
import type { FieldObject, SkyDragon } from './types';

/**
 * The day's dragon, or undefined on a day without one (most days). Its own
 * seed, so it never shifts the other items. Its start place is drawn toward
 * SKY_DRAGON.from (rarer further out), and the further out, the higher.
 */
export function generateDragon(day: string, objects: readonly FieldObject[], terrain: Terrain): SkyDragon | undefined {
  const rng = dailyRng(day, 'sky-dragon');
  const roll = nextFloat(rng);
  const u = nextFloat(rng);
  const v = nextFloat(rng);
  const phase = nextFloat(rng);
  if (roll >= SKY_DRAGON.share) return undefined;
  const span = SKY_DRAGON.to - SKY_DRAGON.from;
  let k = 1;
  for (let i = 0; i < SKY_DRAGON.skew; i++) k *= u;
  let x = SKY_DRAGON.from + k * span;
  const h = SKY_DRAGON.hMin + (SKY_DRAGON.hMax - SKY_DRAGON.hMin) * k + v * SKY_DRAGON.hJitter;
  // Room from every other object high up, so it never sits in a cluster of sky bombs.
  for (let i = 0; i < 20 && objects.some((o) => Math.abs(o.x - x) < SKY_DRAGON.clear && o.y > profileHeight(terrain, o.x) + 20); i++) x += SKY_DRAGON.clear;
  return { x, y: profileHeight(terrain, x) + h, phase: Math.round(phase * 1000) / 1000 };
}

/** Where the dragon is at a sim time in ticks (fractional for drawing): it drifts slowly and bobs. */
export function dragonAt(d: SkyDragon, tick: number): { x: number; y: number } {
  const t = tick * DT;
  return { x: d.x + SKY_DRAGON.drift * t, y: d.y + SKY_DRAGON.bobAmp * smoothWave(t / SKY_DRAGON.bobPeriod + d.phase) };
}

/** The fraction along this tick's path where he first touches the dragon, or -1. */
export function sweepDragon(d: SkyDragon, x0: number, y0: number, dx: number, dy: number, tick: number): number {
  const p = dragonAt(d, tick);
  return sweepBox(x0, y0, dx, dy, p.x, p.y, SKY_DRAGON.hw + FLIER_RADIUS, SKY_DRAGON.hh + FLIER_RADIUS);
}

/** The glide's height offset (m) about the boarding height, `ticks` after boarding: 0 at the start, rising first. */
export function rideWave(ticks: number): number {
  return SKY_DRAGON.waveAmp * smoothWave((ticks * DT) / SKY_DRAGON.wavePeriod + 0.25);
}
