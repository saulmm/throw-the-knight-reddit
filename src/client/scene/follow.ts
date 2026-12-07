import { CAMERA } from '../tuning';
import { lavaFocus } from './lava';
import { creatureFocus } from './creatures';
import { specialFocus } from './zoneSpecials';
import { type CameraTarget } from './camera';
import { ThrowRunner } from './runner';
import { BLAST_HOLD } from './shared';
import type { GameScene } from './GameScene';
import { skyLookY } from './sky';
import { dragonFocus, dragonHalfWidthPx } from './dragonRide';

/**
 * The flight camera target. For BLAST_HOLD seconds after a blast the view
 * holds the explosion: the target starts at the blast and eases to the
 * knight, with no look-ahead, so the fireball, smoke, and crater are seen.
 * The hard safe-area limits still keep the knight inside.
 */
export function flightTarget(gs: GameScene, pos: { x: number; y: number }, runner: ThrowRunner): CameraTarget {
  const s = runner.state;
  // A sky bomb just ahead and above: the view looks up toward it (sky.ts); ky keeps the limits on the knight.
  const lookY = skyLookY(gs, runner, pos.y);
  const climb = !s.grounded && gs.phase.kind === 'flight' && gs.phase.t < CAMERA.climbSeconds;
  // The ground camera (camera.ts) weighs his height and speed itself; never on a ride or in the climb.
  const base: CameraTarget = { ...pos, y: lookY, vx: s.vx, vy: s.vy, ground: cameraGround(gs, pos.x, s.vx), halfWidthPx: 21 * gs.worldT(), ...(lookY !== pos.y ? { kx: pos.x, ky: pos.y, lookUp: true } : {}), ...(climb ? { climb: true } : {}), ...(s.cride.left > 0 ? { floor: CAMERA.rideZoomFloor } : {}), ...(!climb && s.cride.left <= 0 && s.ride <= 0 ? { groundCam: true } : {}) };
  // The rocket form and the comet ride leave a long trail: he sits further right, so the trail reads behind him on
  // screen (the camera eases the lead at its own rate, so the change is gentle).
  if (s.form === 'rocket') base.leadShare = CAMERA.formShare;
  // A long ground run frames closer (CAMERA.slide*): bounces never count, only one slide past slideAfter.
  if (s.grounded && s.slid > CAMERA.slideAfter * 120) {
    const speed = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
    base.width = Math.max(CAMERA.minVisibleWidth, speed * CAMERA.speedWidthSeconds * CAMERA.slideWidth);
  }
  // Passing today's best or the record: ease him to the centre of the screen (the anchor puts the target at
  // CAMERA.anchorScreenX) and close in, for the celebration; in over 0.3 s, out over 0.4 s.
  // On the dragon (and as it swoops in) the view keeps room for it round him.
  const wide = dragonHalfWidthPx(gs, runner);
  if (wide !== null) base.halfWidthPx = wide;
  // The ride is framed more centrally, so the dragon and its trail stay clear of the altitude gauge on the left.
  const df = dragonFocus(gs, runner);
  if (df > 0) {
    const shift = ((0.5 - CAMERA.anchorScreenX) * gs.scale.width) / Math.max(1e-6, gs.camera.scale);
    return { ...base, x: pos.x - shift * df, vx: base.vx * (1 - df), kx: pos.x, ky: pos.y };
  }
  const rf = gs.recordFocus;
  if (rf !== null && !gs.fx.reducedMotion) {
    const age = (gs.time.now - rf.at) / 1000;
    if (age < rf.life) {
      const f = Math.min(1, age / 0.3, (rf.life - age) / 0.4);
      const e = f * f * (3 - 2 * f);
      const shift = ((0.5 - CAMERA.anchorScreenX) * gs.scale.width) / Math.max(1e-6, gs.camera.scale);
      // The closest zoom even at height (a scale past the limit is clamped to zoom 1.0), the knight centred.
      return { ...base, x: pos.x - shift * e, vx: base.vx * (1 - e), ...(e > 0.05 ? { scale: 1e9 } : {}), zoomRateMax: 1.8, kx: pos.x, ky: pos.y };
    }
  }
  // A lava burn: the view eases in on him for a moment (lava.ts).
  const lf = lavaFocus(gs, base, pos);
  if (lf !== null) return lf;
  // A zone special element acting (zoneSpecials.ts): him and it in frame together a moment.
  const sf = specialFocus(gs, base, pos);
  if (sf !== null) return sf;
  // A zone creature's launch: the view holds it on the ground line a moment (creatures.ts).
  const cf = creatureFocus(gs, base, pos);
  if (cf !== null) return cf;
  const h = gs.blastHold;
  if (h === null || gs.fx.reducedMotion) return base;
  const age = (gs.time.now - h.at) / 1000;
  // The hold shrinks with the combo, so a chain stays with the knight and the view ahead; and it starts partway
  // toward him, so he is never pushed to the screen's edge with nothing ahead in view.
  const hold = BLAST_HOLD / Math.max(1, s.combo * 0.8);
  if (age >= hold) return base;
  const u = age / hold;
  const e = 0.4 + 0.6 * u * u * (3 - 2 * u);
  return { ...base, x: h.x + (pos.x - h.x) * e, y: h.y + (lookY - h.y) * e, vx: s.vx * e, vy: s.vy * e, kx: pos.x, ky: pos.y };
}


/** The camera's ground baseline: the lowest ground under him and just ahead, so a dip comes into view before he reaches it. */
export function cameraGround(gs: GameScene, x: number, vx: number): number {
  const ahead = Math.max(0, vx) * 0.6;
  return Math.min(gs.groundH(x), gs.groundH(x + ahead * 0.5), gs.groundH(x + ahead));
}
