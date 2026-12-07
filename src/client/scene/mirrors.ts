import * as Phaser from 'phaser';
import { MIRROR } from '../../shared/sim/tuning';
import { biomeAt, zoneOrder } from '../../shared/sim/zones';
import type { GameScene } from './GameScene';
import type { ThrowRunner } from './runner';

/**
 * Mirror crystals (sim MIRROR, art art/gba/mirror.ts): the Crystal Canyon's
 * landmark that acts. Each is a tall teal crystal with a polished mirror face;
 * a glint sweeps down the face and crystal motes drift around it while it is
 * unused, so the player sees it before flying in. When he bounces off it the
 * face flashes white, two rings of light open from the face, and shards of
 * light spray off along his new line. Spent, it dims. The sound is in
 * sounds.ts (`mirror`). Nothing shakes the camera.
 */

const SHEET = 'mirror';
/** The rings open over RING_S and the shards fly for SHARD_S (s). */
const RING_S = 0.45;
const SHARD_S = 0.6;
const MOTES = 5;

type MirrorState = {
  imgs: Map<number, Phaser.GameObjects.Image>;
  /** The motes over unused mirrors, behind the action. */
  motes: Phaser.GameObjects.Graphics;
  /** The bounce's rings and shards, in front of the crystal. */
  flash: Phaser.GameObjects.Graphics;
  /** The bounce this throw: scene time (ms), by the mirror's index. */
  hits: Map<number, number>;
  /** Bounces forced by the dev capture hook (window.__moe.mirrorBounce), with no throw running. */
  forced: Map<number, number>;
};

const STATE = new WeakMap<GameScene, MirrorState>();

/** Sets up the mirror layer and listens for bounces. Call once in create(). */
export function installMirrors(gs: GameScene): void {
  const st: MirrorState = {
    imgs: new Map(),
    motes: gs.add.graphics().setDepth(0.17),
    flash: gs.add.graphics().setDepth(1.15),
    hits: new Map(),
    forced: new Map(),
  };
  STATE.set(gs, st);
  gs.bus.on('sim', (e) => {
    if (e.type === 'mirror') st.hits.set(e.mirror, gs.time.now);
  });
  gs.bus.on('phaseChanged', (e) => {
    if (e.to === 'angle' || e.to === 'fire') {
      st.hits.clear();
      st.forced.clear();
    }
  });
}

/** Dev capture hook: bounces off mirror i now, as if he hit it (scripts/zone-shots.ts). */
export function forceMirrorBounce(gs: GameScene, i: number): void {
  STATE.get(gs)?.forced.set(i, gs.time.now);
}

/** The mirrors in view: the crystal, its motes while unused, and the flash after a bounce. */
export function drawMirrors(gs: GameScene, runner: ThrowRunner | null): void {
  const st = STATE.get(gs);
  if (st === undefined) return;
  const mirrors = gs.field.mirrors ?? [];
  st.motes.clear();
  st.flash.clear();
  drawTwinkles(gs, st.motes, runner);
  if (mirrors.length === 0) return;
  const c = gs.camera;
  const T = gs.worldT();
  const u = Math.max(1, Math.round(T));
  const [left, right] = c.visibleX();
  const pts = gs.art.sheet(SHEET).points;
  const ground = (pts.ground as number | undefined) ?? 90;
  const faceRow = (pts.face as number | undefined) ?? 46;
  const now = gs.time.now;
  const calm = gs.fx.reducedMotion;
  const shown = new Set<number>();
  mirrors.forEach((m, i) => {
    if (m.x < left - 6 || m.x > right + 6) return;
    shown.add(i);
    const forced = st.forced.get(i);
    const used = runner?.state.mirrorUsed[i] === true || forced !== undefined;
    const hit = st.hits.get(i) ?? forced;
    const age = hit === undefined ? Infinity : (now - hit) / 1000;
    const len = gs.art.length(SHEET, 'bounce');
    const anim = !used ? 'idle' : age * 60 < len ? 'bounce' : 'spent';
    const tick = anim === 'bounce' ? age * 60 : calm ? 0 : now / (1000 / 60) + i * 37;
    let img = st.imgs.get(i);
    if (img === undefined) {
      img = gs.add.image(0, 0, gs.art.texture(SHEET), gs.art.index(SHEET, 'idle', 0)).setDepth(0.19);
      st.imgs.set(i, img);
    }
    const key = gs.art.frame(SHEET, anim, tick, anim !== 'bounce');
    const sz = gs.art.size(SHEET, key);
    const sx = c.sx(m.x) + gs.shake.x;
    const gy = c.sy(gs.groundH(m.x)) + gs.shake.y;
    img.setVisible(true).setTexture(gs.art.texture(SHEET), key).setScale(T / gs.art.upscaleOf(SHEET)).setOrigin(0.5, ground / sz.h).setPosition(Math.round(sx), Math.round(gy));
    const top = MIRROR.height * c.scale;
    const half = MIRROR.hw * c.scale;
    if (!used) {
      if (!calm)
        // Crystal motes drifting up around it and winking out near its tip, so its reach shows.
        for (let k = 0; k < MOTES; k++) {
          const p = (((now / 2300 + k / MOTES + i * 0.41) % 1) + 1) % 1;
          const side = k % 2 === 0 ? -1 : 1;
          const x = sx + side * half * (1.1 + 0.3 * Math.sin(now / 500 + k)) + Math.sin(now / 340 + k * 2) * u;
          const col = k === 2 ? 0xffb4e4 : p < 0.5 ? 0xa6fbe8 : 0x36d1bd;
          st.motes.fillStyle(col, 0.9 * (1 - p * 0.7)).fillRect(Math.round(x), Math.round(gy - p * top), u, u);
        }
    } else if (!calm && age < Math.max(RING_S, SHARD_S)) drawFlash(st.flash, sx, gy - (ground - faceRow) * T, top, half, age, T, i);
  });
  for (const [i, img] of st.imgs) if (!shown.has(i)) img.setVisible(false);
}

/** The bounce: two rings of light opening from the face, and shards of light spraying off up and forward. */
function drawFlash(g: Phaser.GameObjects.Graphics, x: number, y: number, top: number, half: number, age: number, T: number, salt: number): void {
  const u = Math.max(1, Math.round(T));
  if (age < RING_S) {
    const a = age / RING_S;
    for (const [k, col] of [
      [1, 0xffffff],
      [0.65, 0xa6fbe8],
    ] as const) {
      const r = (half * 1.2 + top * 0.5 * a) * k;
      const n = 20;
      for (let j = 0; j < n; j++) {
        const t = (j / n) * Math.PI * 2;
        g.fillStyle(col, 1 - a).fillRect(Math.round(x + Math.cos(t) * r), Math.round(y + Math.sin(t) * r * 0.8), u * 2, u * 2);
      }
    }
  }
  if (age < SHARD_S) {
    const a = age / SHARD_S;
    for (let j = 0; j < 9; j++) {
      const ang = -0.2 - (j / 8) * 1.2 + Math.sin(j * 7.3 + salt) * 0.1;
      const d = top * (0.2 + a * (0.6 + (j % 3) * 0.15));
      const s = Math.max(u, Math.round((1 - a) * 3) * u);
      g.fillStyle(j % 4 === 0 ? 0xffb4e4 : j % 2 === 0 ? 0xffffff : 0x36d1bd, 1 - a * 0.8).fillRect(Math.round(x + Math.cos(ang) * d), Math.round(y + Math.sin(ang) * d), s, s);
    }
  }
}

/** Twinkles over the Crystal Canyon's mid plane: one every TWINKLE_M (mid-plane metres), each a slow 2.6 s wink. */
const TWINKLE_M = 7;
const TWINKLE_S = 2.6;
/** The mid plane's parallax (zones.json, world.ts). */
const MID_P = 0.6;

/**
 * Slow sparkle pixels in the Crystal Canyon (advisor, 2026-11-19: a few small sparkles that twinkle slowly): four-point
 * stars on the mid plane, seeded by place, each winking up and out once per TWINKLE_S at its own phase. They stay
 * behind the action (depth under the bombs) and none shows near the knight. Off with reduced motion.
 */
function drawTwinkles(gs: GameScene, g: Phaser.GameObjects.Graphics, runner: ThrowRunner | null): void {
  if (gs.fx.reducedMotion) return;
  const c = gs.camera;
  const order = zoneOrder(gs.field.day);
  const [left, right] = c.visibleX();
  if (biomeAt(order, left) !== 'crystal' && biomeAt(order, right) !== 'crystal') return;
  const W = gs.scale.width;
  const u = Math.max(1, Math.round(gs.worldT()));
  const baseX = c.sx(c.x);
  const gy = c.sy(gs.groundH(c.x)) + gs.shake.y;
  const k = runner !== null && gs.phase.kind === 'flight' ? gs.sKnight.getBounds() : null;
  const now = gs.time.now / 1000;
  // Mid-plane metres in view: a screen x maps back by the parallax.
  const midOf = (sx: number): number => c.x + (sx - baseX) / (c.scale * MID_P);
  for (let j = Math.floor(midOf(0) / TWINKLE_M) - 1; j <= Math.ceil(midOf(W) / TWINKLE_M) + 1; j++) {
    const h1 = hash2(j, 911);
    const h2 = hash2(j, 912);
    const mx = (j + h1 * 0.8) * TWINKLE_M;
    if (biomeAt(order, c.x + (mx - c.x) * MID_P) !== 'crystal') continue;
    const p = (((now / TWINKLE_S + h2) % 1) + 1) % 1;
    if (p > 0.3) continue;
    const a = Math.sin((p / 0.3) * Math.PI);
    const x = Math.round(baseX + (mx - c.x) * c.scale * MID_P + gs.shake.x * MID_P);
    const y = Math.round(gy - (3 + hash2(j, 913) * 9) * c.scale * MID_P);
    if (k !== null && Math.abs(x - k.centerX) < k.width * 1.5 && Math.abs(y - k.centerY) < k.height * 1.5) continue;
    const col = h1 < 0.25 ? 0xffb4e4 : 0xe6fff6;
    g.fillStyle(col, a).fillRect(x, y, u, u);
    if (a > 0.6) g.fillStyle(col, a * 0.7).fillRect(x - u, y, u, u).fillRect(x + u, y, u, u).fillRect(x, y - u, u, u).fillRect(x, y + u, u, u);
  }
}

/** Seeded 0..1 from two integers (no Math.random). */
function hash2(a: number, b: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
