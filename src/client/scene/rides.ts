/**
 * The special items on screen (sim RIDES): the cannon that catches and fires,
 * the spring pad, and the cluster bomb. drawObject draws their idle and
 * reaction frames like a bomb's; this module adds what is theirs alone: the
 * cannon's arrow and its hold and shot, the pad's boing, the cluster's
 * bomblets riding under the knight, and the small blasts.
 */
import * as Phaser from 'phaser';
import { RIDES } from '../../shared/sim/tuning';
import type { FieldObject, SimEvent } from '../../shared/sim/types';
import { UPSCALE } from '../gba/art';
import type { ThrowRunner } from './runner';
import { fallbackOf } from './blastFallback';
import type { GameScene } from './GameScene';

export function isRide(o: FieldObject): boolean {
  return o.kind === 'cannon' || o.kind === 'ballista' || o.kind === 'pad' || o.kind === 'cluster';
}

/** When (ms) each item acted in the current throw: the cannon fired, the pad bounced. */
const fired = new Map<number, number>();
const bounced = new Map<number, number>();
let forRunner: ThrowRunner | null = null;

/** A new throw clears the timers. */
function sync(runner: ThrowRunner | null): void {
  if (runner === forRunner) return;
  forRunner = runner;
  fired.clear();
  bounced.clear();
}

/** Reacts to the sim events of one frame: the shot's muzzle blast, the pops' small blasts, the timers. */
export function onRideEvents(gs: GameScene, runner: ThrowRunner, events: readonly SimEvent[]): void {
  sync(runner);
  for (const e of events) {
    if (e.type === 'cannonFire') {
      fired.set(e.object, gs.time.now);
      const o = gs.field.objects[e.object];
      if (o !== undefined) smallBlast(gs, o.x + Math.cos(((o.angle ?? 40) * Math.PI) / 180) * 2, o.y + Math.sin(((o.angle ?? 40) * Math.PI) / 180) * 2, 1);
      gs.fx.shake(0.25);
    }
    if (e.type === 'padBounce') bounced.set(e.object, gs.time.now);
    if (e.type === 'clusterPop') smallBlast(gs, e.x, e.y, 0);
  }
}

/** A small air blast in the world at (x, y): size 0 for a bomblet, 1 for the cannon's shot. */
function smallBlast(gs: GameScene, x: number, y: number, size: 0 | 1): void {
  const sheet = `blast-fire-${size}`;
  const img = gs.add.image(0, 0, gs.art.texture(sheet), gs.art.index(sheet, 'a', 0)).setDepth(1.1);
  gs.booms.push({ img, x, y, ground: false, sheet, anim: 'a', size, t0: gs.boomTicks, slam: false, ...fallbackOf(gs, sheet) });
}

/**
 * A used item's frame, or null when it is gone: the cannon holding him and
 * then firing, the pad's boing; each fades out after its animation.
 * `place` puts the image where drawObject puts the item.
 */
export function drawUsedRide(gs: GameScene, o: FieldObject, index: number, runner: ThrowRunner | null, img: Phaser.GameObjects.Image, place: (sheet: string, key: string) => void): boolean {
  sync(runner);
  // The bigger action sheets: same width and body place, taller, so they read at phone zoom.
  // The ballista (a zone special) has the cannon's way: its own act sheet once the art is in.
  const gun = o.kind === 'cannon' || o.kind === 'ballista';
  const sheet = o.kind === 'ballista' ? (gs.art.has('ride-ballista-act') ? 'ride-ballista-act' : 'ride-cannon-act') : o.kind === 'cannon' ? 'ride-cannon-act' : o.kind === 'pad' ? 'ride-pad-act' : '';
  if (sheet === '' || runner === null) return false;
  const s = runner.state;
  if (gun && s.held > 0 && s.heldBy === index) {
    // He is inside: it trembles with its cheeks puffed, drawn over him so he is in the barrel.
    place(sheet, gs.art.frame(sheet, 'hold', gs.time.now / (1000 / 60)));
    img.setAlpha(1).setDepth(1.3);
    return true;
  }
  const at = gun ? fired.get(index) : bounced.get(index);
  if (at === undefined) return false;
  const anim = gun ? 'fire' : 'boing';
  const age = (gs.time.now - at) / (1000 / 60);
  const len = gs.art.length(sheet, anim);
  if (age > len + 24) return false;
  place(sheet, gs.art.frame(sheet, anim, age, false));
  img.setAlpha(age < len ? 1 : 1 - (age - len) / 24).setDepth(0.6);
  return true;
}

/**
 * What only the items have: an arrow on each cannon showing where it will
 * fire (it swings from straight up to its angle while he is inside), and the
 * cluster's bomblets riding under the knight until each one pops.
 */
export function drawRideExtras(gs: GameScene, runner: ThrowRunner | null): void {
  sync(runner);
  const c = gs.camera;
  const g = gs.gfx;
  const T = gs.worldT();
  const [left, right] = c.visibleX();
  const s = runner?.state;
  gs.field.objects.forEach((o, i) => {
    if ((o.kind !== 'cannon' && o.kind !== 'ballista') || o.x < left - 10 || o.x > right + 10) return;
    const held = s !== undefined && s.held > 0 && s.heldBy === i;
    if (s !== undefined && s.consumed[i] && !held) return;
    // While he is inside, the arrow swings down from straight up to the firing angle as the fuse burns.
    const u = held ? 1 - s.held / RIDES.cannonFuseTicks : 1;
    const deg = held ? 90 + ((o.angle ?? 40) - 90) * (1 - (1 - u) * (1 - u)) : (o.angle ?? 40);
    const a = (deg * Math.PI) / 180;
    const x0 = c.sx(o.x) + gs.shake.x;
    const y0 = c.sy(o.y) + gs.shake.y;
    // 1.5 times the first arrow, so it reads at phone zoom.
    const r0 = 16 * T;
    const len = 14 * T;
    const ux = Math.cos(a);
    const uy = -Math.sin(a);
    const pulse = held ? 1 : 0.75 + 0.25 * Math.sin(gs.time.now / 160 + i);
    // A shaft of pixel squares and a solid head, gold with a dark rim, on the art grid.
    for (let d = 0; d < len; d += T) {
      const px = Math.round(x0 + ux * (r0 + d));
      const py = Math.round(y0 + uy * (r0 + d));
      g.fillStyle(0x1b192e, pulse).fillRect(px - T, py - T, Math.ceil(3 * T), Math.ceil(3 * T));
      g.fillStyle(0xfac832, pulse).fillRect(px, py, Math.ceil(T), Math.ceil(T));
    }
    const hx = x0 + ux * (r0 + len + 5 * T);
    const hy = y0 + uy * (r0 + len + 5 * T);
    const nx = -uy;
    const ny = ux;
    const back = 6 * T;
    const wide = 5 * T;
    g.fillStyle(0x1b192e, pulse).fillTriangle(hx + ux * T, hy + uy * T, hx - ux * back + nx * (wide + T), hy - uy * back + ny * (wide + T), hx - ux * back - nx * (wide + T), hy - uy * back - ny * (wide + T));
    g.fillStyle(0xfac832, pulse).fillTriangle(hx, hy, hx - ux * (back - T) + nx * wide, hy - uy * (back - T) + ny * wide, hx - ux * (back - T) - nx * wide, hy - uy * (back - T) - ny * wide);
  });
  // The cluster's bomblets still to pop: a row of tiny bomb sprites with faces just under and ahead of him, the next one first.
  const left_ = s !== undefined && s.held === 0 ? s.pops : 0;
  // A new scene makes new sprites: the old ones went with the old scene.
  if (bombletScene !== gs) {
    bomblets.length = 0;
    bombletScene = gs;
  }
  while (bomblets.length < RIDES.clusterPops) bomblets.push(gs.add.image(0, 0, gs.art.texture('ride-bomblet'), gs.art.index('ride-bomblet', 'idle', 0)).setDepth(1.15).setOrigin(0.5, 0.5));
  bomblets.forEach((img, k) => {
    if (k >= left_ || s === undefined) {
      img.setVisible(false);
      return;
    }
    const kx = c.sx(s.x) + gs.shake.x;
    const ky = c.sy(s.y) + gs.shake.y;
    const key = gs.art.frame('ride-bomblet', 'idle', gs.time.now / (1000 / 60) + k * 3);
    img.setVisible(true).setTexture(gs.art.texture('ride-bomblet'), key).setScale(T / UPSCALE).setPosition(Math.round(kx + (3 + k * 6) * T), Math.round(ky + (10 + (k % 2)) * T));
  });
}

/** The bomblet sprites, made once and reused. */
const bomblets: Phaser.GameObjects.Image[] = [];
let bombletScene: GameScene | null = null;
