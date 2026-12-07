/**
 * Surprise moments (advisor, 2026-11-18: "engaging minor things"): about one throw in SURPRISE_EVERY gets one small
 * gag in the world, picked by the day and the throw number, never in demos. Presentation only: the sim never sees it.
 * - flag: right after his first near miss ("close!"), the next bomb ahead on screen waves a tiny white flag.
 * - hammer: on a PERFECT launch the operator's hammer head flies off (unseen, the camera follows the knight); when
 *   the view returns for the next aim he stares at the bare handle (commander-extra `handle`) and the head drops out
 *   of the sky beside him with a bounce, a puff of dust and a CLONK! (review 7, R7-10: it did not read at phone size).
 *   Any tap ends it; the sweep starts as usual.
 * - bird: when he stops, a little canary flies in and perches on his helmet; once the end card has shown a moment,
 *   it flies off.
 * - critter: small, hazed copies of each land's creature stand in the field near the bombs ahead (mid-ground, behind
 *   the action) and hop when a blast goes off near them.
 * Dev: ?surprise=flag|hammer|bird|critter forces one on every throw.
 */
import type * as Phaser from 'phaser';
import type { GameScene } from './GameScene';
import { monkX, stx, sty } from './stage';
import { CREATURES, OBJECTS } from '../../shared/sim/tuning';
import { biomeAt, zoneOrder } from '../../shared/sim/zones';
import type { CreatureKind } from '../../shared/sim/types';
import { spawnDust } from './pickups';

export const SURPRISE_EVERY = 6;
type Kind = 'flag' | 'hammer' | 'bird' | 'critter';

/** The white flag, two frames, typed by hand: K ink, W cloth, w its shade, H the stick. */
const FLAG: readonly (readonly string[])[] = [
  ['.KKKKK..', 'KWWWWWK.', 'KWWWWwWK', 'KWWwWWK.', '.KKKKK..', '.H......', '.H......', '.H......', '.H......'],
  ['..KKKK..', '.KWWWWK.', 'KWWWwWWK', '.KWWWwWK', '..KKKKK.', '.H......', '.H......', '.H......', '.H......'],
];
/** The flying hammer head, typed by hand: K ink, s steel, S its light, d the iron bands. */
const HEAD: readonly string[] = ['.KKKKKKK.', 'KdSSSSSdK', 'KdsssssdK', 'KdsssssdK', '.KKKKKKK.'];
/** The canary, facing left, typed by hand: K ink, B yellow, L its light, C cream belly, O beak and feet (yellow reads on the grey helmet and the blue armour). */
const BIRD = {
  up: ['....KKK..', '...KLLLK.', '...KBBBK.', 'OOKKBBBBK', '..KCCBBBK', '...KKKKK.'],
  down: ['...KKK...', '..KBBBK..', 'OOKKBBBK.', '..KCLLLBK', '..KLLLLKK', '...KKKK..'],
  sit: ['...KKK...', '..KBBBK..', 'OOKKBBBK.', '..KCCBBBK', '..KCCCBKK', '...KKKK..', '....O.O..'],
  blink: ['...KKK...', '..KBBBK..', 'OOKBBBBK.', '..KCCBBBK', '..KCCCBKK', '...KKKK..', '....O.O..'],
} as const;
const COLOUR: Readonly<Record<string, number>> = {
  K: 0x1b192e,
  W: 0xfffae6,
  w: 0xc9c4d6,
  H: 0xa5612c,
  s: 0xadbdcc,
  S: 0xf0f7fa,
  d: 0x3f3f61,
  B: 0xffc93a,
  L: 0xfff0a0,
  C: 0xfff1c9,
  O: 0xf2902e,
};

let kind: Kind | null = null;
let forKey = '';
/** The flag: the bomb that waves it and when (ms); the hammer head: when it flew off (ms). */
let flagAt: { index: number; at: number } | null = null;
let headAt = -1;
/** The hammer's payoff waits for the next aim (the operator is on screen there). */
let aimHammer = false;
let gfx: Phaser.GameObjects.Graphics | null = null;
let gfxScene: GameScene | null = null;
/** The bird: when it set off toward him and when it left (ms; -1 not yet). */
let birdIn = -1;
let birdOut = -1;
let cardSeen = -1;
/** The critters of this throw: where they stand (m), their kind, and when each last hopped (ms). */
let critters: { x: number; kind: CreatureKind; hop: number }[] = [];
const critterImgs: Phaser.GameObjects.Image[] = [];
let clonk: Phaser.GameObjects.Text | null = null;
/** The bird draws over the knight (he is at depth 1.2). */
let birdGfx: Phaser.GameObjects.Graphics | null = null;

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

const forced = ((): Kind | null => {
  if (!import.meta.env.DEV) return null;
  const q = new URLSearchParams(window.location.search).get('surprise');
  return q === 'flag' || q === 'hammer' || q === 'bird' || q === 'critter' ? q : null;
})();

/** This throw's surprise, chosen once at its launch. */
function pick(gs: GameScene): void {
  const p = gs.phase;
  if (p.kind !== 'flight' && p.kind !== 'landed') return;
  const key = `${gs.field.day}|${gs.throwsSeen}`;
  if (key === forKey) return;
  forKey = key;
  flagAt = null;
  headAt = -1;
  const perfect = gs.verdict.text === 'PERFECT';
  if (gs.demo !== null) kind = null;
  else if (forced !== null) kind = forced === 'hammer' && !perfect ? 'flag' : forced;
  else {
    const h = hash(key);
    const others: Kind[] = ['flag', 'bird', 'critter'];
    kind = h % SURPRISE_EVERY === 0 ? (perfect ? 'hammer' : (others[(h >>> 8) % others.length] ?? 'flag')) : null;
  }
  if (kind === 'hammer') {
    headAt = gs.time.now;
    aimHammer = true;
  }
  birdIn = -1;
  birdOut = -1;
  cardSeen = -1;
  critters = kind === 'critter' ? placeCritters(gs) : [];
}

/** The creature of the land at x, or null (the Beyond has none). */
function creatureAt(gs: GameScene, x: number): CreatureKind | null {
  const biome = biomeAt(zoneOrder(gs.field.day), x);
  for (const [k, v] of Object.entries(CREATURES.kinds)) if (v.biome === biome) return k as CreatureKind;
  return null;
}

/** Up to CRITTERS critters, a little past the ground bombs ahead of the launch, one per bomb, never two close. */
const CRITTERS = 6;
function placeCritters(gs: GameScene): { x: number; kind: CreatureKind; hop: number }[] {
  const out: { x: number; kind: CreatureKind; hop: number }[] = [];
  let last = -1e9;
  for (const o of gs.field.objects) {
    if (out.length >= CRITTERS) break;
    if (o.x < 140 || o.x - last < 120 || (o.kind !== 'pot' && o.kind !== 'keg' && o.kind !== 'giantKeg')) continue;
    // Past the bomb, out of its fireball, where the view comes as he flies on.
    const x = o.x + 14;
    const k = creatureAt(gs, x);
    if (k === null) continue;
    out.push({ x, kind: k, hop: -1e9 });
    last = o.x;
  }
  return out;
}

/** A blast near a critter makes it hop (called from the scene's sim events). */
function onSim(gs: GameScene, e: { type: string; x: number }): void {
  if (kind !== 'critter' || (e.type !== 'blast' && e.type !== 'jackpot')) return;
  for (const c of critters) if (Math.abs(c.x - e.x) < 22) c.hop = gs.time.now;
}

/** The hammer payoff's length at the aim (s). */
const AIM_HAMMER = 2.6;

function aimHammerOn(gs: GameScene): boolean {
  const p = gs.phase;
  if (p.kind !== 'angle') {
    if (p.kind === 'lock' || p.kind === 'power' || p.kind === 'fire') aimHammer = false;
    return false;
  }
  if (aimHammer && p.t > AIM_HAMMER) aimHammer = false;
  return aimHammer;
}

/** The operator holds the bare handle while this throw's hammer surprise plays (stage.ts monkFrame). */
export function surpriseHandle(gs: GameScene): boolean {
  const p = gs.phase;
  if (aimHammerOn(gs)) return true;
  return kind === 'hammer' && headAt >= 0 && (p.kind === 'flight' || p.kind === 'landed') && !(p.kind === 'flight' && p.t < 0.5);
}

function grid(g: Phaser.GameObjects.Graphics, rows: readonly string[], x: number, y: number, k: number, alpha = 1): void {
  rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const c = COLOUR[row[rx] ?? '.'];
      if (c === undefined) continue;
      g.fillStyle(c, alpha).fillRect(Math.round(x + rx * k), Math.round(y + ry * k), Math.ceil(k), Math.ceil(k));
    }
  });
}

/** Each frame: picks the throw's surprise and draws it in the world. */
export function drawSurprise(gs: GameScene): void {
  if (gfx === null || gfxScene !== gs) {
    gfxScene = gs;
    gfx = gs.add.graphics().setDepth(1.15);
    birdGfx = gs.add.graphics().setDepth(1.21);
    critterImgs.length = 0;
    clonk = gs.add
      .text(0, 0, 'CLONK!', { fontFamily: '"Pixelify Sans", monospace', fontSize: '28px', fontStyle: '700', color: '#fff58c', stroke: '#1b192e', strokeThickness: 7 })
      .setOrigin(0.5, 1)
      .setDepth(1.2)
      .setVisible(false);
    gs.bus.on('sim', (e) => onSim(gs, e));
  }
  for (const im of critterImgs) im.setVisible(false);
  clonk?.setVisible(false);
  const g = gfx;
  g.clear();
  birdGfx?.clear();
  pick(gs);
  const p = gs.phase;
  const T = gs.worldT();
  const now = gs.time.now;
  if (aimHammerOn(gs) && p.kind === 'angle') {
    // The head drops out of the sky beside him (from 0.5 s), lands with one small bounce, and lies there.
    const u = Math.max(0, p.t - 0.5);
    const x = monkX(gs) + 2.6;
    const fall = 16 - 34 * u * u;
    const landU = Math.sqrt(16 / 34);
    // Two bounces, the second smaller, then it lies still.
    const b = u - landU;
    const y = fall > 0 ? fall : b < 0.45 ? 2.4 * Math.sin((b / 0.45) * Math.PI) : b < 0.7 ? 0.8 * Math.sin(((b - 0.45) / 0.25) * Math.PI) : 0;
    const fade = p.t > AIM_HAMMER - 0.3 ? (AIM_HAMMER - p.t) / 0.3 : 1;
    grid(g, HEAD, stx(gs, x) - 4.5 * T + gs.shake.x, sty(gs, y) - 5 * T + gs.shake.y, T, fade);
    if (b >= 0 && b < 0.9 && clonk !== null) {
      // The first touch: a puff of dust (once) and a CLONK! that pops up and fades.
      if (headLanded !== headAt) {
        headLanded = headAt;
        spawnDust(gs, x, 0.7);
        gs.sfxMap.sfx.play('hammerHit', { gain: 0.5, pitch: 5 });
      }
      const pop = Math.min(1, b / 0.12);
      clonk.setVisible(true).setScale(((9 + 3 * (1 - pop)) * T) / Math.max(1, clonk.height)).setAlpha(b > 0.6 ? (0.9 - b) / 0.3 : 1).setPosition(Math.round(stx(gs, x) + gs.shake.x), Math.round(sty(gs, 3 + b * 4) + gs.shake.y));
    }
    return;
  }
  if (kind === null || (p.kind !== 'flight' && p.kind !== 'landed')) return;
  if (kind === 'bird' && birdGfx !== null) drawBird(gs, birdGfx);
  if (kind === 'critter') drawCritters(gs);
  if (kind === 'flag') {
    // Right after his first near miss ("close!"), the next bomb ahead on screen waves a tiny white flag: it gives up
    // before he even gets there (the missed one is already behind, off screen).
    if (flagAt === null && p.kind === 'flight' && p.runner.state.events.some((v) => v.type === 'nearMiss')) {
      const st = p.runner.state;
      const [, right] = gs.camera.visibleX();
      const i = gs.field.objects.findIndex((o, k) => !st.consumed[k] && o.x > st.x + 6 && o.x < right - 2 && (o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg'));
      if (i >= 0) flagAt = { index: i, at: now };
    }
    if (flagAt === null) return;
    const age = (now - flagAt.at) / 1000;
    const o = gs.field.objects[flagAt.index];
    if (age > 1.6 || o === undefined) return;
    // On top of the bomb where the world has it: its body's top right (radius in metres, ART_PX_PER_M texels each).
    const spec = OBJECTS[o.kind];
    const r = spec.shape === 'circle' ? spec.r : spec.hh;
    const c = gs.camera;
    const frame = FLAG[Math.floor(age / 0.18) % 2] ?? FLAG[0] ?? [];
    const rise = Math.min(1, age / 0.15);
    const x = c.sx(o.x + r * 0.6) + gs.shake.x;
    const y = c.sy(o.y + r) + gs.shake.y - (9 * rise) * T;
    grid(g, frame, x, y, T, age > 1.3 ? (1.6 - age) / 0.3 : 1);
  }
}

let headLanded = -2;

/** The bird: flies in from the upper right once he is still, perches on his helmet, leaves after the end card shows. */
function drawBird(gs: GameScene, g: Phaser.GameObjects.Graphics): void {
  const p = gs.phase;
  const now = gs.time.now;
  const still = p.kind === 'landed' || (p.kind === 'flight' && p.runner.state.atRest);
  if (!still && birdIn < 0) return;
  if (birdIn < 0) birdIn = now + 150;
  const card = document.querySelector('.ue-dlg:not(.ue-wait)') !== null;
  if (card && cardSeen < 0) cardSeen = now;
  if (cardSeen >= 0 && birdOut < 0 && now - cardSeen > 900) birdOut = now;
  const T = gs.worldT();
  const kb = gs.sKnight.getBounds();
  // The perch: on the top of his helmet (the sprite's top), a little right of centre.
  const px = kb.centerX + 1 * T;
  const py = kb.top + 1 * T;
  const FLY = 750;
  const t = (now - birdIn) / FLY;
  if (t < 0) return;
  let x = px;
  let y = py;
  let frame: readonly string[];
  if (birdOut >= 0) {
    // Off up and to the left, flapping.
    const u = (now - birdOut) / 900;
    if (u > 1) return;
    x = px - 70 * T * u;
    y = py - 60 * T * u * u - 10 * T * u;
    frame = Math.floor(now / 90) % 2 === 0 ? BIRD.up : BIRD.down;
  } else if (t < 1) {
    // In on a falling curve from the upper right, slowing as it lands.
    const e = 1 - (1 - t) * (1 - t);
    x = px + 60 * T * (1 - e);
    y = py - 46 * T * (1 - e) * (1 - e) - 6 * T * Math.sin(e * Math.PI);
    frame = t > 0.85 ? BIRD.sit : Math.floor(now / 90) % 2 === 0 ? BIRD.up : BIRD.down;
  } else {
    // Perched: a blink now and then, and a little hop of the head.
    frame = Math.floor(now / 160) % 17 === 0 ? BIRD.blink : BIRD.sit;
    if (Math.floor(now / 700) % 5 === 2) y -= T;
  }
  const k = BIRD_K * T;
  grid(g, frame, x - 4.5 * k, y - frame.length * k, k);
}

/** The bird's texel against the world's: half again as large, so it reads on the helmet at phone size. */
const BIRD_K = 1.5;

/** The critters: the land's creature at a small, hazed scale behind the action, hopping when a blast is near. */
function drawCritters(gs: GameScene): void {
  const c = gs.camera;
  const [left, right] = c.visibleX();
  const T = gs.worldT();
  const now = gs.time.now;
  let used = 0;
  for (const cr of critters) {
    if (cr.x < left - 10 || cr.x > right + 10) continue;
    const sheet = `creature-${cr.kind}`;
    if (!gs.art.ready(sheet)) continue;
    let im = critterImgs[used];
    if (im === undefined) {
      im = gs.add.image(0, 0, gs.art.texture(sheet), gs.art.index(sheet, 'idle', 0)).setDepth(1.05);
      critterImgs.push(im);
    }
    used++;
    const age = (now - cr.hop) / 1000;
    const hopping = age >= 0 && age < 0.5;
    const anim = hopping ? 'notice' : 'idle';
    const key = gs.art.frame(sheet, anim, hopping ? age * 60 : now / (1000 / 60) + cr.x * 7, !hopping);
    const sz = gs.art.size(sheet, key);
    const feet = (gs.art.sheet(sheet).points.feet as number | undefined) ?? sz.h;
    const lift = hopping ? Math.sin((age / 0.5) * Math.PI) * 9 * T : 0;
    im.setVisible(true)
      .setTexture(gs.art.texture(sheet), key)
      .setOrigin(0.5, feet / sz.h)
      .setScale((T * 0.65) / gs.art.upscaleOf(sheet))
      .setAlpha(0.9)
      .setTint(0xdfe8f2)
      .setPosition(Math.round(c.sx(cr.x) + gs.shake.x), Math.round(c.sy(gs.groundH(cr.x)) + gs.shake.y - lift));
  }
}

if (import.meta.env.DEV) (window as unknown as { __surprise: unknown }).__surprise = { state: () => ({ kind, forKey, flagAt, aimHammer, birdIn, birdOut, critters: critters.map((c) => ({ x: c.x, kind: c.kind, hop: c.hop })) }) };
