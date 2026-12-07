import * as Phaser from 'phaser';
import { VENT } from '../../shared/sim/tuning';
import type { GameScene } from './GameScene';
import type { ThrowRunner } from './runner';

/**
 * Lava vents (sim VENT, art art/gba/vent.ts): the Ember Foothills' landmark
 * that acts. Each vent is a little basalt cone with a flame flickering from
 * its mouth; embers climb from it to the column's top (VENT.height), so the
 * player sees where it reaches before flying in. When he crosses the column
 * it blows: a jet of fire with a white-hot core shoots up to the column's top,
 * holds, flickers and sinks back, throwing off flame tongues and soot puffs.
 * Spent, it smoulders. The sound is in sounds.ts (`vent`). Nothing shakes the
 * camera.
 */

const SHEET = 'vent';
/** The jet: up in RISE_S, full until HOLD_S, down by FALL_S (s). */
const RISE_S = 0.12;
const HOLD_S = 0.32;
const FALL_S = 0.75;
/** Embers climbing an unused vent's column. */
const EMBERS = 7;

type VentState = {
  imgs: Map<number, Phaser.GameObjects.Image>;
  /** The embers over unused vents. */
  heat: Phaser.GameObjects.Graphics;
  /** The blast's fire jet and soot puffs, in front of the vent. */
  fire: Phaser.GameObjects.Graphics;
  /** The last blow this throw: scene time (ms) and the vent's index. */
  blows: Map<number, number>;
  /** Blows forced by the dev capture hook (window.__moe.ventBlow), with no throw running. */
  forced: Map<number, number>;
};

const STATE = new WeakMap<GameScene, VentState>();

/** Sets up the vent layer and listens for blows. Call once in create(). */
export function installVents(gs: GameScene): void {
  const st: VentState = {
    imgs: new Map(),
    heat: gs.add.graphics().setDepth(0.17),
    fire: gs.add.graphics().setDepth(1.15),
    blows: new Map(),
    forced: new Map(),
  };
  STATE.set(gs, st);
  gs.bus.on('sim', (e) => {
    if (e.type === 'vent') st.blows.set(e.vent, gs.time.now);
  });
  gs.bus.on('phaseChanged', (e) => {
    if (e.to === 'angle' || e.to === 'fire') {
      st.blows.clear();
      st.forced.clear();
    }
  });
}

/** Dev capture hook: blows vent i now, as if he crossed it (scripts/zone-shots.ts). */
export function forceVentBlow(gs: GameScene, i: number): void {
  STATE.get(gs)?.forced.set(i, gs.time.now);
}

/** The vents in view: the cone, its climbing embers while unused, and the fire jet after a blow. */
export function drawVents(gs: GameScene, runner: ThrowRunner | null): void {
  const st = STATE.get(gs);
  if (st === undefined) return;
  const vents = gs.field.vents ?? [];
  st.heat.clear();
  st.fire.clear();
  if (vents.length === 0) return;
  const c = gs.camera;
  const T = gs.worldT();
  const u = Math.max(1, Math.round(T));
  const [left, right] = c.visibleX();
  const pts = gs.art.sheet(SHEET).points;
  const ground = (pts.ground as number | undefined) ?? 30;
  const mouth = (pts.mouth as number | undefined) ?? 14;
  const now = gs.time.now;
  const calm = gs.fx.reducedMotion;
  const shown = new Set<number>();
  vents.forEach((v, i) => {
    if (v.x < left - 6 || v.x > right + 6) return;
    shown.add(i);
    const forced = st.forced.get(i);
    const used = runner?.state.ventUsed[i] === true || forced !== undefined;
    const blew = st.blows.get(i) ?? forced;
    const age = blew === undefined ? Infinity : (now - blew) / 1000;
    const blowLen = gs.art.length(SHEET, 'blow');
    const anim = !used ? 'idle' : age * 60 < blowLen ? 'blow' : 'spent';
    const tick = anim === 'blow' ? age * 60 : calm ? 0 : now / (1000 / 60) + i * 29;
    let img = st.imgs.get(i);
    if (img === undefined) {
      img = gs.add.image(0, 0, gs.art.texture(SHEET), gs.art.index(SHEET, 'idle', 0)).setDepth(0.19);
      st.imgs.set(i, img);
    }
    const key = gs.art.frame(SHEET, anim, tick, anim !== 'blow');
    const sz = gs.art.size(SHEET, key);
    const sx = c.sx(v.x) + gs.shake.x;
    const gy = c.sy(gs.groundH(v.x)) + gs.shake.y;
    img.setVisible(true).setTexture(gs.art.texture(SHEET), key).setScale(T / gs.art.upscaleOf(SHEET)).setOrigin(0.5, ground / sz.h).setPosition(Math.round(sx), Math.round(gy));
    const my = gy - (ground - mouth) * T;
    const top = VENT.height * c.scale;
    const half = VENT.hw * c.scale;
    if (!used) {
      if (!calm)
        // Embers climbing the column: hot pixels that rise with a little sway and go out near its top, so its reach shows.
        for (let k = 0; k < EMBERS; k++) {
          const p = (((now / 1700 + k / EMBERS + i * 0.37) % 1) + 1) % 1;
          const seed = Math.floor(now / 1700 + k / EMBERS) * 1.7 + k * 2.3 + i;
          const x = sx + Math.sin(seed) * half * 0.5 + Math.sin(now / 300 + k) * u;
          const big = p < 0.35 && k % 2 === 0 ? 2 : 1;
          st.heat.fillStyle(p < 0.3 ? 0xfff9b2 : p < 0.65 ? 0xffb726 : 0xfa5119, 0.95 * (1 - p * 0.8)).fillRect(Math.round(x), Math.round(my - p * top), u * big, u * big);
        }
    } else if (age < FALL_S + 1.4 && !calm) drawBlow(st.fire, sx, my, top, half, age, T, now);
  });
  for (const [i, img] of st.imgs) if (!shown.has(i)) img.setVisible(false);
}

/** Seeded 0..1 from two integers (flicker that does not need Math.random). */
function hash2(a: number, b: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * The blast: a jet of fire from the mouth to the column's top. Four nested
 * layers (red, orange, yellow, a white-hot core), each a stack of pixel rows
 * whose widths flicker every 50 ms; a flared foot at the mouth; flame tongues
 * that break off the tip and rise; then soot puffs that climb and fade.
 */
function drawBlow(g: Phaser.GameObjects.Graphics, sx: number, my: number, top: number, half: number, age: number, T: number, now: number): void {
  const beat = Math.floor(now / 50);
  if (age < FALL_S) {
    const k = age < RISE_S ? age / RISE_S : age < HOLD_S ? 1 : 1 - ((age - HOLD_S) / (FALL_S - HOLD_S)) ** 1.5;
    const h = top * Math.max(0, k);
    const rows = Math.max(1, Math.round(h / T));
    const layers: [number, number, number][] = [
      [0xcc1f3c, 1.15, 1],
      [0xfa5119, 0.95, 0.97],
      [0xffb726, 0.62, 0.9],
      [0xfff9b2, 0.32, 0.8],
    ];
    for (const [col, w0, reach] of layers) {
      const n = Math.max(1, Math.round(rows * reach));
      for (let r = 0; r < n; r++) {
        const f = r / n;
        const flare = r < 3 ? (3 - r) * 0.18 : 0;
        const jit = (hash2(r, beat) - 0.5) * 0.35;
        const w = Math.max(T, Math.round((half * 2 * w0 * (1 - f * 0.55 + flare + jit)) / T) * T);
        const lean = Math.round(Math.sin(now / 90 + r * 0.25) * f * 1.5) * T;
        g.fillStyle(col, 1).fillRect(Math.round(sx - w / 2 + lean), Math.round(my - (r + 1) * T), w, Math.ceil(T));
      }
    }
    // Flame tongues off the tip: blobs that rise past it and shrink.
    for (let j = 0; j < 3; j++) {
      const p = ((now / 260 + j / 3) % 1 + 1) % 1;
      const s = Math.max(1, Math.round((1 - p) * half * 0.45 / T)) * T;
      const x = sx + (hash2(j, Math.floor(now / 260 + j / 3)) - 0.5) * half;
      g.fillStyle(p < 0.4 ? 0xffb726 : 0xfa5119, 1).fillRect(Math.round(x - s / 2), Math.round(my - h - p * top * 0.25 - s), s, s);
    }
  }
  // Soot puffs: square clumps that climb from the tip, grow, and fade.
  for (let k = 0; k < 5; k++) {
    const a = (age - 0.2 - k * 0.12) / 1.3;
    if (a < 0 || a >= 1) continue;
    const e = 1 - (1 - a) * (1 - a);
    const s = Math.round((half * (0.5 + e * 0.8)) / T) * T;
    const x = sx + (hash2(k, 7) - 0.5) * half * 1.4 + e * half * 0.6;
    const y = my - top * (0.75 + e * 0.5);
    g.fillStyle(a < 0.35 ? 0x5c3a48 : 0x916660, 0.85 * (1 - a)).fillRect(Math.round(x - s / 2), Math.round(y - s / 2), s, s);
    g.fillStyle(0x3a2436, 0.6 * (1 - a)).fillRect(Math.round(x - s / 2), Math.round(y + s / 2 - T), s, T);
  }
}
