import * as Phaser from 'phaser';
import { biomeAt, zoneOrder } from '../../shared/sim/zones';
import { isSky } from '../../shared/sim/sky';
import { bandTop, rightSlot } from './sky';
import type { CameraTarget } from './camera';
import type { GameScene } from './GameScene';
import type { ThrowRunner } from './runner';
import { fillDisc } from './shared';
import { quality } from '../quality';
import { groupInt } from '../../shared/format';

/**
 * Lava lakes (sim LAVA, art/gba/lava.ts): the pools in the ground, their heat
 * shimmer and embers, the splash when he hits one, and the comic burn: he is
 * singed black for a moment, screams, and smoke puffs from his bottom as he
 * shoots up. The sound is in sounds.ts (`lava`). All motion is calm; the
 * splash is the only sharp thing, and nothing shakes the camera.
 *
 * Review 5 (r5-06: "a dark speck goes up"): the burn is a beat of its own.
 * The camera eases in on him for about 0.6 s (lavaFocus; it is often at its
 * closest zoom already, so time also slows to 0.45 for 0.6 s), he grows to 1.3
 * times his size in a squash and stretch, a flame column and two smoke rings
 * rise twice his height over the pool, the smoke trail lasts 1.5 s, and
 * "YOWCH!" pops beside him in the combo word's style. Right-edge cards keep
 * off his box while the beat runs (reserveBurnSlot), and the sky card above
 * steps aside (burnDodgeX).
 */

const SHEET = 'lava';
/** How long he stays sooty after a burn (ms), and how long the smoke puffs come from his bottom. */
const SINGE_MS = 1600;
const SMOKE_MS = 1500;
/** Each smoke puff's life (ms). */
const PUFF_MS = 1000;
/** The camera's close-in on a burn (s): in, then out, over FOCUS_S in all. */
const FOCUS_S = 0.95;
const FOCUS_IN = 0.25;
const FOCUS_OUT = 0.4;
/** The burn beat (s): the size pop, the word, and the card rule last this long. */
const BEAT_S = 1.1;
/** The flame column and the smoke rings rise this high over the pool (m): twice the knight's 3 m. */
const PLUME_M = 6;
/** The scream pose after a burn (s of flight time). */
const SCREAM_S = 0.55;
/** The heat haze column over a pool: its height (m) and the soft bands it is drawn with. */
const HAZE_M = 2.6;
const HAZE_BANDS = 16;

type Puff = { x: number; y: number; t0: number; dx: number };

type LavaState = {
  pools: Map<number, Phaser.GameObjects.Image>;
  splash: Phaser.GameObjects.Image;
  gfx: Phaser.GameObjects.Graphics;
  /** The heat haze columns, added on (light, never a muddy brown over the grass). */
  haze: Phaser.GameObjects.Graphics;
  /** The last burn: scene time (ms), flight time (s), and the pool's centre x; null when none this throw. */
  burn: { at: number; t: number; x: number } | null;
  puffs: Puff[];
  lastPuff: number;
  /** "YOWCH!": the burn's word, in the combo word's style. */
  word: Phaser.GameObjects.Text;
};

const STATE = new WeakMap<GameScene, LavaState>();

function stateOf(gs: GameScene): LavaState {
  const s = STATE.get(gs);
  if (s === undefined) throw new Error('installLava was not called');
  return s;
}

/** Sets up the lava layer and listens for burns. Call once in create(). */
export function installLava(gs: GameScene): void {
  const st: LavaState = {
    pools: new Map(),
    splash: gs.add.image(0, 0, gs.art.texture(SHEET), gs.art.index(SHEET, 'splash', 0)).setDepth(1.16).setVisible(false),
    // Above the slick sheen, below the bombs: the shimmer and embers stay behind the action.
    gfx: gs.add.graphics().setDepth(0.17),
    haze: gs.add.graphics().setDepth(0.17).setBlendMode(Phaser.BlendModes.ADD),
    burn: null,
    puffs: [],
    lastPuff: 0,
    word: gs.add
      .text(0, 0, 'YOWCH!', { fontFamily: '"Pixelify Sans", monospace', fontSize: '48px', fontStyle: '700', color: '#fa5119', stroke: '#1b192e', strokeThickness: 10 })
      .setOrigin(0.5, 0.5)
      .setDepth(4.4)
      .setVisible(false),
  };
  STATE.set(gs, st);
  gs.bus.on('sim', (e) => {
    if (e.type !== 'lava') return;
    const l = gs.field.lavas?.[e.lava];
    const t = gs.phase.kind === 'flight' ? gs.phase.t : 0;
    st.burn = { at: gs.time.now, t, x: l === undefined ? e.x : (l.x0 + l.x1) / 2 };
    st.lastPuff = 0;
    // The camera is already at its closest zoom in most flights (zoom 1.0 never magnifies the art), so the beat
    // also slows time a little, eased, for 0.6 s: the splash, the scream, and the size pop read (off with reduced motion).
    gs.fx.slowTo(0.45, 600);
  });
  gs.bus.on('phaseChanged', (e) => {
    // A new aim clears the last throw's burn.
    if (e.to === 'angle' || e.to === 'fire') {
      st.burn = null;
      st.puffs = [];
      st.splash.setVisible(false);
      st.word.setVisible(false);
    }
  });
}

/** The look of a pool: frost caps on the Frost Ridge, plain dark rock elsewhere. */
function lookAt(gs: GameScene, x: number): 'stone' | 'frost' {
  return biomeAt(zoneOrder(gs.field.day), x) === 'ridge' ? 'frost' : 'stone';
}

/** The drawn width nearest a pool's width in art px (8 per metre). */
function widthFor(gs: GameScene, metres: number): number {
  const pts = gs.art.sheet(SHEET).points;
  const widths = ((pts.poolWidths ?? pts.widths) as number[] | undefined) ?? [32];
  const px = metres * 8;
  return widths.reduce((best, w) => (Math.abs(w - px) < Math.abs(best - px) ? w : best), widths[0] ?? 32);
}

/**
 * The pools in view, each on the ground under its middle (the generator puts
 * them on level ground), with a slow heat shimmer and a rare ember above.
 */
export function drawLava(gs: GameScene): void {
  const st = stateOf(gs);
  const c = gs.camera;
  const g = st.gfx;
  g.clear();
  const hz = st.haze;
  hz.clear();
  const T = gs.worldT();
  const u = Math.max(1, Math.round(T));
  const [left, right] = c.visibleX();
  const lavas = gs.field.lavas ?? [];
  const ground = (gs.art.sheet(SHEET).points.ground as number | undefined) ?? 8;
  const now = gs.time.now;
  const calm = gs.fx.reducedMotion;
  const shown = new Set<number>();
  lavas.forEach((l, i) => {
    if (l.x1 < left - 4 || l.x0 > right + 4) return;
    shown.add(i);
    const mid = (l.x0 + l.x1) / 2;
    const anim = `${lookAt(gs, mid)}-${widthFor(gs, l.x1 - l.x0)}`;
    let img = st.pools.get(i);
    if (img === undefined) {
      img = gs.add.image(0, 0, gs.art.texture(SHEET), gs.art.index(SHEET, anim, 0)).setDepth(0.18);
      st.pools.set(i, img);
    }
    // Each pool simmers on its own phase, so two on screen never bubble together.
    const tick = calm ? 0 : now / (1000 / 60) + i * 37;
    const key = gs.art.frame(SHEET, anim, tick);
    const sz = gs.art.size(SHEET, key);
    const sx = c.sx(mid) + gs.shake.x;
    const sy = c.sy(gs.groundH(mid)) + gs.shake.y;
    img.setVisible(true).setTexture(gs.art.texture(SHEET), key).setScale(T / gs.art.upscaleOf(SHEET)).setOrigin(0.5, ground / sz.h).setPosition(Math.round(sx), Math.round(sy));
    // A warm glow over the pool, slowly breathing: from flight zoom it reads as heat before the pixels do.
    const half = ((l.x1 - l.x0) / 2) * c.scale;
    const breath = calm ? 0 : Math.sin(now / 900 + i * 1.7) * 0.05;
    g.fillStyle(0xffb726, 0.16 + breath).fillEllipse(Math.round(sx), Math.round(sy - 3 * T), half * 2.6 + 10 * T, 16 * T);
    g.fillStyle(0xfff9b2, 0.14 + breath).fillEllipse(Math.round(sx), Math.round(sy - 1 * T), half * 1.8 + 4 * T, 7 * T);
    // The heat haze: a soft orange column that rises HAZE_M metres over the pool, narrowing and fading as it
    // goes and swaying slowly, so a pool shows from far out before its pixels can be read.
    const top = HAZE_M * c.scale;
    for (let j = 0; j < HAZE_BANDS; j++) {
      const f = j / HAZE_BANDS;
      const sway = calm ? 0 : Math.sin(now / 760 + f * 3.2 + i) * 0.35 * c.scale * f;
      const w = half * 2 * (0.8 - 0.5 * f) + 3 * T;
      const a = (0.2 + breath) * (1 - f);
      hz.fillStyle(f < 0.3 ? 0xfa5119 : 0xd97d21, a).fillEllipse(Math.round(sx + sway), Math.round(sy - 2 * T - f * top), w, (top / HAZE_BANDS) * 2.4);
    }
    if (calm) return;
    // The heat shimmer: three faint, wavering cream strokes rising and fading over the pool.
    for (let k = 0; k < 3; k++) {
      const p = ((now / 1700 + k / 3 + i * 0.29) % 1 + 1) % 1;
      const y = sy - (3 + p * 16) * T;
      const x = sx + (k - 1) * half * 0.55 + Math.sin(now / 420 + k * 2.1 + i) * 2 * T;
      const w = (5 - p * 2) * T;
      g.fillStyle(0xfff9b2, 0.28 * (1 - p) * Math.min(1, p * 5)).fillRect(Math.round(x - w / 2), Math.round(y), Math.round(w), u);
    }
    // An ember now and then: one hot pixel that rises a little way and goes out.
    const e = ((now / 2300 + i * 0.47) % 1 + 1) % 1;
    if (e < 0.45) {
      const q = e / 0.45;
      const ex = sx + Math.sin(i * 12.9 + Math.floor(now / 2300) * 3.7) * half * 0.6 + Math.sin(now / 300) * T;
      g.fillStyle(q < 0.6 ? 0xffb726 : 0xfa5119, 1 - q).fillRect(Math.round(ex), Math.round(sy - (2 + q * 12) * T), u, u);
    }
  });
  for (const [i, img] of st.pools) if (!shown.has(i)) img.setVisible(false);

  // The splash where he hit: once, from the lava surface.
  const b = st.burn;
  const sp = st.splash;
  if (b !== null && !calm) drawPlume(gs, g, b.x, (now - b.at) / 1000);
  if (b !== null) {
    const age = (now - b.at) / (1000 / 60);
    const len = gs.art.length(SHEET, 'splash');
    if (age < len) {
      const key = gs.art.frame(SHEET, 'splash', age, false);
      sp.setVisible(true).setTexture(gs.art.texture(SHEET), key).setScale(T / gs.art.upscaleOf(SHEET)).setOrigin(0.5, 1).setPosition(Math.round(c.sx(b.x) + gs.shake.x), Math.round(c.sy(gs.groundH(b.x)) + gs.shake.y));
    } else sp.setVisible(false);
  } else sp.setVisible(false);
}

/**
 * Over the pool after a burn: a flame column that shoots up to PLUME_M and
 * sinks back in 0.45 s, and two dark smoke rings that rise to PLUME_M,
 * widening and fading, 0.18 s apart.
 */
function drawPlume(gs: GameScene, g: Phaser.GameObjects.Graphics, x: number, age: number): void {
  const c = gs.camera;
  const T = gs.worldT();
  const sx = c.sx(x) + gs.shake.x;
  const sy = c.sy(gs.groundH(x)) + gs.shake.y;
  const tall = PLUME_M * c.scale;
  if (age < 0.45) {
    // Up fast (0.12 s), then down; three tapered layers, red outside to pale inside, in whole texels.
    const u = age < 0.12 ? age / 0.12 : 1 - (age - 0.12) / 0.33;
    const h = tall * Math.max(0, u);
    const layers: [number, number][] = [
      [0xfa5119, 1],
      [0xffb726, 0.62],
      [0xfff9b2, 0.3],
    ];
    for (const [col, k] of layers) {
      const rows = Math.max(1, Math.round((h * (0.55 + 0.45 * k)) / T));
      for (let r = 0; r < rows; r++) {
        const f = r / rows;
        const w = Math.max(1, Math.round(9 * k * (1 - f * 0.8) + (r % 3 === 0 ? 1 : 0))) * T;
        g.fillStyle(col, 1).fillRect(Math.round(sx - w / 2), Math.round(sy - (r + 1) * T), Math.round(w), Math.ceil(T));
      }
    }
  }
  for (let k = 0; k < 2; k++) {
    const a = (age - 0.08 - k * 0.18) / 1.1;
    if (a < 0 || a >= 1) continue;
    const e = 1 - (1 - a) * (1 - a);
    const y = sy - (1.5 + e * (PLUME_M - 1.5)) * c.scale;
    const rx = (0.9 + 1.5 * e) * c.scale;
    g.lineStyle(Math.max(1, Math.round((3 - 2 * a) * T)), a < 0.4 ? 0x504b6b : 0x7a7d99, 0.85 * (1 - a)).strokeEllipse(Math.round(sx), Math.round(y), rx * 2, rx * 0.8);
  }
}

/**
 * The camera's close-in on a burn (follow.ts flightTarget asks after the
 * record focus): the view eases in to the closest zoom with him near the
 * centre for FOCUS_S, in over FOCUS_IN and out over FOCUS_OUT; null otherwise.
 */
export function lavaFocus(gs: GameScene, base: CameraTarget, pos: { x: number; y: number }): CameraTarget | null {
  const b = STATE.get(gs)?.burn ?? null;
  if (b === null || gs.fx.reducedMotion || gs.phase.kind !== 'flight') return null;
  const age = (gs.time.now - b.at) / 1000;
  if (age >= FOCUS_S) return null;
  const f = Math.max(0, Math.min(1, age / FOCUS_IN, (FOCUS_S - age) / FOCUS_OUT));
  const e = f * f * (3 - 2 * f);
  // Between the pool and him while he is low, so the splash shares the frame; on him as he rises.
  const mx = pos.x + (b.x - pos.x) * 0.35 * (1 - Math.min(1, age / 0.5));
  return { ...base, x: base.x + (mx - base.x) * e, vx: base.vx * (1 - e), vy: base.vy * (1 - e), lead: 1 - e, ...(e > 0.05 ? { scale: 1e9 } : {}), zoomRateMax: 1.8, kx: pos.x, ky: pos.y };
}

/** Seconds since the last burn while its beat runs, else null. */
function beatAge(gs: GameScene): number | null {
  const b = STATE.get(gs)?.burn ?? null;
  if (b === null || gs.phase.kind !== 'flight') return null;
  const age = (gs.time.now - b.at) / 1000;
  return age < BEAT_S ? age : null;
}

/**
 * During the burn beat, his box (with a margin) is taken in the right-edge
 * card slots, so a card placed this frame steps past him (hudFlight.ts
 * drawEdgeMarkers calls this right after it clears the slots).
 */
export function reserveBurnSlot(gs: GameScene): void {
  if (beatAge(gs) === null || !gs.sKnight.visible) return;
  const kb = gs.sKnight.getBounds();
  const m = 8 * gs.hudT();
  // Only when he is near the right edge, where the cards are.
  if (kb.right + 40 * gs.hudT() < gs.scale.width) return;
  gs.rightSlots.push({ t: kb.top - m, b: kb.bottom + m });
}

/** During the burn beat, a top-edge card over him moves to his side (sky.ts drawSkyMarkers); else x as it is. */
export function burnDodgeX(gs: GameScene, x: number, halfW: number): number {
  if (beatAge(gs) === null || !gs.sKnight.visible) return x;
  const kb = gs.sKnight.getBounds();
  const m = 6 * gs.hudT();
  if (x + halfW < kb.left - m || x - halfW > kb.right + m) return x;
  const left = kb.left - m - halfW;
  return left - halfW > 0 ? left : kb.right + m + halfW;
}

/** The scream pose for a moment after a burn, or null (flight.ts knightFrame asks first). */
export function lavaPose(gs: GameScene, runner: ThrowRunner | null): { sheet: string; key: string } | null {
  const b = STATE.get(gs)?.burn ?? null;
  if (b === null || runner === null || gs.phase.kind !== 'flight' || runner.state.atRest) return null;
  const t = gs.phase.t - b.t;
  if (t < 0 || t > SCREAM_S) return null;
  const gags = `gags-${gs.flier}`;
  return { sheet: gags, key: gs.art.frame(gags, 'scream', gs.time.now / (1000 / 60)) };
}

/**
 * After the knight is drawn: soot over him for a moment (a dark multiply
 * that fades back to his colours), and grey smoke puffs from his bottom.
 */
export function drawLavaKnight(gs: GameScene, runner: ThrowRunner | null): void {
  const st = stateOf(gs);
  const b = st.burn;
  const now = gs.time.now;
  if (b !== null && runner !== null) {
    const age = now - b.at;
    if (age < SINGE_MS) {
      // Sooty first (dark, but his face still shows), then back to his colours over the last two thirds.
      const k = Math.max(0, (age - SINGE_MS / 3) / (SINGE_MS * (2 / 3)));
      const v = Math.round(92 + 163 * k * k);
      gs.sKnight.setTint((v << 16) | (Math.round(v * 0.92) << 8) | Math.round(v * 0.95)).setTintMode(Phaser.TintModes.MULTIPLY);
    }
    if (age < SMOKE_MS && now - st.lastPuff > 60 / quality.particles && !gs.fx.reducedMotion) {
      st.lastPuff = now;
      const p = runner.position();
      st.puffs.push({ x: p.x - 0.4, y: p.y - 1.1, t0: now, dx: (Math.sin(now) * 0.5 + 0.5) * 0.6 - 0.3 });
    }
    if (!gs.fx.reducedMotion && gs.phase.kind === 'flight') popKnight(gs, age / 1000);
  }
  drawWord(gs, st);
  st.puffs = st.puffs.filter((f) => now - f.t0 < PUFF_MS);
  if (st.puffs.length === 0) return;
  const c = gs.camera;
  const T = gs.worldT();
  for (const f of st.puffs) {
    const a = (now - f.t0) / PUFF_MS;
    const x = c.sx(f.x + f.dx * a) + gs.shake.x;
    const y = c.sy(f.y - a * 0.8) + gs.shake.y;
    const r = (2 + 4 * a) * T;
    // Soot smoke: dark and thick at first, greying as it spreads.
    fillDisc(gs.gfx.fillStyle(a < 0.35 ? 0x504b6b : 0x7a7d99, 0.75 * (1 - a)), Math.round(x), Math.round(y), r);
  }
}

/**
 * The burn's size pop: he grows to 1.3 times his size at once, squashed
 * wide for 0.08 s, stretched tall to 0.25 s, then settles and shrinks back
 * to his size by 0.9 s. His ink and light rims follow, so they stay on him.
 */
function popKnight(gs: GameScene, age: number): void {
  if (age >= 0.9) return;
  const grow = age < 0.35 ? 1.3 : 1 + 0.3 * (1 - smooth((age - 0.35) / 0.55));
  let sx = 1;
  let sy = 1;
  if (age < 0.08) {
    sx = 1.18;
    sy = 0.84;
  } else if (age < 0.25) {
    const u = Math.sin(((age - 0.08) / 0.17) * Math.PI);
    sx = 1 - 0.12 * u;
    sy = 1 + 0.16 * u;
  }
  for (const img of [gs.sKnight, ...gs.sRim, ...gs.sGlow]) if (img.visible) img.setScale(img.scaleX * grow * sx, img.scaleY * grow * sy);
}

function smooth(u: number): number {
  const v = Math.max(0, Math.min(1, u));
  return v * v * (3 - 2 * v);
}

/**
 * "YOWCH!" beside him for 0.9 s: the combo word's font, ink stroke, and a
 * small pop, at the combo word's size for a x3 step. Above him, or below
 * when there is no room; never on him.
 */
function drawWord(gs: GameScene, st: LavaState): void {
  const age = beatAge(gs);
  const w = st.word;
  if (age === null || age >= 0.9 || !gs.sKnight.visible) {
    w.setVisible(false);
    return;
  }
  const H = gs.hudT();
  const pop = gs.fx.reducedMotion ? 1 : 1 + 0.14 * Math.sin(Math.min(1, age / 0.3) * Math.PI);
  const want = 16 * H;
  w.setVisible(true)
    .setScale((want / Math.max(1, w.height)) * pop)
    .setAlpha(age > 0.65 ? 1 - (age - 0.65) / 0.25 : 1);
  const kb = gs.sKnight.getBounds();
  const m = 5 * H;
  const half = w.displayWidth / 2;
  const x = Math.max(half + 6 * H, Math.min(gs.scale.width - half - 6 * H, kb.centerX));
  const above = kb.top - m - w.displayHeight / 2;
  const y = above - w.displayHeight / 2 > gs.hudBand ? above : kb.bottom + m + w.displayHeight / 2;
  w.setPosition(Math.round(x), Math.round(y));
}

/** The edge marker's pool, 9 x 6: k ink, l and r rock, y pale lava, o lava, f deep lava, e ember. */
const LAVA_MARK = ['....e....', '.lr...lr.', 'lrryoyrrr', 'krooooork', '.kfffffk.', '..kkkkk..'];
const MARK_TONE: Readonly<Record<string, number>> = { k: 0x1b192e, l: 0xafb7c7, r: 0x7a7d99, y: 0xfff9b2, o: 0xffb726, f: 0xfa5119, e: 0xfa5119 };

/**
 * The HUD edge marker for a lava lake (hudFlight.ts drawEdgeMarkers asks
 * first): when the next thing ahead on the ground is an unused pool, its
 * marker stands in for the bomb marker, at the pool's height on the right
 * edge with the metres to it; nothing while the pool is on screen. Returns
 * true when a pool is next (the bomb marker then shows nothing).
 */
export function drawLavaMarker(gs: GameScene, g: Phaser.GameObjects.Graphics, runner: ThrowRunner, W: number, H: number, Hb: number, T: number): boolean {
  const s = runner.state;
  const lavas = gs.field.lavas ?? [];
  const li = lavas.findIndex((l, i) => l.x0 > s.x && s.lavaUsed[i] !== true);
  const l = li >= 0 ? lavas[li] : undefined;
  if (l === undefined) return false;
  const next = gs.field.objects.find((o, i) => o.x > s.x && !s.consumed[i] && !isSky(o));
  if (next !== undefined && next.x < l.x0) return false;
  const c = gs.camera;
  if (c.sx(l.x0) <= W) return true;
  const mid = (l.x0 + l.x1) / 2;
  const y = rightSlot(gs, Math.min(Hb - 14 * T, Math.max(bandTop(gs, H, 6), c.sy(gs.groundH(mid)))), 6, 14);
  if (y === null) return true;
  const x = W - 4 * T;
  g.fillStyle(0x1b192e, 0.9).fillTriangle(x + 3 * T, y, x - 1 * T, y - 3 * T, x - 1 * T, y + 3 * T);
  const k = 1.3 * T;
  const w = (LAVA_MARK[0]?.length ?? 8) * k;
  const h = LAVA_MARK.length * k;
  const cx = x - 7 * T;
  // A cream backing one cell wider all round, as the bomb marker has, so it reads on any sky.
  for (const pass of [0, 1])
    LAVA_MARK.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx] ?? '.';
        if (ch === '.') continue;
        if (pass === 0) g.fillStyle(0xfffae6, 1).fillRect(Math.round(cx - w / 2 + (rx - 1) * k), Math.round(y - h / 2 + (ry - 1) * k), Math.ceil(3 * k), Math.ceil(3 * k));
        else g.fillStyle(MARK_TONE[ch] ?? 0x1b192e, 1).fillRect(Math.round(cx - w / 2 + rx * k), Math.round(y - h / 2 + ry * k), Math.ceil(k), Math.ceil(k));
      }
    });
  gs.uiDigits.draw(`${groupInt(Math.round(l.x0 - s.x))}m`, x - 6 * T, y + 11 * T, 'small', T * 0.8);
  return true;
}
