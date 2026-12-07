/**
 * The rare look of far items (tuning RARE, FieldObject.grand), presentation only:
 * - gold (grand 1, from 650 m): a soft gold glow, a gold rim, and three gold sparkles circling it;
 * - legendary (grand 2, from 1500 m): a violet glow and rim, five many-coloured sparkles, and a small star crown;
 * - the comet (grand 3, far only): a big gold glow, a streaming gold tail, and a bright star over the bubble.
 * The glow pulses slowly; sparkles twinkle on and off in whole pixels. Gone once the item is used.
 */
import { OBJECTS } from '../../shared/sim/tuning';
import type { FieldObject } from '../../shared/sim/types';
import type { GameScene } from './GameScene';
import type { ThrowRunner } from './runner';
import { isSky, skyPos } from './sky';
import { fillDisc } from './shared';

const GOLD = 0xfac832;
const GOLD_LIGHT = 0xfff58c;
const INK = 0x1b192e;
const VIOLET = 0xc05cd6;
const LEGEND = [0xff8a5c, 0xfac832, 0x75c74c, 0x77aee6, 0xc05cd6];

function radiusOf(o: FieldObject): number {
  const sh = OBJECTS[o.kind];
  return sh.shape === 'circle' ? sh.r : Math.max(sh.hw, sh.hh);
}

export function drawRare(gs: GameScene, o: FieldObject, index: number, runner: ThrowRunner | null): void {
  const grand = o.grand ?? 0;
  if (grand <= 0) return;
  if (runner !== null && runner.state.consumed[index]) return;
  const c = gs.camera;
  const T = gs.worldT();
  const g = gs.gfx;
  const p = isSky(o) ? skyPos(gs, o, runner) : { x: o.x, y: o.y };
  const x = c.sx(p.x) + gs.shake.x;
  const y = c.sy(p.y) + gs.shake.y;
  const r = radiusOf(o) * c.scale;
  const now = gs.time.now;
  const still = gs.fx.reducedMotion;
  const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(now / 420 + index);
  const px = (sx: number, sy: number, s: number, col: number, a = 1): void => {
    g.fillStyle(col, a).fillRect(Math.round(sx - s / 2), Math.round(sy - s / 2), Math.ceil(s), Math.ceil(s));
  };
  const sparkle = (sx: number, sy: number, col: number, on: boolean): void => {
    if (!on) return;
    px(sx, sy, 2 * T, col);
    px(sx - 2 * T, sy, T, col);
    px(sx + 2 * T, sy, T, col);
    px(sx, sy - 2 * T, T, col);
    px(sx, sy + 2 * T, T, col);
  };
  if (grand >= 3) {
    // The comet: the bubble itself turns gold (its sprite is drawn over this layer), a gold glow, and a long tail.
    gs.objImages.get(index)?.setTint(GOLD_LIGHT, GOLD_LIGHT, GOLD, GOLD);
    for (let k = 3; k >= 1; k--) fillDisc(g.fillStyle(GOLD, 0.1 + 0.06 * pulse), x, y, r * (1.2 + 0.45 * k));
    // The tail: a bright core streak and a spray of sparks, long enough to read at the far zoom (review).
    for (let i = 0; i < 28; i++) {
      const ph = still ? i / 28 : ((now / 700 + i / 28) % 1);
      const tx = x - r - (2 + 150 * ph) * T;
      const ty = y + Math.sin(ph * 5 + i * 1.7) * (1 + 10 * ph) * T;
      const a = Math.min(1, 1.4 * (1 - ph));
      px(tx, ty, (6 - 4 * ph) * T, i % 4 === 0 ? 0xffffff : i % 2 === 0 ? GOLD : GOLD_LIGHT, a);
    }
    for (let d = 0; d < 110; d += 2) {
      const a = 0.85 * (1 - d / 110);
      px(x - r - d * T, y, Math.max(1, (4 - (3 * d) / 110) * T), d < 30 ? 0xffffff : GOLD_LIGHT, a);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + now / 900;
      sparkle(x + Math.cos(a) * (r + 7 * T), y + Math.sin(a) * (r + 7 * T), 0xffffff, still || Math.floor(now / 140 + i) % 3 !== 0);
    }
    return;
  }
  const legend = grand >= 2;
  const glow = legend ? VIOLET : GOLD;
  fillDisc(g.fillStyle(glow, 0.12 + 0.1 * pulse), x, y, r * (legend ? 1.9 : 1.6));
  g.lineStyle(3 * T, INK, 0.9).strokeCircle(x, y, r + 3 * T);
  g.lineStyle(1.5 * T, legend ? VIOLET : GOLD, 1).strokeCircle(x, y, r + 3 * T);
  const n = legend ? 5 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (still ? 0 : now / (legend ? 700 : 1000));
    const on = still || Math.floor(now / 160 + i * 1.7) % 4 !== 0;
    sparkle(x + Math.cos(a) * (r + 6 * T), y + Math.sin(a) * (r + 6 * T), legend ? (LEGEND[i] ?? GOLD) : i % 2 === 0 ? GOLD_LIGHT : 0xffffff, on);
  }
  if (legend) {
    // A small star crown over it.
    const cy = y - r - 9 * T;
    for (const dx of [-3, 0, 3]) {
      px(x + dx * T, cy - (dx === 0 ? 2 : 0) * T, 2 * T, GOLD);
      px(x + dx * T, cy - (dx === 0 ? 3 : 1) * T, T, GOLD_LIGHT);
    }
    g.fillStyle(INK, 1).fillRect(Math.round(x - 5 * T), Math.round(cy + T), Math.round(10 * T), Math.round(2 * T));
    g.fillStyle(GOLD, 1).fillRect(Math.round(x - 4 * T), Math.round(cy + T), Math.round(8 * T), Math.round(T));
  }
}

/**
 * The comet ride (grand 3, a rocket knight 1.5x fast, sim RARE): a long gold tail streams behind the knight while it
 * lasts, so the ride reads as the comet's, not a plain rocket.
 */
export function drawCometRide(gs: GameScene, runner: ThrowRunner | null): void {
  if (runner === null || gs.phase.kind !== 'flight') return;
  const s = runner.state as unknown as { form: string | null; formSpeed?: number; formLeft: number };
  if (s.form !== 'rocket' || (s.formSpeed ?? 1) < 1.45) return;
  const c = gs.camera;
  const T = gs.worldT();
  const g = gs.gfx;
  const pos = runner.position();
  const x = c.sx(pos.x) + gs.shake.x;
  const y = c.sy(pos.y) + gs.shake.y;
  const now = gs.time.now;
  const ang = Math.atan2(runner.state.vy, runner.state.vx);
  const bx = -Math.cos(ang);
  const by = Math.sin(ang);
  fillDisc(g.fillStyle(GOLD, 0.16), x, y, 16 * T);
  for (let i = 0; i < 34; i++) {
    const ph = gs.fx.reducedMotion ? i / 34 : ((now / 380 + i / 34) % 1);
    const d = (8 + 170 * ph) * T;
    const wob = Math.sin(ph * 7 + i * 2.1) * (2 + 12 * ph) * T;
    const sx = x + bx * d - by * wob;
    const sy = y + by * d + bx * wob;
    const sz = Math.max(1, (6 - 4.5 * ph) * T);
    g.fillStyle(i % 4 === 0 ? 0xffffff : i % 2 === 0 ? GOLD : GOLD_LIGHT, Math.min(1, 1.3 * (1 - ph))).fillRect(Math.round(sx - sz / 2), Math.round(sy - sz / 2), Math.ceil(sz), Math.ceil(sz));
  }
}
