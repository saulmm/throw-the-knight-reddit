import { leaveReplay } from './replayUi';
import { laughingBomb } from './bombLaugh';
import { rideSeat } from './creatureRides';
import { formFrame } from './forms';
import { nudgeOnPush } from './boostNudge';
import { lavaPose } from './lava';
import * as Phaser from 'phaser';
import { ART_PX_PER_M, FLIER_RADIUS, OBJECTS, TRIGGER_PAD } from '../../shared/sim/tuning';
import { BOOST_LIVE, BOOST_REARM, CAMERA, FLIER_POSE, GAG_CLOSE, LAUNCH_CLOSE, LAUNCH_FEEL, PRACTICE_GAG_CLOSE } from '../tuning';
import { ThrowRunner } from './runner';
import { UPSCALE } from '../gba/art';
import { fillDisc, SLIDE_SHOW, GAP_SHOW, MARK, PRESS_FLASH, TRAIL_SECONDS, CAPE_COLOUR, ROCKET_COUGH_TICKS, SPRING_TOP_SQUASHED, SQUISH_FEET, SCORCH_TIME } from './shared';
import type { GameScene } from './GameScene';
import { cupWorld } from './stage';
import { springBase } from './blasts';
import { endCardShownFor } from './result';
import { buttonKeepsKey } from './noFocus';
import { keyClaimed } from './keyClaims';
import { quality } from '../quality';
import { armedNow } from './armed';
import { group1 } from '../../shared/format';
import { slotAlpha } from './hudStack';

/** A box in screen pixels: left, right, top, bottom. */
export type ScreenBox = { l: number; r: number; t: number; b: number };

/**
 * The screen boxes of the bombs still in the field within `reach` metres of world x, a hanging bomb with its
 * balloon above it: labels that must keep off bombs test against these (the stop callout, the combo label).
 */
/** The flier's light rim: alpha of each cream copy. */
const GLOW_ALPHA = 0.6;

export function bombRects(gs: GameScene, runner: ThrowRunner, x: number, reach = 40): ScreenBox[] {
  const c = gs.camera;
  const out: ScreenBox[] = [];
  gs.field.objects.forEach((o, i) => {
    if (runner.state.consumed[i] || Math.abs(o.x - x) > reach) return;
    const sh = OBJECTS[o.kind];
    const r = (sh.shape === 'circle' ? sh.r : 2.4) * c.scale;
    const ox = c.sx(o.x) + gs.shake.x;
    const oy = c.sy(o.y) + gs.shake.y;
    out.push({ l: ox - r, r: ox + r, t: oy - r - (gs.onGroundObject(o) ? 0 : 3.5 * c.scale), b: oy + r });
  });
  return out;
}

/**
 * The flier points along its velocity through a damped spring, so it lags
 * a little, overshoots a little, and wobbles. Slow or at rest it levels out.
 */
export function updatePose(gs: GameScene, dt: number, runner: ThrowRunner): void {
  if (dt <= 0) return;
  const s = runner.state;
  const speed = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
  gs.poseClock += dt;
  let target = 0;
  if (!s.atRest && speed > FLIER_POSE.levelSpeed && !s.grounded) {
    target =
      Math.atan2(s.vy, s.vx) +
      FLIER_POSE.wobble * Math.sin(gs.poseClock * FLIER_POSE.wobbleHz * 2 * Math.PI);
  }
  let diff = target - gs.pose;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const w = FLIER_POSE.stiffness;
  // Substeps keep the stiff spring stable on long frames.
  const n = Math.ceil(dt / (1 / 240));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    const accel = w * w * diff - 2 * FLIER_POSE.damping * w * gs.poseVel;
    gs.poseVel += accel * h;
    gs.pose += gs.poseVel * h;
    diff -= gs.poseVel * h;
  }
}


/**
 * The trail: a short row of pixel dashes in the flier's cape colour over
 * the last TRAIL_SECONDS of the path, shrinking and fading; longer and
 * brighter just after a blast, gold for the first second of a PERFECT
 * launch. No line ever spans the screen.
 */
/**
 * The armed trail (REVIEW-12 #1): soft round white-gold dots with the UI's ink edge, as the armed aim line (armed.ts),
 * spaced evenly on screen along the path since the BOOST; they shrink and fade toward the oldest. Never squares: a player
 * read square marks by the knight as a glitch.
 */
function drawArmedTrail(gs: GameScene, span: number): void {
  const g = gs.gfx;
  const c = gs.camera;
  const T = gs.worldT();
  const gap = 6 * T;
  let carry = 0;
  let prev: { x: number; y: number; age: number } | null = null;
  for (let i = gs.trail.length - 1; i >= 0; i--) {
    const q = gs.trail[i];
    if (q === undefined || q.t < armedTrail.from) break;
    const age = (gs.simClock - q.t) / span;
    if (age >= 1) break;
    const pt = { x: c.sx(q.x), y: c.sy(q.y), age };
    if (prev !== null) {
      const dx = pt.x - prev.x;
      const dy = pt.y - prev.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      for (let d = carry; d < len; d += gap) {
        const u = d / Math.max(1e-6, len);
        const k = prev.age + (pt.age - prev.age) * u;
        const r = (0.5 + 1.2 * (1 - k)) * T;
        const a = Math.min(1, 1.3 * (1 - k) * (1 - k));
        const x = prev.x + dx * u;
        const y = prev.y + dy * u;
        fillDisc(g.fillStyle(0x1b192e, 0.7 * a), x, y, r + 0.6 * T, 8);
        fillDisc(g.fillStyle(0xffe48a, a), x, y, r, 8);
      }
      carry = ((carry - len) % gap + gap) % gap;
    }
    prev = pt;
  }
}

/** The armed gold trail (drawTrail): whether it showed last frame, and the sim time it began. */
const armedTrail = { on: false, from: 0 };

export function drawTrail(gs: GameScene): void {
  const g = gs.gfx;
  const c = gs.camera;
  const T = gs.worldT();
  const sb = gs.fx.sinceBlast();
  const boosted = sb >= 0 && sb < 0.5;
  const p = gs.phase;
  // A dive streaks: a longer, white trail while the finger is held.
  const diving = p.kind === 'flight' && p.runner.state.diving;
  const armedNowFlag = p.kind === 'flight' && armedNow(gs, p.runner);
  // Armed: longer the faster he goes (from 2x at rest to 3.5x at 45 m/s and over).
  const armedSpan = p.kind === 'flight' ? TRAIL_SECONDS * (2 + 1.5 * Math.min(1, Math.hypot(p.runner.state.vx, p.runner.state.vy) / 45)) : TRAIL_SECONDS;
  const span = diving ? TRAIL_SECONDS * 2 : armedNowFlag ? armedSpan : boosted ? TRAIL_SECONDS * 1.6 : TRAIL_SECONDS;
  const cape = CAPE_COLOUR[gs.flier];
  const fire = p.kind === 'flight' && p.runner.state.fever;
  // Armed (REVIEW-12 #1: the gold rim alone went unseen): the path since the BOOST is a gold glint trail, so the player
  // sees at the knight that the next set piece kicks in full. Not over the fever fire or a dive's streak.
  const armed = armedNowFlag && !fire && !diving;
  if (armed && !armedTrail.on) armedTrail.from = gs.simClock;
  armedTrail.on = armed;
  if (armed) drawArmedTrail(gs, span);
  for (let i = gs.trail.length - 1; i >= 0; i--) {
    const q = gs.trail[i];
    if (q === undefined) continue;
    const age = (gs.simClock - q.t) / span;
    if (age >= 1) break;
    const gilt = armed && q.t >= armedTrail.from;
    if (i % 2 === 1 && !gilt) continue;
    if (gilt) continue;
    const gold = gs.perfectTrail && q.t < 1;
    const size = Math.max(1, (fire ? 4 : boosted ? 3 : 2.2) * T * (1 - age));
    g.fillStyle(gold ? MARK.gold : fire ? (i % 4 === 0 ? 0xfa5119 : 0xffb726) : diving ? 0xffffff : cape, (boosted || diving || fire ? 1 : 0.85) * (1 - age)).fillRect(Math.round(c.sx(q.x) - size / 2), Math.round(c.sy(q.y) - size / 2), Math.ceil(size), Math.ceil(size));
  }
}



/** Which knight animation and frame to show now. */
/**
 * The knight's frame and its sheet: the base poses from `knight-<flier>`, and
 * the comic ones from `gags-<flier>` (same box and centre): a salute in the
 * bucket before the day's first aim, a scream at launch, a brace in the blast,
 * panic diving at a bomb, smug on a combo, and the landing gags at rest
 * (head stuck, belly slide, pancake, a dance for a new best).
 */
export function knightFrame(gs: GameScene, runner: ThrowRunner | null): { sheet: string; key: string } {
  const base = `knight-${gs.flier}`;
  const gags = `gags-${gs.flier}`;
  const K = (key: string): { sheet: string; key: string } => ({ sheet: base, key });
  const G = (anim: string, tick: number, loop = true): { sheet: string; key: string } => ({ sheet: gags, key: gs.art.frame(gags, anim, tick, loop) });
  const sheet = base;
  const p = gs.phase;
  const tick = gs.time.now / (1000 / 60);
  // A bomb laughs at him (bombLaugh.ts): he shakes his fist at it.
  if (laughingBomb(gs) >= 0 && gs.art.sheet(gags).anims['fist'] !== undefined) return G('fist', tick);
  // The comedy layer first (comedy.ts): the salute, the landing gags, and the poses at rest.
  const gag = gs.comedy.knight(runner);
  if (gag !== null) return gag;
  // A lava burn: he screams for a moment as it throws him up (lava.ts).
  const burnt = lavaPose(gs, runner);
  if (burnt !== null) return burnt;
  if (runner === null || p.kind === 'fire') return K(gs.art.frame(sheet, 'loaded', tick));
  const s = runner.state;
  const t = p.kind === 'flight' || p.kind === 'landed' ? p.t : 0;
  if (s.atRest) return K(gs.art.frame(sheet, `land-${gs.landing}`, tick));
  if (p.kind === 'flight' && p.t < LAUNCH_FEEL.beat + LAUNCH_CLOSE) return G('scream', tick);
  // Braced in a blast's hit-stop.
  if (gs.fx.sinceBlast() < 0 && t - gs.lastBoost < 0.2) return G('brace', tick);
  // Diving at a bomb just ahead and below: panic.
  if (s.diving && gs.field.objects.some((o, i) => !s.consumed[i] && o.x > s.x && o.x - s.x < 15 && o.y < s.y)) return G('panic', tick);
  if (t - gs.lastBonk < 0.35) return K(gs.art.frame(sheet, 'bonk', (t - gs.lastBonk) * 60, false));
  // Sliding fast he tumbles through the roll steps, faster the faster he goes; slow, he scrapes upright.
  if (s.grounded && Math.abs(s.vx) > 4) return K(gs.art.index(sheet, 'bonk', 1 + (Math.floor(s.x / 2.5) % 3)));
  // On the big dragon (dragonRide.ts): astride, holding its horns.
  if (s.mount > 0 || s.cride.left > 0) return G('mount', tick);
  // On a rocket: the clamp, then riding astride.
  if (s.ride > 0) return K(t - gs.lastGrab < 0.16 ? gs.art.index(sheet, 'clamp', 0) : gs.art.frame(sheet, 'ride', tick));
  // On a spring: squashed flat during its hit-stop (the flight clock stands still), then stretched as it throws him.
  if (t - gs.lastSpring < 0.22) return K(gs.art.index(sheet, 'squish', t - gs.lastSpring < 0.01 ? 0 : 1));
  if (t - gs.lastTap < 0.22) return K(gs.art.frame(sheet, 'flap', (t - gs.lastTap) * 60, false));
  if (t - gs.lastBoost < 0.18) return K(gs.art.frame(sheet, 'boost', (t - gs.lastBoost) * 60, false));
  // Lean along the flight in five baked steps; the sprite itself never rotates. Level and on a combo of 3 or more: smug.
  const deg = (gs.pose * 180) / Math.PI;
  if (s.combo >= 3 && Math.abs(deg) < 15) return G('smug', tick);
  // Over the rim of the world: he leans right over and looks down for a moment.
  if (gs.time.now - gs.finaleAt < 1200) return K(gs.art.index(sheet, 'fly', 4));
  return K(gs.art.index(sheet, 'fly', Math.round((Math.max(-40, Math.min(40, deg)) + 40) / 20)));
}


export function drawFlier(gs: GameScene, runner: ThrowRunner | null): void {
  const c = gs.camera;
  const u = gs.u;
  const pos = runner?.position() ?? cupWorld(gs);
  const p = gs.phase;
  // His shadow on the ground under him: smaller and fainter the higher he is (the clearest cue for height and landing).
  if (runner !== null) {
    const gh = gs.groundH(pos.x);
    const up = Math.max(0, pos.y - FLIER_RADIUS - gh);
    const k = Math.max(0, 1 - up / 25);
    if (k > 0) gs.gfx.fillStyle(0x1b192e, 0.3 * k).fillEllipse(c.sx(pos.x) + gs.shake.x, c.sy(gh) + gs.shake.y, 14 * gs.worldT() * (0.4 + 0.6 * k), 4 * gs.worldT() * (0.4 + 0.6 * k));
  }
  const riding = runner !== null && p.kind === 'flight' && runner.state.ride > 0;
  // The ride wobbles him and the rocket together, a little up and down.
  const rideWob = riding && !gs.fx.reducedMotion ? Math.sin(gs.time.now / 85) * 1.3 * gs.worldT() : 0;
  if (riding && runner !== null && p.kind === 'flight') drawRocket(gs, runner, pos, p.t, rideWob);
  else gs.sRocket.setVisible(false);
  drawPuffs(gs);
  drawPushBurst(gs, runner);
  // After a spring: a vertical streak under him as he shoots up.
  const ss = p.kind === 'flight' ? p.t - gs.lastSpring : 1e9;
  if (ss >= 0 && ss < 0.6 && runner !== null && !gs.fx.reducedMotion) {
    const T0 = gs.worldT();
    const a = 1 - ss / 0.6;
    const kx = c.sx(pos.x) + gs.shake.x;
    const ky = c.sy(pos.y) + gs.shake.y;
    for (const [dx, len] of [[-4, 26], [0, 40], [4, 22]] as const)
      gs.gfx.fillStyle(0xffffff, 0.75 * a).fillRect(Math.round(kx + dx * T0), Math.round(ky + 8 * T0), Math.round(T0 * 1.5), Math.round(len * T0 * a));
  }
  // A white wisp when he flies through a cloud.
  if (runner !== null && p.kind === 'flight' && !runner.state.grounded && gs.time.now - gs.lastWisp > 120 && gs.world.cloudAt(c.sx(pos.x), c.sy(pos.y))) {
    gs.lastWisp = gs.time.now;
    gs.wisps.push({ x: pos.x, y: pos.y, t0: gs.time.now });
  }
  gs.wisps = gs.wisps.filter((w) => gs.time.now - w.t0 < 500);
  for (const w of gs.wisps) {
    const a = (gs.time.now - w.t0) / 500;
    const T0 = gs.worldT();
    for (let i = -1; i <= 1; i++) fillDisc(gs.gfx.fillStyle(0xffffff, 0.7 * (1 - a)), c.sx(w.x) - a * 10 * T0 + i * 3 * T0, c.sy(w.y) + i * 2 * T0, (2 + 4 * a) * T0);
  }
  // The ghost of the day's best throw: a pale knight along its path, tick for tick.
  const gp = gs.ghostPath;
  if (gp !== null && runner !== null && p.kind === 'flight' && !gs.fx.reducedMotion) {
    const n = gp.length / 2;
    const i = Math.min(runner.state.tick, n - 1);
    const gx = gp[i * 2] ?? 0;
    const gy = gp[i * 2 + 1] ?? 0;
    const gsheet = `knight-${gs.ghostFlier}`;
    const gkey = gs.art.index(gsheet, i === n - 1 ? 'land-belly' : 'fly', i === n - 1 ? 0 : 2);
    const gsz = gs.art.size(gsheet, gkey);
    const [gox, goy] = gs.point(gsheet, 'centre');
    gs.sGhost
      .setVisible(true)
      .setTexture(gs.art.texture(gsheet), gkey)
      .setOrigin(gox / gsz.w, goy / gsz.h)
      .setScale(gs.worldT() / UPSCALE)
      .setPosition(c.sx(gx) + gs.shake.x, c.sy(gy) + gs.shake.y)
      .setTint(0xdde5eb)
      .setTintMode(Phaser.TintModes.FILL)
      .setAlpha(0.5);
  } else gs.sGhost.setVisible(false);
  // One scale: the knight is drawn at the world's art texel, like everything else.
  const scale = gs.worldT() / UPSCALE;
  gs.knightTexel = scale * UPSCALE;
  // Transformed (forms.ts): the form's sprite instead of his own.
  const kf = formFrame(gs, runner) ?? knightFrame(gs, runner);
  const sheet = kf.sheet;
  const key = kf.key;
  const [ox, oy] = gs.point(sheet, 'centre');
  const sz = gs.art.size(sheet, key);
  let sx = c.sx(pos.x) + gs.shake.x;
  let sy = c.sy(pos.y) + gs.shake.y + rideWob;
  // On a creature ride he sits on its seat, its feet on the ground (creatureRides.ts).
  const seat = rideSeat();
  if (seat !== null) {
    sx = seat.x;
    sy = seat.y;
  }
  // Squashed on a spring during its hit-stop: he rests on the compressed spring's top.
  const so = gs.field.objects[gs.lastSpringObj];
  if (so !== undefined && p.kind === 'flight' && p.t - gs.lastSpring < 0.01) {
    const T0 = gs.worldT();
    sx = c.sx(so.x) + gs.shake.x;
    sy = springBase(gs, so) - (SPRING_TOP_SQUASHED + SQUISH_FEET) * T0;
  }
  // The snap: squashed on the pot during the blast's hit-stop, then a white flash and a stretch as it leaves.
  const sb = gs.fx.sinceBlast();
  const held = runner !== null && sb < 0 && gs.lastBoost >= 0 && p.kind === 'flight' && p.t - gs.lastBoost < 0.2;
  const stretch = sb >= 0 && sb < 0.12 ? 1 - sb / 0.12 : 0;
  // A ground contact squashes him for a moment, harder for a harder landing; in fast flight he stretches along his path.
  const ca = (gs.time.now - gs.contactAt) / 1000;
  // A bouncy day squashes harder and longer, so every landing reads as rubber.
  const bouncy = gs.field.twist === 'bouncy';
  const sqLen = bouncy ? 0.24 : 0.16;
  const squash = ca < sqLen && !gs.fx.reducedMotion ? gs.contactPower * (bouncy ? 0.75 : 0.45) * (1 - ca / sqLen) : 0;
  const sp = runner === null ? 0 : Math.hypot(runner.state.vx, runner.state.vy);
  const fly = runner !== null && !runner.state.grounded ? Math.min(0.12, sp / 1500) : 0;
  const pk = pushSquash(gs);
  const sxk = (held ? 1.3 : 1 - 0.18 * stretch) * (1 + squash) * (1 + fly) * pk.x;
  const syk = (held ? 0.72 : 1 + 0.28 * stretch) * (1 - squash) * (1 - fly * 0.5) * pk.y;
  // A slow slide scrapes: the knight wobbles a few degrees, more while he is still moving.
  const slide = runner !== null && p.kind === 'flight' ? slideGap(gs, runner) : null;
  const wobble = slide !== null && !gs.fx.reducedMotion ? Math.sin(gs.time.now / 70) * 4 * Math.min(1, Math.abs(runner?.state.vx ?? 0) / 5) : 0;
  gs.sKnight.setTexture(gs.art.texture(sheet), key).setOrigin(ox / sz.w, oy / sz.h).setScale(scale * sxk, scale * syk).setPosition(sx, sy).setAngle(wobble);
  // No white flash on him: on the white-hot fireball it made him vanish. The ink rim and the scorch carry the moment.
  if (sb >= 0 && sb < SCORCH_TIME) {
    // Scorched: sooty for a moment after the blast, fading back to its colours.
    const v = Math.round(110 + 145 * (sb / SCORCH_TIME));
    gs.sKnight.setTint((v << 16) | (v << 8) | v).setTintMode(Phaser.TintModes.MULTIPLY);
  } else gs.sKnight.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
  // The light rim: braced in the blast and for a moment after it, so he reads against the fireball.
  // Also on the ground at the end (review: lying at the stop he was lost in the grass): the ink rim while he creeps
  // slowly and once he has stopped.
  const lying = runner !== null && (p.kind === 'landed' || (p.kind === 'flight' && runner.state.grounded && Math.abs(runner.state.vx) < 6));
  const rim = runner !== null && ((p.kind === 'flight' && (held || (sb >= 0 && sb < 0.3))) || lying);
  const rt = gs.worldT();
  gs.sRim.forEach((r, i) => {
    if (!rim) {
      r.setVisible(false);
      return;
    }
    const dx = [1, -1, 0, 0][i] ?? 0;
    const dy = [0, 0, 1, -1][i] ?? 0;
    r.setVisible(true)
      .setTexture(gs.art.texture(sheet), key)
      .setOrigin(ox / sz.w, oy / sz.h)
      .setScale(scale * sxk, scale * syk)
      .setPosition(sx + dx * rt, sy + dy * rt)
      .setAngle(wobble)
      .setAlpha(lying ? 1 : sb >= 0 ? Math.max(0, 1 - sb / 0.3) : 1);
  });
  // The light rim (review 4): in flight and at the stop, a cream ring one texel outside him (two outside the ink rim).
  const glow = runner !== null && gs.sKnight.visible && (p.kind === 'flight' || p.kind === 'landed');
  const armed = armedNow(gs, runner);
  gs.sGlow.forEach((r, i) => {
    if (!glow) {
      r.setVisible(false);
      return;
    }
    // Armed (armed.ts): the rim turns gold and stands one texel further out, pulsing softly.
    const d = (rim ? 2 : 1) + (armed ? 1 : 0);
    const dx = ([1, -1, 0, 0][i] ?? 0) * d;
    const dy = ([0, 0, 1, -1][i] ?? 0) * d;
    const pulse = armed && !gs.fx.reducedMotion ? 0.8 + 0.2 * Math.sin(gs.time.now / 120) : 1;
    r.setVisible(true)
      .setTexture(gs.art.texture(sheet), key)
      .setOrigin(ox / sz.w, oy / sz.h)
      .setScale(scale * sxk, scale * syk)
      .setPosition(sx + dx * rt, sy + dy * rt)
      .setAngle(wobble)
      .setTint(armed ? 0xffd75a : 0xfffae6)
      .setAlpha((armed ? 0.95 * pulse : GLOW_ALPHA) * gs.sKnight.alpha);
  });
  if (sy < 0) {
    gs.gfx.fillStyle(0xfac832, 1).fillTriangle(sx, 6 * u, sx - 7 * u, 18 * u, sx + 7 * u, 18 * u);
  }
}


/** Distance marks in the scene: small wooden posts with a sign, the metres in the pixel font. */
/** The next ground bomb ahead of the flier, and the distance until its trigger is touched. */
export function gapAhead(gs: GameScene, runner: ThrowRunner): { gap: number; x: number; i: number } | null {
  const s = runner.state;
  let best: { gap: number; x: number; i: number } | null = null;
  gs.field.objects.forEach((o, i) => {
    if (s.consumed[i] || o.x <= s.x) return;
    const base = OBJECTS[o.kind];
    if (base.shape !== 'circle' || !gs.onGroundObject(o)) return;
    const edge = o.x - base.r - FLIER_RADIUS - TRIGGER_PAD;
    const gap = Math.max(0, edge - s.x);
    if (best === null || gap < best.gap) best = { gap, x: edge, i };
  });
  return best;
}


/** The gap ahead while the knight slides slowly on the ground, or null. */
export function slideGap(gs: GameScene, runner: ThrowRunner): { gap: number; x: number; i: number } | null {
  const s = runner.state;
  if (!s.grounded || s.atRest || Math.abs(s.vx) >= SLIDE_SHOW) return null;
  return gapAhead(gs, runner);
}


/**
 * The slide's suspense: dust behind the knight, and a dotted line on the
 * ground from him to the next bomb's trigger with the gap in numerals.
 * After a stop just short of a bomb, the gap in big numerals.
 */
export function drawSlide(gs: GameScene, runner: ThrowRunner | null): void {
  const g = gs.gfx;
  gs.almostK = 0;
  gs.gapRect = null;
  const c = gs.camera;
  const T = gs.worldT();
  const d = gs.gapDigits;
  d.begin();
  const p = gs.phase;
  if (runner !== null && p.kind === 'flight') {
    const slide = slideGap(gs, runner);
    const s = runner.state;
    if (slide !== null) {
      const kx = c.sx(s.x) + gs.shake.x;
      const gy = c.sy(gs.groundH(s.x)) + gs.shake.y;
      // Dust: three puffs that rise and fade behind the knight.
      const speed = Math.abs(s.vx);
      for (let i = 0; i < 3; i++) {
        const ph = ((gs.time.now / 400 + i / 3) % 1);
        const r = (2 + 2 * ph) * T * Math.min(1, speed / 4 + 0.3);
        fillDisc(g.fillStyle(0xf2d08d, 0.75 * (1 - ph)), kx - (6 + 10 * ph + i * 3) * T, gy - (2 + 5 * ph) * T, r);
      }
      // The almost-moment builds (feel pass): under 8 m the bomb's fuse fizzes harder as he creeps closer, and the
      // screen edges darken a little (drawUi reads gs.almostK).
      const k8 = Math.max(0, Math.min(1, 1 - slide.gap / 8));
      gs.almostK = k8;
      gs.almostBomb = slide.i;
      if (k8 > 0) {
        const o = gs.field.objects[slide.i];
        if (o !== undefined) {
          const sh = OBJECTS[o.kind];
          const r = sh.shape === 'circle' ? sh.r : 1;
          const fx = c.sx(o.x + r * 0.35) + gs.shake.x;
          const fy = c.sy(o.y + r * 1.15) + gs.shake.y;
          const n = 2 + Math.round(6 * k8);
          for (let i = 0; i < n; i++) {
            const a = (gs.time.now / 60 + i * 2.4) % (Math.PI * 2);
            const d = (1 + ((gs.time.now / 90 + i * 0.37) % 1) * (3 + 4 * k8)) * T;
            const sz = Math.max(1, Math.round(T * (i % 3 === 0 ? 2 : 1)));
            g.fillStyle(i % 2 === 0 ? 0xfac832 : 0xff8a5c, 1).fillRect(Math.round(fx + Math.cos(a) * d), Math.round(fy - Math.abs(Math.sin(a)) * d), sz, sz);
          }
        }
      }
      if (slide.gap < GAP_SHOW) {
        const bx = c.sx(slide.x) + gs.shake.x;
        // The dots run along the surface from the knight's front to the bomb's trigger edge.
        const from = kx + 8 * T;
        const yAt = (sx: number): number => c.sy(gs.groundH(c.x + (sx - gs.shake.x - gs.scale.width * CAMERA.anchorScreenX) / c.scale)) + gs.shake.y - 2 * T;
        for (let x = from; x < bx; x += 4 * T) g.fillStyle(0x1b192e, 1).fillRect(Math.round(x), Math.round(yAt(x) - T), Math.round(2 * T), Math.round(2 * T));
        // The gap's only number on screen (the HUD shows no second one). It reads at a glance: about half the knight's
        // height, and in the last 5 m (the "almost!" creep) it grows a little and turns orange as he closes in.
        const close = Math.max(0, Math.min(1, 1 - slide.gap / 5));
        const texel = T * ((12 + 3 * close) / 28);
        const label = `${slide.gap.toFixed(1)}m`;
        const lw = d.width(label, 'fine', texel);
        // Over the dots while they are longer than the label; as the gap closes it rises smoothly over the knight's head.
        const lift = Math.max(0, Math.min(1, (lw - (bx - from)) / Math.max(1, lw))) * 22 * T;
        // Kept whole on screen, at least 24 CSS px inside each edge (review 5 item 7: it was cut off at the right edge).
        const W = gs.scale.width;
        const edge = 24 * (W / Math.max(1, gs.canvasRect().width)) + lw / 2;
        const mid = Math.max(edge, Math.min(W - edge, (from + bx) / 2));
        // Cream to orange over the first 1.5 m of the creep (a tint of white leaves the glyphs as drawn).
        const o = Math.min(1, close * 3.3);
        const tint = (0xff << 16) | (Math.round(0xff + (0x8a - 0xff) * o) << 8) | Math.round(0xff + (0x5c - 0xff) * o);
        const ly = yAt(mid) - 3 * T - lift;
        d.draw(label, mid, ly, 'fine', texel, 1, undefined, o > 0 ? tint : undefined);
        const lh = d.height('fine', texel);
        gs.gapRect = { x: mid - lw / 2, y: ly - lh, w: lw, h: lh };
      }
    }
  }
  gs.calloutRect = null;
  // The stop callout waits for the landing gag's close-up (a stop just short of a bomb shows its gap at once).
  const gagEnd = gs.practice ? PRACTICE_GAG_CLOSE : GAG_CLOSE;
  // The end card takes the distance over (result.ts). A stop just short of a bomb shows its gap in the scene at once;
  // it fades out when the card comes, which shows the gap as a small line (the big label read as the distance).
  const shown = endCardShownFor();
  // Also gone once the bomb laughs at him (bombLaugh.ts): the end card says the gap.
  const fade = laughingBomb(gs) >= 0 ? 0 : shown < 0 ? 1 : Math.max(0, 1 - shown / GAP_FADE);
  if (p.kind === 'landed' && fade > 0 && (gs.shortGap >= 0 || (p.t >= gagEnd && shown < 0))) {
    // The stop callout: the distance (or, just short of a bomb, the gap) stamps in over the knight.
    // It stays whole on screen: never wider than the screen less a 16 px margin each side, and clamped inside it.
    const pos = p.runner.position();
    const short = gs.shortGap >= 0;
    const text = short ? `${gs.shortGap.toFixed(1)}m!` : `${group1(p.runner.distance())}m`;
    const since = Math.min(1, (short ? p.t : p.t - gagEnd) / (short ? 0.25 : 0.2));
    const pop = gs.fx.reducedMotion ? 1 : 1 + (short ? 0.1 : 0.12) * (1 - since) ** 2;
    const W = gs.scale.width;
    const rect = gs.canvasRect();
    const margin = 16 * (W / Math.max(1, rect.width));
    const base = T * (short ? 1.6 : 2) * (16 / 28);
    const texel = Math.min(base, (W - 2 * margin) / Math.max(1, d.width(text, 'fine', 1) * 1.12));
    const w = d.width(text, 'fine', texel * pop);
    const h = d.height('fine', texel * pop);
    const x = Math.max(margin + w / 2, Math.min(W - margin - w / 2, c.sx(pos.x) + gs.shake.x));
    // A free slot (review: it sat on a hanging bomb): the default height over him, else higher, else lower; the first
    // one whose box meets no bomb on screen (with its balloon) wins.
    const blockers = bombRects(gs, p.runner, pos.x);
    gs.landBlockers = blockers;
    const meets = (yy: number): boolean => blockers.some((k) => k.r > x - w / 2 && k.l < x + w / 2 && k.b > yy - h && k.t < yy);
    const top = 30 * gs.hudT() + h;
    const yDef = c.sy(gs.groundH(pos.x)) + gs.shake.y - 58 * T;
    const tries = [yDef, yDef - 40 * T, yDef - 80 * T, yDef + 22 * T].map((v) => Math.max(top, v));
    const y = tries.find((v) => !meets(v)) ?? tries[0] ?? yDef;
    // The ending's one label slot (REVIEW-13 #4): the stop callout takes it from the stars and the trait word; a word
    // born at the stop ("0.6 m short!", finale.ts) keeps it for its life (the callout counts as a second older).
    const born = gs.time.now - p.t * 1000 - 1000;
    d.draw(text, x, y, 'fine', texel, pop, undefined, undefined, fade * slotAlpha(gs, 'callout', Math.round(born / 50) * 50));
    gs.calloutRect = { x: x - w / 2, y: y - h, w, h };
  }
  // Any stop: the nearest bomb just ahead (within 15 m) sweats with relief: a drop slides off it and a tiny breath
  // puffs out, for about 0.8 s (the end beat's world reaction). Just short of it (the near miss), the face-to-face
  // payoff: a bigger drop and a long relieved breath, before the taunt.
  const shortStop = gs.shortGap >= 0;
  if (p.kind === 'landed' && p.t > (shortStop ? 0.1 : 0.2) && p.t < 1.0) {
    const pos = p.runner.position();
    const i = shortStop ? gs.almostBomb : gs.field.objects.findIndex((o, k) => !p.runner.state.consumed[k] && o.x > pos.x && o.x - pos.x < 15 && gs.onGroundObject(o) && OBJECTS[o.kind].shape === 'circle');
    const o = i >= 0 ? gs.field.objects[i] : undefined;
    if (o !== undefined) {
      const sh = OBJECTS[o.kind];
      const r = sh.shape === 'circle' ? sh.r : 1;
      const u = Math.max(1, Math.round(T * (shortStop ? 1.5 : 1)));
      const k = shortStop ? (p.t - 0.1) / 0.9 : (p.t - 0.2) / 0.8;
      const fade = Math.min(1, (1 - k) * 4);
      const dx = Math.round(c.sx(o.x + r * 0.7) + gs.shake.x);
      const dy = Math.round(c.sy(o.y + r * 0.6) + gs.shake.y + k * 6 * u);
      // The sweat drop: ink outline, light blue, a white glint.
      g.fillStyle(0x1b192e, fade).fillRect(dx - u, dy - 2 * u, 3 * u, 4 * u);
      g.fillStyle(0x99d4ff, fade).fillRect(dx, dy - u, u, 3 * u);
      g.fillStyle(0xffffff, fade).fillRect(dx, dy - u, u, u);
      // The relieved breath: two little puffs drifting from its far side.
      const bx = Math.round(c.sx(o.x + r) + gs.shake.x + (4 + 8 * k) * u);
      const by = Math.round(c.sy(o.y) + gs.shake.y - 2 * k * u);
      g.fillStyle(0xffffff, 0.8 * fade).fillRect(bx, by, 2 * u, 2 * u).fillRect(bx + 3 * u, by - u, 2 * u, 2 * u);
      // The near miss's long "whew": a third, bigger puff further out.
      if (shortStop) g.fillStyle(0xffffff, 0.65 * fade).fillRect(bx + 7 * u, by - 2 * u, 3 * u, 3 * u);
    }
  }
  // Stopped just short: the bomb sticks its tongue out at him, wagging (the payoff of the almost-moment).
  if (p.kind === 'landed' && gs.shortGap >= 0 && p.t > 0.6 && gs.almostBomb >= 0) {
    const o = gs.field.objects[gs.almostBomb];
    if (o !== undefined) {
      const sh = OBJECTS[o.kind];
      const r = sh.shape === 'circle' ? sh.r : 1;
      // "Nyah": the tongue flicks up and down fast while the whole taunt wiggles side to side.
      const still = gs.fx.reducedMotion;
      const wag = still ? 0 : Math.round(Math.sin(gs.time.now / 45) * 2 * T);
      const sway = still ? 0 : Math.round(Math.sin(gs.time.now / 120) * 1.5 * T);
      const tx = Math.round(c.sx(o.x - r * 0.95) + gs.shake.x) + sway;
      const ty = Math.round(c.sy(o.y - r * 0.15) + gs.shake.y) + wag;
      const u = Math.max(1, Math.round(T));
      const len = Math.round(Math.min(1, (p.t - 0.6) / 0.15) * 8 * u);
      g.fillStyle(0x1b192e, 1).fillRect(tx - len - 2 * u, ty - 2 * u, len + 4 * u, 8 * u);
      g.fillStyle(0xf06ea0, 1).fillRect(tx - len, ty, len + 2 * u, 4 * u);
      g.fillStyle(0xffb3d1, 1).fillRect(tx - len + u, ty, Math.max(u, len - 2 * u), u);
      g.fillStyle(0xc0407a, 1).fillRect(tx - Math.round(len / 2), ty + u, u, 3 * u);
      // Two little taunt ticks above the bomb, alternating.
      if (!still && Math.floor(gs.time.now / 160) % 2 === 0) {
        const bx = Math.round(c.sx(o.x) + gs.shake.x);
        const by = Math.round(c.sy(o.y + r * 1.6) + gs.shake.y);
        g.fillStyle(0x1b192e, 1).fillRect(bx - 5 * u, by, u, 3 * u).fillRect(bx + 4 * u, by - u, u, 3 * u);
      }
    }
  }
  d.end();
}


/**
 * The big rocket under him during a ride: the grab, then the flight, then
 * the sputter before the burst (with its cough), and smoke puffs behind.
 */
export function drawRocket(gs: GameScene, runner: ThrowRunner, pos: { x: number; y: number }, t: number, wob: number): void {
  const c = gs.camera;
  const T = gs.worldT();
  const s = runner.state;
  if (s.ride <= ROCKET_COUGH_TICKS && gs.coughAt === null) {
    gs.coughAt = t;
    gs.sfxMap.sfx.play('rocketCough');
  }
  const tick = gs.time.now / (1000 / 60);
  const key =
    gs.coughAt !== null
      ? gs.art.frame('rocket-ride', 'cough', (t - gs.coughAt) * 60, false)
      : t - gs.lastGrab < 0.2
        ? gs.art.frame('rocket-ride', 'grab', (t - gs.lastGrab) * 60, false)
        : gs.art.frame('rocket-ride', 'ride', tick);
  const [seatX, seatY] = gs.point('rocket-ride', 'seat');
  const sz = gs.art.size('rocket-ride', key);
  const kx = c.sx(pos.x) + gs.shake.x;
  const ky = c.sy(pos.y) + gs.shake.y + wob;
  gs.sRocket.setVisible(true).setTexture(gs.art.texture('rocket-ride'), key).setScale(T / UPSCALE).setOrigin(seatX / sz.w, seatY / sz.h).setPosition(kx, ky);
  // Smoke from the nozzle while the engine burns.
  if (gs.coughAt === null && gs.time.now - gs.lastPuff > 45 / quality.particles) {
    gs.lastPuff = gs.time.now;
    gs.puffs.push({ x: pos.x - (seatX - 26) / ART_PX_PER_M, y: pos.y - (14 - seatY) / ART_PX_PER_M - wob / c.scale, t0: gs.time.now, vx: s.vx * 0.7 });
  }
}


/**
 * The whole knight sprite is inside the safe area: 10% margins at the
 * sides and the bottom, and below the HUD band (the distance readout) at
 * the top.
 */
export function knightSafe(gs: GameScene): boolean {
  // Only flight is judged: at the aim the camera frames the catapult, not a moving knight.
  if (gs.phase.kind !== 'flight') return true;
  // The camera shake is excluded: it is a short effect, not where the camera holds him.
  const b = gs.sKnight.getBounds();
  const sx = gs.shake.x;
  const sy = gs.shake.y;
  const W = gs.scale.width;
  const H = gs.scale.height;
  const top = gs.readoutRect === null ? H * 0.12 : gs.readoutRect.y + gs.readoutRect.h;
  return b.left - sx >= W * 0.1 && b.right - sx <= W * 0.9 && b.bottom - sy <= H * 0.9 && b.top - sy >= top;
}


/** A push from a tap or a key: a flap if a charge is left (or free in FRENZY); with none, the meter shakes. */
export function push(gs: GameScene, runner: ThrowRunner): void {
  // A demo or a watched throw plays its record's inputs only: a tap or a key never adds one.
  if (gs.demo !== null) return;
  // REVIEW-13 #2: a masher spent both boosts in the first second, at full launch speed. BOOST is not live for the first
  // BOOST_LIVE s after he leaves the bucket (the button fills in meanwhile, hud.ts boostWarm); a tap then is dropped.
  if (gs.phase.kind === 'flight' && gs.phase.t < BOOST_LIVE) return;
  // After a BOOST that spent a charge, the next taps wait BOOST_REARM s (the button refills meanwhile, hud.ts boostWarm).
  const st = runner.state;
  const free = st.frenzyLeft > 0 || st.ride > 0 || st.mount > 0;
  if (!free && gs.time.now - gs.boostSpentAt < BOOST_REARM * 1000) return;
  if (runner.state.charges <= 0 && runner.state.frenzyLeft === 0 && runner.state.ride === 0 && runner.state.mount === 0) {
    // Feedback for a tap on an empty BOOST (REVIEW-9 #8): a small shake, the empty sockets blink, a dull thunk.
    // The HUD rate-limits it, so mashing gives one calm answer, not a buzz.
    if (gs.hud.pushDenied()) gs.sfxMap.boostEmpty();
    return;
  }
  if (runner.request('flap')) {
    if (!free) gs.boostSpentAt = gs.time.now;
    gs.hud.pushPressed();
    nudgeOnPush(gs);
  }
}


/**
 * Keys: Space, Up, or W push (and take the two aim taps); Enter also takes
 * the aim taps; M toggles sound. Touch and mouse are unchanged. A focused
 * button keeps its own Space and Enter. (No dive: user, 2026-11-17.)
 */
export function onKey(gs: GameScene, e: KeyboardEvent, down: boolean): void {
  // A button reached with Tab keeps Space and Enter; one a mouse press left focused gives them to the game.
  if (buttonKeepsKey(e)) return;
  // The start screen used this key to start the game (or a sheet over the aim took it): it never also taps the aim.
  if (keyClaimed(e)) return;
  const p = gs.phase;
  const pushKey = e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW';
  if (pushKey || e.code === 'Enter') e.preventDefault();
  if (down) gs.keyboard = true;
  // Watch mode: Escape leaves the replay (replayUi.ts); the flight is not the watcher's.
  if (down && !e.repeat && e.code === 'Escape' && leaveReplay(gs)) return;
  if (down && e.code === 'KeyM' && !e.repeat) {
    gs.hud.showSound(gs.sfxMap.toggle());
    return;
  }
  if (!down || e.repeat || !(pushKey || e.code === 'Enter')) return;
  if (p.kind === 'flight') {
    if (!pushKey) return;
    gs.pressFlash = PRESS_FLASH;
    push(gs, p.runner);
    return;
  }
  if (p.kind === 'angle' || p.kind === 'lock' || p.kind === 'power' || p.kind === 'landed') gs.onTap();
}


/** Smoke puffs: cream, growing, rising a little, gone in 0.6 s. */
/** The push burst's timing (ms): the squash, then the stretch, then the ring of puffs and the speed lines fade. */
const PUSH_SQUASH_MS = 50;
/** The stop's gap label fades out over this long (s) once the end card is on screen. */
const GAP_FADE = 0.25;
const PUSH_STRETCH_MS = 170;
const PUSH_RING_MS = 420;
const PUSH_LINES_MS = 190;

/** Scale factors for the knight just after a push: a short squash, then a stretch along the new velocity. */
function pushSquash(gs: GameScene): { x: number; y: number } {
  const f = gs.pushFx;
  if (f === null || gs.fx.reducedMotion) return { x: 1, y: 1 };
  const ms = ((gs.boomTicks - f.t0) * 1000) / 60;
  if (ms < PUSH_SQUASH_MS) {
    const k = 1 - ms / PUSH_SQUASH_MS;
    return { x: 1 + 0.22 * k, y: 1 - 0.2 * k };
  }
  if (ms < PUSH_SQUASH_MS + PUSH_STRETCH_MS) {
    const k = 1 - (ms - PUSH_SQUASH_MS) / PUSH_STRETCH_MS;
    const sp = Math.hypot(f.vx, f.vy) || 1;
    const ux = f.vx / sp;
    const uy = f.vy / sp;
    // Longer along the velocity, thinner across it; the sprite itself never rotates.
    const along = 1 + 0.3 * k;
    const across = 1 - 0.16 * k;
    return { x: across + (along - across) * ux * ux, y: across + (along - across) * uy * uy };
  }
  return { x: 1, y: 1 };
}

/**
 * The boost burst: small pixel clouds left in the air in the shape of an
 * arrow along the knight's new velocity (a shaft behind, a head pointing
 * where he goes), and three short speed lines trailing him. No camera shake.
 */
function drawPushBurst(gs: GameScene, runner: ThrowRunner | null): void {
  const f = gs.pushFx;
  if (f === null || runner === null) return;
  const ms = ((gs.boomTicks - f.t0) * 1000) / 60;
  if (ms > PUSH_RING_MS) return;
  const c = gs.camera;
  const g = gs.gfx;
  const T = gs.worldT();
  const sp = Math.hypot(f.vx, f.vy) || 1;
  // Screen directions (y down) along the new velocity and across it.
  const ux = f.vx / sp;
  const uy = -f.vy / sp;
  const a = ms / PUSH_RING_MS;
  const ease = 1 - (1 - a) * (1 - a);
  // The arrow: a shaft of puffs from behind the boost point to a tip ahead of it, and two arms back from the tip.
  // It stretches out fast and fades, so the new direction reads at a glance (user: what a push does was not clear).
  const cx = c.sx(f.x) + gs.shake.x;
  const cy = c.sy(f.y) + gs.shake.y;
  const r = Math.max(1, Math.round((2.2 - 0.8 * a) * T));
  const tip = (6 + 10 * ease) * T;
  const step = (5 + 2 * ease) * T;
  const puff = (px: number, py: number, k: number): void => {
    const x = Math.round(px);
    const y = Math.round(py);
    const al = 0.95 * (1 - a) * k;
    g.fillStyle(0xdde5eb, al).fillRect(x - r, y - r, 2 * r, 2 * r);
    g.fillStyle(0xffffff, al).fillRect(x - r, y - r, r, r);
  };
  for (let i = 0; i < 7; i++) puff(cx + ux * (tip - i * step), cy + uy * (tip - i * step), 1 - i * 0.1);
  const arm = 0.85; // about 50 degrees off the shaft
  for (const side of [-1, 1]) {
    const ax = -(ux * Math.cos(arm) - uy * Math.sin(arm * side));
    const ay = -(uy * Math.cos(arm) + ux * Math.sin(arm * side));
    for (let i = 1; i <= 3; i++) puff(cx + ux * tip + ax * i * step, cy + uy * tip + ay * i * step, 1);
  }
  if (gs.fx.reducedMotion || ms > PUSH_LINES_MS) return;
  // Three speed lines behind the knight, along his new velocity.
  const pos = runner.position();
  const kx = c.sx(pos.x) + gs.shake.x;
  const ky = c.sy(pos.y) + gs.shake.y;
  const la = 1 - ms / PUSH_LINES_MS;
  const nx = -uy;
  const ny = ux;
  for (const [off, len] of [[-4, 9], [0, 14], [4, 10]] as const) {
    const sx0 = kx - ux * 8 * T + nx * off * T;
    const sy0 = ky - uy * 8 * T + ny * off * T;
    const L = len * T * (0.6 + 0.4 * la);
    // A line of pixel squares, so it stays on the art grid at any angle.
    for (let d = 0; d < L; d += T) g.fillStyle(0xffffff, 0.9 * la).fillRect(Math.round(sx0 - ux * d), Math.round(sy0 - uy * d), Math.ceil(T), Math.ceil(T));
  }
}

export function drawPuffs(gs: GameScene): void {
  const c = gs.camera;
  const T = gs.worldT();
  gs.puffs = gs.puffs.filter((f) => gs.time.now - f.t0 < 600);
  for (const f of gs.puffs) {
    const a = Math.max(0, (gs.time.now - f.t0) / 600);
    // Puffs from a ridden rocket ride along at part of its speed, so they trail behind it on screen.
    const x = c.sx(f.x + f.vx * a * 0.6) + gs.shake.x;
    const y = c.sy(f.y + a * 1.2) + gs.shake.y;
    const r = (2.5 + 5 * a) * T;
    fillDisc(gs.gfx.fillStyle(a < 0.4 ? 0xfffae6 : 0xdde5eb, 0.85 * (1 - a)), x, y, r);
  }
}
