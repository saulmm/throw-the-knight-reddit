/**
 * Fast slides read on the ground (feel pass): over SPRAY_SPEED m/s on the ground the knight throws a spray of dirt
 * and a few sparks off his back, and leaves skid marks that fade over SKID_LIFE seconds. Presentation only; reset on
 * each new throw.
 */
import type { GameScene } from './GameScene';
import type { ThrowRunner } from './runner';

const SPRAY_SPEED = 20;
const SKID_LIFE = 3;
const BITS_LIFE = 0.55;

type Bit = { x: number; y: number; vx: number; vy: number; t0: number; col: number; big: boolean };
type Skid = { x0: number; x1: number; t1: number };

let owner: ThrowRunner | null = null;
let bits: Bit[] = [];
let skids: Skid[] = [];
let lastEmit = 0;
let simNow = 0;
let seed = 7;
const rand = (): number => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

export function drawSlideFx(gs: GameScene, runner: ThrowRunner | null): void {
  if (runner !== owner) {
    owner = runner;
    bits = [];
    skids = [];
    lastEmit = 0;
  }
  // Simulation time, so bits and marks freeze with a hit-stop and with a paused capture.
  if (runner !== null) simNow = runner.state.tick / 120;
  const now = simNow;
  const c = gs.camera;
  const T = gs.worldT();
  const g = gs.gfx;
  if (runner !== null && gs.phase.kind === 'flight') {
    const s = runner.state;
    const sp = Math.abs(s.vx);
    if (s.grounded && sp > SPRAY_SPEED) {
      // Skid: extend the open mark while he keeps sliding, or start a new one.
      const last = skids[skids.length - 1];
      if (last !== undefined && now - last.t1 < 0.1 && s.x - last.x1 < 3) {
        last.x1 = s.x;
        last.t1 = now;
      } else skids.push({ x0: s.x - 0.4, x1: s.x, t1: now });
      // Spray: more bits the faster he goes; dirt up and back, sparks low and fast.
      const every = Math.max(0.01, 0.035 - (sp - SPRAY_SPEED) * 0.0006);
      if (!gs.fx.reducedMotion && now - lastEmit > every) {
        lastEmit = now;
        const gy = gs.groundH(s.x);
        for (let i = 0; i < 3; i++) {
          const spark = rand() < 0.25;
          bits.push({
            x: s.x - 0.6,
            y: gy + 0.2,
            vx: -sp * (spark ? 0.35 : 0.18) * (0.6 + 0.6 * rand()),
            vy: spark ? 2 + 3 * rand() : 4 + 6 * rand(),
            t0: now,
            col: spark ? (rand() < 0.5 ? 0xfac832 : 0xffffff) : rand() < 0.5 ? 0x8a5a34 : 0xc08a52,
            big: !spark && rand() < 0.4,
          });
        }
      }
    }
  }
  // Skid marks: a dark scuff along the surface, fading out.
  skids = skids.filter((k) => now - k.t1 < SKID_LIFE);
  for (const k of skids) {
    const a = 0.6 * (1 - (now - k.t1) / SKID_LIFE);
    const step = Math.max(0.25, 2 / Math.max(1e-6, c.scale));
    for (let m = k.x0; m < k.x1; m += step) {
      const x = Math.round(c.sx(m) + gs.shake.x);
      const y = Math.round(c.sy(gs.groundH(m)) + gs.shake.y);
      g.fillStyle(0x3a2a1e, a).fillRect(x, y - Math.round(2 * T), Math.ceil(step * c.scale) + 1, Math.max(1, Math.round(2 * T)));
    }
  }
  // Spray bits: thrown, falling, gone in about half a second.
  bits = bits.filter((b) => now - b.t0 < BITS_LIFE);
  for (const b of bits) {
    const t = now - b.t0;
    const x = b.x + b.vx * t;
    const y = Math.max(gs.groundH(x), b.y + b.vy * t - 0.5 * 30 * t * t);
    const sz = Math.max(1, Math.round(T * (b.big ? 3 : 2)));
    g.fillStyle(b.col, 1 - t / BITS_LIFE).fillRect(Math.round(c.sx(x) + gs.shake.x), Math.round(c.sy(y) + gs.shake.y) - sz, sz, sz);
  }
}
