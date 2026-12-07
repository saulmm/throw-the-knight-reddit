import type * as Phaser from 'phaser';
import { fillDisc } from './shared';
import type { GameScene } from './GameScene';

/** A blast whose sheet is still loading (deferred, gba/art.ts) draws a burst in code for its whole life instead. */
export function fallbackOf(gs: GameScene, sheet: string): { gfx?: Phaser.GameObjects.Graphics } {
  if (gs.art.ready(sheet)) return {};
  return { gfx: gs.add.graphics().setDepth(1.1) };
}

/** The fallback burst's length in 60 Hz ticks, and its fireball radius in sprite pixels by size (native sheets 0 to 3). */
export const FALLBACK_TICKS = 54;
const FALLBACK_R = [20, 30, 42, 58];

/**
 * The fallback burst, in the blast palette: a short pale flash, a fireball that swells and burns down from
 * yellow to red, and three smoke puffs that rise and fade. Drawn at the world texel like the sheets.
 */
export function drawFallback(gs: GameScene, g: Phaser.GameObjects.Graphics, b: GameScene['booms'][number], age: number): void {
  const c = gs.camera;
  const T = gs.worldT();
  const t = age / FALLBACK_TICKS;
  const R = (FALLBACK_R[b.size] ?? 24) * T * (b.boost ?? 1);
  const flat = b.sheet.startsWith('blast-ground');
  const x = c.sx(b.x) + gs.shake.x;
  const base = c.sy(b.ground ? gs.groundH(b.x) : b.y) + gs.shake.y;
  // A ground blast sits on the surface; an air blast is round around the bomb.
  const y = flat ? base - R * 0.6 : base;
  g.clear();
  // Smoke: three puffs that lag the fireball, drift up and thin out.
  const sm = Math.max(0, Math.min(1, (t - 0.15) / 0.85));
  if (sm > 0) {
    g.fillStyle(0x7d7488, 0.75 * (1 - sm));
    for (let i = 0; i < 3; i++) fillDisc(g, x + (i - 1) * R * 0.7, y - R * (0.3 + sm * 1.4) - (i === 1 ? R * 0.3 : 0), R * (0.45 + sm * 0.5));
  }
  // The fireball: fast swell, slow burn down.
  const grow = t < 0.15 ? t / 0.15 : 1 - ((t - 0.15) / 0.85) * 0.75;
  const fire = t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25;
  if (fire > 0) {
    g.fillStyle(0xc8402e, fire);
    fillDisc(g, x, y, R * grow);
    g.fillStyle(0xff8c2a, fire);
    fillDisc(g, x - R * 0.08, y - R * 0.08, R * grow * 0.78);
    g.fillStyle(0xffd94a, fire * (t < 0.5 ? 1 : 1 - (t - 0.5) / 0.25));
    fillDisc(g, x - R * 0.14, y - R * 0.14, R * grow * 0.5);
  }
  // The flash: the first 5 ticks, a pale disc a little larger than the fireball.
  if (age < 5) {
    g.fillStyle(0xfff6d8, 0.85 * (1 - age / 5));
    fillDisc(g, x, y, R * 1.25);
  }
}
