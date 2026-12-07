/**
 * The daily twist in the world, so the day feels different at a glance
 * (the field itself already holds the rain bombs, the giant kegs, the slick
 * ground, and the extra stars):
 * - tailwind: pale wind streaks race across the sky, left to right;
 * - lowGravity: soft motes float up slowly and sway.
 * Screen-space and calm; none with reduced motion.
 */
import type { GameScene } from './GameScene';

/** A fixed pseudo-random value per index (no Math.random: the same picture each frame). */
function hash(i: number, salt: number): number {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function drawTwistFx(gs: GameScene): void {
  const tw = gs.field.twist;
  if (tw === undefined || gs.fx.reducedMotion) return;
  const g = gs.gfx;
  const W = gs.scale.width;
  const H = gs.scale.height;
  // Screen effects: sized by the HUD texel, not the world's (the world texel shrinks as the camera pulls out).
  const T = gs.hudT() * 0.6;
  const t = gs.time.now / 1000;
  // gfx is offset by the shake; these are screen things, so take it back out.
  const ox = -gs.shake.x;
  const oy = -gs.shake.y;
  const ground = gs.camera.sy(0);
  if (tw === 'tailwind') {
    for (let i = 0; i < 20; i++) {
      const speed = (0.9 + 0.6 * hash(i, 1)) * W * 0.9;
      const len = (14 + 24 * hash(i, 2)) * T;
      const x = ((hash(i, 3) * (W + len) + t * speed) % (W + len)) - len;
      const y = Math.min(ground - 6 * T, H * (0.18 + 0.62 * hash(i, 4)));
      const th = Math.max(2, Math.round(1.5 * T));
      // A blue underside under each white streak, so the wind reads on a pale sky too.
      g.fillStyle(0x5584e0, 0.45).fillRect(Math.round(x + ox), Math.round(y + oy + th), Math.round(len), th);
      g.fillStyle(0xffffff, 0.6 + 0.25 * hash(i, 5)).fillRect(Math.round(x + ox), Math.round(y + oy), Math.round(len), th);
    }
  } else if (tw === 'lowGravity') {
    for (let i = 0; i < 16; i++) {
      const rise = (0.04 + 0.05 * hash(i, 1)) * H;
      const y = H - ((hash(i, 2) * H + t * rise) % H);
      const x = hash(i, 3) * W + Math.sin(t * 0.9 + i) * 6 * T;
      const s = (hash(i, 4) > 0.6 ? 3 : 2) * T;
      // A pale mote with a soft blue underside, so it reads on a pale sky too.
      g.fillStyle(0x99d4ff, 0.7).fillRect(Math.round(x + ox), Math.round(y + oy + s / 2), Math.ceil(s), Math.ceil(s / 2));
      g.fillStyle(0xffffff, 0.9).fillRect(Math.round(x + ox), Math.round(y + oy), Math.ceil(s), Math.ceil(s / 2));
    }
  }
}
