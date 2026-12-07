/**
 * Client presentation tuning: sweep speeds, camera, colours. Nothing here
 * changes a throw result. Simulation numbers live in src/shared/sim/tuning.ts.
 */
import { INPUT_MAX, LAUNCH } from '../shared/sim/tuning';

export const AIM = {
  /** Seconds for the power bar to go from empty to full and back. */
  powerPeriod: 1.6,
  /**
   * Exponent on the power bar position. Above 1 the bar speeds up near the
   * top, so a full-power stop needs timing but stays possible.
   */
  powerEase: 1.6,
  /** Seconds for one full sweep of the arm from low to high and back. */
  anglePeriod: 1.8,
  /**
   * The arm's pace along the sweep (aim.ts sweepDensity): it lingers
   * `weight` times longer around `centre` (a share of the travel, about the
   * gold bands of most days), and eases into the turns at both ends.
   */
  sweepSlow: { centre: 0.42, width: 0.16, weight: 0.7 },
  sweepEase: { width: 0.05, weight: 1.2 },
  /** Power at or above this is the marked top zone of the gauge. */
  perfectFrom: LAUNCH.goldPowerFrom / INPUT_MAX,
  /** Arm angle input at rest (between throws). */
  defaultAngle: 500,
  /** Power input the arc uses while the angle is chosen. */
  referencePower: 700,
  /** Seconds from the angle lock to the hammer: the monk lets go of the crank. */
  lockSeconds: 0.15,
  /** Hammer angle while the monk works the crank (radians from straight down, negative is forward). */
  hammerCrank: -0.9,
  /** The aim arc runs to the first ground contact (at most arcMaxTicks), one dot every arcDotTicks ticks. */
  arcMaxTicks: 120 * 20,
  arcDotTicks: 1,
  /** Seconds from the fire tap to the release: the hammer's fall. The record does not change. */
  releaseDelay: 0.06,
  /** Hammer angle in radians from straight down, at zero power and at full power. */
  hammerLow: 0.5,
  hammerHigh: 3.0,
} as const;

/** The flier's orientation: it points along its velocity with lag and a little wobble. Never spins. */
export const FLIER_POSE = {
  /** Spring towards the velocity direction: angular frequency (rad/s) and damping ratio. */
  stiffness: 18,
  damping: 0.55,
  /** Tilt kick in rad/s on a bounce, and the gentle wobble in flight. */
  bounceKick: 9,
  /** Tilt kick (rad/s, nose up) when a boost snaps the lean onto the new velocity. */
  boostKick: 4,
  wobble: 0.06,
  wobbleHz: 2.2,
  /** Below this speed the flier rights itself to level. */
  levelSpeed: 3,
} as const;

/** Throws per day (the shared rule): the best one counts. */
export { THROWS_PER_DAY } from '../shared/api';

/**
 * The stop, one beat at a time: the knight stops and the distance callout
 * stamps in over him (the top readout and BOOST leave); the end card
 * (or, after the day's last scored throw, the ticket) follows LANDED_CALLOUT seconds later.
 */
export const LANDED_CALLOUT = 1.5;
/**
 * The day's last scored throw only (the others hold on the end card): seconds the landed flier stays on screen
 * before the result card, on the player's first throw ever (a tap skips).
 */
export const LANDED_PAUSE = 3.2;
/** The same from the player's second throw on. */
export const LANDED_PAUSE_LATER = 2.2;
/** Practice: the ticket follows the stop sooner. */
export const PRACTICE_CALLOUT = 0.95;
/**
 * The end card comes on screen this long after the stop (user, 2026-11-16: it must come within about 0.6 s; it
 * came 0.95 s after a practice stop and 1.5 s after a scored one). A tap or a key brings it at once.
 */
export const END_CARD_DELAY = 0.4;
/** While the end card holds, the ground line sits this share of the screen height above the card's top edge. */
export const END_CARD_CLEAR = 0.05;
/** While the end card holds, the camera keeps only this share of the height free above the knight (the top HUD). */
export const END_CARD_TOP_ROOM = 0.14;
/**
 * The landing gag's close-up: the camera eases to zoom 1.0 on the knight for this long after the stop, so the
 * face-plant, the head stuck in the ground, or the pancake read on a phone; then it pulls back and the distance
 * callout stamps in.
 */
export const GAG_CLOSE = 0.8;
export const PRACTICE_GAG_CLOSE = 0.5;
/** Launch: the closest framing holds this long into the flight, so the scream reads as he leaves the cup. */
export const LAUNCH_CLOSE = 0.4;
/**
 * BOOST is live this many real seconds after the flier leaves the bucket (REVIEW-13 #2: mashing spent both charges in
 * the first second, at full launch speed). Taps before it are dropped; the BOOST button fills in meanwhile.
 */
export const BOOST_LIVE = 0.6;
/**
 * After a BOOST that spends a charge, further taps are dropped for this many real seconds (the button refills left to
 * right meanwhile), so a masher's next charge lands later, usually on the way down. Not in FRENZY or on a ride.
 */
export const BOOST_REARM = 0.35;
/** Flight runs this many sim seconds per real second: a presentation pace; the sim and the record do not change. */
export const FLIGHT_PACE = 1.3;
/**
 * The settle: with under SETTLE_LEFT metres left to the throw's final distance (the forecast), on the ground, the
 * sim runs SETTLE_PACE times faster. He looks stopped already; the sim's creep rule near a bomb can hold him for up
 * to 1.5 s more before the stop, and the end card waited for it (user, 2026-11-16: no card after the stop).
 */
export const SETTLE_LEFT = 0.25;
export const SETTLE_PACE = 8;
/**
 * The launch: a hit beat of `beat` seconds with the knight squashed in the
 * bucket, then the presentation time eases from startPace to 1 over easeSeconds
 * (the sim and the record are unchanged), and the camera stays on the catapult
 * for holdCamera seconds; the hit kicks the camera kickPixels down.
 */
export const LAUNCH_FEEL = { beat: 0.07, startPace: 0.45, easeSeconds: 0.5, holdCamera: 0, kickPixels: 12 } as const;

/** Longest frame step fed to the simulation, to avoid a burst of ticks after a tab switch. */
export const MAX_FRAME_SECONDS = 0.1;

export const CAMERA = {
  /** Screen fraction from the top where the ground line sits (before the view rises for a high flier). */
  groundScreenY: 0.78,
  /** A high flier stays at least this share of the height below the top edge: the view rises instead. */
  topMargin: 0.42,
  /** On a tall phone (height over 1.4 widths): the flight's ground line and the high flier's band. */
  tallFlightGround: 0.84,
  /** The ending's ground line (the "almost!" pair and the finale): soil under about a third (review 7, R7-6); the ground camera's. */
  endGround: 0.7,
  /**
   * A long ground run (over slideAfter seconds of one slide): the view is slideWidth of the flight's speed width, so
   * the knight stays large on the ground (review 7, R7-6: about 12 px on a phone). Eased by the zoom spring.
   */
  slideAfter: 0.3,
  slideWidth: 0.6,
  /**
   * The ground camera (REVIEW-9 item 2: a small knight under a mostly empty sky on every slide; most of that time is
   * spent sliding at 30 to 50 m/s, and a low relaunch slides at up to 70 m/s, so the band reaches that fast; the zoom
   * stays wide enough at speed to read the way ahead). On the ground or low
   * (under groundCamHeights[0] m, none over [1]) and slower than groundCamSpeeds[1] m/s (in full under [0]), the ground
   * line eases up to groundCamFrac of the height and the zoom eases in: groundCamZoom[0] of zoom 1.0 at
   * groundCamZoomSpeeds[1] m/s, groundCamZoom[1] at [0] and slower. The weight itself eases at groundCamRate per second.
   */
  groundCamFrac: 0.7,
  groundCamSpeeds: [60, 70] as const,
  groundCamHeights: [4, 7] as const,
  groundCamZoom: [0.78, 1] as const,
  groundCamZoomSpeeds: [20, 60] as const,
  groundCamRate: 4,
  tallTopMargin: 0.38,
  tallTopMin: 0.36,
  /** Every throw's opening (its first climbSeconds in the air): the view holds at least this share of zoom 1.0. */
  climbZoomFloor: 0.98,
  climbSeconds: 3.5,
  /** The flier never comes closer to the top edge than this share of the height. */
  topMin: 0.3,
  /** The flier never comes closer to the bottom edge than this share of the height. */
  bottomMin: 0.2,
  /** The flier's sprite never comes closer to a side edge than this share of the width. */
  sideSafe: 0.11,
  /** Height never zooms out past this share of the closest zoom (speed may, a little more). */
  heightZoomFloor: 0.74,
  /**
   * On a creature ride the view never zooms out past this share of zoom 1.0: the knight stays at least 18 CSS px tall on
   * a 390 x 664 phone (advisor, 2026-11-18), the pair large.
   */
  rideZoomFloor: 0.55,
  /** Rising high in open sky: neither the height nor the speed rule zooms out past this share of zoom 1.0. */
  riseZoomFloor: 0.86,
  /** A landscape screen (aspect wideAspect and wider) frames by this reference aspect and this zoom floor: closer, never past zoom 1.0. */
  wideAspect: 1.5,
  wideReferenceAspect: 1.05,
  wideZoomFloor: 0.9,
  /** Falling, the view rises and falls for where the flier will be this many seconds on. */
  fallLead: 0.8,
  /** Rising, the view leads upward by this many seconds of climb. */
  riseLead: 0.12,
  /** Ease rate of the view's rise and fall, per second. */
  liftRate: 14,
  /**
   * The follow springs (natural frequency in rad/s) and their caps: the
   * horizontal follow, the softer vertical one, and the log zoom with a capped
   * rate (a full zoom change takes at least 0.6 s). feedRate smooths the
   * target velocity that the springs feed forward.
   */
  springX: 6,
  maxAccelX: 380,
  springY: 3.6,
  maxAccelY: 420,
  springZoom: 3,
  /** The landed view's spring speed-up for zoom and height (camera.ts holdLead): still before the end card is in. */
  landedSettle: 3.5,
  maxZoomAccel: 3,
  maxZoomRate: 0.5,
  feedRate: 6,
  feedRateY: 3,
  /** The camera target keeps the flier this share of the width further in than the hard safe-area limit. */
  softMargin: 0.05,
  /** The aim view shows about this many metres across the reference width, inside the zoom range. */
  aimWidth: 36,
  /** At aim the zoom stays at or above this share of the closest zoom, and the ground line sits at aimGroundFrac (also on the ground after a throw). */
  aimZoomFloor: 0.85,
  aimGroundFrac: 0.85,
  /** The aim's ground line on a tall phone (height over 1.4 widths). */
  tallGroundFrac: 0.8,
  /** Screen fraction from the left where the camera anchor (the flier, minus lead) sits. */
  anchorScreenX: 0.3,
  /**
   * The flight follow (CameraTarget.lead): his share of the width from the left when slow and when fast, and the
   * smoothed speeds (m/s) between which it eases from one to the other.
   */
  followSlow: 0.45,
  followFast: 0.36,
  /** The knight's screen share in the rocket form and the comet ride (follow.ts): the gold trail stays on screen. */
  formShare: 0.45,
  followSpeeds: [12, 50] as const,
  /** Seconds of travel the camera looks ahead of the flier. */
  leadSeconds: 0.2,
  /** Longest lead in metres, so a very fast flier stays on screen. */
  maxLead: 24,
  /** Metres visible across the screen at the closest zoom. */
  minVisibleWidth: 24,
  /** The view is at least this many seconds of travel wide, so fast flight zooms out. */
  speedWidthSeconds: 0.3,
  /** World height in metres always visible above the ground. */
  minVisibleHeight: 16,
  /** Visible height is at least the flier height times this. */
  heightMargin: 1.5,
  /** Exponential follow rates, per second. */
  followRate: 7,
  zoomRate: 4.5,
  /** The look-ahead follows its own target at this rate, so a bounce back never flips the view. */
  leadRate: 2.5,
  /** Speed used for zoom is smoothed at this rate, so a blast does not jerk the zoom. */
  speedRate: 3,
  /**
   * Sprite texels across the screen height. Every sprite (knights, catapult,
   * castle, bombs, booms) is drawn at one texel size, H / this, at any zoom:
   * the knight's 24 px frame is 9.2% of the height (his visible pixels about 6.5%). The backdrop is never
   * magnified beyond that texel size, so the screen has one pixel density.
   */
  spriteTexelsPerHeight: 260,
  /** Width to height of the reference phone view: wider screens keep this scale and show more field. */
  referenceAspect: 0.5625,
  /** The view widens by this share per zone tier at the flier. */
  tierWiden: 0.05,
  /** Fixed view width with reduced motion: no zoom changes. */
  reducedVisibleWidth: 110,
} as const;

/** The page world: real leaves behind the action and the border bar as the ground. */
export const PAGE = {
  /** Leaf pixels passed per metre of camera travel, and the field length covered. */
  leafPxPerMetre: 8,
  metres: 2000,
  /** Leaf pixels laid out left of the catapult. */
  startLeafPx: 700,
  /** Leaf height on screen at the close aim view, as a share of the screen height. The leaf's foot stays at the screen's foot. */
  leafScreenHeight: 1.0,
  /** The page zooms by (scale / aim scale) to this power: below 1, it lies deeper than the action. */
  zoomExponent: 0.2,
  /** Leaves are drawn at this opacity over the parchment, so script stays low contrast behind the action. */
  leafAlpha: 0.58,
  /** The parchment under the leaves, so the faded leaves read as paper, not as a dark desk. */
  paper: 0xd8c8a2,
  stains: 34,
  /** The border bar: its height in metres, its minimum height in device pixels, and the row of its top outline in bar-15-large.jpg. */
  barMetres: 1.3,
  barMinPx: 26,
  barTopOnImage: 64,
} as const;

/** Presentation effects. All times are real seconds. */
export const FX = {
  /** Slow motion: lowest time scale, total length, and ease in and out. */
  slowScale: 0.25,
  slowDuration: 0.35,
  slowEaseIn: 0.06,
  slowEaseOut: 0.14,
  /** No new slow motion for this long after one starts. */
  slowCooldown: 1.2,
  /** Ticks before a forecast near miss at which its slow motion starts. */
  nearMissLeadTicks: 10,
  /** Trauma added per blast; each chain step multiplies it by 1 + chainGain * chain. */
  shakePerBlast: 0.7,
  shakeChainGain: 0.3,
  /** An armed blast (a BOOST before it, sim ARMED): its fireball this many times larger, and this share of shakePerBlast more trauma (within shakeMaxTrauma). */
  armedBoomScale: 1.3,
  armedShake: 0.4,
  shakeMaxTrauma: 1,
  /** Trauma lost per second. */
  shakeDecay: 1.6,
  /** Offset at full trauma, in CSS pixels. */
  /** Shake only on blasts, slams, and the launch hit: half the old amplitude, a slower wobble (no single-frame jitter). */
  shakeMaxPixels: 13,
  shakeFrequency: 18,
  /**
   * Hit-stops in seconds of real time, the same at 60 and 120 Hz: a bounce or
   * stop, the knight squashed on a spring, the clamp onto a rocket, a rocket's
   * burst, a slam, and the golden bomb. Blasts scale with bomb size from
   * blastHitStopMin (small) to blastHitStopMax (giant).
   */
  bounceHitStop: 0.03,
  springHitStop: 0.07,
  grabHitStop: 0.05,
  burstHitStop: 0.1,
  slamHitStop: 0.11,
  goldenHitStop: 0.12,
  blastHitStopMin: 0.07,
  blastHitStopMax: 0.1,
  /** The first two blasts of a throw: at least this hit-stop (s, times 1 to 1.35 with the bomb's size) and this much more camera nudge. */
  earlyBlastHitStop: 0.09,
  earlyBlastNudge: 1.5,
  /** After a blast's hit-stop, time runs at postHitScale for postHitTime seconds (the snap reads). */
  postHitScale: 0.35,
  postHitTime: 0.15,
  /** Impact squash spring. */
  squashPeriod: 0.22,
  squashDamping: 0.35,
  squashBlast: 6,
  squashBounce: 5,
  squashGround: 3.5,
  /** Flight stretch along velocity: stretch = 1 + min(speed / stretchSpeed, 1) * maxStretch. */
  stretchSpeed: 120,
  maxStretch: 0.45,
  ringLife: 0.45,
  blastRingRadius: 9,
  /** Slow motion on the first blast of a throw, in seconds. */
  firstBlastSlow: 0.2,
  /** The snap after a blast: flier flash and stretch, speed lines, and the camera's zoom-out punch. */
  snapFlash: 0.07,
  snapLines: 0.3,
  snapZoom: 0.12,
  snapZoomTime: 0.35,
  /** Blast fireball: a filled disc that pops fast and fades. Radius in metres. */
  burstRadius: 5,
  burstLife: 0.32,
  /** Each chain step grows the fireball, the ring, and the debris by this share. */
  blastChainGrowth: 0.22,
  /** Debris droplets per blast, their speed range in m/s, gravity, and life. */
  /** The blast sheets draw their own small shards; no run-time debris strokes. */
  debrisCount: 0,
  /** Escalation per zone tier: blast size and debris, and shake. */
  tierGrowth: 0.08,
  tierShake: 0.12,
  /** Wind streaks appear above this flier speed (m/s). */
  streakSpeed: 58,
  /** Seconds the zone banner shows when the flier enters a new zone for the first time today. */
  zoneBanner: 1.8,
  /** Debris fan width around the push direction (radians), and how far the fireball leans along it (share of its radius). */
  debrisSpread: 1.9,
  blastLean: 0.35,
  debrisSpeedMin: 14,
  debrisSpeedMax: 46,
  debrisGravity: 70,
  debrisLife: 0.9,
  /** One-shot camera kick away from a blast, in CSS pixels, and its decay per second. */
  kickPixels: 26,
  kickDecay: 14,
  /** Whole-screen flash on a blast: peak alpha and seconds. Off with reduced motion. */
  screenFlashAlpha: 0.16,
  screenFlashLife: 0.12,
  /** Ink splats left on the ground: radius in metres and the most kept. */
  splatRadius: 2.6,
  splatMax: 60,
  /** Trail: seconds of history kept, and the minimum distance between points. */
  trailSeconds: 2.5,
  trailStep: 0.4,
} as const;

export const COLORS = {
  sky: 0xd9caa6,
  desk: 0x1c130d,
  ground: 0x3b3a36,
  groundFill: 0xd9ceb4,
  ruler: 0xa53030,
  flier: 0xc0392b,
  catapult: 0x3b3a36,
  powerBack: 0xd9ceb4,
  powerFill: 0xc0392b,
  trail: 0x3b3a36,
  best: 0xc9a227,
  drum: 0x2e86ab,
  pot: 0x1b1b1b,
  potLit: 0xe67e22,
  keg: 0x5a3a22,
  giantKeg: 0x8a1c1c,
  burstCore: 0xfff6d8,
  ink: 0x1b1b1b,
  snail: 0x6c5b7b,
  jackpot: 0xc9a227,
  dragon: 0x27ae60,
  bog: 0x7a6a3a,
  tap: 0xfffaf0,
  dust: 0x7a8a4a,
  text: '#2b2a27',
} as const;

export const FONT = '"Pixelify Sans", monospace';
