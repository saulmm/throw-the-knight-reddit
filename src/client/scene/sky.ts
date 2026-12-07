/**
 * The sky bombs on screen (sim SKY): the gull carrying a bomb, the sky mine,
 * and the storm cloud. Each one bobs as the sim says (skyOffset), dozes while
 * he is far, wakes as he comes near, panics when he comes at it, and reacts
 * when hit: the gull's bomb blows and the sooty gull tumbles away, the mine
 * flashes and blows big, the cloud lights up and zaps him forward with a
 * bolt. Markers on the top and right edges show the sky bombs ahead that
 * the view does not hold, so the player sees what is up there.
 */
import type * as Phaser from 'phaser';
import { burnDodgeX } from './lava';
import { isSky, skyOffset } from '../../shared/sim/sky';
import { GRAVITY, OBJECTS, TAP } from '../../shared/sim/tuning';
import type { FieldObject, SimEvent, SkyKind } from '../../shared/sim/types';
import { UPSCALE } from '../gba/art';
import { MARK } from './shared';
import type { ThrowRunner } from './runner';
import { fallbackOf } from './blastFallback';
import type { GameScene } from './GameScene';
import { groupInt } from '../../shared/format';
import { stackLastFrame } from './hudStack';

export { isSky };

const SHEET: Record<SkyKind, string> = { gull: 'sky-gull', mine: 'sky-mine', cloud: 'sky-cloud', puff: 'sky-puff', geese: 'sky-geese', meteor: 'sky-meteor' };

/** When (ms) each sky bomb was hit, woke, and where the bolt and the feathers fly, for the current throw. */
const hitAt = new Map<number, number>();
const wokeAt = new Map<number, number>();
let bolts: { x: number; y: number; t0: number }[] = [];
let feathers: { x: number; y: number; vx: number; vy: number; t0: number; spin: number }[] = [];
let forRunner: ThrowRunner | null = null;

/** A new throw clears the timers and effects. */
function sync(runner: ThrowRunner | null): void {
  if (runner === forRunner) return;
  forRunner = runner;
  hitAt.clear();
  wokeAt.clear();
  bolts = [];
  feathers = [];
}

/** The sim time (ticks) for a sky bomb's bob: the throw's tick in flight, else a free clock (nothing can touch it then). */
function bobTick(gs: GameScene, runner: ThrowRunner | null): number {
  return runner !== null && gs.phase.kind === 'flight' ? runner.state.tick : (gs.time.now / 1000) * 120;
}

/** Where a sky bomb is now, in world metres. */
export function skyPos(gs: GameScene, o: FieldObject, runner: ThrowRunner | null): { x: number; y: number } {
  return { x: o.x, y: o.y + skyOffset(o, bobTick(gs, runner)) };
}

/** Reacts to the sim events of one frame: hit timers, the cloud's bolt, the gull's feathers. */
export function onSkyEvents(gs: GameScene, runner: ThrowRunner, events: readonly SimEvent[]): void {
  sync(runner);
  for (const e of events) {
    if (e.type !== 'blast') continue;
    const o = gs.field.objects[e.object];
    if (o === undefined || !isSky(o)) continue;
    hitAt.set(e.object, gs.time.now);
    if (o.kind === 'cloud') bolts.push({ x: e.x + 1, y: e.y - 0.5, t0: gs.time.now });
    if (o.kind === 'gull')
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        feathers.push({ x: e.x, y: e.y + 0.8, vx: Math.cos(a) * (4 + (i % 3) * 2), vy: Math.sin(a) * 4 + 5, t0: gs.time.now, spin: i % 2 === 0 ? 1 : -1 });
      }
  }
}

/** The blast of a sky bomb: the gull's bomb a mid air blast, the mine a big one, the cloud no fire (its bolt is drawn here). */
export function spawnSkyBoom(gs: GameScene, object: number, slam: boolean, runner: ThrowRunner | null): void {
  const o = gs.field.objects[object];
  // The storm cloud, the bouncy cloud and the geese have no fire: their own reaction is drawn.
  if (o === undefined || o.kind === 'cloud' || o.kind === 'puff' || o.kind === 'geese') {
    gs.fx.shake(o?.kind === 'cloud' ? 0.3 : 0.15);
    return;
  }
  const p = skyPos(gs, o, runner);
  const size = Math.min(3, (o.kind === 'mine' ? 2 : o.kind === 'meteor' ? 2 : 1) + (slam ? 1 : 0));
  const sheet = `blast-fire-${size}`;
  const img = gs.add.image(0, 0, gs.art.texture(sheet), gs.art.index(sheet, 'a', 0)).setDepth(1.1);
  gs.booms.push({ img, x: p.x, y: p.y, ground: false, sheet, anim: 'a', size, t0: gs.boomTicks, slam, ...fallbackOf(gs, sheet) });
  gs.rocks.push({ x: o.x, t0: gs.time.now });
}

/** The animation of a sky bomb by what the knight does, and how it is drawn (alpha and offset in metres), or null when gone. */
function skyFrame(gs: GameScene, o: FieldObject, index: number, runner: ThrowRunner | null, sheet: string): { key: string; alpha: number; dx: number; dy: number; flip?: boolean } | null {
  const tick = gs.time.now / (1000 / 60) + index * 7;
  const loop = (anim: string): string => gs.art.frame(sheet, anim, tick);
  const once = (anim: string, from: number): string => gs.art.frame(sheet, anim, (gs.time.now - from) / (1000 / 60), false);
  if (runner === null || gs.phase.kind !== 'flight') return { key: loop('sleep'), alpha: 1, dx: 0, dy: 0 };
  const s = runner.state;
  const hit = hitAt.get(index);
  if (s.consumed[index]) {
    if (hit === undefined) return null;
    const age = (gs.time.now - hit) / 1000;
    // The sooty gull tumbles up and back, then is gone; the cloud zaps, glowers, and fades; the mine is gone in its blast.
    if (o.kind === 'gull') return age < 1.4 ? { key: loop('singed'), alpha: Math.min(1, 2 * (1.4 - age)), dx: -6 * age, dy: 5 * age - 2 * age * age } : null;
    if (o.kind === 'cloud') return age < 1.6 ? { key: once('zap', hit), alpha: Math.min(1, 2 * (1.6 - age)), dx: 0, dy: 0 } : null;
    // The bouncy cloud boings, then thins away; the geese turn and fly on to the right, climbing.
    if (o.kind === 'puff') return age < 1.4 ? { key: once('boing', hit), alpha: Math.min(1, 2.5 * (1.4 - age)), dx: 0, dy: 0 } : null;
    if (o.kind === 'geese') return age < 1.6 ? { key: loop('carry'), alpha: Math.min(1, 2 * (1.6 - age)), dx: 30 * age, dy: 6 * age, flip: true } : null;
    return age < 0.1 ? { key: loop('flash'), alpha: 1, dx: 0, dy: 0 } : null;
  }
  const p = skyPos(gs, o, runner);
  const d = Math.hypot(o.x - s.x, p.y - s.y);
  const ahead = o.x - s.x;
  if (ahead < -20 || d > 55) return { key: loop('sleep'), alpha: 1, dx: 0, dy: 0 };
  if (!wokeAt.has(index)) {
    wokeAt.set(index, gs.time.now);
    gs.sfxMap.skyWake(o.kind as SkyKind, Math.max(-1, Math.min(1, (gs.camera.sx(o.x) / gs.scale.width) * 2 - 1)));
  }
  // Coming at it fast, close: panic.
  const toward = (o.x - s.x) * s.vx + (p.y - s.y) * s.vy > 0;
  if (ahead > -2 && d < 16 && toward) return { key: loop('panic'), alpha: 1, dx: 0, dy: 0 };
  const w = wokeAt.get(index) ?? gs.time.now;
  if (gs.time.now - w < (gs.art.length(sheet, 'wake') * 1000) / 60) return { key: once('wake', w), alpha: 1, dx: 0, dy: 0 };
  return { key: loop('idle'), alpha: 1, dx: 0, dy: 0 };
}

/** Draws one sky bomb, centred on its sim position (with the bob), at the world texel like every sprite. */
export function drawSky(gs: GameScene, o: FieldObject, index: number, runner: ThrowRunner | null): void {
  sync(runner);
  const kind = o.kind as SkyKind;
  const sheet = SHEET[kind];
  let img = gs.objImages.get(index);
  if (img === undefined) {
    img = gs.add.image(0, 0, gs.art.texture(sheet), gs.art.index(sheet, 'idle', 0)).setDepth(0.6).setOrigin(0.5, 0.5);
    gs.objImages.set(index, img);
  }
  const f = skyFrame(gs, o, index, runner, sheet);
  if (f === null) {
    img.setVisible(false);
    return;
  }
  const c = gs.camera;
  const p = skyPos(gs, o, runner);
  const T = gs.worldT();
  img
    .setVisible(true)
    .setAlpha(f.alpha)
    .setTexture(gs.art.texture(sheet), f.key)
    .setFlipX(f.flip === true)
    .setScale(T / UPSCALE)
    .setOrigin(0.5, 0.5)
    .setPosition(c.sx(p.x + f.dx) + gs.shake.x, c.sy(p.y + f.dy) + gs.shake.y);
}

/** The cloud's bolts (a lightning strip from the cloud along the zap) and the gull's falling feathers, in the world. */
export function drawSkyExtras(gs: GameScene, runner: ThrowRunner | null): void {
  sync(runner);
  const c = gs.camera;
  const T = gs.worldT();
  const g = gs.gfx;
  bolts = bolts.filter((b) => gs.time.now - b.t0 < 260);
  // The bolt sprites, made once per scene and reused.
  if (boltScene !== gs) {
    boltImgs.length = 0;
    boltScene = gs;
  }
  while (boltImgs.length < 2) boltImgs.push(gs.add.image(0, 0, gs.art.texture('sky-bolt'), gs.art.index('sky-bolt', 'a', 0)).setDepth(1.15).setOrigin(0, 0.5));
  boltImgs.forEach((img, i) => {
    const b = bolts[i];
    if (b === undefined) {
      img.setVisible(false);
      return;
    }
    const key = gs.art.frame('sky-bolt', 'a', (gs.time.now - b.t0) / (1000 / 60), false);
    img.setVisible(true).setTexture(gs.art.texture('sky-bolt'), key).setScale(T / UPSCALE).setRotation(-Math.atan(0.27)).setPosition(c.sx(b.x) + gs.shake.x, c.sy(b.y) + gs.shake.y);
  });
  feathers = feathers.filter((f) => gs.time.now - f.t0 < 1600);
  for (const f of feathers) {
    const t = (gs.time.now - f.t0) / 1000;
    // A feather drifts: a quick burst, then a slow swaying fall.
    const x = f.x + f.vx * (1 - Math.exp(-3 * t)) / 3 + Math.sin(t * 6 * f.spin) * 0.5;
    const y = f.y + f.vy * (1 - Math.exp(-3 * t)) / 3 - 1.5 * t;
    const a = Math.min(1, 2 * (1.6 - t));
    const sx = Math.round(c.sx(x) + gs.shake.x);
    const sy = Math.round(c.sy(y) + gs.shake.y);
    const tilt = Math.sin(t * 5 * f.spin) > 0 ? 1 : -1;
    g.fillStyle(0x3f3f61, a).fillRect(sx - 2 * T, sy - T, 4 * T, 2 * T);
    g.fillStyle(0xffffff, a).fillRect(sx - T - tilt * 0.5 * T, sy - 0.5 * T, 2.5 * T, T);
  }
}

const boltImgs: Phaser.GameObjects.Image[] = [];
let boltScene: GameScene | null = null;

/** Edge-marker icons, typed by hand: k ink, w white, o beak, b bomb, y gold, s steel, r red, g storm grey. */
const ICONS: Record<SkyKind, readonly string[]> = {
  gull: ['k.....k', 'wk...kw', '.wkwkw.', 'o.kwk..', '...k...', '..bbb..', '..bbb..'],
  mine: ['.yyyyy.', '...s...', 's.rrr.s', '.rrrrr.', 'srrrrrs', '.rrrrr.', 's.rrr.s'],
  cloud: ['...kkk...', '.kkgggkk.', 'kgggggggk', 'kgggggggk', '.kkkkkkk.', '...y.y...', '..y..y...'],
  puff: ['..kkkkk..', '.kwwwwwk.', 'kwwwwwwwk', 'kwwwwwwwk', '.kkkkkkk.', '...yyy...', '...yyy...'],
  geese: ['kk.......', 'okww.....', '.kwwkk...', '....kk...', 'kk...kk..', 'okwwkwwkk', '.kwwwwwk.'],
  meteor: ['......rr', '....rry.', '..kkry..', '.keeek..', 'keeeeek.', 'keeeeek.', '.keeek..'],
};
const ICON_COLOUR: Readonly<Record<string, number>> = { k: MARK.ink, w: 0xffffff, o: 0xffb726, b: 0x363247, y: MARK.gold, s: 0xadbdcc, r: MARK.red, g: 0x7a7d99, e: 0x9e5942 };

function drawIcon(g: Phaser.GameObjects.Graphics, rows: readonly string[], cx: number, cy: number, k: number): void {
  const w = (rows[0]?.length ?? 7) * k;
  const h = rows.length * k;
  // A cream backing one cell wider all round, so the icon reads on any sky.
  rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) if (row[rx] !== '.') g.fillStyle(0xfffae6, 1).fillRect(Math.round(cx - w / 2 + (rx - 1) * k), Math.round(cy - h / 2 + (ry - 1) * k), Math.ceil(3 * k), Math.ceil(3 * k));
  });
  rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx] ?? '.';
      if (ch === '.') continue;
      g.fillStyle(ICON_COLOUR[ch] ?? MARK.ink, 1).fillRect(Math.round(cx - w / 2 + rx * k), Math.round(cy - h / 2 + ry * k), Math.ceil(k), Math.ceil(k));
    }
  });
}

/** The highest centre y for an edge card whose top is `above` HUD texels over its centre: below the top HUD band. */
export function bandTop(gs: GameScene, H: number, above: number): number {
  return Math.max(H * 0.2, gs.hudBand + (above + 3) * gs.hudT());
}

/** CSS pixels a card keeps from the knight (review 5: cards sat on him). */
const CARD_KEEP_CSS = 40;
/** The right-edge card column: cards reach this many HUD texels in from the edge. */
const CARD_COLUMN = 26;

/**
 * A free right-edge slot for a card spanning `up` texels above and `down` below its centre, from y down: no overlap with
 * another card, the knight's keep-out, or a post's sign. Null when no slot is left above the buttons: the card hides.
 */
export function rightSlot(gs: GameScene, y: number, up: number, down: number): number | null {
  const T = gs.hudT();
  let yy = y;
  let free = false;
  for (let n = 0; n < 6; n++) {
    const hit = gs.rightSlots.find((r) => yy - up * T < r.b && yy + down * T > r.t);
    if (hit === undefined) {
      free = true;
      break;
    }
    if (hit.keep === true) gs.cardDodged = true;
    yy = hit.b + (up + 2) * T;
  }
  const css = gs.scale.width / Math.max(1, gs.canvasRect().width);
  if (!free || yy + down * T > gs.scale.height - 88 * css) {
    if (yy !== y) gs.cardDodged = true;
    return null;
  }
  gs.rightSlots.push({ t: yy - up * T, b: yy + down * T });
  gs.cardBoxes.push({ l: gs.scale.width - CARD_COLUMN * T, r: gs.scale.width, t: yy - up * T, b: yy + down * T });
  return yy;
}

/**
 * Review 5 (cards on the knight and on post numbers): the knight's box with a 40 CSS px margin, and each post sign that
 * reaches the right card column, are taken before any card is placed. drawEdgeMarkers calls this after clearing the slots.
 */
/** The dragon's box this frame (dragonRide.ts reports it; it imports this file, so not the other way round). */
let dragonKeep: { l: number; t: number; b: number; r: number } | null = null;
export function setDragonKeep(box: { l: number; t: number; b: number; r: number } | null): void {
  dragonKeep = box;
}
/** The dragon's box (last frame), for other labels to keep off it (the combo count); null with no dragon shown. */
export function dragonKeepBox(): { l: number; t: number; b: number; r: number } | null {
  return dragonKeep;
}

export function reserveKeepouts(gs: GameScene): void {
  const T = gs.hudT();
  const col = gs.scale.width - CARD_COLUMN * T;
  const m = CARD_KEEP_CSS * (gs.scale.width / Math.max(1, gs.canvasRect().width));
  if (gs.sKnight.visible) {
    const kb = gs.sKnight.getBounds();
    if (kb.right + m > col) gs.rightSlots.push({ t: kb.top - m, b: kb.bottom + m, keep: true });
  }
  for (const s of gs.signRects) if (s.r > col) gs.rightSlots.push({ t: s.t - 2 * T, b: s.b + 2 * T, keep: true });
  // The big words under the readout that reach the column (judge1: "BOOST, then hit it" ran into a "167m" card).
  for (const w of stackLastFrame(gs)) if (w.r > col) gs.rightSlots.push({ t: w.t - 2 * T, b: w.b + 2 * T, keep: true });
  // The dragon on its ride (its head and fire can reach the right edge): no card on it.
  const d = dragonKeep;
  if (d !== null && d.r + m > col) gs.rightSlots.push({ t: d.t - m, b: d.b + m, keep: true });
}

/** A top-edge card centred at x (half width halfW) steps sideways off the knight (40 CSS px) and off post signs. */
export function topDodgeX(gs: GameScene, x: number, y: number, halfW: number, halfH: number): number {
  const W = gs.scale.width;
  const m = CARD_KEEP_CSS * (W / Math.max(1, gs.canvasRect().width));
  const boxes: { l: number; r: number; t: number; b: number }[] = [...gs.signRects];
  // The big words under the readout too (judge1: the "18m" pod over FULL POWER!), with a small gap.
  const g = 2 * gs.hudT();
  for (const w of stackLastFrame(gs)) boxes.push({ l: w.l - g, r: w.r + g, t: w.t - g, b: w.b + g });
  if (gs.sKnight.visible) {
    const kb = gs.sKnight.getBounds();
    boxes.push({ l: kb.left - m, r: kb.right + m, t: kb.top - m, b: kb.bottom + m });
  }
  let xx = x;
  for (let n = 0; n < 3; n++) {
    const hit = boxes.find((b) => xx - halfW < b.r && xx + halfW > b.l && y - halfH < b.b && y + halfH > b.t);
    if (hit === undefined) return xx;
    gs.cardDodged = true;
    // To the side with more room, kept on screen.
    xx = hit.l - halfW > 0 && (hit.l > W - hit.r || hit.r + halfW > W) ? hit.l - halfW : hit.r + halfW;
  }
  return Math.min(W - halfW, Math.max(halfW, xx));
}

/**
 * HUD markers for the sky bombs ahead that the view does not hold: the next
 * two within SKY_AHEAD metres, above the top edge (an icon at the top with
 * an up arrow and the height to climb) or past the right edge (an icon at
 * the edge, at its height). A marker goes as soon as its bomb is on screen.
 */
const SKY_AHEAD = 140;
/** Metres under a sky thing that still count as able to reach it (with the apex of one push). */
const SKY_REACH_BELOW = 18;
/** Seconds for a sky marker to fade in or out. */
const SKY_FADE = 0.25;

/**
 * Whether he could plausibly reach a sky thing at height `y` now (user, 2026-11-16: "unless the user is flying, we
 * shouldn't show indications about the things in the clouds"): in flight and in the air, not in the ending, and the
 * apex of his rise plus one push (when he has a charge) comes within SKY_REACH_BELOW metres of it. On a ride: yes.
 */
export function skyReachable(gs: GameScene, runner: ThrowRunner, y: number): boolean {
  const s = runner.state;
  if (gs.phase.kind !== 'flight' || s.grounded || s.atRest || gs.finale.active) return false;
  if (s.ride > 0 || s.mount > 0) return true;
  const v = Math.max(0, s.vy) + (s.charges > 0 || s.frenzyLeft > 0 ? TAP.liftSpeed : 0);
  return y - (s.y + (v * v) / (2 * GRAVITY)) <= SKY_REACH_BELOW;
}

/** A sky marker's own layer over the HUD: drawn fresh each frame, its alpha eased toward 0 or 1 over SKY_FADE. */
export class SkyFade {
  private g: Phaser.GameObjects.Graphics | null = null;
  alpha = 0;
  /** What the marker last pointed at (an object index, or 0 for the dragon), kept while it fades out. */
  last = -1;

  layer(gs: GameScene): Phaser.GameObjects.Graphics {
    if (this.g === null || this.g.scene !== gs) this.g = gs.add.graphics().setDepth(3);
    this.g.clear();
    return this.g;
  }

  /** Moves alpha toward `want` (0 or 1) at the fade rate; returns it, and sets the layer's alpha. */
  step(gs: GameScene, want: number, cut: boolean): number {
    const dt = Math.min(0.1, gs.game.loop.delta / 1000);
    const k = gs.fx.reducedMotion ? 1 : dt / SKY_FADE;
    this.alpha = cut ? 0 : this.alpha + Math.max(-k, Math.min(k, want - this.alpha));
    this.g?.setAlpha(this.alpha);
    return this.alpha;
  }
}

const skyFade = new SkyFade();

/** Whether a sky thing is in the view now. */
function skyOnScreen(gs: GameScene, o: FieldObject, runner: ThrowRunner, W: number, H: number): boolean {
  const c = gs.camera;
  const p = skyPos(gs, o, runner);
  const sx = c.sx(p.x);
  const sy = c.sy(p.y);
  const half = OBJECTS[o.kind].shape === 'circle' ? 1.25 : 3.25;
  return sx + half * c.scale > 0 && sx - half * c.scale < W && sy > 0 && sy < H;
}

/** The next sky thing ahead that the view does not hold, within SKY_AHEAD metres, or -1. */
function nextOffscreenSky(gs: GameScene, runner: ThrowRunner, W: number, H: number): number {
  const s = runner.state;
  for (let i = 0; i < gs.field.objects.length; i++) {
    const o = gs.field.objects[i];
    if (o === undefined || !isSky(o) || s.consumed[i] || o.x <= s.x - 2) continue;
    if (o.x > s.x + SKY_AHEAD) break;
    if (!skyOnScreen(gs, o, runner, W, H)) return i;
  }
  return -1;
}

export function drawSkyMarkers(gs: GameScene, _g: Phaser.GameObjects.Graphics, runner: ThrowRunner | null, W: number, H: number): void {
  const g = skyFade.layer(gs);
  // At the aim, on the start screen and out of flight: none at all, at once.
  if (runner === null || gs.phase.kind !== 'flight' || gs.firstEver) {
    skyFade.step(gs, 0, true);
    skyFade.last = -1;
    return;
  }
  // One card at a time (review 4): the next sky thing, while he could reach it; it fades in and out.
  const i = nextOffscreenSky(gs, runner, W, H);
  const o = i >= 0 ? gs.field.objects[i] : undefined;
  const want = o !== undefined && skyReachable(gs, runner, skyPos(gs, o, runner).y) ? 1 : 0;
  if (want === 1) skyFade.last = i;
  const a = skyFade.step(gs, want, false);
  const shown = skyFade.last >= 0 ? gs.field.objects[skyFade.last] : undefined;
  if (a <= 0 || shown === undefined || runner.state.consumed[skyFade.last]) return;
  // A card fading out for a thing now in view goes at once (the thing itself is the marker then).
  if (skyFade.last !== i && skyOnScreen(gs, shown, runner, W, H)) {
    skyFade.step(gs, 0, true);
    return;
  }
  if (!drawSkyCard(gs, g, shown, runner, W, H, a)) skyFade.step(gs, 0, true);
}

/** One sky marker card: at the top edge (above the view) or the right edge (ahead); false when it has no place. */
function drawSkyCard(gs: GameScene, g: Phaser.GameObjects.Graphics, o: FieldObject, runner: ThrowRunner, W: number, H: number, alpha: number): boolean {
  const c = gs.camera;
  const T = gs.hudT();
  const s = runner.state;
  // Below the top HUD band (the readout, the charges, the zone name) and above the BOOST button.
  const top = H * 0.2;
  const rect = gs.canvasRect();
  const bottom = H - 88 * (gs.scale.width / Math.max(1, rect.width)) - 14 * T;
  const p = skyPos(gs, o, runner);
  const sx = c.sx(p.x);
  const sy = c.sy(p.y);
  const icon = ICONS[o.kind as SkyKind];
  const k = 1.7 * T;
  // A cream chip with an ink edge behind the icon and its metres, so the marker reads on any sky (review: too thin).
  const chip = (cx: number, cy: number): void => {
    g.fillStyle(MARK.ink, 0.9).fillRoundedRect(cx - 11 * T, cy - 8 * T, 22 * T, 27 * T, 4 * T);
    g.fillStyle(0xfffae6, 0.95).fillRoundedRect(cx - 10 * T, cy - 7 * T, 20 * T, 25 * T, 3 * T);
  };
  if (sy <= 0) {
    // Above: at the top, over where it is (or the right edge), with an up arrow and the climb in metres.
    let x = Math.min(W - 12 * T, Math.max(W * 0.15, sx));
    // A lava burn: the card steps off the knight rising under it (lava.ts).
    x = burnDodgeX(gs, x, 11 * T);
    const y = Math.max(top, bandTop(gs, H, 13));
    // Never on the knight or a post's sign (review 5); off the screen's sides it hides.
    x = topDodgeX(gs, x, y + 5 * T, 11 * T, 14 * T);
    if (x - 11 * T < 0 || x + 11 * T > W) return false;
    gs.cardBoxes.push({ l: x - 11 * T, r: x + 11 * T, t: y - 13 * T, b: y + 19 * T });
    chip(x, y);
    g.fillStyle(MARK.ink, 0.95).fillTriangle(x, y - 13 * T, x - 4 * T, y - 8 * T, x + 4 * T, y - 8 * T);
    drawIcon(g, icon, x, y, k);
    const climb = Math.max(0, p.y - s.y);
    gs.uiDigits.draw(`${groupInt(Math.round(climb))}m`, x, y + 13 * T, 'small', T, 1, undefined, undefined, alpha);
  } else {
    // Ahead to the right, within the view's height: on the right edge at its height, with the distance.
    const y = rightSlot(gs, Math.min(bottom, Math.max(bandTop(gs, H, 8), sy)), 8, 19);
    if (y === null) return false;
    const x = W - 4 * T;
    chip(x - 9 * T, y);
    g.fillStyle(MARK.ink, 0.95).fillTriangle(x + 3 * T, y, x - T, y - 3 * T, x - T, y + 3 * T);
    drawIcon(g, icon, x - 9 * T, y, k);
    gs.uiDigits.draw(`${groupInt(Math.round(Math.max(0, o.x - s.x)))}m`, x - 9 * T, y + 13 * T, 'small', T, 1, undefined, undefined, alpha);
  }
  return true;
}

/**
 * The flight camera's look up: with a sky bomb just ahead and above him, the
 * view's target rises part of the way toward it (eased by the distance), so
 * he sees what he is flying up into. The camera's limits still keep him in
 * view; with nothing above, the target is his own height.
 */
export function skyLookY(gs: GameScene, runner: ThrowRunner, y: number): number {
  const s = runner.state;
  let best = 0;
  for (let i = 0; i < gs.field.objects.length; i++) {
    const o = gs.field.objects[i];
    if (o === undefined || o.x < s.x - 2) continue;
    if (o.x > s.x + 32) break;
    if (!isSky(o) || s.consumed[i]) continue;
    const dy = skyPos(gs, o, runner).y - y;
    if (dy < 2 || dy > 24) continue;
    const u = Math.max(0, Math.min(1, 1 - (o.x - s.x - 4) / 28));
    best = Math.max(best, dy * 0.6 * u * u * (3 - 2 * u));
  }
  return y + best;
}
