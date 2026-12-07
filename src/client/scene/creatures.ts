import { rideable } from '../../shared/sim/rides';
import * as Phaser from 'phaser';
import { createState, simulate, step } from '../../shared/sim/sim';
import { CREATURES, EARLY, FLIER_RADIUS, GRAVITY } from '../../shared/sim/tuning';
import { heightAt, type Crater } from '../../shared/sim/terrain';
import type { CreatureKind, Field, ThrowRecord } from '../../shared/sim/types';
import { spawnDust, spawnFx } from './pickups';
import type { CameraTarget } from './camera';
import type { GameScene } from './GameScene';
import type { ThrowRunner } from './runner';

/**
 * Zone creatures (sim creatures.ts, art art/gba/creatures.ts): each stands in
 * its zone, idles (a breath, a chew, a blink now and then), notices the
 * knight as he comes (eyes wide), does its one thing when he touches it, and
 * settles back, pleased. The frog's tongue reaches out to him while it holds
 * him. A word pops beside him at the launch ("MOO!"), with a star burst and
 * dust; the sound is in sounds.ts. Motion stays calm: no shake, no flash.
 */

/** The word at the launch, in the combo word's style, and its colour. */
const WORDS: Record<CreatureKind, { text: string; color: string }> = {
  goat: { text: 'BAA-BONK!', color: '#f2d08d' },
  cow: { text: 'MOOO!', color: '#fffae6' },
  rooster: { text: 'BOING!', color: '#fac832' },
  bear: { text: 'WHACK!', color: '#e0b365' },
  frog: { text: 'SHLURP!', color: '#75c74c' },
  pony: { text: 'NEIGH!', color: '#cc76cc' },
  whale: { text: 'FWOOSH!', color: '#99d4ff' },
  worm: { text: 'TA-DA!', color: '#f5b0e4' },
  puffball: { text: 'POOF!', color: '#f5b0e4' },
  yeti: { text: 'SNOWBALL!', color: '#e0faff' },
  golem: { text: 'PUNT!', color: '#cc76cc' },
  salamander: { text: 'BURP!', color: '#ffb726' },
  mole: { text: 'ACHOO!', color: '#a8fff0' },
  turtle: { text: 'FLIP!', color: '#ffa07a' },
  beetle: { text: 'SPROING!', color: '#fac832' },
  cat: { text: 'MRROW!', color: '#f0f7fa' },
  monkey: { text: 'OOH-OOH!', color: '#e2f27a' },
};

/** He is noticed this far ahead (m), while he comes on. */
const NOTICE_M = 28;
/** A kicker winds up when he is this close (m). */
const READY_M = 6;
/** A blink loop every so often (ms), on each creature's own phase. */
const BLINK_EVERY = 3400;
/** The word's life (s). */
const WORD_S = 0.95;
/** The yeti's snowball lasts this long after the throw (s), then bursts. */
const SNOW_S = 0.55;

/**
 * A leap (sim EARLY: a creature with `leap`): as he comes over it, higher than its head and within its reach, it
 * crouches (within CROUCH_S of the touch), then springs up to meet him when he is RISE_MS away; the sim's touch comes as it gets
 * there. It hangs while it holds him (a catcher), then falls back in FALL_MS and lands with a squash (LAND_MS) and a
 * puff of dust. When he passes out of its reach after all, it falls back empty-pawed.
 */
type Act = { at: number; grab: number | null; launch: number | null };
/** dx: its lunge along x toward him (m, at most EARLY.lunge). */
type Leap = { at: number; rise: number; dx: number; landed: boolean };
const CROUCH_M = 9;
const CROUCH_S = 0.5;
const RISE_MS = 170;
const FALL_MS = 360;
const LAND_MS = 150;

type CreatureView = {
  imgs: Map<number, Phaser.GameObjects.Image>;
  /** Per creature this throw: the scene time (ms) of its grab and of its launch. */
  acts: Map<number, Act>;
  /** Per leaper this throw: when it sprang and how high (m over its spot). */
  leaps: Map<number, Leap>;
  /** Per creature: when it first noticed him this throw (ms). */
  noticed: Map<number, number>;
  tongue: Phaser.GameObjects.Graphics;
  /** The yeti's snowball, over the knight. */
  snow: Phaser.GameObjects.Image;
  /** The puffball's spore cloud at its POOF, behind it. */
  cloud: Phaser.GameObjects.Image;
  word: Phaser.GameObjects.Text;
  wordAt: number;
};

const STATE = new WeakMap<GameScene, CreatureView>();

const sheetOf = (k: CreatureKind): string => `creature-${k}`;
const SNOWBALL = 'creature-snowball';
const SPORES = 'creature-sporecloud';

/** Sets up the creature layer and listens for their sim events. Call once in create(). */
export function installCreatures(gs: GameScene): void {
  const st: CreatureView = {
    imgs: new Map(),
    acts: new Map(),
    leaps: new Map(),
    noticed: new Map(),
    // Over the ground props, under the knight.
    tongue: gs.add.graphics().setDepth(1.19),
    snow: gs.add.image(0, 0, gs.art.texture(SNOWBALL), gs.art.index(SNOWBALL, 'roll', 0)).setDepth(1.25).setVisible(false),
    cloud: gs.add.image(0, 0, gs.art.texture(SPORES), gs.art.index(SPORES, 'poof', 0)).setDepth(1.175).setVisible(false),
    word: gs.add
      .text(0, 0, '', { fontFamily: '"Pixelify Sans", monospace', fontSize: '48px', fontStyle: '700', color: '#fffae6', stroke: '#1b192e', strokeThickness: 10 })
      .setOrigin(0.5, 0.5)
      .setDepth(4.4)
      .setVisible(false),
    wordAt: -1e9,
  };
  STATE.set(gs, st);
  gs.bus.on('sim', (e) => {
    if (e.type !== 'creature' && e.type !== 'creatureGrab') return;
    const now = gs.time.now;
    const a = st.acts.get(e.creature) ?? { at: now, grab: null, launch: null };
    // A leaper reaches him at the touch: its spring (already under way, or now) ends where he is.
    const rise = leapRise(gs, e.creature, e.y);
    const lp = st.leaps.get(e.creature);
    const dx = lungeTo(gs, e.creature, e.x);
    if (rise > 0 && lp === undefined) {
      st.leaps.set(e.creature, { at: now - RISE_MS * 0.6, rise, dx, landed: false });
      gs.sfxMap.play('creatureLeap');
    } else if (lp !== undefined) {
      lp.rise = rise;
      lp.dx = dx;
    }
    if (e.type === 'creatureGrab') a.grab = now;
    else {
      a.launch = now;
      const w = WORDS[e.kind];
      st.word.setText(w.text).setColor(w.color);
      st.wordAt = now;
      spawnFx(gs, 'star-burst', e.x, e.y, { scale: 1.5, depth: 1.3 });
      spawnDust(gs, e.x, 1);
      // A short eased slow-down, so the gag reads (off with reduced motion).
      gs.fx.slowTo(0.6, 380);
    }
    st.acts.set(e.creature, a);
  });
  gs.bus.on('phaseChanged', (e) => {
    if (e.to === 'angle' || e.to === 'fire') {
      st.acts.clear();
      st.leaps.clear();
      st.noticed.clear();
      st.word.setVisible(false);
      st.tongue.clear();
      st.snow.setVisible(false);
      st.cloud.setVisible(false);
    }
  });
}

/** How far (m) over a leaper's head he was at the touch (0 for a creature with no leap, or when he was low). */
function leapRise(gs: GameScene, i: number, y: number): number {
  const c = gs.field.creatures?.[i];
  if (c === undefined || (c.leap ?? 0) <= 0) return 0;
  const top = gs.groundH(c.x) + 2 * CREATURES.kinds[c.kind].hh;
  const r = y - FLIER_RADIUS - top;
  // Its reach over its head: the leap, the touch box's margin over the body (CREATURES.reach) and his radius.
  return r > 0.3 ? Math.min(r, (c.leap ?? 0) + 2 * CREATURES.kinds[c.kind].hh * (CREATURES.reach - 1) + 2 * FLIER_RADIUS) : 0;
}

/** Its lunge toward his x (m from its spot, within EARLY.lunge). */
function lungeTo(gs: GameScene, i: number, x: number): number {
  const c = gs.field.creatures?.[i];
  if (c === undefined) return 0;
  return Math.max(-EARLY.lunge, Math.min(EARLY.lunge, x - c.x - CREATURES.kinds[c.kind].ox));
}

/**
 * A leaper's lift (m over its spot) and its squash and stretch now (sx, sy scale the drawing; 1 at rest): the crouch as
 * he comes over it, the spring when he is RISE_MS away (its "hup"), the hang while it holds him, the fall, the landing.
 */
function leapPose(gs: GameScene, st: CreatureView, i: number, x: number, leap: number, kind: CreatureKind, runner: ThrowRunner | null): { lift: number; dx: number; sx: number; sy: number } {
  const rest = { lift: 0, dx: 0, sx: 1, sy: 1 };
  if (leap <= 0 || gs.fx.reducedMotion) return rest;
  const now = gs.time.now;
  const head = gs.groundH(x) + 2 * CREATURES.kinds[kind].hh;
  let lp = st.leaps.get(i);
  if (lp === undefined && !st.acts.has(i)) {
    // He comes over it, still in the air, on a path into its reach (the sim's touch box: its body times
    // CREATURES.reach, his radius, the lunge, the leap): crouch within CROUCH_S of the touch, spring within RISE_MS.
    if (runner === null || runner.state.atRest || runner.state.grounded || runner.state.cride.left > 0 || runner.state.crit.used[i] === true) return rest;
    const k = runner.state;
    const t = CREATURES.kinds[kind];
    const half = t.hw * CREATURES.reach + FLIER_RADIUS + EARLY.lunge;
    const cx = x + t.ox;
    const reach = leap + 2 * t.hh * (CREATURES.reach - 1) + 2 * FLIER_RADIUS;
    const over = k.y - FLIER_RADIUS - head;
    if (k.x > cx + half || cx - half - k.x > CROUCH_M * 3 || over <= 0.3) return rest;
    const tx = Math.max(0, cx - half - k.x) / Math.max(1, k.vx);
    // Down to its reach on his arc (over + vy t - g t^2 / 2 = reach).
    const d = over - reach;
    const ty = d <= 0 ? 0 : (k.vy + Math.sqrt(k.vy * k.vy + 2 * GRAVITY * d)) / GRAVITY;
    const tt = Math.max(tx, ty);
    // Still in its box's span when he gets low enough: else he passes over it.
    if (!Number.isFinite(tt) || k.x + k.vx * tt > cx + half) return rest;
    if (tt <= RISE_MS / 1000) {
      lp = { at: now, rise: Math.min(over, reach), dx: lungeTo(gs, i, k.x + k.vx * tt), landed: false };
      st.leaps.set(i, lp);
      gs.sfxMap.play('creatureLeap');
    } else if (tt <= CROUCH_S) {
      const u = 1 - (tt - RISE_MS / 1000) / (CROUCH_S - RISE_MS / 1000);
      const e = u * u * (3 - 2 * u);
      return { lift: 0, dx: 0, sx: 1 + 0.1 * e, sy: 1 - 0.16 * e };
    } else return rest;
  }
  if (lp === undefined) return rest;
  const age = now - lp.at;
  if (age < RISE_MS) {
    const u = age / RISE_MS;
    const e = 1 - (1 - u) * (1 - u);
    return { lift: lp.rise * e, dx: lp.dx * e, sx: 0.9, sy: 1.14 };
  }
  const a = st.acts.get(i);
  // A catcher hangs up there with him until it flings him.
  if (a !== undefined && a.launch === null) return { lift: lp.rise, dx: lp.dx, sx: 1, sy: 1 };
  const fall = now - Math.max(a?.launch ?? 0, lp.at + RISE_MS);
  if (fall < FALL_MS) {
    const u = fall / FALL_MS;
    return { lift: lp.rise * (1 - u * u), dx: lp.dx * (1 - u), sx: 0.95, sy: 1.06 };
  }
  if (!lp.landed) {
    lp.landed = true;
    spawnDust(gs, x, 0.7);
  }
  const land = fall - FALL_MS;
  if (land < LAND_MS) {
    const k = Math.sin((land / LAND_MS) * Math.PI);
    return { lift: 0, dx: 0, sx: 1 + 0.12 * k, sy: 1 - 0.14 * k };
  }
  return rest;
}

/** The animation and its tick for one creature now. */
function pose(gs: GameScene, st: CreatureView, i: number, kind: CreatureKind, x: number, runner: ThrowRunner | null): { anim: string; tick: number; loop: boolean } {
  const now = gs.time.now;
  const tk = (ms: number): number => (now - ms) / (1000 / 60);
  const sheet = sheetOf(kind);
  const a = st.acts.get(i);
  if (a !== undefined) {
    if (a.launch === null) return { anim: gs.art.sheet(sheet).anims.grab === undefined ? 'act' : 'grab', tick: tk(a.grab ?? a.at), loop: true };
    // A kicker's wind-up (act frame 0) already played as he came close: the act goes on from the action.
    const from = (gs.art.sheet(sheet).points.actFrom as number | undefined) ?? 0;
    const t = tk(a.launch) + from;
    const actLen = gs.art.length(sheet, 'act');
    if (t < actLen) return { anim: 'act', tick: t, loop: false };
    const recLen = gs.art.length(sheet, 'recover');
    if (t < actLen + recLen) return { anim: 'recover', tick: t - actLen, loop: false };
  }
  // Noticing: he comes on, within NOTICE_M ahead, still in the air or sliding.
  if (runner !== null && !runner.state.atRest && a === undefined) {
    const kx = runner.state.x;
    // Close: a kicker winds up (act frame 0), so the action follows the touch at once.
    const ready = (gs.art.sheet(sheet).points.actFrom as number | undefined) ?? 0;
    if (ready > 0 && kx < x + 2 && x - kx < READY_M) return { anim: 'act', tick: 0, loop: false };
    if (kx < x + 2 && x - kx < NOTICE_M) {
      if (!st.noticed.has(i)) {
        st.noticed.set(i, now);
        gs.sfxMap.play('creatureNotice');
      }
      return { anim: 'notice', tick: tk(st.noticed.get(i) ?? now), loop: false };
    }
  }
  // Idle, and a blink loop now and then on its own phase.
  const phase = (now + i * 977) % BLINK_EVERY;
  const len = gs.art.length(sheet, 'idle');
  const blink = phase < len * (1000 / 60) && !gs.fx.reducedMotion;
  return { anim: blink ? 'blink' : 'idle', tick: gs.fx.reducedMotion ? 0 : (now + i * 977) / (1000 / 60), loop: true };
}

/** A leaper's lift now (m over its spot; 0 when it is not leaping): a ride mounted from a leap rises on from there. */
export function leapLift(gs: GameScene, i: number): number {
  const st = STATE.get(gs);
  const lp = st?.leaps.get(i);
  if (st === undefined || lp === undefined) return 0;
  const u = Math.min(1, (gs.time.now - lp.at) / RISE_MS);
  return lp.rise * (1 - (1 - u) * (1 - u));
}

/** The creature sprites as last drawn (flags.ts: a post's board keeps clear of them, as of the play objects). */
export function creatureImages(gs: GameScene): Iterable<Phaser.GameObjects.Image> {
  return STATE.get(gs)?.imgs.values() ?? [];
}

/** The creatures in view, standing on the ground (with the day's craters), each in its pose. */
export function drawCreatures(gs: GameScene, runner: ThrowRunner | null): void {
  const st = STATE.get(gs);
  if (st === undefined) return;
  const c = gs.camera;
  const T = gs.worldT();
  const [left, right] = c.visibleX();
  const list = gs.field.creatures ?? [];
  const shown = new Set<number>();
  st.tongue.clear();
  drawSnowball(gs, st, runner);
  drawSpores(gs, st);
  // A creature that carries him is drawn as its ride (creatureRides.ts), and is gone after it. A rideable creature that
  // kicked him instead (met in the air: a 'creature' event, kept in st.acts) stays on its spot and plays its act
  // (2026-11-26: the salamander and the golem vanished at the kick).
  const ridden = (i: number): boolean => runner !== null && rideable(list[i]?.kind ?? 'goat') && runner.state.crit.used[i] === true && !st.acts.has(i);
  list.forEach((cr, i) => {
    if (cr.x < left - 6 || cr.x > right + 6 || ridden(i)) return;
    shown.add(i);
    const sheet = sheetOf(cr.kind);
    const p = pose(gs, st, i, cr.kind, cr.x, runner);
    const key = gs.art.frame(sheet, p.anim, p.tick, p.loop);
    let img = st.imgs.get(i);
    if (img === undefined) {
      img = gs.add.image(0, 0, gs.art.texture(sheet), key).setDepth(1.18);
      st.imgs.set(i, img);
    }
    const sz = gs.art.size(sheet, key);
    const pts = gs.art.sheet(sheet).points;
    const feet = (pts.feet as number | undefined) ?? sz.h - 1;
    const midX = (pts.mid as number | undefined) ?? sz.w / 2;
    const lp = leapPose(gs, st, i, cr.x, cr.leap ?? 0, cr.kind, runner);
    const sx = c.sx(cr.x + lp.dx) + gs.shake.x;
    const sy = c.sy(gs.groundH(cr.x) + lp.lift) + gs.shake.y;
    img
      .setVisible(true)
      .setAlpha(1)
      .setTexture(gs.art.texture(sheet), key)
      .setScale((T / gs.art.upscaleOf(sheet)) * lp.sx, (T / gs.art.upscaleOf(sheet)) * lp.sy)
      .setOrigin(midX / sz.w, (feet + 1) / sz.h)
      .setPosition(Math.round(sx), Math.round(sy));
    // The frog's tongue: from its mouth to him while it holds him.
    const a = st.acts.get(i);
    const mouth = pts.mouth as [number, number] | undefined;
    if (a !== undefined && a.launch === null && mouth !== undefined && runner !== null) {
      const k = runner.position();
      const mx = sx + (mouth[0] - midX) * T;
      const my = sy + (mouth[1] - feet - 1) * T;
      const kx = c.sx(k.x) + gs.shake.x;
      const ky = c.sy(k.y) + gs.shake.y;
      st.tongue.lineStyle(Math.max(2, 3 * T), 0x731d48, 1).lineBetween(mx, my, kx, ky);
      st.tongue.lineStyle(Math.max(1, 1.6 * T), 0xeb493b, 1).lineBetween(mx, my, kx, ky);
    }
  });
  for (const [i, img] of st.imgs) if (!shown.has(i)) img.setVisible(false);
  drawWord(gs, st);
}

/** How long the view holds the creature in frame after its launch (s). */
const FOCUS_S = 0.8;

/**
 * The creature's moment on camera (follow.ts flightTarget asks): for FOCUS_S
 * after a launch the target starts on the creature, at its ground, and eases
 * to the knight, like the blast hold. The view so stays low while he rises:
 * the creature's kick frame stands on the ground line, clear of the BOOST
 * button, instead of sinking under it. The safe-area limits still
 * keep the knight in view; null when no creature acted lately.
 */
export function creatureFocus(gs: GameScene, base: CameraTarget, pos: { x: number; y: number }): CameraTarget | null {
  const st = STATE.get(gs);
  if (st === undefined || gs.fx.reducedMotion) return null;
  const now = gs.time.now;
  let best: { x: number; at: number } | null = null;
  const list = gs.field.creatures ?? [];
  for (const [i, a] of st.acts) {
    const c = list[i];
    if (c === undefined || a.launch === null) continue;
    if (best === null || a.launch > best.at) best = { x: c.x, at: a.launch };
  }
  if (best === null) return null;
  const age = (now - best.at) / 1000;
  if (age >= FOCUS_S) return null;
  const u = age / FOCUS_S;
  const e = 0.3 + 0.7 * u * u * (3 - 2 * u);
  const gy = gs.groundH(best.x) + 2;
  return { ...base, x: best.x + (pos.x - best.x) * e, y: gy + (base.y - gy) * e, vx: base.vx * e, vy: base.vy * e, kx: pos.x, ky: pos.y };
}

/** The yeti's snowball over him (sheet creature-snowball): packing while it holds him, rolling for SNOW_S after the throw, then the burst. */
function drawSnowball(gs: GameScene, st: CreatureView, runner: ThrowRunner | null): void {
  const img = st.snow;
  img.setVisible(false);
  if (runner === null) return;
  const list = gs.field.creatures ?? [];
  const now = gs.time.now;
  const tick = (ms: number): number => ms / (1000 / 60);
  for (const [i, a] of st.acts) {
    if (list[i]?.kind !== 'yeti') continue;
    let anim: string;
    let t: number;
    if (a.launch === null) {
      anim = 'pack';
      t = tick(now - (a.grab ?? now));
    } else {
      const age = now - a.launch;
      if (age < SNOW_S * 1000) {
        anim = 'roll';
        t = tick(age);
      } else {
        anim = 'burst';
        t = tick(age - SNOW_S * 1000);
        if (t >= gs.art.length(SNOWBALL, 'burst')) continue;
      }
    }
    const key = gs.art.frame(SNOWBALL, anim, t, anim === 'roll');
    const k = runner.position();
    const c = gs.camera;
    const sz = gs.art.size(SNOWBALL, key);
    const centre = (gs.art.sheet(SNOWBALL).points.centre as [number, number] | undefined) ?? [sz.w / 2, sz.h / 2];
    img
      .setVisible(true)
      .setTexture(gs.art.texture(SNOWBALL), key)
      .setScale(gs.worldT() / gs.art.upscaleOf(SNOWBALL))
      .setOrigin(centre[0] / sz.w, centre[1] / sz.h)
      .setPosition(Math.round(c.sx(k.x) + gs.shake.x), Math.round(c.sy(k.y) + gs.shake.y));
  }
}

/** The puffball's spore cloud (sheet creature-sporecloud): played once from its launch, on its feet, behind it. */
function drawSpores(gs: GameScene, st: CreatureView): void {
  const img = st.cloud;
  img.setVisible(false);
  const list = gs.field.creatures ?? [];
  for (const [i, a] of st.acts) {
    const cr = list[i];
    if (cr?.kind !== 'puffball' || a.launch === null) continue;
    const t = (gs.time.now - a.launch) / (1000 / 60);
    if (t >= gs.art.length(SPORES, 'poof')) continue;
    const key = gs.art.frame(SPORES, 'poof', t, false);
    const sz = gs.art.size(SPORES, key);
    const pts = gs.art.sheet(SPORES).points;
    const c = gs.camera;
    img
      .setVisible(true)
      .setTexture(gs.art.texture(SPORES), key)
      .setScale(gs.worldT() / gs.art.upscaleOf(SPORES))
      .setOrigin(((pts.mid as number | undefined) ?? sz.w / 2) / sz.w, (((pts.feet as number | undefined) ?? sz.h - 1) + 1) / sz.h)
      .setPosition(Math.round(c.sx(cr.x) + gs.shake.x), Math.round(c.sy(gs.groundH(cr.x)) + gs.shake.y));
  }
}

/** The launch word beside him for WORD_S: above him, or below when there is no room. */
function drawWord(gs: GameScene, st: CreatureView): void {
  const age = (gs.time.now - st.wordAt) / 1000;
  const w = st.word;
  if (age >= WORD_S || gs.phase.kind !== 'flight' || !gs.sKnight.visible) {
    w.setVisible(false);
    return;
  }
  const H = gs.hudT();
  const pop = gs.fx.reducedMotion ? 1 : 1 + 0.14 * Math.sin(Math.min(1, age / 0.3) * Math.PI);
  w.setVisible(true)
    .setScale(((14 * H) / Math.max(1, w.height)) * pop)
    .setAlpha(age > 0.7 ? 1 - (age - 0.7) / (WORD_S - 0.7) : 1);
  const kb = gs.sKnight.getBounds();
  const m = 5 * H;
  const half = w.displayWidth / 2;
  const x = Math.max(half + 6 * H, Math.min(gs.scale.width - half - 6 * H, kb.centerX));
  const above = kb.top - m - w.displayHeight / 2;
  const y = above - w.displayHeight / 2 > gs.hudBand ? above : kb.bottom + m + w.displayHeight / 2;
  w.setPosition(Math.round(x), Math.round(y));
}

/**
 * Dev capture hook (?creature=<kind>): the field with one creature of that
 * kind on this throw's path, where the throw with no inputs first comes low
 * past CREATURES.from, so a capture always meets it. The day's creatures are
 * replaced.
 */
export function forceCreature(field: Field, record: ThrowRecord, kind: CreatureKind, craters: readonly Crater[] = []): Field {
  const base: Field = { ...field, creatures: [] };
  const st = createState({ ...record, inputs: [] }, base, craters);
  const box = CREATURES.kinds[kind];
  while (!st.atRest && st.tick < 6000) {
    step(st, { input: null });
    const low = st.y - heightAt(field.terrain, st.craters, st.x) < box.hh * 2 + 2;
    if (st.x > CREATURES.from && low && st.vy <= 0) break;
  }
  // The first place ahead where this throw meets it.
  for (let d = 2; d < 240; d += 1.5) {
    const f: Field = { ...base, creatures: [{ kind, x: st.x + d - box.ox }] };
    if (simulate({ ...record, inputs: [] }, f, craters).events.some((e) => e.type === 'creature')) return f;
  }
  return { ...base, creatures: [{ kind, x: st.x + 6 - box.ox }] };
}
