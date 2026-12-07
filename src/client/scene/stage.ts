import * as Phaser from 'phaser';
import { forkSim } from './simFork';
import { INPUT_MAX, LAUNCH } from '../../shared/sim/tuning';
import { AIM, CAMERA } from '../tuning';
import { angleAt, powerAt, toInput } from './aim';
import { aimArc } from './arc';
import { step } from '../../shared/sim/sim';
import { type CameraTarget } from './camera';
import { ThrowRunner } from './runner';
import { UPSCALE } from '../gba/art';
import { fillDisc, lerpColour, MARK, HINT_THROWS, HAND, ARC_DOT_GAP, ART_PPM, PIVOT_X, KNIGHT_SEAT, CASTLE_GAP, LAUNCHER_CRANK_X, MONK_HANDS_X, ZOOM_MAX, angleRadians } from './shared';
import type { GameScene } from './GameScene';
import { RUN_METRES } from './comedy';
import { surpriseHandle } from './surprise';
import { HOP_SKIM_M, HOP_SKIM_VY, tutorialAimHand, tutorialFlightHints } from './tutorial';
import { groupInt } from '../../shared/format';
import { liftOverBoards } from './signs';

export function launchRadians(_gs: GameScene, angleInput: number): number {
  return angleRadians(angleInput);
}


export function aimTarget(gs: GameScene): CameraTarget {
  // The aim view: the castle, the catapult, and the field ahead, about CAMERA.aimWidth metres across.
  // The catapult stands at about 42% of the width, the castle to its left, the field ahead.
  // Close on the cast: zoom 1 where the width allows (every wide screen), never under CAMERA.aimZoomFloor; the castle may be cut on the left.
  // On a tall phone (height over 1.4 widths) the cast fills more of the frame: zoom 1 (the closest) and the ground
  // line at 80%, so the sky above is not most of the picture.
  const refWidth = gs.scale.width;
  const scale = tallView(gs)
    ? gs.zoomOneScale() * ZOOM_MAX
    : Math.max(gs.zoomOneScale() * CAMERA.aimZoomFloor, Math.min(gs.zoomOneScale() * ZOOM_MAX, refWidth / CAMERA.aimWidth));
  // On a tall phone the view sits a little further left, so the commander stands fully inside it.
  return { x: -((tallView(gs) ? 0.16 : 0.08) * gs.scale.width) / scale, y: 0, vx: 0, vy: 0, scale, groundFrac: aimGroundFrac(gs) };
}

/** A tall portrait view: height over 1.4 widths. */
export function tallView(gs: GameScene): boolean {
  return gs.scale.height / Math.max(1, gs.scale.width) > 1.4;
}

/** The ground line's screen fraction at the aim and on the ground after a throw: higher on a tall phone. */
export function aimGroundFrac(gs: GameScene): number {
  return tallView(gs) ? CAMERA.tallGroundFrac : CAMERA.aimGroundFrac;
}


/**
 * Teaching by showing, for a player's first HINT_THROWS throws, with no
 * words: a pixel hand taps beside the crank while the arm sweeps, beside
 * the power bar while it fills, and, once in the first flight, beside the
 * knight when the flap is ready.
 */
export function drawHints(gs: GameScene, runner: ThrowRunner | null): void {
  const p = gs.phase;
  const g = gs.ui;
  const T = gs.worldT();
  const showAim = gs.throwsSeen < HINT_THROWS || tutorialAimHand();
  gs.keyLabel.setVisible(false);
  // The hand shows only once the aim is live (not during the camera's return), where a tap does something.
  const live = gs.time.now >= gs.aimReadyAt;
  if (showAim && live && (p.kind === 'angle' || p.kind === 'lock')) {
    // Right of the catapult arm and base, never over the commander's face.
    const [px] = gs.point('launcher', 'pivot');
    drawHand(gs, g, stx(gs, PIVOT_X) + (76 - px + 10 + (gs.keyboard ? 14 : 0)) * T + gs.shake.x, sty(gs, 0) - 26 * T + gs.shake.y, T);
  } else if (showAim && p.kind === 'power') {
    // Right of the catapult base, clear of the commander, the gauge (now on his far side), and the arc's first dots.
    const [px] = gs.point('launcher', 'pivot');
    drawHand(gs, g, stx(gs, PIVOT_X) + (76 - px + 10 + (gs.keyboard ? 14 : 0)) * T + gs.shake.x, sty(gs, 0) - 26 * T + gs.shake.y, T);
  }
  // Not on a creature ride: he is carried, not falling, and BOOST is the ride's own action (its word on the button).
  gs.hud.hint(p.kind === 'flight' && runner !== null && runner.state.cride.left <= 0 && (gs.throwsSeen <= HINT_THROWS || tutorialFlightHints()) && gs.demo === null ? drawFlightHints(gs, g, runner, p.t) : null);
  // Its words (and the glide's "Tap: hop!") rise over a name sign or post board under them.
  const lr = gs.hud.boostLabelRect();
  gs.hud.liftBoostLabel(lr === null ? 0 : Math.min(window.innerHeight * 0.4, liftOverBoards(gs, lr)));
}

/**
 * The first throws' wordless flight hints, one at a time, each only while it applies:
 * - PUSH: falling with charges, before any push this throw: the glove taps PUSH.
 * - Gems: out of pushes with a gem ahead on screen: an arrow bobs over the gem.
 */
function drawFlightHints(gs: GameScene, g: Phaser.GameObjects.Graphics, runner: ThrowRunner, t: number): 'push' | 'hop' | null {
  const s = runner.state;
  // Carried (a rocket, a cannon or ballista holding him): no BOOST words.
  if (s.ride > 0 || s.held > 0) return null;
  // Once the ghost arc has shown this throw it stays until the first boost or the ground (first-throw feel pass: it
  // blinked on and off).
  // Not on the dragon (dragonRide.ts): there BOOST is its fire dash, not a hop.
  if (s.mount > 0) return null;
  if (ghostFor === runner && !s.grounded && s.charges > 0 && !runner.finalRecord.inputs.some((i) => i.kind === 'flap')) drawGhostBoost(gs, g, runner);
  if (t > 0.6 && !s.grounded) drawGemArrow(gs, g, runner);
  const ins = runner.finalRecord.inputs;
  // Sliding with charges and no push yet: PUSH hops him on (the sim's ground hop). A low skim over the ground counts as
  // the ground (REVIEW-15 #4: "Falling? Tap BOOST!" while he ran along it in small hops): the words say hop there.
  const skim = !s.grounded && s.y - gs.groundH(s.x) < HOP_SKIM_M && s.vy > -HOP_SKIM_VY;
  if ((s.grounded || skim) && !s.atRest && Math.abs(s.vx) > 1.5 && t > 0.6 && s.charges > 0 && !ins.some((i) => i.kind === 'flap')) return 'hop';
  if (s.grounded || skim || t < 0.6 || s.vy >= 0) return null;
  if (s.charges > 0 && !ins.some((i) => i.kind === 'flap')) {
    if (ghostFor !== runner) {
      ghostFor = runner;
      ghostAt = gs.time.now;
      drawGhostBoost(gs, g, runner);
    }
    return 'push';
  }
  return null;
}

/** The ghost arc's points (world metres), recomputed every few ticks. */
let ghost: { tick: number; pts: { x: number; y: number }[] } | null = null;
/** The throw whose ghost arc has started, and when (it fades in over 0.25 s). */
let ghostFor: ThrowRunner | null = null;
let ghostAt = 0;

/**
 * The first throws' boost preview: a faint dotted arc from the falling knight that shows where one BOOST would take
 * him (the real sim, stepped on a copy of his state with a flap now). It goes with the first boost.
 */
function drawGhostBoost(gs: GameScene, g: Phaser.GameObjects.Graphics, runner: ThrowRunner): void {
  const s = runner.state;
  if (ghost === null || s.tick < ghost.tick || s.tick - ghost.tick >= 4) {
    // A full private copy (simFork.ts): a shallow one shared the creature state with the live throw.
    const c = forkSim(s);
    const pts = [{ x: c.x, y: c.y }];
    step(c, { input: 'flap' });
    // About 1.2 s of flight, to the ground, a ride, or the next blast (a combo step), whichever comes first.
    for (let i = 0; i < 144 && !c.atRest && !c.grounded && c.ride === 0 && c.held === 0 && c.combo <= s.combo; i++) {
      if (i % 3 === 0) pts.push({ x: c.x, y: c.y });
      step(c, { input: null });
    }
    pts.push({ x: c.x, y: c.y });
    ghost = { tick: s.tick, pts };
  }
  const cam = gs.camera;
  const u = gs.u;
  const pos = runner.position();
  // From the knight as drawn (the runner interpolates between ticks), so the arc never lags him.
  const screen = ghost.pts.map((q, i) => (i === 0 ? { x: cam.sx(pos.x), y: cam.sy(pos.y) } : { x: cam.sx(q.x), y: cam.sy(q.y) }));
  const gap = ARC_DOT_GAP * 1.4 * u;
  let next = gap * 1.3;
  let walked = 0;
  // A slow shimmer along the dots: a ghost, not the real path.
  const breathe = (0.78 + 0.18 * Math.sin(gs.time.now / 180)) * Math.min(1, (gs.time.now - ghostAt) / 250);
  for (let i = 1; i < screen.length; i++) {
    const a = screen[i - 1];
    const b = screen[i];
    if (a === undefined || b === undefined) continue;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    while (seg > 0 && walked + seg >= next) {
      const t = (next - walked) / seg;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      // As large as the aim arc's dots, in BOOST gold, so the preview and the button read as one thing.
      g.fillStyle(MARK.ink, 0.7 * breathe);
      fillDisc(g, x, y, 4 * u);
      g.fillStyle(MARK.gold, breathe);
      fillDisc(g, x, y, 2.9 * u);
      next += gap;
    }
    walked += seg;
  }
}


/** The pixel hand: a white glove pointing up-left, tapping every 0.6 s with a ring on each tap; a key cap on a keyboard. */
export function drawHand(gs: GameScene, g: Phaser.GameObjects.Graphics, x: number, y: number, T: number, hold = false): void {
  if (gs.keyboard) {
    drawKeyCap(gs, g, x, y, T);
    return;
  }
  T *= 1.5;
  // A tap presses for a moment every 0.6 s; a hold presses and stays down for most of a 1.2 s cycle.
  const phase = hold ? (gs.time.now % 1200) / 1200 : (gs.time.now % 600) / 600;
  const down = hold
    ? phase < 0.12 ? phase / 0.12 : phase < 0.8 ? 1 : Math.max(0, 1 - (phase - 0.8) / 0.12)
    : phase < 0.25 ? phase / 0.25 : phase < 0.4 ? 1 : Math.max(0, 1 - (phase - 0.4) / 0.2);
  const oy = y + down * 3 * T;
  if (phase >= 0.25 && phase < 0.7) {
    const ring = (phase - 0.25) / 0.45;
    g.lineStyle(T, 0xffffff, 1 - ring).strokeCircle(x, y - 2 * T, (3 + 7 * ring) * T);
  }
  HAND.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx];
      if (ch === '.') continue;
      g.fillStyle(ch === 'k' ? 0x1b192e : ch === 's' ? 0xafb7c7 : 0xffffff, 1).fillRect(Math.round(x + (rx - 2) * T), Math.round(oy + ry * T), Math.ceil(T), Math.ceil(T));
    }
  });
}


/** A SPACE key cap that presses every 0.6 s, for keyboard players. */
export function drawKeyCap(gs: GameScene, g: Phaser.GameObjects.Graphics, x: number, y: number, T: number): void {
  const phase = (gs.time.now % 600) / 600;
  const down = phase > 0.25 && phase < 0.45 ? 1.5 * T : 0;
  const w = 34 * T;
  const h = 12 * T;
  g.fillStyle(0x2a2a7a, 1).fillRoundedRect(x - w / 2, y + 3 * T, w, h, 3 * T);
  g.fillStyle(0x2a2a7a, 1).fillRoundedRect(x - w / 2, y + down, w, h, 3 * T);
  g.fillStyle(0xffffff, 1).fillRoundedRect(x - w / 2 + T, y + down + T, w - 2 * T, h - 2 * T, 2.5 * T);
  gs.fontSize(gs.keyLabel, Math.round(7 * T)).setVisible(true).setPosition(x, y + down + h / 2);
}


/** The sim's launch geometry must be the catapult art's arm in world metres; a mismatch is a tuning bug. */
export function checkLaunchGeometry(gs: GameScene): void {
  const k = 1;
  const p = armPivot(gs);
  const seat = KNIGHT_SEAT / ART_PPM;
  const pairs: [string, number, number][] = [
    ['pivotX', p.x * k, LAUNCH.pivotX],
    ['pivotY', p.y * k, LAUNCH.pivotY],
    ['arm', armLength(gs) * k, LAUNCH.arm],
    ['seat', seat * k, LAUNCH.seat],
  ];
  for (const [name, art, sim] of pairs) if (Math.abs(art - sim) > 1e-6) throw new Error(`LAUNCH.${name} is ${sim}, the catapult art gives ${art}`);
}


/**
 * The stage (commander, castle, catapult) has the sprite texel size at any
 * zoom, so its action reads while the camera shows the field ahead. Stage
 * coordinates are metres from the launch point at the stage scale.
 */
export function stageScale(gs: GameScene): number {
  return gs.camera.scale;
}


export function stx(gs: GameScene, x: number): number {
  return gs.camera.sx(0) + x * stageScale(gs);
}


export function sty(gs: GameScene, y: number): number {
  return gs.camera.sy(0) - y * stageScale(gs);
}


/** The cup in world metres, for the flier and the arc to leave from. */
export function cupWorld(gs: GameScene): { x: number; y: number } {
  const cup = cupPosition(gs);
  const k = stageScale(gs) / gs.camera.scale;
  return { x: cup.x * k, y: cup.y * k };
}


/** Display scale of an enlarged sprite drawn at the stage scale. */
export function stageSprite(gs: GameScene): number {
  return stageScale(gs) / ART_PPM / UPSCALE;
}


/**
 * Where the flier sits before release, in stage metres: the knight's shell
 * centre, sitting in the cup at the end of the arm.
 */
export function cupPosition(gs: GameScene): { x: number; y: number } {
  // The seat is at the exact launch angle, the same geometry as the sim's launch point.
  const d = armRadians(gs);
  const p = armPivot(gs);
  const len = armLength(gs);
  return { x: p.x + Math.cos(d) * len, y: p.y + Math.sin(d) * len + KNIGHT_SEAT / ART_PPM };
}


/** The arm's pivot in stage metres, from the launcher sheet. */
export function armPivot(gs: GameScene): { x: number; y: number } {
  const [, py] = gs.point('launcher', 'pivot');
  const ground = gs.art.sheet('launcher').points.ground;
  if (typeof ground !== 'number') throw new Error('launcher sheet has no ground row');
  return { x: PIVOT_X, y: (ground - py) / ART_PPM };
}


/** The arm's length in stage metres: from the pivot to the cup. */
export function armLength(gs: GameScene): number {
  const [px, py] = gs.point('launcher', 'pivot');
  const cups = gs.art.sheet('launcher').points.cups;
  const c0 = Array.isArray(cups) ? cups[0] : undefined;
  if (!Array.isArray(c0) || typeof c0[0] !== 'number' || typeof c0[1] !== 'number') throw new Error('launcher sheet has no cups');
  return Math.hypot(c0[0] - px, c0[1] - py) / ART_PPM;
}


/** The launch angle shown by the sweep, in radians (y up). */
export function armRadians(gs: GameScene): number {
  const p = gs.phase;
  switch (p.kind) {
    case 'angle':
      return angleRadians(toInput(angleAt(p.t)));
    case 'lock':
    case 'power':
    case 'fire':
    case 'flight':
    case 'landed':
      return angleRadians(p.angle);
    case 'result':
      return angleRadians(AIM.defaultAngle);
  }
}


/** The crank turns with the sweep and stops where the angle was locked. */
export function crankTurn(gs: GameScene): number {
  const p = gs.phase;
  if (p.kind === 'angle') return angleAt(p.t) * 4 * Math.PI;
  if (p.kind === 'lock' || p.kind === 'power' || p.kind === 'fire' || p.kind === 'flight' || p.kind === 'landed') return (p.angle / INPUT_MAX) * 4 * Math.PI;
  return 0;
}


export function drawCatapult(gs: GameScene): void {
  const shake = gs.shake;
  const [px] = gs.point('launcher', 'pivot');
  const ground = gs.art.sheet('launcher').points.ground;
  if (typeof ground !== 'number') throw new Error('launcher sheet has no ground row');
  const angles = gs.art.sheet('launcher').points.armAngles;
  if (!Array.isArray(angles)) throw new Error('launcher sheet has no arm angles');
  const scale = (stageSprite(gs) * UPSCALE) / gs.art.upscaleOf('launcher');
  const x = stx(gs, PIVOT_X) + shake.x;
  const y = sty(gs, 0) + shake.y;
  const crank = Math.floor(crankTurn(gs) / (Math.PI / 2)) % 4;
  const baseKey = gs.art.index('launcher', 'base', crank);
  const bs = gs.art.size('launcher', baseKey);
  gs.sBase.setTexture(gs.art.texture('launcher'), baseKey).setOrigin(px / bs.w, (ground + 1) / bs.h).setScale(scale).setPosition(x, y);
  // The arm frame nearest the aim; on release it recoils past vertical for a moment.
  const p = gs.phase;
  const idx = p.kind === 'flight' && p.t < 0.12 ? 8 : armFrame(gs);
  const armKey = gs.art.index('launcher', 'arm', idx);
  gs.sArm.setTexture(gs.art.texture('launcher'), armKey).setOrigin(px / bs.w, (ground + 1) / bs.h).setScale(scale).setPosition(x, y);
  // The bucket's front lip covers the knight while he sits in it.
  const seated = p.kind === 'angle' || p.kind === 'lock' || p.kind === 'power' || p.kind === 'fire';
  gs.sFront.setVisible(seated);
  if (seated) gs.sFront.setTexture(gs.art.texture('launcher'), gs.art.index('launcher', 'front', idx)).setOrigin(px / bs.w, (ground + 1) / bs.h).setScale(scale).setPosition(x, y);
  drawCastle(gs);
}


/** The castle stands behind the catapult and the commander; its guards cheer while the knight flies. */
export function drawCastle(gs: GameScene): void {
  const ground = gs.art.sheet('castle').points.ground;
  if (typeof ground !== 'number') throw new Error('castle sheet has no ground row');
  const p = gs.phase;
  const tick = gs.time.now / (1000 / 60);
  // The guards: they duck behind the battlements at the hammer's strike and the launch, turn to watch the
  // knight fly off, cheer while he is far out, and idle (blinking) during the aim.
  let anim = 'idle';
  let t = tick;
  if (p.kind === 'fire') anim = 'duck';
  else if (p.kind === 'flight' && p.t < 0.35) {
    anim = 'duck';
    t = 99;
  } else if (p.kind === 'flight' && p.t < 1.4) {
    anim = 'look';
    t = (p.t - 0.35) * 60;
  } else if (p.kind === 'flight' || p.kind === 'landed') anim = 'cheer';
  const has = gs.art.sheet('castle').anims[anim] !== undefined;
  const key = has ? gs.art.frame('castle', anim, t, anim === 'idle' || anim === 'cheer') : gs.art.frame('castle', 'idle', tick);
  const sz = gs.art.size('castle', key);
  gs.sCastle
    .setTexture(gs.art.texture('castle'), key)
    .setOrigin(1, (ground + 1) / sz.h)
    .setScale((stageSprite(gs) * UPSCALE) / gs.art.upscaleOf('castle'))
    .setPosition(stx(gs, monkX(gs) - CASTLE_GAP) + gs.shake.x, sty(gs, 0) + gs.shake.y);
}


/** Index of the baked arm angle nearest the aim (0 to 7). */
export function armFrame(gs: GameScene): number {
  const angles = gs.art.sheet('launcher').points.armAngles;
  if (!Array.isArray(angles)) throw new Error('launcher sheet has no arm angles');
  const deg = (armRadians(gs) * 180) / Math.PI;
  let idx = 0;
  for (let i = 0; i < 8; i++) if (Math.abs(Number(angles[i]) - deg) < Math.abs(Number(angles[idx]) - deg)) idx = i;
  return idx;
}


/** The monk stands at the back of the launcher, his hands at the crank. */
export function monkX(gs: GameScene): number {
  const [px] = gs.point('launcher', 'pivot');
  const [fx] = gs.point('monk', 'feet');
  return PIVOT_X + (LAUNCHER_CRANK_X - px) / ART_PPM - (MONK_HANDS_X - fx) / ART_PPM;
}


/** The monk's frame: crank while aiming, take the mallet, raise it with the power, strike, recover. */
export function monkFrame(gs: GameScene): { sheet: string; key: string } {
  const p = gs.phase;
  const tick = gs.time.now / (1000 / 60);
  const M = (key: string): { sheet: string; key: string } => ({ sheet: 'monk', key });
  const X = (anim: string, t: number, loop = true): { sheet: string; key: string } => ({ sheet: 'commander-extra', key: gs.art.frame('commander-extra', anim, t, loop) });
  // The comedy layer first (comedy.ts): the foot tap, the daily silly moment, the helmet toss.
  // The surprise first: the hammer's head flew off on a PERFECT, and he stares at the bare handle (surprise.ts).
  if (surpriseHandle(gs)) return X('handle', (p.kind === 'flight' || p.kind === 'angle' ? p.t : 2) * 60, false);
  const gag = gs.comedy.commander();
  if (gag !== null) return gag;
  switch (p.kind) {
    case 'angle':
      return M(gs.art.index('monk', 'crank', Math.floor(crankTurn(gs) / (Math.PI / 2)) % 4));
    case 'lock':
      return M(gs.art.frame('monk', 'take', p.t * 60, false));
    case 'power':
      return M(gs.art.index('monk', 'raise', Math.round(powerAt(p.t) * 4)));
    case 'fire':
      // Wind-up, smear, impact within the 60 ms before the release.
      return M(gs.art.index('monk', 'strike', p.t < AIM.releaseDelay * 0.35 ? 0 : p.t < AIM.releaseDelay * 0.7 ? 1 : 2));
    case 'flight':
      if (p.t < 0.12) return M(gs.art.index('monk', 'strike', 2));
      if (p.t < 0.3) return M(gs.art.index('monk', 'strike', 3));
      if (p.t < 0.5) return M(gs.art.index('monk', 'strike', 4));
      // A weak launch: he covers his eyes.
      if (gs.verdict.text === 'LOW' && p.t < 2.5) return X('cover-eyes', (p.t - 0.5) * 60);
      return idleFrame(gs, tick);
    case 'landed':
      return reactionFrame(gs, p.runner.distance(), tick);
    case 'result':
      return idleFrame(gs, tick);
  }
}

/** His idle (the sneeze is the daily silly moment in comedy.ts now). */
function idleFrame(gs: GameScene, tick: number): { sheet: string; key: string } {
  return { sheet: 'monk', key: gs.art.frame('monk', 'idle', tick) };
}


/**
 * The commander's reaction to a finished throw: arms up for a new best,
 * a facepalm for a stop just short of a bomb or a throw well under the
 * best, and a calm shrug (idle) otherwise.
 */
export function reactionFrame(gs: GameScene, dist: number, tick: number): { sheet: string; key: string } {
  const earlier = gs.distances.slice(0, -1);
  const best = earlier.length > 0 ? Math.max(...earlier) : 0;
  const X = (anim: string, loop = true): { sheet: string; key: string } => ({ sheet: 'commander-extra', key: gs.art.frame('commander-extra', anim, tick, loop) });
  const t = gs.phase.kind === 'landed' ? gs.phase.t * 60 : tick;
  // A new all-time record: he throws his helmet up and catches it.
  if (!gs.practice && gs.record !== null && gs.record.day === gs.field.day && Math.abs(gs.record.distance - dist) < 0.05 && earlier.length > 0)
    return { sheet: 'commander-extra', key: gs.art.frame('commander-extra', 'helmet-toss', t, false) };
  // Stopped just short of a bomb: hands on his head.
  if (gs.shortGap >= 0) return X('hands-on-head');
  if (best > 0 && dist < best * 0.8) return { sheet: 'monk', key: gs.art.index('monk', 'facepalm', 0) };
  if (dist > best) return { sheet: 'monk', key: gs.art.frame('monk', 'celebrate', tick) };
  return X('shrug');
}


export function drawMonk(gs: GameScene): void {
  const mf = monkFrame(gs);
  const key = mf.key;
  const [fx, fy] = gs.point(mf.sheet, 'feet');
  const sz = gs.art.size(mf.sheet, key);
  // Jogging back to the crank (comedy.ts), he faces left: the sheet mirrored about his feet.
  const back = gs.comedy.runBack() > 0;
  gs.sMonk
    .setTexture(gs.art.texture(mf.sheet), key)
    .setOrigin(back ? 1 - (fx + 1) / sz.w : fx / sz.w, (fy + 1) / sz.h)
    .setScale(stageSprite(gs))
    .setFlipX(back)
    .setPosition(stx(gs, monkX(gs) + gs.comedy.runBack() * RUN_METRES) + gs.shake.x, sty(gs, 0) + gs.shake.y);
}


/** The power gauge beside the monk: a short track with a marked top zone that glows when the hammer is in it. */
/**
 * The power bar next to the commander: as tall as he is, thick, with a
 * bold frame. The fill turns from green through yellow to red-gold at the
 * top, and the gold perfect zone is a wide band with a glint.
 */
export function drawGauge(gs: GameScene): void {
  const p = gs.phase;
  // It shows while the hammer rises and holds the tapped value through the strike and the first 0.45 s of flight,
  // with a white flash on the marker, then fades.
  const hold = p.kind === 'flight' ? p.t : p.kind === 'fire' ? 0 : -1;
  if (p.kind !== 'power' && p.kind !== 'fire' && !(p.kind === 'flight' && p.t < 0.45)) return;
  const g = gs.ui;
  const T = gs.worldT();
  const value = p.kind === 'power' ? powerAt(p.t) : p.power / INPUT_MAX;
  const alpha = hold > 0.25 ? Math.max(0, 1 - (hold - 0.25) / 0.2) : 1;
  const w = 11 * T;
  const h = 56 * T;
  // On the catapult bed behind the arm, left of its pivot and right of the commander: the arc's first dots, in front
  // of the knight, stay clear, and it is on screen on every phone.
  const x = Math.round(stx(gs, PIVOT_X) - 14 * T - w + gs.shake.x);
  const y = Math.round(sty(gs, 0) - h - 4 * T + gs.shake.y);
  if (alpha < 1) {
    g.fillStyle(MARK.ink, alpha * 0.9).fillRect(x - 2 * T, y - 2 * T, w + 4 * T, h + 4 * T);
    const fh = h * value;
    g.fillStyle(MARK.gold, alpha).fillRect(x, y + h - fh, w, fh);
    return;
  }
  const zone = h * (1 - AIM.perfectFrom);
  const inside = value >= AIM.perfectFrom;
  // Frame: ink outline, cream inner border, dark well.
  g.fillStyle(MARK.ink, 1).fillRect(x - 2 * T, y - 2 * T, w + 4 * T, h + 4 * T);
  g.fillStyle(0xfffae6, 1).fillRect(x - T, y - T, w + 2 * T, h + 2 * T);
  g.fillStyle(0x363247, 1).fillRect(x, y, w, h);
  // The perfect zone band at the top, brighter while the fill is in it.
  g.fillStyle(inside ? MARK.goldLight : MARK.gold, 1).fillRect(x, y, w, zone);
  // A pulsing gold outline marks the zone to hit.
  const pulse = 0.55 + 0.45 * Math.sin(gs.time.now / 140);
  g.lineStyle(T, MARK.goldLight, pulse).strokeRect(x - T * 0.5, y - T * 0.5, w + T, zone + T);
  // The fill, coloured by height: green, yellow, then red-gold.
  const fillH = h * value;
  const col = value < 0.5 ? lerpColour(0x75c74c, 0xfac832, value * 2) : lerpColour(0xfac832, 0xeb493b, (value - 0.5) * 2);
  g.fillStyle(col, 1).fillRect(x + T, y + h - fillH, w - 2 * T, fillH);
  g.fillStyle(0xffffff, 0.35).fillRect(x + T, y + h - fillH, T, fillH);
  // The marker: a notch across the bar at the value.
  const my = Math.round(y + h - fillH);
  g.fillStyle(MARK.ink, 1).fillRect(x - 3 * T, my - T, w + 6 * T, 3 * T);
  g.fillStyle(inside ? MARK.goldLight : 0xffffff, 1).fillRect(x - 2 * T, my, w + 4 * T, T);
  // The tap: the reached segment flashes white for 80 ms.
  if (hold >= 0 && (p.kind === 'fire' || hold < 0.08)) g.fillStyle(0xffffff, 0.85).fillRect(x + T, my, w - 2 * T, Math.min(6 * T, y + h - my));
  // A glint that runs across the gold band once per sweep.
  const glint = ((p.t / AIM.powerPeriod) % 1) * (w + zone);
  g.fillStyle(0xffffff, 0.8).fillRect(x + Math.min(w - T, Math.max(0, glint - zone)), y + Math.max(0, zone - glint), T, Math.min(zone, T * 3));
}



/**
 * The angle dial at the knight's seat while the angle sweeps: a fan from
 * the lowest to the highest launch angle, a gold band where a good throw
 * hits the first pot, and a needle on the current angle that glows inside it.
 */
/**
 * A small angle gauge beside the catapult base, never over the arm or the
 * knight: a quarter-circle track with ticks, the gold band as a wedge on
 * the track, and a pointer that follows the arm.
 */
export function drawAngleDial(gs: GameScene): void {
  const p = gs.phase;
  if (p.kind !== 'angle' && p.kind !== 'lock') return;
  const g = gs.ui;
  const T = gs.worldT();
  const [px] = gs.point('launcher', 'pivot');
  // The base's right end is 76 - pivot px right of the pivot; the gauge stands just past it on the ground.
  const cx = stx(gs, PIVOT_X) + (76 - px + 6) * T + gs.shake.x;
  const cy = sty(gs, 0) - 2 * T + gs.shake.y;
  const r = 14 * T;
  const input = p.kind === 'angle' ? toInput(angleAt(p.t)) : p.angle;
  const toScreen = (inp: number): number => -angleRadians(inp);
  const band = gs.perfectAngles;
  const inside = band !== null && input >= band.lo && input <= band.hi;
  // Track: ink under cream, from the lowest to the highest launch angle.
  g.lineStyle(5 * T, MARK.ink, 1).beginPath();
  g.arc(cx, cy, r, toScreen(0), toScreen(INPUT_MAX), true).strokePath();
  g.lineStyle(3 * T, 0xfffae6, 1).beginPath();
  g.arc(cx, cy, r, toScreen(0), toScreen(INPUT_MAX), true).strokePath();
  if (band !== null) {
    g.lineStyle(3 * T, MARK.gold, inside ? 1 : 0.85).beginPath();
    g.arc(cx, cy, r, toScreen(band.lo), toScreen(band.hi), true).strokePath();
  }
  for (let i = 0; i <= 4; i++) {
    const a = toScreen((INPUT_MAX * i) / 4);
    g.lineStyle(T, MARK.ink, 1).lineBetween(cx + Math.cos(a) * (r + 2 * T), cy + Math.sin(a) * (r + 2 * T), cx + Math.cos(a) * (r + 4 * T), cy + Math.sin(a) * (r + 4 * T));
  }
  // The pointer: a short ink stroke from the hub to the track, gold inside the band.
  const a = toScreen(input);
  g.lineStyle(3 * T, MARK.ink, 1).lineBetween(cx, cy, cx + Math.cos(a) * (r + T), cy + Math.sin(a) * (r + T));
  g.lineStyle(T, inside ? MARK.goldLight : 0xffffff, 1).lineBetween(cx, cy, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  g.fillStyle(MARK.ink, 1);
  fillDisc(g, cx, cy, 2.5 * T);
  g.fillStyle(inside ? MARK.gold : MARK.red, 1);
  fillDisc(g, cx, cy, 1.5 * T);
}




/** The dotted aim arc: the true first second of flight for the power and angle shown now. */
/**
 * The aim preview: the true path from the bucket over the apex to the
 * first ground contact, one dot per equal time step, small and apart. A
 * gold ring marks the landing on the ground; a landing beyond the view
 * gets an arrow at the screen edge with its distance.
 */
export function drawArc(gs: GameScene): void {
  const p = gs.phase;
  gs.arcDigits.begin();
  if (p.kind !== 'power' && p.kind !== 'angle' && p.kind !== 'lock') {
    gs.arcDigits.end();
    return;
  }
  // While the angle is chosen the arc uses a reference power; then it grows and shrinks with the hammer.
  const power = p.kind === 'power' ? toInput(powerAt(p.t)) : AIM.referencePower;
  const angle = p.kind === 'angle' ? toInput(angleAt(p.t)) : p.angle;
  const { pts, land } = aimArc(gs.field, gs.flier, power, angle);
  const g = gs.gfx;
  const c = gs.camera;
  const u = gs.u;
  const W = gs.scale.width;
  const H = gs.scale.height;
  // Dots by distance on screen: one every ARC_DOT_GAP CSS px along the visible path, so it reads as a dotted curve
  // at any zoom. The first third has larger dots, so the direction off the bucket is clear.
  const screen = pts.map((q) => ({ x: c.sx(q.x), y: c.sy(q.y) })).filter((q) => q.x <= W + 20 && q.y > -20);
  let total = 0;
  for (let i = 1; i < screen.length; i++) total += Math.hypot((screen[i]?.x ?? 0) - (screen[i - 1]?.x ?? 0), (screen[i]?.y ?? 0) - (screen[i - 1]?.y ?? 0));
  const gap = ARC_DOT_GAP * u;
  let next = gap;
  let walked = 0;
  for (let i = 1; i < screen.length; i++) {
    const a = screen[i - 1];
    const b = screen[i];
    if (a === undefined || b === undefined) continue;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    while (seg > 0 && walked + seg >= next) {
      const t = (next - walked) / seg;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      const along = Math.min(1, next / Math.max(1, total));
      const r = (along < 1 / 3 ? 3 : 2.3 - 0.8 * along) * u;
      g.fillStyle(MARK.ink, 0.9 - 0.4 * along);
      fillDisc(g, x, y, r + 0.9 * u);
      g.fillStyle(0xffffff, 1 - 0.45 * along);
      fillDisc(g, x, y, r);
      next += gap;
    }
    walked += seg;
  }
  const T = gs.worldT();
  const lx = c.sx(land.x);
  const ly = c.sy(gs.groundH(land.x));
  const dist = Math.max(0, land.x - LAUNCH.x);
  if (lx <= W - 8 * T) {
    // The landing marker: a gold ring lying on the ground.
    g.lineStyle(3 * T, MARK.ink, 1).strokeEllipse(lx, ly, 10 * T, 4 * T);
    g.lineStyle(1.5 * T, MARK.gold, 1).strokeEllipse(lx, ly, 10 * T, 4 * T);
  } else {
    // Beyond the view: an arrow at the right edge, at the height where the dots leave, with the distance.
    const last = pts.filter((q) => c.sx(q.x) <= W).pop() ?? pts[0];
    // Below the wind flag and the push preview in the top right corner.
    const ay = Math.min(H * 0.7, Math.max(H * 0.36, last === undefined ? H / 2 : c.sy(last.y)));
    const ax = W - 6 * T;
    g.fillStyle(MARK.ink, 1).fillTriangle(ax + 2 * T, ay, ax - 7 * T, ay - 6 * T, ax - 7 * T, ay + 6 * T);
    g.fillStyle(MARK.gold, 1).fillTriangle(ax, ay, ax - 6 * T, ay - 4 * T, ax - 6 * T, ay + 4 * T);
    gs.arcDigits.draw(`${groupInt(Math.round(dist))}m`, ax - 22 * T, ay + 13 * T, 'small', T);
  }
  gs.arcDigits.end();
}

/** Out of pushes: a small arrow bobs beside the next gem ahead on screen (left of it, pointing at it). */
function drawGemArrow(gs: GameScene, g: Phaser.GameObjects.Graphics, runner: ThrowRunner): void {
  const s = runner.state;
  const H = gs.hudT();
  if (s.charges === 0 && s.frenzyLeft === 0) {
    const c = gs.camera;
    const gi = gs.field.gems.findIndex((gm, i) => s.gemsTaken[i] !== true && gm.x > s.x && c.sx(gm.x) < gs.scale.width - 10 * H);
    const gm = gi >= 0 ? gs.field.gems[gi] : undefined;
    if (gm !== undefined) {
      const T = gs.worldT();
      const x = c.sx(gm.x) + gs.shake.x;
      const bob = Math.abs(Math.sin(gs.time.now / 180)) * 3 * T;
      const y = c.sy(gm.y) + gs.shake.y;
      const ax = x - 14 * T - bob;
      g.fillStyle(0x1b192e, 1).fillTriangle(ax + 6 * T, y, ax - T, y - 6 * T, ax - T, y + 6 * T);
      g.fillStyle(0xfffae6, 1).fillTriangle(ax + 4 * T, y, ax, y - 4 * T, ax, y + 4 * T);
    }
  }
}
