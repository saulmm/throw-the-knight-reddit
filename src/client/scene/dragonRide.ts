/**
 * The dragon ride on screen (sim dragonRide.ts, tuning SKY_DRAGON): the big
 * friendly dragon cruising in the cloud band toward the launch, its swoop to
 * catch him, the ride with him on its back holding the horns, the fire dash,
 * and the toss. The showpiece effects (user, 2026-11-16, "with a nice
 * effect"): on boarding a soft gold ring, sparkles, a cloud poof and a short
 * eased slow motion; during the ride a rainbow wind trail, cloud puffs that
 * burst as it flies through, and drifting sparkles; at the toss a big roar
 * puff and a burst of stars. Calm motion: no shake, no full-screen flash;
 * reduced motion keeps the sprites and drops the slow motion and most particles.
 * A HUD marker shows the dragon ahead while it is off screen.
 */
import * as Phaser from 'phaser';
import { dragonAt } from '../../shared/sim/dragonRide';
import { ART_PX_PER_M, SKY_DRAGON } from '../../shared/sim/tuning';
import type { Field, SimEvent, SkyDragon, ThrowRecord } from '../../shared/sim/types';
import type { Crater } from '../../shared/sim/terrain';
import { createState, step } from '../../shared/sim/sim';
import { UPSCALE } from '../gba/art';
import { fillDisc, MARK } from './shared';
import { bandTop, rightSlot, setDragonKeep, skyReachable, SkyFade, topDodgeX } from './sky';
import { setMountBox } from './hudStack';
import type { ThrowRunner } from './runner';
import type { GameScene } from './GameScene';
import { groupInt } from '../../shared/format';

/** The dragon's sheets: the red ones on Red Dragon Day (every dragon is red that day), else the purple ones (pickSheets). */
let SHEET = 'dragon-ride';
let FRONT = 'dragon-ride-front';
function pickSheets(gs: GameScene): void {
  const red = gs.field.twist === 'redDragon';
  RED = red;
  SHEET = red ? 'dragon-ride-red' : 'dragon-ride';
  FRONT = red ? 'dragon-ride-red-front' : 'dragon-ride-front';
}
const FIRE = 'dragon-fire';
/** Depths: the trail and puffs behind the dragon, the dragon behind the knight (1.2), the near horn and sparkles in front. */
const DEPTH = { back: 1.14, body: 1.16, front: 1.21, glitter: 1.22, cruise: 0.6 } as const;
/** Sim ticks before boarding in which the dragon swoops to meet him (0.6 s of sim time). */
const SWOOP_TICKS = 72;
/** Sim ticks before the toss in which the toss animation starts (its dip). */
const TOSS_LEAD = 24;
const RAINBOW = [0xeb493b, 0xffb726, 0xfac832, 0x75c74c, 0x5584e0, 0xcc76cc];
/** Red Dragon Day's trail: a ribbon of flame and smoke, hot at the top (REVIEW-13 #7: the day's ride is the fire ride). */
const FLAME = [0xfff58c, 0xffd75a, 0xffb726, 0xfa5119, 0xd84a1b, 0x8a3a3a];
const EMBER = [0xfff58c, 0xffd75a, 0xffb726, 0xfa5119];
/** Red Dragon Day: every dragon is the red one, and its ride breathes fire throughout (sim SKY_DRAGON.redTicks, redToss). */
let RED = false;
const GOLD = 0xfac832;
const GOLD_LIGHT = 0xfff58c;
const CREAM = 0xfffae6;

/** A particle: an eased burst velocity (vx, vy) and a steady carry (ux, m/s) so it can keep up with him. */
type Bit = { kind: 'puff' | 'spark' | 'star' | 'burst'; x: number; y: number; vx: number; vy: number; ux: number; t0: number; life: number; size: number; col: number };

/** Per throw: when (ms) the ride started, the toss, where it was tossed, the trail, the particles. */
let forRunner: ThrowRunner | null = null;
let boardAt = -1;
let boardFrom: { x: number; y: number } | null = null;
let tossAt = -1;
let tossFrom = { x: 0, y: 0 };
/** His forward speed share the toss's effects and the dragon keep for a moment (m/s). */
let tossCarry = 0;
let noticeAt = -1;
let lastBeat = -1;
let lastPuff = 0;
let lastSpark = 0;
let lastEmber = 0;
let lastFlame = -1e9;
let trail: { x: number; y: number; t: number; dash: boolean }[] = [];
let bits: Bit[] = [];
let rings: { x: number; y: number; t0: number }[] = [];
let seed = 1;

/** The presentation clock (ms): 60 Hz frames, so it holds while the capture hook pauses (gs.boomTicks). */
function clock(gs: GameScene): number {
  return (gs.boomTicks * 1000) / 60;
}
/** The clock at the last draw or event, for particles made outside a draw. */
let clockNow = 0;

function rand(): number {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

function sync(runner: ThrowRunner | null): void {
  if (runner === forRunner) return;
  forRunner = runner;
  boardAt = -1;
  boardFrom = null;
  tossAt = -1;
  noticeAt = -1;
  lastBeat = -1;
  trail = [];
  bits = [];
  rings = [];
  breaths.length = 0;
  breathAt = -1e9;
}

/** The sprites, made once per scene. */
type Imgs = { body: Phaser.GameObjects.Image; front: Phaser.GameObjects.Image; fire: Phaser.GameObjects.Image; cone: Phaser.GameObjects.Image; back: Phaser.GameObjects.Graphics; glitter: Phaser.GameObjects.Graphics };
let imgs: Imgs | null = null;
let imgScene: GameScene | null = null;

/** The dragon's box on screen (its body and its fire), or null when it is not shown: the right-edge cards keep off it. */
function dragonBox(gs: GameScene): { l: number; t: number; b: number; r: number } | null {
  if (imgs === null || imgScene !== gs) return null;
  const parts = [imgs.body, imgs.front, imgs.fire].filter((i) => i.visible && i.alpha > 0.05).map((i) => i.getBounds());
  if (parts.length === 0) return null;
  return { l: Math.min(...parts.map((b) => b.left)), t: Math.min(...parts.map((b) => b.top)), b: Math.max(...parts.map((b) => b.bottom)), r: Math.max(...parts.map((b) => b.right)) };
}

function sprites(gs: GameScene): Imgs {
  if (imgs !== null && imgScene === gs) return imgs;
  imgScene = gs;
  imgs = {
    body: gs.add.image(0, 0, gs.art.texture(SHEET), gs.art.index(SHEET, 'fly', 0)).setDepth(DEPTH.cruise).setVisible(false),
    front: gs.add.image(0, 0, gs.art.texture(FRONT), gs.art.index(FRONT, 'ride', 0)).setDepth(DEPTH.front).setVisible(false),
    fire: gs.add.image(0, 0, gs.art.texture(FIRE), gs.art.index(FIRE, 'a', 0)).setDepth(DEPTH.front).setOrigin(0, 0.5).setVisible(false),
    cone: gs.add.image(0, 0, gs.art.texture(FIRE), gs.art.index(FIRE, 'down', 0)).setDepth(DEPTH.front).setOrigin(0, 0).setVisible(false),
    back: gs.add.graphics().setDepth(DEPTH.back),
    glitter: gs.add.graphics().setDepth(DEPTH.glitter),
  };
  return imgs;
}

/** The sim tick the dragon is drawn at: the throw's in flight, else a free clock (nothing can touch it then). */
function simTick(gs: GameScene, runner: ThrowRunner | null): number {
  return runner !== null && gs.phase.kind === 'flight' ? runner.state.tick : (clock(gs) / 1000) * 120;
}

/** World offset (m) of a point of the riding (right-facing) frame from the seat, the knight's centre. */
function fromSeat(gs: GameScene, px: number, py: number): { dx: number; dy: number } {
  const [sx, sy] = gs.point(SHEET, 'seat');
  return { dx: (px - sx) / ART_PX_PER_M, dy: -(py - sy) / ART_PX_PER_M };
}

/** The board event the throw will have with the inputs so far, if any (the forecast). */
/** Metres between the dragon and him within which the swoop looks ahead (it covers SWOOP_TICKS at any speed). */
const SWOOP_NEAR = 160;

function boardAhead(runner: ThrowRunner): Extract<SimEvent, { type: 'dragonBoard' }> | null {
  // Not a board on a red dragon of Red Dragon Day (a hero thing, met at the same tick): the day's dragon stays on its path.
  const evs = runner.forecast().events;
  const e = evs.find((ev) => ev.type === 'dragonBoard' && !evs.some((h) => h.type === 'hero' && h.tick === ev.tick));
  return e !== undefined && e.type === 'dragonBoard' ? e : null;
}

/** Where the cruising dragon's centre is drawn: on its path, or swooping to catch him just before he boards. */
function cruisePos(gs: GameScene, d: SkyDragon, runner: ThrowRunner | null): { x: number; y: number } {
  const tick = simTick(gs, runner);
  const p = dragonAt(d, tick);
  if (runner === null || gs.phase.kind !== 'flight') return p;
  // The swoop only matters with the dragon near him: far off, the forecast (a whole throw's sim) is not asked for
  // (perf, 2026-11-18: with the dragon every day it ran in the launch frame, about 25 ms at 6x CPU).
  if (Math.abs(p.x - runner.state.x) > SWOOP_NEAR) return p;
  const b = boardAhead(runner);
  if (b === null || tick < b.tick - SWOOP_TICKS || tick > b.tick) return p;
  // Its centre to where it will sit under him: the seat over its back.
  const c = fromSeat(gs, 32, 22);
  const u = 1 - (b.tick - tick) / SWOOP_TICKS;
  const e = u * u * (3 - 2 * u);
  return { x: p.x + (b.x + c.dx - p.x) * e, y: p.y + (b.y + c.dy - p.y) * e };
}

/** A puff of cloud: a few soft white blobs, growing and fading. */
function puff(x: number, y: number, size: number, vx: number, vy: number, life: number, ux = 0): void {
  bits.push({ kind: 'puff', x, y, vx, vy, ux, t0: clockNow, life, size, col: 0xffffff });
}

/** A cloud puff the dragon flies through: it holds, then bursts into small puffs. */
function burstCloud(x: number, y: number): void {
  bits.push({ kind: 'burst', x, y, vx: 0, vy: 0, ux: 0, t0: clockNow, life: 0.7, size: 1.6 + rand(), col: 0xffffff });
}

function spark(x: number, y: number, vx: number, vy: number, life: number, col: number, kind: 'spark' | 'star' = 'spark', ux = 0): void {
  bits.push({ kind, x, y, vx, vy, ux, t0: clockNow, life, size: 1, col });
}

/** Reacts to the sim events of one frame: the boarding showpiece, the dash, the toss. */
export function onDragonEvents(gs: GameScene, runner: ThrowRunner, events: readonly SimEvent[]): void {
  pickSheets(gs);
  sync(runner);
  clockNow = clock(gs);
  const calm = gs.fx.reducedMotion;
  for (const e of events) {
    if (e.type === 'dragonBoard') {
      boardAt = clock(gs);
      const d = gs.field.dragon;
      // Red Dragon Day: a red dragon hovering in the field (a hero thing) caught him; it glides in from where it hung.
      const hero = events.find((h) => h.type === 'hero' && h.tick === e.tick);
      const hp = hero !== undefined && hero.type === 'hero' ? gs.field.heroes?.[hero.hero] : undefined;
      boardFrom = hp !== undefined ? { x: hp.x, y: hp.y } : d === undefined ? null : cruisePos(gs, d, runner);
      seed = (Math.floor(e.x * 7) ^ 0x9e3779b9) >>> 0;
      rings.push({ x: e.x, y: e.y - 0.8, t0: clock(gs) });
      // The short eased slow motion as he lands on its back (calm: fx skips it).
      gs.fx.slowTo(0.35, 300);
      // A cloud poof hides its turn round, and sparkles fly out of the ring.
      for (let i = 0; i < (calm ? 4 : 9); i++) {
        const a = (i / 9) * Math.PI * 2;
        puff(e.x + Math.cos(a) * 2.2, e.y - 1.2 + Math.sin(a) * 1.4, 1.1 + (i % 3) * 0.35, Math.cos(a) * 3, Math.sin(a) * 2, 0.7);
      }
      for (let i = 0; i < (calm ? 4 : 12); i++) {
        const a = (i / 12) * Math.PI * 2 + 0.2;
        const sp = 7 + (i % 3) * 3;
        spark(e.x, e.y - 0.6, Math.cos(a) * sp, Math.sin(a) * sp, 0.8, i % 3 === 0 ? 0xffffff : i % 2 === 0 ? GOLD : GOLD_LIGHT);
      }
    }
    if (e.type === 'blast' && e.breath === true) {
      // The breath: a short flame from its mouth down to the bomb it sets off (drawn by drawBreaths).
      // From the tip of the drawn flame (BREATH_TIP), so the trail goes on where the cone ends.
      const m = fromSeat(gs, BREATH_TIP[0], BREATH_TIP[1]);
      breathAt = clock(gs);
      breaths.push({ mx: runner.state.x + m.dx, my: runner.state.y + m.dy, bx: e.x, by: e.y, t0: clock(gs), combo: e.combo });
    }
    if (e.type === 'dragonDash') {
      // The fire dash: a puff blown back from its mouth and a gold sparkle spray.
      const m = fromSeat(gs, 62, 19);
      for (let i = 0; i < (calm ? 2 : 5); i++) spark(e.x + m.dx, e.y + m.dy, -6 - i * 2, (i - 2) * 1.5, 0.6, i % 2 === 0 ? 0xffb726 : GOLD_LIGHT);
    }
    if (e.type === 'dragonToss') {
      tossAt = clock(gs);
      tossFrom = { x: e.x, y: e.y };
      // The big roar puff out of its mouth, and a burst of stars round him.
      const m = fromSeat(gs, 62, 15);
      // The burst rides along with him (he leaves fast), easing back behind as it fades.
      const carry = Math.max(0, runner.state.vx) * 0.75;
      for (let i = 0; i < (calm ? 3 : 7); i++) puff(e.x + m.dx + i * 0.5, e.y + m.dy + 0.8 + (i % 2) * 0.6, 1.3 + i * 0.3, 7 + i * 1.5, 2 + (i % 3), 0.9, carry * 0.7);
      for (let i = 0; i < (calm ? 5 : 14); i++) {
        const a = (i / 14) * Math.PI * 2;
        const sp = 9 + (i % 4) * 3;
        spark(e.x, e.y, Math.cos(a) * sp, Math.sin(a) * sp + 3, 1.1, i % 3 === 0 ? 0xffffff : GOLD, 'star', carry);
      }
      rings.push({ x: e.x, y: e.y, t0: clock(gs) });
      tossCarry = carry;
      if (RED) {
        // The fire toss: a fan of flame thrown forward round him, and a blast of fire under the roar.
        gs.sfxMap.dragonFireToss(Math.max(-1, Math.min(1, (gs.camera.sx(e.x) / gs.scale.width) * 2 - 1)));
        for (let i = 0; i < (calm ? 6 : 22); i++) {
          const a = -0.9 + (i / 21) * 1.8;
          const sp = 14 + (i % 5) * 4;
          spark(e.x + m.dx, e.y + m.dy, Math.cos(a) * sp, Math.sin(a) * sp + 2, 0.9 + (i % 3) * 0.2, EMBER[i % EMBER.length] ?? GOLD, i % 4 === 0 ? 'star' : 'spark', carry);
        }
      }
    }
  }
}

/** The breath flames in flight: from the mouth (world m) to the bomb, and when it started (presentation ms). */
const breaths: { mx: number; my: number; bx: number; by: number; t0: number; combo: number }[] = [];
/** A breathed blast below the screen shows as a puff at the bottom edge this long (presentation ms). */
const EDGE_MS = 650;
const BREATH_MS = 320;
/** The flame cone and the open mouth show this long after the last breath (presentation ms). */
const BREATH_SHOW = 480;
/** Where the breath cone (dragon-fire 'down') sits on the dragon sheet, and the cone's tip there (sheet px). */
const BREATH_AT: readonly [number, number] = [59, 19];
const BREATH_TIP: readonly [number, number] = [76, 40];
let breathAt = -1e9;

/** The combo step labels over the bottom-edge puffs, made as needed (a few at most). */
const edgeLabels: Phaser.GameObjects.Text[] = [];
let edgeScene: GameScene | null = null;
function edgeLabel(gs: GameScene, i: number): Phaser.GameObjects.Text {
  if (edgeScene !== gs) {
    edgeScene = gs;
    edgeLabels.length = 0;
  }
  let l = edgeLabels[i];
  if (l === undefined) {
    l = gs.add.text(0, 0, '', { fontFamily: '"Pixelify Sans", monospace', fontSize: '28px', fontStyle: '700', color: '#ffd75a', stroke: '#1b192e', strokeThickness: 7 }).setOrigin(0.5, 1).setDepth(3.03);
    edgeLabels.push(l);
  }
  return l;
}

/** The bottom of the play area in canvas px: the BOOST button's top while it shows, else the screen bottom. */
function edgeBottom(gs: GameScene): number {
  const r = gs.hud.boostRect();
  if (r === null) return gs.scale.height - 8 * gs.worldT();
  const cv = gs.canvasRect();
  return (r.top - cv.top) * (gs.scale.width / Math.max(1, cv.width));
}

/** A tapering flame from the mouth down to each breathed bomb: hot yellow at the mouth, orange to red at the bomb. */
function drawBreaths(gs: GameScene, g: Phaser.GameObjects.Graphics): void {
  const c = gs.camera;
  const T = gs.worldT();
  const now = clock(gs);
  let used = 0;
  for (let i = breaths.length - 1; i >= 0; i--) {
    const b = breaths[i];
    if (b === undefined) continue;
    const u = (now - b.t0) / BREATH_MS;
    // The bomb is below the screen (it often is: 30 to 70 m under the ride): a blast puff at the bottom edge, at its x,
    // above the BOOST button, with the combo step, so the breath's payoff is seen (advisor, 2026-11-18).
    const ue = (now - b.t0) / EDGE_MS;
    const by = c.sy(b.by) + gs.shake.y;
    const bottom = edgeBottom(gs);
    if (ue < 1 && by > bottom) {
      const x = Math.max(12 * T, Math.min(gs.scale.width - 12 * T, c.sx(b.bx) + gs.shake.x));
      const y = bottom - 6 * T;
      const pop = Math.sin(Math.min(1, ue / 0.25) * Math.PI * 0.5);
      const fadeE = ue < 0.6 ? 1 : 1 - (ue - 0.6) / 0.4;
      g.fillStyle(0xd84a1b, 0.8 * fadeE).fillCircle(x, y, (5 + 3 * pop) * T);
      g.fillStyle(0xffb726, 0.95 * fadeE).fillCircle(x, y, (3.6 + 2.4 * pop) * T);
      g.fillStyle(0xfff58c, fadeE).fillCircle(x, y, (2 + 1.2 * pop) * T);
      g.lineStyle(1.5 * T, 0xfff58c, 0.7 * fadeE).strokeCircle(x, y, (6 + 8 * ue) * T);
      if (b.combo >= 2) {
        const l = edgeLabel(gs, used++);
        l.setText(`x${b.combo}`).setScale((7 * gs.hudT()) / Math.max(1, l.height)).setPosition(Math.round(x), Math.round(y - 7 * T)).setAlpha(fadeE).setVisible(true);
      }
    }
    if (u >= 1 && ue >= 1) {
      breaths.splice(i, 1);
      continue;
    }
    if (u >= 1) continue;
    // It reaches the bomb fast (the first 30%), then fades.
    const reach = Math.min(1, u / 0.3);
    const fade = u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5;
    const n = 14;
    for (let k = 0; k <= n * reach; k++) {
      const t = k / n;
      const x = c.sx(b.mx + (b.bx - b.mx) * t) + gs.shake.x;
      const y = c.sy(b.my + (b.by - b.my) * t) + gs.shake.y;
      const r = (1.4 + 2.2 * t) * T;
      g.fillStyle(0xd84a1b, 0.85 * fade).fillCircle(x, y, r * 1.35);
      g.fillStyle(t < 0.5 ? 0xffd75a : 0xff8a2a, 0.95 * fade).fillCircle(x, y, r);
    }
  }
  for (let k = used; k < edgeLabels.length; k++) edgeLabels[k]?.setVisible(false);
}

/** Draws the dragon (cruising, riding, or flying off) and its effects in the world. */
export function drawDragon(gs: GameScene, runner: ThrowRunner | null): void {
  pickSheets(gs);
  // Last frame's box, for the right-edge cards drawn after this (one frame behind, too small to see).
  setDragonKeep(dragonBox(gs));
  // The dragon under him (last frame), for the big words (hudStack.ts laneTop).
  setMountBox('dragon', runner !== null && gs.phase.kind === 'flight' && runner.state.mount > 0 ? dragonBox(gs) : null);
  sync(runner);
  clockNow = clock(gs);
  const im = sprites(gs);
  im.back.clear();
  im.glitter.clear();
  drawBreaths(gs, im.glitter);
  const d = gs.field.dragon;
  const c = gs.camera;
  const T = gs.worldT();
  const scale = T / UPSCALE;
  const now = clock(gs);
  const calm = gs.fx.reducedMotion;
  const s = runner?.state;
  im.fire.setVisible(false);
  im.cone.setVisible(false);
  im.front.setVisible(false);
  if (d === undefined) {
    im.body.setVisible(false);
    return;
  }
  const flight = runner !== null && gs.phase.kind === 'flight';
  const mounted = flight && s !== undefined && s.mount > 0;
  const loopKey = (sheet: string, anim: string): string => gs.art.frame(sheet, anim, now / (1000 / 60));
  if (mounted && runner !== null && s !== undefined) {
    // On its back: the dragon under him, its seat at his centre, facing right.
    const pos = runner.position();
    const kx = c.sx(pos.x) + gs.shake.x;
    const ky = c.sy(pos.y) + gs.shake.y;
    const breathing = now - breathAt < BREATH_SHOW;
    // Red Dragon Day: its mouth stays open on the flame (the dash pose) between breaths down.
    const anim = s.mount <= TOSS_LEAD ? 'toss' : s.dash > 0 ? 'dash' : breathing ? 'breathe' : RED ? 'dash' : 'ride';
    const key = anim === 'toss' ? gs.art.frame(SHEET, 'toss', ((TOSS_LEAD - s.mount) / 120) * 60, false) : loopKey(SHEET, anim);
    const [seatX, seatY] = gs.point(SHEET, 'seat');
    const sz = gs.art.size(SHEET, key);
    // Just after boarding it glides in from where it caught him (0.2 s), never in a step.
    let ox = 0;
    let oy = 0;
    const since = (now - boardAt) / 1000;
    if (boardFrom !== null && since < 0.2) {
      const cc = fromSeat(gs, 32, 22);
      const u = 1 - since / 0.2;
      const e = u * u * (3 - 2 * u);
      ox = (boardFrom.x - (pos.x + cc.dx)) * e * c.scale;
      oy = -(boardFrom.y - (pos.y + cc.dy)) * e * c.scale;
    }
    im.body.setVisible(true).setFlipX(false).setDepth(DEPTH.body).setAlpha(1).setTexture(gs.art.texture(SHEET), key).setScale(scale).setOrigin(seatX / sz.w, seatY / sz.h).setPosition(kx + ox, ky + oy);
    const fkey = anim === 'toss' ? gs.art.frame(FRONT, 'toss', ((TOSS_LEAD - s.mount) / 120) * 60, false) : loopKey(FRONT, anim);
    im.front.setVisible(true).setTexture(gs.art.texture(FRONT), fkey).setScale(scale).setOrigin(seatX / sz.w, seatY / sz.h).setPosition(kx + ox, ky + oy);
    // The fire breath from its mouth in the dash; on Red Dragon Day all through the ride (not in the toss's dip).
    if (s.dash > 0 || (RED && anim !== 'toss')) {
      const fk = loopKey(FIRE, 'a');
      im.fire.setVisible(true).setTexture(gs.art.texture(FIRE), fk).setScale(scale).setPosition(kx + ox + (62 - seatX) * T, ky + oy + (19 - seatY) * T);
    }
    // The breath: a short flame cone down from the open mouth while it sets bombs off below (the trail goes on to them).
    if (anim === 'breathe') {
      const ck = gs.art.frame(FIRE, 'down', ((now - breathAt) / 1000) * 60, true);
      im.cone.setVisible(true).setTexture(gs.art.texture(FIRE), ck).setScale(scale).setPosition(kx + ox + (BREATH_AT[0] - seatX) * T, ky + oy + (BREATH_AT[1] - seatY) * T);
    }
    if (RED && anim !== 'toss') {
      // The flame's roar, one every 300 ms, and embers blown back from its mouth along his path.
      const pan = Math.max(-1, Math.min(1, (kx / gs.scale.width) * 2 - 1));
      if (now - lastFlame > 300) {
        lastFlame = now;
        gs.sfxMap.dragonFlame(pan, s.dash > 0 ? 0.9 : 0.6);
      }
      if (now - lastEmber > (calm ? 200 : 45)) {
        lastEmber = now;
        const at = fromSeat(gs, 70 + rand() * 18, 16 + rand() * 6);
        spark(pos.x + at.dx, pos.y + at.dy, -2 - rand() * 4, 1 + rand() * 3, 0.5 + rand() * 0.4, EMBER[Math.floor(rand() * EMBER.length)] ?? GOLD, 'spark', s.vx * 0.55);
      }
    }
    // Its wing beat: a whoosh on each downstroke, and puffs shed from the wing tips.
    const beat = Math.floor((now / (1000 / 60)) / 18) % 1000;
    if (beat !== lastBeat) {
      lastBeat = beat;
      if (beat % 2 === 0) gs.sfxMap.dragonWing(Math.max(-1, Math.min(1, (kx / gs.scale.width) * 2 - 1)), 0.45);
      if (!calm) {
        const w = fromSeat(gs, 22, 38);
        puff(pos.x + w.dx, pos.y + w.dy, 0.8, -4, -1.5, 0.5);
      }
    }
    // The rainbow wind trail from its tail (gold in the dash).
    const tail = fromSeat(gs, 3, 26);
    trail.push({ x: pos.x + tail.dx, y: pos.y + tail.dy, t: now, dash: s.dash > 0 });
    // Cloud puffs it bursts through, and drifting sparkles.
    if (!calm && now - lastPuff > 240) {
      lastPuff = now;
      const ahead = fromSeat(gs, 60, 14 + rand() * 20);
      burstCloud(pos.x + ahead.dx + 2 + rand() * 2, pos.y + ahead.dy);
    }
    if (now - lastSpark > (calm ? 400 : 70)) {
      lastSpark = now;
      const at = fromSeat(gs, 8 + rand() * 50, 6 + rand() * 30);
      spark(pos.x + at.dx, pos.y + at.dy, -3 - rand() * 3, 0.5 + rand() * 1.5, 0.9, rand() < 0.5 ? GOLD_LIGHT : rand() < 0.5 ? 0xffffff : 0xf5b0e4);
    }
  } else if (tossAt >= 0 && flight) {
    // Tossed: it flies off up and ahead, happy, fading after a moment.
    const t = (now - tossAt) / 1000;
    if (t > 2.6) im.body.setVisible(false);
    else {
      const cc = fromSeat(gs, 32, 22);
      // It keeps pace with him for a moment, then eases off and climbs away.
      const x = tossFrom.x + cc.dx + tossCarry * (1 - Math.exp(-1.6 * t)) / 1.6 + 18 * t;
      const y = tossFrom.y + cc.dy + 4 * t + 6 * t * t;
      const len = (gs.art.length(SHEET, 'toss') * 1000) / 60;
      const key = now - tossAt < len ? gs.art.frame(SHEET, 'toss', ((now - tossAt) / 1000) * 60, false) : loopKey(SHEET, 'ride');
      im.body.setVisible(true).setFlipX(false).setDepth(DEPTH.body).setAlpha(Math.min(1, (2.6 - t) * 1.5)).setTexture(gs.art.texture(SHEET), key).setScale(scale).setOrigin(0.5, 0.5).setPosition(c.sx(x) + gs.shake.x, c.sy(y) + gs.shake.y);
      if (now - lastPuff > 260 && !calm) {
        lastPuff = now;
        puff(x - 2, y - 1, 0.9, -3, -1, 0.5);
      }
    }
  } else if (s !== undefined && s.dragonUsed) {
    im.body.setVisible(false);
  } else {
    // Cruising toward the launch, facing left; it notices him as he comes near.
    const p = cruisePos(gs, d, runner);
    const [left, right] = c.visibleX();
    if (p.x < left - 12 || p.x > right + 12) {
      im.body.setVisible(false);
    } else {
      let anim = now % 3200 < 130 ? 'blink' : 'fly';
      if (flight && s !== undefined) {
        const dist = Math.hypot(p.x - s.x, p.y - s.y);
        if (dist < 45 && p.x > s.x - 4) {
          if (noticeAt < 0) {
            noticeAt = now;
            gs.sfxMap.dragonWing(Math.max(-1, Math.min(1, (c.sx(p.x) / gs.scale.width) * 2 - 1)), 0.8);
          }
          anim = 'notice';
        }
      }
      const key = anim === 'notice' ? loopKey(SHEET, 'notice') : gs.art.frame(SHEET, anim, now / (1000 / 60) + 3);
      im.body.setVisible(true).setFlipX(false).setDepth(DEPTH.cruise).setAlpha(1).setTexture(gs.art.texture(SHEET), key).setScale(scale).setOrigin(0.5, 0.5).setPosition(c.sx(p.x) + gs.shake.x, c.sy(p.y) + gs.shake.y);
      // Soft cloud wisps under its wings, so it reads as flying in the cloud band.
      if (!calm && now - lastPuff > 380) {
        lastPuff = now;
        puff(p.x + 1.5 + rand() * 2, p.y - 2.2, 0.9 + rand() * 0.5, 2.5, -0.6, 0.9);
      }
    }
  }
  drawTrail(gs, im.back, T);
  drawBits(gs, im.back, im.glitter, T);
  drawRings(gs, im.glitter, T);
}

/** The rainbow ribbon: six colour bands along the tail's last 0.8 s, a continuous strip that thins, waves and fades. */
function drawTrail(gs: GameScene, g: Phaser.GameObjects.Graphics, T: number): void {
  const now = clock(gs);
  const life = 800;
  trail = trail.filter((p) => now - p.t < life);
  const c = gs.camera;
  const calm = gs.fx.reducedMotion;
  const H = gs.hudT();
  for (let i = 1; i < trail.length; i++) {
    const p = trail[i];
    const q = trail[i - 1];
    if (p === undefined || q === undefined) continue;
    const age = (now - q.t) / life;
    const a = 0.9 * (1 - age * age);
    const band = Math.max(1, Math.round(1.6 * T * (1 - 0.55 * age)));
    const x0 = Math.round(c.sx(q.x) + gs.shake.x);
    const x1 = Math.round(c.sx(p.x) + gs.shake.x);
    const wave = calm ? 0 : Math.sin(q.t / 110) * 2 * T * age;
    const y0 = Math.round(c.sy(q.y) + gs.shake.y + wave - 3 * band);
    const l = Math.min(x0, x1);
    const w = Math.max(Math.ceil(T), Math.abs(x1 - x0) + 1);
    // It fades out before the altitude gauge and its label at the left edge (4 to about 30 HUD units).
    const fade = Math.max(0, Math.min(1, (l - 32 * H) / (24 * H)));
    if (fade <= 0) continue;
    RAINBOW.forEach((col, k) => {
      g.fillStyle(q.dash ? (k % 2 === 0 ? GOLD : 0xfa5119) : RED ? (FLAME[k] ?? col) : col, a * fade).fillRect(l, y0 + k * band, w, band);
    });
  }
}

/** Puffs, bursting cloud puffs, sparkles and stars, in world metres, in whole art pixels. */
function drawBits(gs: GameScene, back: Phaser.GameObjects.Graphics, front: Phaser.GameObjects.Graphics, T: number): void {
  const now = clockNow;
  const c = gs.camera;
  const calm = gs.fx.reducedMotion;
  bits = bits.filter((b) => (now - b.t0) / 1000 < b.life);
  for (const b of bits) {
    const t = (now - b.t0) / 1000;
    const u = t / b.life;
    // Eased drift: fast at first, then slowing (calm motion).
    const k = calm ? 0.3 : 1;
    const x = b.x + b.ux * t + (b.vx * k * (1 - Math.exp(-3 * t))) / 3;
    const y = b.y + (b.vy * k * (1 - Math.exp(-3 * t))) / 3;
    const sx = c.sx(x) + gs.shake.x;
    const sy = c.sy(y) + gs.shake.y;
    if (b.kind === 'puff') {
      const r = (b.size * (0.6 + 0.8 * u)) * ART_PX_PER_M * 0.5 * T;
      const a = 0.85 * (1 - u * u);
      fillDisc(back.fillStyle(0xdde5eb, a), sx + r * 0.2, sy + r * 0.35, r);
      fillDisc(back.fillStyle(0xffffff, a), sx, sy, r);
      fillDisc(back.fillStyle(0xffffff, a), sx - r * 0.8, sy + r * 0.3, r * 0.7);
      fillDisc(back.fillStyle(0xffffff, a), sx + r * 0.9, sy + r * 0.25, r * 0.65);
    } else if (b.kind === 'burst') {
      // A small cloud that pops into five puffs when the dragon reaches it.
      const r0 = b.size * ART_PX_PER_M * 0.5 * T;
      if (u < 0.25) {
        const a = Math.min(1, u * 8) * 0.9;
        fillDisc(back.fillStyle(0xdde5eb, a), sx + r0 * 0.15, sy + r0 * 0.3, r0);
        fillDisc(back.fillStyle(0xffffff, a), sx, sy, r0);
        fillDisc(back.fillStyle(0xffffff, a), sx - r0 * 0.9, sy + r0 * 0.25, r0 * 0.7);
      } else {
        const v = (u - 0.25) / 0.75;
        const e = 1 - (1 - v) * (1 - v);
        for (let i = 0; i < 5; i++) {
          const a2 = (i / 5) * Math.PI * 2 + b.size;
          const rr = r0 * (0.55 - 0.3 * v);
          fillDisc(back.fillStyle(0xffffff, 0.85 * (1 - v)), sx + Math.cos(a2) * r0 * 1.6 * e, sy + Math.sin(a2) * r0 * 1.2 * e, rr);
        }
      }
    } else {
      // A four-point sparkle or a five-point star, twinkling in whole pixels.
      const on = calm || Math.floor(t * 14 + b.vx) % 3 !== 0;
      if (!on) continue;
      const a = 1 - u * u;
      const px = (dx: number, dy: number, sz: number, col: number): void => {
        front.fillStyle(col, a).fillRect(Math.round(sx + dx * T - (sz * T) / 2), Math.round(sy + dy * T - (sz * T) / 2), Math.ceil(sz * T), Math.ceil(sz * T));
      };
      if (b.kind === 'spark') {
        px(0, 0, 2, b.col);
        px(-2, 0, 1, b.col);
        px(2, 0, 1, b.col);
        px(0, -2, 1, b.col);
        px(0, 2, 1, b.col);
      } else {
        // A chunky gold star with an ink rim, so it reads on sky and cloud.
        for (const [dx, dy] of [[0, -2], [-2, -0.5], [2, -0.5], [-1.2, 1.8], [1.2, 1.8]] as const) px(dx, dy, 2.2, MARK.ink);
        px(0, 0, 3, MARK.ink);
        for (const [dx, dy] of [[0, -2], [-2, -0.5], [2, -0.5], [-1.2, 1.8], [1.2, 1.8]] as const) px(dx, dy, 1.2, b.col);
        px(0, 0, 2, b.col);
        px(-0.5, -0.5, 1, 0xffffff);
      }
    }
  }
}

/** The soft gold rings at boarding and at the toss: a widening ring with a faint fill, fading in half a second. */
function drawRings(gs: GameScene, g: Phaser.GameObjects.Graphics, T: number): void {
  const now = clock(gs);
  const c = gs.camera;
  rings = rings.filter((r) => now - r.t0 < 650);
  for (const r of rings) {
    const u = (now - r.t0) / 650;
    const e = 1 - (1 - u) * (1 - u) * (1 - u);
    const rad = (1.5 + 5.5 * e) * ART_PX_PER_M * 0.5 * T * 2;
    const x = c.sx(r.x) + gs.shake.x;
    const y = c.sy(r.y) + gs.shake.y;
    fillDisc(g.fillStyle(GOLD_LIGHT, 0.14 * (1 - u)), x, y, rad);
    g.lineStyle(3 * T, GOLD, 0.75 * (1 - u)).strokeCircle(x, y, rad);
    g.lineStyle(1.2 * T, CREAM, 0.8 * (1 - u)).strokeCircle(x, y, rad - T);
  }
}

/** The dragon's head for the HUD marker, typed by hand: k ink, p purple, l light purple, g gold, w white. */
const ICON = ['..g..g..', '.kppppk.', 'kplppppp', 'kpwkpppk', 'kpkkpppp', '.kppppkk', '..kkkk..'];
const ICON_COLOUR: Readonly<Record<string, number>> = { k: MARK.ink, p: 0xcc76cc, l: 0xf5b0e4, g: GOLD, w: 0xffffff };

/**
 * A HUD marker for the dragon ahead while it is off screen (within 220 m):
 * above, a chip at the top with an up arrow and the climb in metres; ahead,
 * a chip on the right edge with the distance. Gone once it is on screen,
 * ridden, or passed.
 */
const dragonFade = new SkyFade();

export function drawDragonMarker(gs: GameScene, runner: ThrowRunner | null, W: number, H: number): void {
  const g = dragonFade.layer(gs);
  const d = gs.field.dragon;
  const cut = (): void => void dragonFade.step(gs, 0, true);
  if (d === undefined || runner === null || gs.phase.kind !== 'flight' || gs.firstEver) return cut();
  const s = runner.state;
  if (s.dragonUsed || s.mount > 0) return cut();
  const p = cruisePos(gs, d, runner);
  if (p.x < s.x - 2 || p.x > s.x + 220) return cut();
  const c = gs.camera;
  const sx = c.sx(p.x);
  const sy = c.sy(p.y);
  const half = 4 * c.scale;
  if (sx + half > 0 && sx - half < W && sy + half > 0 && sy - half < H) return cut();
  // Only while he could reach it (sky.ts skyReachable), fading in and out.
  const alpha = dragonFade.step(gs, skyReachable(gs, runner, p.y) ? 1 : 0, false);
  if (alpha <= 0) return;
  const T = gs.hudT();
  const k = 1.7 * T;
  const chip = (cx: number, cy: number): void => {
    g.fillStyle(MARK.ink, 0.9).fillRoundedRect(cx - 11 * T, cy - 8 * T, 22 * T, 27 * T, 4 * T);
    g.fillStyle(0xf5b0e4, 0.95).fillRoundedRect(cx - 10 * T, cy - 7 * T, 20 * T, 25 * T, 3 * T);
  };
  const icon = (cx: number, cy: number): void => {
    const w = (ICON[0]?.length ?? 8) * k;
    const h = ICON.length * k;
    ICON.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx] ?? '.';
        if (ch === '.') continue;
        g.fillStyle(ICON_COLOUR[ch] ?? MARK.ink, 1).fillRect(Math.round(cx - w / 2 + rx * k), Math.round(cy - h / 2 + ry * k), Math.ceil(k), Math.ceil(k));
      }
    });
  };
  if (sy <= 0) {
    const y = Math.max(H * 0.2, bandTop(gs, H, 13));
    const x = topDodgeX(gs, Math.min(W - 12 * T, Math.max(W * 0.15, sx)), y + 5 * T, 11 * T, 14 * T);
    if (x - 11 * T < 0 || x + 11 * T > W) return;
    chip(x, y);
    g.fillStyle(MARK.ink, 0.95).fillTriangle(x, y - 13 * T, x - 4 * T, y - 8 * T, x + 4 * T, y - 8 * T);
    icon(x, y);
    gs.uiDigits.draw(`${groupInt(Math.round(Math.max(0, p.y - s.y)))}m`, x, y + 13 * T, 'small', T, 1, undefined, undefined, alpha);
  } else {
    const y = rightSlot(gs, Math.min(H * 0.7, Math.max(bandTop(gs, H, 8), sy)), 8, 19);
    if (y === null) return;
    const x = W - 4 * T;
    chip(x - 9 * T, y);
    g.fillStyle(MARK.ink, 0.95).fillTriangle(x + 3 * T, y, x - T, y - 3 * T, x - T, y + 3 * T);
    icon(x - 9 * T, y);
    gs.uiDigits.draw(`${groupInt(Math.round(Math.max(0, p.x - s.x)))}m`, x - 9 * T, y + 13 * T, 'small', T, 1, undefined, undefined, alpha);
  }
}

/**
 * How much the ride frames him centrally (0..1): eased in over 0.4 s from
 * boarding, held on its back, eased out over 0.9 s after the toss. On a
 * landscape screen the full amount (the default anchor leaves the dragon
 * and its trail behind the altitude gauge at the left edge); on a portrait
 * one, 0.8.
 */
export function dragonFocus(gs: GameScene, runner: ThrowRunner): number {
  sync(runner);
  const s = runner.state;
  if (gs.field.dragon === undefined || boardAt < 0 || gs.fx.reducedMotion) return 0;
  const now = clock(gs);
  const share = gs.scale.width > gs.scale.height ? 1 : 0.8;
  const ease = (u: number): number => {
    const v = Math.max(0, Math.min(1, u));
    return v * v * (3 - 2 * v);
  };
  if (s.mount > 0) return share * ease((now - boardAt) / 400);
  if (tossAt < 0) return 0;
  return share * (1 - ease((now - tossAt) / 900));
}

/**
 * The camera on the ride: the dragon is wider than him, so the view keeps
 * about 36 art pixels round his centre (instead of 21) while he rides and in
 * the last moment of the swoop.
 */
export function dragonHalfWidthPx(gs: GameScene, runner: ThrowRunner): number | null {
  const s = runner.state;
  if (gs.field.dragon === undefined) return null;
  if (s.mount > 0) return 36 * gs.worldT();
  const b = s.dragonUsed ? null : boardAhead(runner);
  if (b !== null && s.tick > b.tick - SWOOP_TICKS) return 36 * gs.worldT();
  return null;
}

/**
 * Dev capture hook (?dragon in the address, dev builds only): puts the day's
 * dragon where this throw will be about 1.6 s into its flight, so every
 * throw meets it. Field and replay agree: the runner gets this field.
 */
export function forceDragon(field: Field, record: ThrowRecord, craters: readonly Crater[] = []): Field {
  const base: Field = { ...field };
  delete base.dragon;
  const st = createState({ ...record, inputs: [] }, base, craters);
  const at = Math.round(1.6 * 120);
  while (!st.atRest && st.tick < at) step(st, { input: null });
  const off = dragonAt({ x: 0, y: 0, phase: 0 }, st.tick);
  return { ...base, dragon: { x: st.x + SKY_DRAGON.hw * 0.5 - off.x, y: st.y - off.y, phase: 0 } };
}
