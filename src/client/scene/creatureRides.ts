/**
 * Creature rides, presentation (the rules and the sim: src/shared/sim/rides.ts). While he rides, the creature's ride
 * sheet (`ride-<kind>`: mount, ride, act, toss; its `seat` point under him) is drawn under the knight, who sits in his
 * mount pose (flight.ts); the creature's field sprite is hidden (creatures.ts). The BOOST button keeps its word and shows
 * the ride's action word as a small tag (hud.ts dragonMode). A banner names the ride the first time this session; each
 * ride has its own sounds.
 * Before the ride sheets exist, the creature's own sheet stands in.
 */
import type * as Phaser from 'phaser';
import type { GameScene } from './GameScene';
import type { ThrowRunner } from './runner';
import { spawnDust } from './pickups';
import { leapLift } from './creatures';
import { setMountBox } from './hudStack';
import { rideFeetY, type RideKind } from '../../shared/sim/rides';
import { ART_PX_PER_M, CRIDES, FLIER_RADIUS } from '../../shared/sim/tuning';

/** The ride's action word, on a small tag on the BOOST button (the button itself always reads BOOST). */
export const RIDE_WORD: Readonly<Record<RideKind, string>> = {
  goat: 'JUMP!',
  cow: 'LEAP!',
  rooster: 'FLAP!',
  bear: 'BOUNCE!',
  frog: 'HOP!',
  pony: 'DASH!',
  whale: 'SPOUT!',
  worm: 'JUMP!',
  puffball: 'PUFF!',
  yeti: 'SHOVE!',
  golem: 'STOMP!',
  salamander: 'BURP!',
  mole: 'ACHOO!',
  turtle: 'STROKE!',
  beetle: 'HOP!',
  cat: 'SWIPE!',
  monkey: 'SWING!',
};
/** The banner the first time a ride starts. */
export const RIDE_NAME: Readonly<Record<RideKind, string>> = {
  goat: 'GOAT RIDE!',
  cow: 'COW RIDE!',
  rooster: 'ROOSTER RIDE!',
  bear: 'BEAR BALL!',
  frog: 'FROG HOPS!',
  pony: 'PONY RIDE!',
  whale: 'WHALE SURF!',
  worm: 'WORM TUNNEL!',
  puffball: 'PUFF FLOAT!',
  yeti: 'YETI SLED!',
  golem: 'GOLEM STRIDE!',
  salamander: 'SALAMANDER DASH!',
  mole: 'MOLE DIG!',
  turtle: 'TURTLE SWIM!',
  beetle: 'BEETLE RUN!',
  cat: 'CAT POUNCE!',
  monkey: 'MONKEY SWING!',
};

let img: Phaser.GameObjects.Image | null = null;
/** The ride's tilt with the ground (radians, world: positive uphill to the right), eased toward the slope. */
let tilt = 0;
/** The most a ride tilts (about 22 degrees) and how fast it follows the slope (per second). */
const TILT_MAX = 0.38;
const TILT_RATE = 10;
/** Higher than this over the ground (m), a ground ride is airborne: it leaps or breaches. */
const AIR_LIFT = 0.4;
let wasAirborne = false;
let airAt = 0;
/** The whale's splashes: where (m) and when (ms) it left or met the water; their images. */
const splashes: { x: number; at: number }[] = [];
const splashImgs: Phaser.GameObjects.Image[] = [];
/** Art pixels of a ride sheet's bottom that sink into the terrain (the worm's mound, the whale's wave). */
const RIDE_SINK: Partial<Record<RideKind, number>> = { worm: 3, whale: 3 };
/** The worm's dirt and the whale's spray: one burst each TRAIL_MS while it runs on the ground. */
const TRAIL_MS = 70;
let trailAt = 0;
/** The knight's drawn centre on the ride's seat this frame (canvas px), or null when he is not riding. */
let seatAt: { x: number; y: number } | null = null;

/** Where flight.ts draws the knight while he rides: on the creature's seat (set by drawCreatureRide). */
export function rideSeat(): { x: number; y: number } | null {
  return seatAt;
}
/** The ridden creature's alpha while the dragon is under him too (1 shown, 0 hidden), and its fade time (ms). */
let showK = 1;
const HIDE_MS = 300;
let imgScene: GameScene | null = null;
let mountAt = -1e9;
let actAt = -1e9;
/** A ride mounted in the air rises from the ground to him in this long (ms), as an early creature's leap does. */
const RISE_MS = 150;
/** The ridden creature's lift at the mount (m): a leaper already on its way up (creatures.ts leapLift) rises on from there. */
let mountLift = 0;
let tossAt = -1e9;
let tossKind: RideKind | null = null;
let tossX = 0;
let tossY = 0;

/** The creature he rides now (its index in the field's creatures), or -1. */
export function riddenCreature(runner: ThrowRunner | null): number {
  const s = runner?.state.cride;
  return s !== undefined && s.left > 0 ? s.creature : -1;
}

/** The ride events: the mount, the action, the toss (called from the scene's sim events). */
export function rideEvent(gs: GameScene, e: { type: string; x: number; y: number; kind?: string; creature?: number }): void {
  if (e.type === 'creatureRide') {
    mountAt = gs.time.now;
    mountLift = e.creature === undefined ? 0 : leapLift(gs, e.creature);
  }
  else if (e.type === 'creatureAct') actAt = gs.time.now;
  else if (e.type === 'creatureToss') {
    tossAt = gs.time.now;
    tossKind = (e.kind ?? null) as RideKind | null;
    tossX = e.x;
    tossY = e.y;
  }
}

/** Each frame: the ridden creature under the knight, or its toss pose as it is left behind. */
export function drawCreatureRide(gs: GameScene, runner: ThrowRunner | null): void {
  if (img === null || imgScene !== gs) {
    imgScene = gs;
    img = gs.add.image(0, 0, '__DEFAULT').setDepth(1.19).setVisible(false);
  }
  const p = gs.phase;
  const s = runner?.state.cride;
  const now = gs.time.now;
  const ridingSim = p.kind === 'flight' && runner !== null && s !== undefined && s.left > 0 && s.kind !== null;
  // Both rides on in the sim (a day before RIDE_SINCE could board the dragon on a creature ride): one mount is drawn,
  // the dragon with him on it (dragonRide.ts). The creature fades out calmly and comes back if its ride outlasts it.
  const onDragon = runner !== null && runner.state.mount > 0;
  const dt = gs.game.loop.delta;
  showK = gs.fx.reducedMotion ? (onDragon ? 0 : 1) : Math.max(0, Math.min(1, showK + (onDragon ? -dt : dt) / HIDE_MS));
  if (!ridingSim) showK = onDragon ? 0 : 1;
  const riding = ridingSim && showK > 0;
  // A toss while on the dragon (the creature ride ran out under it) is not drawn: the dragon carries him.
  if (onDragon) tossKind = null;
  const tossing = !riding && !ridingSim && tossKind !== null && now - tossAt < 450 && (p.kind === 'flight' || p.kind === 'landed');
  seatAt = null;
  // Last frame's ride box, for the big words (hudStack.ts laneTop): the creature under him, not the toss.
  if (!riding || onDragon || !img.visible) setMountBox('creature', null);
  else {
    const b = img.getBounds();
    setMountBox('creature', { l: b.left, t: b.top, b: b.bottom, r: b.right });
  }
  if (!riding && !tossing) {
    img.setVisible(false);
    return;
  }
  const kind = (riding ? s.kind : tossKind) as RideKind;
  const sheet = gs.art.ready(`ride-${kind}`) ? `ride-${kind}` : `creature-${kind}`;
  const own = sheet.startsWith('ride-');
  const anims = gs.art.sheet(sheet).anims;
  const tick = (ms: number): number => ms / (1000 / 60);
  // Off the ground (he mounted in the air, a hop, the spout): a ground ride leaps, never hovers (advisor, 2026-11-19).
  const pos0 = riding ? runner.position() : { x: tossX, y: tossY };
  const lift0 = Math.max(0, pos0.y - (gs.groundH(pos0.x) + FLIER_RADIUS));
  // A gliding ride (the rooster, the puffball, the turtle's swim) is never a ground ride.
  const groundRide = !CRIDES.kinds[kind].glide;
  const airborne = riding && groundRide && lift0 > AIR_LIFT;
  if (airborne && !wasAirborne) airAt = now;
  if (riding && !onDragon && groundRide && airborne !== wasAirborne && kind === 'whale') splashes.push({ x: pos0.x, at: now });
  wasAirborne = airborne;
  let anim: string;
  let t = tick(now);
  let loop = true;
  if (own) {
    if (tossing && anims['toss'] !== undefined) [anim, t, loop] = ['toss', tick(now - tossAt), false];
    // The whale breaches out of its water (no slab of water in the air); another ground ride shows its leap.
    else if (airborne && anims['breach'] !== undefined) [anim, t, loop] = ['breach', tick(now - airAt), false];
    else if (airborne && anims['act'] !== undefined) [anim, t, loop] = ['act', tick(now - airAt), false];
    else if (now - actAt < 330 && anims['act'] !== undefined) [anim, t, loop] = ['act', tick(now - actAt), false];
    else if (now - mountAt < 250 && anims['mount'] !== undefined) [anim, t, loop] = ['mount', tick(now - mountAt), false];
    else anim = 'ride';
  } else anim = anims['act'] !== undefined ? 'act' : 'idle';
  const key = gs.art.frame(sheet, anim, t, loop);
  const sz = gs.art.size(sheet, key);
  const pts = gs.art.sheet(sheet).points;
  // The rider's centre on this frame (`seats`: one per animation frame, following the back as it bobs, jumps, bucks).
  const seats = pts.seats as Record<string, [number, number][]> | undefined;
  const idx = Number(key.split('-').pop());
  const seat = seats?.[anim]?.[Number.isFinite(idx) ? idx : 0] ?? (pts.seat as [number, number] | undefined) ?? [sz.w / 2, sz.h * 0.3];
  const T = gs.worldT();
  const c = gs.camera;
  const pos = riding ? runner.position() : { x: tossX, y: tossY };
  // Its feet stand on the ground (user, 2026-11-18: rides sank under the floor): the feet row on the higher ground under
  // its front and back feet, at the knight's interpolated x, lifted by however high the ride is off its floor (a jump).
  const feet = (pts.feet as number | undefined) ?? sz.h;
  const half = (sz.w * 0.32) / ART_PX_PER_M;
  const x = c.sx(pos.x) + gs.shake.x;
  // On a slope it tilts with the ground (advisor, 2026-11-18: the lower foot floated), up to TILT_MAX, eased; in a jump
  // it eases back level. Tilted, its feet stand on the line between the ground under its front and back feet.
  const gH = (wx: number): number => gs.groundH(wx);
  const lift = Math.max(0, pos.y - (gH(pos.x) + FLIER_RADIUS));
  const back = gH(pos.x - half);
  const front = gH(pos.x + half);
  const want = lift > 0.3 || tossing ? 0 : Math.max(-TILT_MAX, Math.min(TILT_MAX, Math.atan2(front - back, 2 * half)));
  tilt += (want - tilt) * Math.min(1, (gs.game.loop.delta / 1000) * TILT_RATE);
  // On a plateau's edge the higher-foot rule can leave a gap under the drawing: over 2 px, stand on the ground under
  // the ride's centre instead.
  const high = rideFeetY(gH, pos.x, pos.y, half);
  const level = (high - (gH(pos.x) + lift)) * c.scale > 2 ? gH(pos.x) + lift : high;
  const onLine = Math.max(gH(pos.x), (back + front) / 2) + lift;
  const k = Math.min(1, Math.abs(tilt) / Math.max(1e-6, Math.abs(Math.atan2(front - back, 2 * half))));
  // The worm and the whale live in the ground or the water: their sheet's bottom rows sink into the terrain, so the
  // mound and the wave sit flush with it on slopes (user, 2026-11-19: the worm read as a floating plank).
  const sink = (RIDE_SINK[kind] ?? 0) * T;
  const yStand = c.sy(level + (onLine - level) * (Number.isFinite(k) ? k : 0)) + gs.shake.y + sink;
  // Mounted in the air (an early creature's leap, sim EARLY): it springs up from its spot to him over RISE_MS, not in one frame.
  const riseAge = now - mountAt;
  const rising = riding && lift > 0.3 && riseAge < RISE_MS && !gs.fx.reducedMotion;
  const ru = rising ? 1 - (1 - riseAge / RISE_MS) * (1 - riseAge / RISE_MS) : 1;
  const yGround = c.sy(gH(pos.x) + mountLift) + gs.shake.y + sink;
  const yFeet = yGround + (yStand - yGround) * ru;
  // Trails that make the ground rides read at phone size: the worm throws up dirt as it tunnels, the whale a spray wake.
  if (riding && !onDragon && lift < 0.3 && (kind === 'worm' || kind === 'whale') && now - trailAt > TRAIL_MS) {
    trailAt = now;
    if (kind === 'worm') spawnDust(gs, pos.x - 1.4, 1.2);
    else for (let i = 0; i < 2; i++) gs.puffs.push({ x: pos.x - 2.2 - i * 0.7, y: gH(pos.x) + 0.6 + i * 0.5, t0: now - i * 30, vx: -4 - i * 2 });
  }
  // zones5a: the turtle leaves a wake of bubbles behind its flippers as it swims; the beetle's wheels kick up sparks.
  if (riding && !onDragon && kind === 'turtle' && now - trailAt > TRAIL_MS * 2) {
    trailAt = now;
    gs.puffs.push({ x: pos.x - 2.6, y: pos.y - 0.6, t0: now, vx: -3 });
  } else if (riding && !onDragon && kind === 'beetle' && lift < 0.3 && now - trailAt > TRAIL_MS) {
    trailAt = now;
    spawnDust(gs, pos.x - 1.6, 0.8);
  }
  // The knight sits on the seat: its height over the feet row, in world texels, turned with the tilt. Screen angles
  // turn clockwise (y down): uphill to the right turns it anticlockwise, the seat leans back.
  const d = (feet - seat[1]) * T;
  const a = -tilt;
  if (riding && !rising && !onDragon) seatAt = { x: x + Math.sin(a) * d, y: yFeet - Math.cos(a) * d };
  img
    .setVisible(true)
    .setTexture(gs.art.texture(sheet), key)
    .setScale(T / gs.art.upscaleOf(sheet))
    .setRotation(a)
    .setOrigin(seat[0] / sz.w, feet / sz.h)
    .setAlpha(tossing ? Math.max(0, 1 - (now - tossAt) / 450) : showK)
    .setPosition(Math.round(x - (tossing ? (now - tossAt) * 0.02 * T : 0)), Math.round(yFeet));
  // The monkey swings on a vine: from its gripping hand straight up out of the view, swaying, with leaves.
  const vine = (pts.vine as Record<string, [number, number][]> | undefined)?.[anim];
  if (riding && !onDragon && kind === 'monkey' && vine !== undefined) {
    const hand = vine[Number.isFinite(idx) ? idx : 0] ?? vine[0];
    if (hand !== undefined) {
      const hx = x + (hand[0] - seat[0]) * T;
      const hy = yFeet + (hand[1] - feet) * T;
      const g = gs.gfx;
      const u = Math.max(2, Math.round(T));
      const sway = Math.sin(now / 260) * 3 * T;
      for (let k = 0; hy - k * 4 * T > -8; k++) {
        const yy = hy - k * 4 * T;
        const xx = Math.round(hx + sway * Math.min(1, k / 20));
        g.fillStyle(0x1a6a30, 1).fillRect(xx - u / 2, Math.round(yy - 4 * T), u, Math.ceil(4 * T));
        g.fillStyle(0x70c450, 1).fillRect(xx - u / 2, Math.round(yy - 4 * T), Math.max(1, u / 2), Math.ceil(4 * T));
        if (k % 3 === 2) g.fillStyle(0x38963c, 1).fillRect(xx + (k % 6 === 2 ? u : -3 * u), Math.round(yy), 3 * u, u * 2);
      }
    }
  }
}

/** Draws the whale's splashes (fx-splash) where it left the water and where it came down, on the ground line. */
export function drawRideSplashes(gs: GameScene): void {
  const now = gs.time.now;
  const sheet = 'fx-splash';
  for (let i = splashes.length - 1; i >= 0; i--) {
    const sp = splashes[i]!;
    const age = (now - sp.at) / (1000 / 60);
    const has = gs.art.has(sheet) && gs.art.ready(sheet);
    if (!has || age > gs.art.length(sheet, 'splash')) {
      splashImgs[i]?.destroy();
      splashImgs.splice(i, 1);
      splashes.splice(i, 1);
      continue;
    }
    const key = gs.art.frame(sheet, 'splash', age, false);
    const sz = gs.art.size(sheet, key);
    const base = (gs.art.sheet(sheet).points.base as number | undefined) ?? sz.h - 1;
    const im = (splashImgs[i] ??= gs.add.image(0, 0, gs.art.texture(sheet), key).setDepth(1.2));
    const T = gs.worldT();
    im.setVisible(true)
      .setTexture(gs.art.texture(sheet), key)
      .setScale(T / gs.art.upscaleOf(sheet))
      .setOrigin(0.5, base / sz.h)
      .setPosition(Math.round(gs.camera.sx(sp.x) + gs.shake.x), Math.round(gs.camera.sy(gs.groundH(sp.x)) + gs.shake.y));
  }
}
