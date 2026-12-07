/**
 * Every tuning number of the simulation. Units: metres, seconds, metres per
 * second. Positions use x forward from the catapult and y up from the ground.
 *
 * Changing any value here changes distances for already stored throws, so a
 * change after launch needs a new simulation version on the server.
 */

export const TICKS_PER_SECOND = 120;
export const DT = 1 / TICKS_PER_SECOND;

/**
 * A throw that has not come to rest after this many ticks stops here: 180 s,
 * far longer than any throw the bots fly (the 60 s cap once ended long throws
 * in mid-flight at about 2100 m).
 */
export const MAX_TICKS = TICKS_PER_SECOND * 180;

/** Record inputs are integers from 0 to this value. */
export const INPUT_MAX = 1000;

export const GRAVITY = 68;

export const PI = 3.141592653589793;

export const LAUNCH = {
  /** The catapult's place: distances are measured from x. */
  x: 0,
  y: 2,
  /**
   * The flier leaves from the bucket at the end of the catapult arm, which
   * points along the launch angle: pivot + arm * (cos, sin) + seat, in world
   * metres. Everything is drawn at ART_PX_PER_M art pixels per metre, so
   * these are the catapult art's pixels / 8 (the client checks this at start).
   */
  pivotX: -1,
  pivotY: 3.125,
  arm: 3.5,
  seat: 0.3125,
  /** Angle input 0 maps to minDeg, INPUT_MAX maps to maxDeg. */
  minDeg: 10,
  maxDeg: 80,
  /** Power input 0 gives this fraction of the flier launch speed. */
  minPowerFraction: 0.6,
  /**
   * Power inputs at or above this are the gauge's gold zone: the launch is
   * goldBonus times the full-power speed, the same for every gold input
   * (gameplay review 1: the gold angle band then holds for the whole gold
   * zone, so PERFECT keeps its promise). It is about 150 ms of the 1.6 s power sweep. The
   * high minPowerFraction keeps weak first throws easy (sim-report: LOW passive
   * about 220 m); the drive (DRIVE) keeps the aim mattering.
   */
  goldPowerFrom: 855,
  goldBonus: 1.2,
} as const;

/**
 * Drive (review 4, defect 1): the launch sets the knight's drive for the
 * whole throw, so the aim keeps mattering after the first bomb. Every blast's
 * kick, its speed caps, and the forward floor after a boost are multiplied
 * by the drive, and so are the forward kick of a push and the speeds of
 * the special items; a drive under 1 also lowers every ground bounce.
 * Drive is 1 for a gold-power launch at a good angle
 * (goodAngle, about 28 to 45 degrees). A weaker launch loses
 * span * (1 - power / INPUT_MAX); an angle outside goodAngle loses up to
 * angleSpan, growing over angleFade inputs. A bullseye (the day's aim bomb
 * blasted before the first ground contact, the PERFECT arc) adds `aim`.
 */
export const DRIVE = {
  span: 0.3,
  angleSpan: 0.35,
  goodAngle: [250, 500] as readonly [number, number],
  angleFade: 250,
  aim: 0.15,
} as const;

/** Art pixels per world metre: the knight's 24 px are 3 m, a small bomb's 14 px body 1.75 m. */
export const ART_PX_PER_M = 8;
/** The knight's contact radius: from his body centre to his boots, 8 art px. */
export const FLIER_RADIUS = 1;
/**
 * Extra reach of a bomb's trigger beyond its body and the flier's radius:
 * the fuse and spark reach this far in the art, so a near touch blasts it
 * (gameplay review 1, item 7: 0.2 -> 0.5 m, fewer knife-edge results).
 */
export const TRIGGER_PAD = 0.5;

export type FlierTuning = {
  readonly mass: number;
  /** Quadratic air drag coefficient. Acceleration is drag / mass * |v| * v. */
  readonly drag: number;
  /** Fraction of vertical speed kept on a ground bounce. */
  readonly restitution: number;
  /** Fraction of horizontal speed lost on a ground bounce. */
  readonly bounceFriction: number;
  /** Deceleration while rolling on the ground, m/s². */
  readonly rollDecel: number;
  /** Launch speed at full power, m/s. Calibrated so all fliers reach a similar maximum. */
  readonly launchSpeed: number;
  /**
   * Multiplies the target speeds of blasts, drums, and dragons, and the speed
   * the jackpot adds. Calibrated with sim-report so that object gains match.
   */
  readonly pushScale: number;
  /**
   * The flier's one trait (fliers.ts applies them; absent is neutral):
   * fallGravity multiplies gravity while falling and not diving, and
   * terminalScale the soft terminal fall speed (glide); slideScale
   * multiplies every ground deceleration and slickScale the slick one again
   * (long slides); bounceJitter is the seeded spread of each ground bounce
   * (erratic but fair); floatTicks and floatGravity are the gravity share
   * for a while after each blast (float); boostScale multiplies a push's
   * lift and kick (boost).
   */
  readonly fallGravity?: number;
  readonly terminalScale?: number;
  readonly slideScale?: number;
  readonly slickScale?: number;
  readonly bounceJitter?: number;
  readonly floatTicks?: number;
  readonly floatGravity?: number;
  readonly boostScale?: number;
};

export const FLIERS = {
  balanced: {
    mass: 1,
    drag: 0.0045,
    restitution: 0.58,
    bounceFriction: 0.12,
    rollDecel: 9,
    launchSpeed: 140,
    pushScale: 0.82,
  },
  heavy: {
    mass: 2,
    drag: 0.0074,
    restitution: 0.54,
    bounceFriction: 0.22,
    rollDecel: 9.5,
    launchSpeed: 130,
    pushScale: 0.7,
  },
  light: {
    mass: 0.6,
    drag: 0.0033,
    restitution: 0.62,
    bounceFriction: 0.1,
    rollDecel: 7.1,
    launchSpeed: 157,
    pushScale: 1.15,
  },
  // The daily cast (fliers.ts ROSTER). balanced, heavy, and light above are
  // the first three knights: old records keep them, the roster never picks them.
  // Each cast pushScale is tuned so that the cast's bot medians sit within
  // about 12% of each other (sim-report cast); the king's stays well above the knight's.
  // Each cast launchSpeed is calibrated so that the furthest first landing at
  // power 930 on flat ground is the knight's (about 202 m): the day's aim bomb
  // (field.ts first drop) then sits on every flier's good arc, and each
  // flier's gold angle band is at a good angle (review 4, defect 1).
  /** All-round: the balanced knight. */
  knight: {
    mass: 1,
    drag: 0.0045,
    restitution: 0.58,
    bounceFriction: 0.12,
    rollDecel: 9,
    launchSpeed: 140,
    pushScale: 0.601,
  },
  /** Glide: falls slowly and floats far, but bounces weakly. */
  dragon: {
    mass: 1,
    drag: 0.0045,
    restitution: 0.46,
    bounceFriction: 0.14,
    rollDecel: 9.5,
    launchSpeed: 118.5,
    pushScale: 0.85,
    fallGravity: 0.55,
    terminalScale: 0.45,
  },
  /** Slide: calm low bounces, then very long slides, longest on slick ground. */
  monk: {
    mass: 1,
    drag: 0.0045,
    restitution: 0.46,
    bounceFriction: 0.06,
    rollDecel: 6.5,
    launchSpeed: 140,
    pushScale: 0.52,
    slideScale: 0.8,
    slickScale: 0.6,
  },
  /** Heavy: short low arcs, then huge bounces and big slides. */
  pig: {
    mass: 2.4,
    drag: 0.0125,
    restitution: 0.76,
    bounceFriction: 0.05,
    rollDecel: 7,
    launchSpeed: 151.5,
    pushScale: 0.51,
  },
  /** Float: hangs in the air for a moment after each blast. */
  priest: {
    mass: 1,
    drag: 0.0048,
    restitution: 0.52,
    bounceFriction: 0.14,
    rollDecel: 9.5,
    launchSpeed: 144.5,
    pushScale: 0.622,
    floatTicks: 108,
    floatGravity: 0.3,
  },
  /** Blast: the heavy crown; much stronger blasts. */
  king: {
    mass: 1.8,
    drag: 0.0075,
    restitution: 0.5,
    bounceFriction: 0.1,
    rollDecel: 9,
    launchSpeed: 135,
    pushScale: 0.72,
  },
  /** Bounce: springy and erratic, each bounce a seeded surprise. */
  jester: {
    mass: 0.9,
    drag: 0.0045,
    restitution: 0.74,
    bounceFriction: 0.08,
    rollDecel: 9.5,
    launchSpeed: 148,
    pushScale: 0.568,
    bounceJitter: 0.45,
  },
  /** Boost: each push is a big magic kick. */
  wizard: {
    mass: 1,
    drag: 0.0036,
    restitution: 0.58,
    bounceFriction: 0.12,
    rollDecel: 9,
    launchSpeed: 127.5,
    pushScale: 0.73,
    boostScale: 1.5,
  },
} as const satisfies Record<string, FlierTuning>;

export const GROUND = {
  /**
   * Rolling slower than this, the flier slides on a long tail with the weak
   * slideDecel: on flat ground from 15 m/s to rest takes about 8 s and 60 m, so
   * the player watches him glide toward the next bomb. Faster than slideSpeed
   * he brakes with the flier's rollDecel. Less braking on the ground (user,
   * 2026-11-16: "the knight slows a lot on the floor", then "should slide
   * more") halved rollDecel twice; LATE.from came earlier and the weak launch
   * (LAUNCH.minPowerFraction) came down to hold the distance targets.
   */
  slideSpeed: 15,
  slideDecel: 1.8,
  /**
   * The glide (user, 2026-11-19: the end of a slide is long and soft, no grab at any speed). The braking changes
   * smoothly with speed only: softDecel under softBelow (the ease-out), glideDecel up to glideLow (6 m/s to rest in
   * about 2.5 s), rising to glideTopDecel at glideTop (12 m/s to rest in about 4.5 s), then blending into the flier's
   * rollDecel by rollFrom, so a fast empty slide sheds speed sooner (26 m/s to rest in about 6 s).
   */
  glideLow: 6,
  glideTop: 12,
  glideDecel: 2,
  glideTopDecel: 3,
  rollFrom: 18,
  softBelow: 1.5,
  softDecel: 1,
  /**
   * Under glideTop on a gentle slope (at most glideGentle), the glide's net deceleration is at least glideMinNet: a
   * long gentle downhill never turns the end into a slow creep. Steeper downhills still speed him up.
   */
  glideMinNet: 1.5,
  glideGentle: 0.15,
  /**
   * The slope's pull on a sliding flier, as a share of gravity along the
   * slope: downhill he gathers speed, uphill he slides up most of a hill
   * instead of stalling at its foot (user, 2026-11-16: "the knight should
   * slide more"). In the air gravity is unchanged.
   */
  downhillPull: 0.6,
  uphillPull: 0.6,
  /** Below this downward speed a ground contact ends the bounces and the flier rolls. */
  minBounceSpeed: 20,
  /** Sliding below this speed where the slope's pull is under staticPull is rest (about 12 degrees at GRAVITY 68). */
  restSpeed: 0.9,
  staticPull: 14,
  /** Below settleSpeed the slide brakes settleFactor times harder: no rocking for ever in a dip. */
  settleSpeed: 1,
  settleFactor: 2,
  /**
   * The creep limit: on the ground below creepSpeed for creepTicks (1.5 s) in
   * total, he is at rest whatever the slope, so a knight rocking in a crater
   * stops. Going faster than creepReset, or leaving the ground, starts the count again.
   */
  creepSpeed: 1.6,
  creepReset: 6,
  creepTicks: 180,
  /**
   * No bomb in reach (review 4, defect 7): on the ground slower than
   * lonelySpeed with nothing to hit within lonelyLook metres ahead (an object
   * whose bottom is at most lonelyClear over the ground), he brakes with at
   * least lonelyDecel and is at rest after lonelyTicks (1.25 s): a gentle
   * ease-out from at most 2.2 m/s, not a brake. The long creep
   * stays for the "almost" case, when a bomb is near.
   */
  lonelySpeed: 2.2,
  lonelyLook: 30,
  lonelyClear: 3,
  lonelyDecel: 3,
  lonelyTicks: 150,
  /**
   * The empty tail (review 6, defect 1: 7.8 s from the last blast to rest).
   * After emptyGlide ticks of one slide on the ground, with nothing to meet
   * (a ground bomb as for lonelyLook, an unused creature, or unused lava)
   * within the slide's reach, he brakes with at least emptyDecel. The reach
   * is where the normal braking, less the slope's pull, would stop him,
   * plus emptyMargin metres. With something in reach the long slide stays: the
   * "almost" suspense. Slick patches keep their own grip. A fast empty
   * slide brakes with at least its speed over emptySeconds: an ease-out, so
   * the empty tail lasts about 2 to 3 s from any speed.
   */
  emptyGlide: 36,
  emptyDecel: 12,
  emptySeconds: 1.25,
  /** The reach's net braking is at least emptyMinNet (m/s², a downhill run) and the reach at most emptyMaxReach (m). */
  emptyMinNet: 0.5,
  emptyMaxReach: 150,
  emptyMargin: 10,
  /**
   * Every landing slides (user, 2026-11-16): when a landing sticks, the speed
   * along the surface is raised to what carries him about landSlide metres
   * against landBrake (m/s², the slow-slide braking) plus the slope's pull,
   * forward only. landTurn is the share of the fall speed that turns into the
   * slide first; the rest is a floor, so a straight drop slides too.
   */
  landSlide: 3.5,
  landBrake: 3,
  landTurn: 0.5,
  /** A sliding flier takes off when the surface falls away more than this below a ballistic step. */
  takeoffGap: 0.002,
  /** A landing is shallow when the normal speed is under shallowTan (about 20 degrees) of the speed along the surface. */
  shallowTan: 0.364,
  /** Shallow landings bounce lower and keep more speed (bounceFriction times shallowFriction is lost). */
  shallowBounce: 0.55,
  shallowFriction: 0.25,
  /** Speed along the surface lost when a landing sticks, as a share of bounceFriction. */
  stickFriction: 0.15,
  /** Ground contacts with at least this downward speed emit a groundHit event. */
  hitEventSpeed: 8,
  /**
   * A bounce skips more than it pops: the upward speed is this share of the
   * restitution bounce, this share of the impact speed turns into forward
   * speed, and each further bounce without a hit keeps bounceDecay of the last
   * one's height share. Forward speed loses only bounceKeepFriction of the
   * flier's bounce friction.
   */
  bounceUp: 0.95,
  bounceForward: 0.05,
  bounceDecay: 0.86,
  bounceKeepFriction: 0.2,
} as const;

/**
 * The ground's shape (terrain.ts). Per zone: hill length range and height
 * range in metres. The steepest slope is 1.5 times the mean slope.
 */
export const TERRAIN = {
  /** Flat ground from the catapult to here. */
  flatUntil: 40,
  /** The profile reaches past the field's end. */
  length: 20200,
  /** tan(20 degrees) / 1.5: the steepest slope stays at about 20 degrees. */
  maxMeanSlope: 0.2427,
  /** Share of segments that repeat the last direction (a long climb or a long run down). */
  repeatShare: 0.15,
  /**
   * Hill length range and height range per tier (zones.ts TIER_STARTS); tiers
   * past the list use its last entry. The terrain is part of the difficulty:
   * it stays with the distance, not with the day's biome, so the daily
   * shuffle never moves the distance targets (docs/zone-order.md).
   */
  zones: [
    // 0 (camp): gentle swells
    { minLen: 60, maxLen: 110, minH: 0, maxH: 4 },
    // 1: rolling
    { minLen: 45, maxLen: 90, minH: 1, maxH: 8 },
    // 2: low and broad
    { minLen: 70, maxLen: 120, minH: 1, maxH: 5 },
    // 3: a deep valley and high ground
    { minLen: 80, maxLen: 150, minH: -6, maxH: 10 },
    // 4: nearly flat
    { minLen: 110, maxLen: 150, minH: -1, maxH: 1 },
    // 5: big hills
    { minLen: 70, maxLen: 140, minH: 0, maxH: 12 },
    // 6: dunes
    { minLen: 40, maxLen: 70, minH: 0, maxH: 6 },
    // 7 (edge) and the Beyond: steps
    { minLen: 40, maxLen: 80, minH: 2, maxH: 11 },
  ],
  /** Crater rim: bump centre and half width in bowl half widths, and its height as a share of the depth. */
  rimCentre: 1.12,
  rimHalf: 0.28,
  rimShare: 0.18,
  rimOuter: 1.4,
  /** Central difference step for slopes, in metres. */
  slopeStep: 0.05,
  /** Crater size per bomb kind: half width and depth in metres; a hanging bomb digs only when this low. */
  craters: {
    pot: { half: 3, depth: 1 },
    keg: { half: 5, depth: 1.8 },
    giantKeg: { half: 8, depth: 3 },
    jackpot: { half: 4, depth: 1.2 },
  },
  digMaxHeight: 3,
} as const;

/** Flight feel: lighter gravity rising and at the apex, heavier falling, and a soft terminal fall speed. */
export const AIR = {
  apexSpeed: 6,
  riseGravity: 0.9,
  apexGravity: 0.6,
  /** Falling gravity; it blends from apexGravity over fallBlend m/s of fall speed (about 0.25 s), not in a step. */
  fallGravity: 1.0,
  fallBlend: 17,
  /** A soft terminal fall speed (m/s), so a long fall can be read and steered with a push. */
  terminalFall: 40,
  terminalPull: 3,
} as const;

/** The flap: a tap in the air spends a charge; downward speed is cancelled first, then the lift is added. */
export const TAP = {
  /** Up speed added after downward speed is cancelled (m/s): a push is a visible new hop. */
  liftSpeed: 32,
  /**
   * Forward kick: this share of the forward speed, held within
   * forwardMin..forwardMax (m/s). Raised in review 6: with DIVE gone, BOOST
   * timing is the skill lever (boost bot about 1.9 times passive).
   */
  forwardShare: 0.3,
  forwardMin: 25,
  forwardMax: 40,
  /** Charges at launch, the most a flier can hold, and charges refilled per blast. */
  startCharges: 2,
  maxCharges: 3,
  refillPerBlast: 1,
  /**
   * The boost's aim assist (REVIEW-8, R8-2): toward the first thing to hit between assistMin and assistReach m ahead,
   * the kick bends at most assistDeg degrees; assistFall is the share of gravity the arc is solved with.
   */
  assistMin: 6,
  assistReach: 90,
  assistDeg: 10,
  assistFall: 1,
  /** A push on the ground is a hop: this up speed and this extra forward speed (m/s). */
  hopUp: 30,
  hopForward: 15,
} as const;

/** The combo survives one ground touch if the next blast comes within graceTicks (1.0 s). */
export const COMBO = {
  graceTicks: 120,
  /**
   * The peak needs the player (review 6, defect 2: a PERFECT launch with no
   * input reached LEGEND). Past passiveCap the combo climbs only when the
   * player acted (BOOST, a ground hop, DIVE, a tap on a ride) since the
   * combo started.
   */
  passiveCap: 5,
} as const;

/** Holding the finger down in the air dives: steep and fast. A dive into a bomb is a slam. */
export const DIVE = {
  /** Extra downward and forward acceleration while diving (m/s^2). */
  down: 120,
  forward: 13,
  /** A dive into the ground bounces this share of a normal bounce. */
  groundBounce: 0.6,
  /** A slam kicks this many times harder and this many times steeper (the push direction's tangent). */
  slamBoost: 1.5,
  slamSteep: 1.15,
  /** A dive into the ground keeps this share of the speed along the surface. */
  groundKeep: 0.8,
  /**
   * Pace safety (the dive ring makes slams sure): each slam in a chain with
   * no ground touch keeps chainFade less of the slam's extra kick than the
   * one before, down to a plain blast; a ground touch or chainReset ticks
   * (3 s) without a slam restore the full slam. LATE.airFrom does the rest.
   */
  chainFade: 0.15,
  chainReset: 360,
} as const;

/**
 * FRENZY (user, 2026-11-16: "passing 10x should give a period of unlimited
 * pushes"). At a combo of fromCombo he gets `ticks` of free pushes: a push
 * costs no charge, but needs coolTicks since the last free push, so mashing
 * cannot fly for ever. Each later combo step adds extendTicks, while the
 * whole FRENZY stays at most maxTicks long. While it lasts the ground never
 * breaks the combo; it ends when its time runs out (or at rest).
 * A free push is not the normal hop: it surges at the bombs (below).
 * Tuned on paired bot throws (sim-report control, FRENZY throws only): the
 * median gain is about +200 to +250 m, and about 20% end shorter.
 */
/**
 * Armed blasts (advisor, 2026-11-19, REVIEW-9: taps barely mattered): a BOOST arms the knight until his next bomb blast
 * or ride toss. An unarmed blast is exactly the blast before the rule (a slow relaunch still aims, POT.slowAim*). An
 * armed one is that plus a bonus: a wide aim (flat arcs down to loTan, up to reach m ahead) and kick times the speed.
 * An armed ride or dragon toss aims wide; an unarmed one takes its own line. on: false turns the bonus off.
 */
export const ARMED = {
  on: true,
  /**
   * An armed blast's (and an armed toss's) speed, times the plain one, within topSpeed. REVIEW-10 (taps must pay more):
   * 1.12 is the largest kick tested that keeps the casual median at most 1550 m, x7+ at main's, and the boost bot's
   * pace p99 at most 64 s (1.15 broke all three at BALANCE_N=4000).
   */
  kick: 1.12,
  /**
   * The aim looks this far ahead (m) and takes the flatter arc down to loTan (level): a fast armed blast meets a near
   * bomb on a flat line, as a slow one lobs.
   */
  reach: 70,
  loTan: 0,
  /** The flat arcs down to loTan only aim at things at least this far (m) above him; lower ones take the plain readable arc. */
  flatAbove: 2,
  /**
   * REVIEW-11 (defect 1: lazy and tappy throws ended within 10-20%; the free relaunches decided the throw): the field's
   * set pieces that relaunch him with no input (the day's hero thing, specials, sky things, vents, lava, mirrors,
   * creature kicks, creature ride tosses) kick at this share of their own speed while he is not armed; each still never
   * slows him. Armed (a BOOST since the last blast or toss) they kick in full. Bomb blasts and the dragon's toss are
   * untouched, and the share is the same at any time.
   * 0.5: the no-tap median fell from about 1000 m to about 750 m, the boost bot stayed at about 1450 m (styles section).
   */
  plain: 0.5,
  /** Whether an unarmed slow relaunch aims at the next bomb (POT.slowAim*); false: only an armed blast aims. */
  plainAim: true,
} as const;

export const FRENZY = {
  fromCombo: 10,
  /** 4 s at the start, +1 s per combo step, 7 s at most in all. */
  ticks: 480,
  extendTicks: 120,
  maxTicks: 840,
  /** 0.2 s between free pushes. */
  coolTicks: 24,
  /**
   * Homing: with a bomb (any object not yet met) between homeMin and
   * homeReach m ahead, a free push flies at it: its speed (at least minSpeed
   * m/s) along the line to it, raised by the fall on the way and held between
   * homeMinDeg and homeMaxDeg, with the forward speed raised by forwardBoost.
   */
  homeMin: 3,
  homeReach: 40,
  homeMinDeg: -50,
  homeMaxDeg: 55,
  /** The share of GRAVITY the aim allows for (the air is lighter near the top of an arc). */
  homeFall: 0.8,
  minSpeed: 34,
  forwardBoost: 1.1,
  /**
   * With no bomb in reach he surges along the bomb band instead of hopping
   * over it: his speed turned turnDeg above his travel line, held between
   * minDeg and maxDeg over the horizontal. Higher than highY m over the
   * ground the line is highDeg (a little down), so he dives back to the bombs.
   */
  turnDeg: 30,
  minDeg: -20,
  maxDeg: 20,
  highY: 30,
  highDeg: -12,
  /** In FRENZY a ground contact does not break the combo. */
  groundSafe: true,
} as const;

/** Fever: a combo of fromCombo blasts without touching the ground. In fever blasts kick `kick` times harder, and saves ground contacts are forgiven before it ends. */
export const FEVER = {
  fromCombo: 4,
  kick: 1.15,
  saves: 1,
  /** Fever starts only with a player input in the chain (COMBO.passiveCap): a passive chain never catches fire. */
  needsInput: true,
} as const;

/** Star lines: arcs of stars on the flight path after a blast (field.ts). */
/** Slick patches: per section this share has one, of this length range (m), from this distance on; friction on them. */
export const SLICK = {
  from: 70,
  share: 0.6,
  minLen: 10,
  maxLen: 28,
  /**
   * Dry stretches stay dry (REVIEW-12 #5: long ground endings): past their first dryKeep metres no slick patch, so the
   * last glide of a far throw is the normal glide, not a slide held fast on ice. Each zone keeps at least its first patch.
   */
  dryKeep: 150,
  /** Slide and roll braking on a patch (about 0.3 of the slow slide's GROUND.slideDecel), and the share of bounce friction kept. */
  decel: 0.55,
  bounceKeep: 0.25,
  /**
   * Ice Day (twist slippery): the whole ground is slick. Above GROUND.glideTop and up to dayTop m/s the braking is
   * dayShare of the normal ground's at that speed, so a slide from dayTop goes 1/dayShare as far (2x, themes
   * 2026-11-20); faster, the share rises to the normal braking by dayFull (casual zone 8 at most 35%); below glideTop
   * the normal glide end stays. Bounce friction keeps dayBounceKeep.
   */
  dayShare: 0.5,
  dayTop: 26,
  dayFull: 32,
  dayBounceKeep: 1,
  /** A slippery day before the themes (twist.ts LEGACY_TWISTS), frozen: a flat braking and this bounce friction share. */
  legacyDayDecel: 2.0,
  legacyDayBounceKeep: 0.85,
} as const;

/**
 * Lava lakes (user, 2026-11-16): small pools sunk into the ground, uncommon.
 * One rule: touching one (a landing or a slide into it) burns him and throws
 * him high, mostly up and a little forward. Each pool acts once per throw.
 * It keeps the combo (a launch, not a ground contact) but is not a blast:
 * no combo step, no charge back.
 */
export const LAVA = {
  /** No pool before this x (m). */
  from: 150,
  /** Per zone of the day (dayZones), the chance of one pool, and its width range (m). */
  share: 0.5,
  minW: 5,
  maxW: 8,
  /** A pool sits in this middle share of its zone, and keeps this far (m) from every object that is not a sky bomb, and from slick patches. */
  placeMin: 0.2,
  placeMax: 0.8,
  clear: 16,
  /** Lava Day (a pool in every zone): the room kept instead of `clear` (m). */
  dayClear: 7,
  /** ...and with no level place for its pool, a small one this wide (m). */
  dayMinW: 3.5,
  /** A pool lies on near-level ground: the profile under it and a metre past each end rises or falls at most this much (m). */
  maxRise: 0.3,
  /** Tries to find a clear place: the pool moves forward this many metres per try. */
  tryStep: 7,
  tries: 12,
  /** The kick, scaled per flier and by the launch's drive like a spring pad: up speed, and forward at least `forward` or `keep` of his own. */
  up: 70,
  forward: 16,
  keep: 0.6,
  /** He touches a pool when his base is within this of the ground over it (m). */
  touch: 0.05,
  /**
   * Biome tints: a share and width scale; cold land gets rarer, smaller pools, hot land a little more. `extra`: more
   * pools in that biome's zones (the Ember Foothills), each placed like the first in its own stretch of the zone, from
   * their own seed so no other zone's pools move.
   */
  biomes: {
    ridge: { share: 0.4, scale: 0.75 },
    coast: { share: 0.7, scale: 0.85 },
    fen: { share: 0.7, scale: 0.85 },
    dunes: { share: 1.3, scale: 1 },
    edge: { share: 1.3, scale: 1 },
    ember: { share: 2, scale: 1, extra: 2 },
    crystal: { share: 0.4, scale: 0.75 },
    // zones5a: small hot vents on the sea floor, as on the coast; molten metal spills in the forge, often.
    reef: { share: 0.7, scale: 0.75 },
    forge: { share: 2, scale: 1 },
  } as Readonly<Record<string, { share: number; scale: number; extra?: number }>>,
} as const;

/**
 * Lava vents (the Ember Foothills' landmark that acts, 2026-11-18): a cone of
 * black rock on the ground with a column of fire and hot air above it. One
 * rule: fly or slide into the column and it throws him up and on. Each vent
 * acts once per throw. Like lava it keeps the combo (not a blast: no combo
 * step, no charge back). Placed like the creatures: per zone of a biome in
 * `biomes`, in the zone's middle, on near-level ground, clear of objects,
 * lava, and creatures; their own seed.
 */
/**
 * The theme's hero thing (docs/themes.md, heroes.ts): the day's thing, met by
 * most casual throws. Touching one is the hero moment: a kick of at least
 * `speed` (m/s, about a big bomb's kick or more) along the tangent `tan`
 * (up over forward), never slower than he was, scaled per flier and drive and
 * by TIER.boostPerTier per tier. Each acts once per throw, is a combo step,
 * and gives a charge back.
 * - giantDay: the GIANT BOMB, a huge bomb on the ground or hanging (r m).
 * - lowGravity: a moon rock hanging in the sky; a long floaty kick up and forward.
 * - bouncy: a giant spring mushroom on the ground (a column hw m each side, top m tall): very high.
 * - slippery: an ice ramp on the ground: launches the slide into the air, far and flat.
 * - tailwind: a GUST, a big swirl of wind in the air: a strong push forward.
 * Placement: `count` per field. The generator flies probe throws (casual taps) and puts each one where the most of
 * them not yet served pass, `hang` m over the ground for things in the air (min, max), the first inside firstBy m,
 * at least `apart` m from each other; with no probe left to serve, at a seeded place further on.
 */
export const HERO = {
  // early: this many stand inside firstBy. A ground thing (spring, ramp) gets more, and stands tall (12-14 m): a casual
  // throw comes down between about 250 and 400 m mostly onto bombs, so two low columns met only 40-46% inside 400 m.
  giantDay: { shape: 'circle', r: 3.6, top: 0, hw: 0, hang: [3.6, 40], speed: 175, tan: 0.8, count: 6, early: 2, fill: false },
  lowGravity: { shape: 'circle', r: 3, top: 0, hw: 0, hang: [8, 70], speed: 170, tan: 0.6, count: 5, early: 2, fill: false },
  bouncy: { shape: 'column', r: 0, top: 12, hw: 3, hang: [0, 0], speed: 175, tan: 1.4, count: 5, early: 4, fill: false },
  slippery: { shape: 'column', r: 0, top: 14, hw: 5, hang: [0, 0], speed: 140, tan: 0.5, count: 6, early: 5, fill: false },
  tailwind: { shape: 'circle', r: 4.5, top: 0, hw: 0, hang: [5, 45], speed: 160, tan: 0.3, count: 5, early: 2, fill: false },
  // Batch 2 (2026-11-20). fill: the kick also fills every boost charge (Boost Day's golden gem).
  bombRain: { shape: 'circle', r: 3, top: 0, hw: 0, hang: [6, 45], speed: 180, tan: 0.7, count: 5, early: 2, fill: false },
  boostDay: { shape: 'circle', r: 3.5, top: 0, hw: 0, hang: [6, 50], speed: 160, tan: 0.5, count: 6, early: 2, fill: true },
  rocketDay: { shape: 'circle', r: 3.2, top: 0, hw: 0, hang: [4, 35], speed: 185, tan: 0.4, count: 6, early: 2, fill: false },
  cannonDay: { shape: 'column', r: 0, top: 12, hw: 3, hang: [0, 0], speed: 180, tan: 0.8, count: 4, early: 3, fill: false },
  bellDay: { shape: 'column', r: 0, top: 13, hw: 3.5, hang: [0, 0], speed: 125, tan: 0.6, count: 5, early: 4, fill: false },
  // Batch 3 (2026-11-21). redDragon: a red dragon hovering (r m round its body): touching it starts the dragon ride
  // (SKY_DRAGON: the glide, the breath on the bombs below, the toss); speed and tan are unused. goldenDay: a golden
  // bomb, exactly five (the chip says five). meteorDay: a burning meteor in the sky. lavaDay: a lava geyser on the
  // ground (a rock cone and a fountain of lava, heroSolid).
  redDragon: { shape: 'circle', r: 3.2, top: 0, hw: 0, hang: [10, 40], speed: 0, tan: 0, count: 6, early: 3, fill: false },
  goldenDay: { shape: 'circle', r: 2.8, top: 0, hw: 0, hang: [3, 30], speed: 170, tan: 0.7, count: 5, early: 4, fill: true },
  meteorDay: { shape: 'circle', r: 2.6, top: 0, hw: 0, hang: [8, 50], speed: 185, tan: 0.35, count: 8, early: 3, fill: false },
  lavaDay: { shape: 'column', r: 0, top: 13, hw: 2.5, hang: [0, 0], speed: 185, tan: 0.9, count: 6, early: 5, fill: false },
  // Batch 4 (2026-11-21). stampede: a charging herd on the ground (a cow, a goat leaping over, a pony; heroSolid).
  // gooseDay: a V of geese in the air. starShower: a shooting star; it fills every charge. fireworkNight: a firework
  // crate with a rack of big rockets (heroSolid). springDay: a giant coil spring (heroSolid). kingsDay: the king's crown.
  stampede: { shape: 'column', r: 0, top: 15.2, hw: 5.8, hang: [0, 0], speed: 175, tan: 0.7, count: 7, early: 7, fill: false },
  gooseDay: { shape: 'circle', r: 3.2, top: 0, hw: 0, hang: [6, 45], speed: 175, tan: 0.3, count: 6, early: 3, fill: false },
  starShower: { shape: 'circle', r: 3, top: 0, hw: 0, hang: [6, 50], speed: 170, tan: 0.5, count: 6, early: 2, fill: true },
  fireworkNight: { shape: 'column', r: 0, top: 13, hw: 3.5, hang: [0, 0], speed: 180, tan: 0.9, count: 6, early: 5, fill: false },
  springDay: { shape: 'column', r: 0, top: 12, hw: 3, hang: [0, 0], speed: 175, tan: 1.2, count: 5, early: 4, fill: false },
  kingsDay: { shape: 'circle', r: 3, top: 0, hw: 0, hang: [5, 40], speed: 180, tan: 0.55, count: 7, early: 3, fill: false },
  /** Things stand from this x (m), the first `early` (per theme) inside firstBy (m), `apart` m from each other; probes fly to probeTo (m). */
  from: 60,
  firstBy: 400,
  apart: 50,
  /** A ground thing's early ones stand this far apart (m): casual throws first touch down between about 250 and 400 m. */
  earlyApart: 22,
  /** With no probe passing low there: an early ground thing stands just before a low bomb (centre under dipLow m) from dipFrom (m), nearest dipAt (m) first. */
  dipFrom: 240,
  dipAt: 330,
  dipLow: 6,
  probeTo: 560,
  /** Probe throws: per flier of the day's cast, this many angles over the skilled band, at these powers; casual taps as scripts/bot.ts CASUAL. */
  probeAngles: 4,
  probeAngle: [250, 500],
  probePowers: [880, 980],
  probeFrom: 0.6,
  probeEarly: 4,
  probeGap: 1,
  probeSave: 18,
  /** Room along x from ground objects, pools and creatures (m) for a thing on the ground; in the air, from any object (m, both ways). */
  clear: 4,
  airClear: 5,
  /** A ground thing (column) keeps this room (m) from each ground object's own body, creatures and pools from their centre or edge. */
  columnClear: 1.5,
  /** A creature's half width (m) for a column's room. */
  creatureBody: 2.5,
  /** Candidate step along x (m) and in height (m). */
  stepX: 2,
  stepY: 1.5,
} as const;

export const VENT = {
  /** Vents per zone of these biomes. */
  biomes: { ember: 1 } as Readonly<Record<string, number>>,
  from: 150,
  placeMin: 0.3,
  placeMax: 0.75,
  clear: 12,
  lavaClear: 10,
  footing: 2,
  maxRise: 0.5,
  tryStep: 6,
  tries: 14,
  /** The column: half width and height above the ground (m). */
  hw: 1.3,
  height: 14,
  /** The throw, scaled per flier like lava: up speed at least `up`, forward at least `forward` or `keep` of his own. */
  up: 58,
  forward: 30,
  keep: 1,
} as const;

/**
 * Mirror crystals (the Crystal Canyon's landmark that acts, 2026-11-19): a
 * tall faceted crystal on the ground with a polished face. One rule: he
 * bounces off it like off a mirror and keeps all his speed. Fly or slide into
 * it and he leaves up and on at the mirrored angle (a fall at 40 degrees
 * leaves at 40 degrees up), kept between minTan and maxTan, with his own
 * speed or at least `min`. Each acts once per throw and keeps the combo (not
 * a blast: no combo step, no charge back). Placed like the vents: per zone of
 * a biome in `biomes`, in the zone's middle, on near-level ground, clear of
 * objects, lava, and the other mirrors; their own seed.
 */
export const MIRROR = {
  /** Mirrors per zone of these biomes. */
  biomes: { crystal: 2 } as Readonly<Record<string, number>>,
  from: 150,
  placeMin: 0.2,
  placeMax: 0.8,
  clear: 12,
  lavaClear: 10,
  footing: 2,
  maxRise: 0.5,
  /** Tries to find a clear place, moving forward tryStep m per try (far enough to get past a dry stretch, THIN). */
  tryStep: 6,
  tries: 45,
  /** The crystal: half width and height above the ground (m). */
  hw: 1.4,
  height: 11,
  /** The bounce: his speed kept (at least `min` m/s, scaled per flier like lava), the line between minTan and maxTan. */
  min: 46,
  minTan: 0.6,
  maxTan: 1.6,
} as const;

/** Push gems: bright gems in the air that each give one push charge. */
export const GEMS = {
  /** The first gem stands no closer than this; then one every spacingMin..spacingMax metres. */
  from: 110,
  spacingMin: 150,
  spacingMax: 250,
  /** From this tier on the spacing grows by farScale (fewer gems in the far zones). */
  farFromTier: 5,
  farScale: 0.8,
  /** Height of a gem's centre over the ground (m). */
  heightMin: 5,
  heightMax: 16,
  /** Share of spring bombs with a reward gem high above them, and its height over the ground. */
  springShare: 0.6,
  springHeight: 34,
  /** A gem is collected within this distance of the flier's centre (m). */
  radius: 2.5,
  charges: 1,
} as const;

export const STARS = {
  /** Share of bombs that get a line, of lines from a slam entry, and of challenge lines lifted off the easy path. */
  lineShare: 1,
  slamShare: 0.5,
  challengeShare: 0.15,
  challengeLift: 8,
  minPerLine: 5,
  maxPerLine: 6,
  /** The typical entry speed (m/s, growing per tier) and a slam's entry speed. */
  entrySpeed: 55,
  entryPerTier: 4,
  slamEntrySpeed: 75,
  /** Stars start this long after the blast and sit this far apart in time (s). */
  delay: 0.18,
  spacing: 0.1,
  /** A star is collected within this distance of the flier's centre (m). */
  radius: 3,
  /** A line counts as complete with this many stars short of all of them; it gives lineCharges. */
  lineSlack: 1,
  lineCharges: 1,
  /** Skilled launches flown on each finished field: a line follows the real path after each object they meet (field.ts samplePaths). */
  sampleAngles: [270, 340, 410, 480] as readonly number[],
  samplePowers: [870, 935, 1000] as readonly number[],
  /**
   * The climb line (review 7, R7-5): stars along the rise of the day's aimed launch at climbPower, from climbFrom s
   * after the launch, climbSpacing s apart, at most climbCount, so the first climb always has something to collect.
   */
  climbPower: 960,
  climbAngle: 400,
  climbFrom: 0.5,
  climbSpacing: 0.16,
  climbCount: 7,
} as const;

/**
 * Special bombs. Shares of bombs that become each special, from its tier on,
 * growing per tier after that.
 */
export const SPECIAL = {
  springFromTier: 1,
  rocketFromTier: 2,
  springShare: 0.12,
  rocketShare: 0.1,
  sharePerTier: 0.012,
  /** Fewer specials in the Fen and the Moor (tiers 4 and 5), so the bot's zone 6 reach stays near 30%. */
  thinTiers: [4, 5] as readonly number[],
  thinScale: 0.5,
  /** The spring: up speed and the forward speed kept (a floor) (m/s). */
  springUp: 150,
  /** The spring's forward speed as a share of its upward speed (about 65 degrees), or more if he came in faster. */
  springForwardShare: 0.47,
  /** The rocket: ride length (ticks), ride speed (m/s), and the burst at its end; a flap jumps off early with this lift. */
  rocketTicks: 180,
  rocketSpeed: 95,
  rocketBurstVx: 130,
  rocketBurstVy: 40,
  rocketOffLift: 25,
  /** While riding, his centre stays this far over the ground contact height (m), so the rocket drawn under him clears the ground; he eases there by this share per tick. */
  rideClear: 1.6,
  rideEase: 0.08,
} as const;

/**
 * The most inputs one throw may hold. 60 was enough for charges alone; one
 * FRENZY can add maxTicks / coolTicks = 40 free pushes (and a throw can reach
 * it twice), so the limit is 160. Encoded (api.ts encodeRecord) that is about
 * 700 bytes, under the 2 KB post data.
 */
export const MAX_INPUTS = 160;

/** The wind is a constant horizontal air speed for the whole day. */
/** Bomb rain (a daily twist): extra bombs hang this high over flat ground (m), and keep this gap along x from other bombs. */
export const RAIN = {
  /** Bomb Rain's bombs stay in the dry stretches (THIN) up to this far (m): the twist is clearly more bombs on every day, and the far field keeps its pace. */
  dryKeepTo: 1500,
  minY: 18,
  maxY: 34,
  gap: 24,
} as const;

export const WIND = {
  max: 5,
  /** The wind is a multiple of this step. */
  step: 0.5,
  /**
   * Tail Wind Day's added wind (TwistOverrides.windAdd) blows only up in the air (REVIEW-13 #1: low hops pushed on by
   * it made 20-23 s ground endings): full from `addFull` m over the ground, none at `addNone` m and below, linear
   * between. The day's own wind (-max..max) is untouched. Theme days only; the legacy tailwind keeps its wind.
   */
  addFull: 16,
  addNone: 6,
} as const;

/** Shapes. Ground objects sit with their bottom on y = 0. */
export const OBJECTS = {
  drum: { shape: 'circle', r: 1.6 },
  pot: { shape: 'circle', r: 0.875 },
  snail: { shape: 'circle', r: 1.4 },
  jackpot: { shape: 'circle', r: 1.125 },
  /** Powder kegs: bigger pots with a much stronger push, from tier KEG.fromTier on. */
  keg: { shape: 'circle', r: 1.25 },
  giantKeg: { shape: 'circle', r: 1.75 },
  /** Special bombs: the red rocket (a ride) and the blue spring (a launch straight up). */
  rocket: { shape: 'circle', r: 0.875 },
  spring: { shape: 'circle', r: 0.875 },
  dragon: { shape: 'box', hw: 2.5, hh: 3.5 },
  bog: { shape: 'box', hw: 4, hh: 0.5 },
  /** Special items (RIDES): the cannon barrel that catches and fires, the spring pad on the ground, the cluster bomb. */
  cannon: { shape: 'circle', r: 1.5 },
  /**
   * Zone specials (specials.ts, SPECIALS): each zone's own bomb (a plain bomb's size, one extra rule) and its element.
   * The windmill's circle is its sails; the bell tower's is its bell, high on the tower.
   */
  firework: { shape: 'circle', r: 1.25 },
  hay: { shape: 'circle', r: 1.25 },
  bell: { shape: 'circle', r: 1.25 },
  ballista: { shape: 'circle', r: 2 },
  windmill: { shape: 'circle', r: 5.2 },
  bellTower: { shape: 'circle', r: 1.5 },
  /** The Sunken Reef's pufferfish bomb and the Clockwork Forge's cog bomb (zones5a): a plain bomb's size. */
  puffer: { shape: 'circle', r: 1.25 },
  cog: { shape: 'circle', r: 1.25 },
  /**
   * The Clockwork Forge's steam piston: the circle is its ram head, SPECIALS.pistonLift m over the ground; r 2.2 so a
   * knight sliding on the ground still meets the raised glove (|lift - FLIER_RADIUS| < r + FLIER_RADIUS).
   */
  piston: { shape: 'circle', r: 2.2 },
  pad: { shape: 'box', hw: 2.25, hh: 0.5 },
  cluster: { shape: 'circle', r: 1.0 },
  /**
   * Zone specials of the Giant's Banquet and the Vine Temple (zones5b, 2026-11-25): the plum pudding and the coconut
   * (bombs), the giant spoon (its circle is the bowl, on the ground) and the golden idol (its circle is the gust in
   * front of its face).
   */
  pudding: { shape: 'circle', r: 1.25 },
  coconut: { shape: 'circle', r: 1.25 },
  spoon: { shape: 'circle', r: 2.2 },
  idol: { shape: 'circle', r: 3.4 },
  /** Sky bombs (SKY), high in the air: a gull carrying a bomb, a spiky sky mine, a storm cloud that zaps. */
  gull: { shape: 'circle', r: 1.25 },
  mine: { shape: 'circle', r: 1.25 },
  cloud: { shape: 'box', hw: 3.25, hh: 1.5 },
  /** The higher bands' things (HIGH_SKY): a bouncy cloud top, a V of geese, a meteor. */
  puff: { shape: 'box', hw: 3.5, hh: 1 },
  geese: { shape: 'box', hw: 3.5, hh: 2 },
  meteor: { shape: 'circle', r: 1.4 },
  /** Transformation pickups (FORMS): a bubble with the form inside. */
  formBall: { shape: 'circle', r: 1.6 },
  formBouncy: { shape: 'circle', r: 1.6 },
  formBird: { shape: 'circle', r: 1.6 },
  formRocket: { shape: 'circle', r: 1.6 },
} as const;

/**
 * The day's aim bomb (Field.aim), the target of the gold angle band, is a
 * plain bomb with the body of a big one: the client draws it with the big
 * bomb's art, and its trigger is that radius plus TRIGGER_PAD, so every
 * PERFECT launch blasts it (gameplay review 1: target 90% or more). Its
 * push stays a plain bomb's.
 */
export const AIM_BOMB = { r: OBJECTS.keg.r } as const;

/**
 * Transformations (forms.ts): a bubble in the air turns the knight into
 * something else for a few seconds. At most one per zone, so they stay
 * special. Each has one rule:
 * - ball: a cannonball. Heavy, fast, and flat (little gravity, no drag);
 *   it smashes through bombs, keeping its line and gaining a little speed.
 * - bouncy: a rubber ball. Every ground contact bounces him high again.
 * - bird: he flaps: pushes are free, and he falls slowly.
 * - rocket: a rocket knight. A short powered flight along a rising line.
 */
export const FORMS = {
  /** From this tier, one per tier with this share, then one per loopEvery metres past the tier table. */
  fromTier: 2,
  share: 0.75,
  loopEvery: 800,
  /** Where in its span (shares) and how high over the profile (m) a bubble hangs; other objects within clear m along x give it room. */
  placeMin: 0.35,
  placeMax: 0.7,
  hangMin: 3.5,
  hangMax: 9,
  clear: 18,
  ball: { ticks: 240, speed: 95, gravity: 0.3, smash: 1.06, skipUp: 14 },
  bouncy: { ticks: 540, minUp: 42, keep: 0.98 },
  bird: { ticks: 420, gravity: 0.55 },
  rocket: { ticks: 170, speed: 118, tan: 0.32 },
} as const;

/**
 * Sky bombs (sky.ts): things worth hitting when he flies high. Each kind
 * hangs in its own altitude band over the terrain profile; the higher the
 * band, the more of them, so going up pays off. Each acts once, as a combo
 * step, and refills a push charge like a blast.
 * - gull: a gull carrying a bomb; a blast along the rebound, like a black bomb.
 * - mine: a spiky sky mine; a big blast along the rebound, like a big bomb.
 * - cloud: a storm cloud; a zap that throws him forward, nearly flat and fast.
 */
export const SKY = {
  /** No sky bomb before this x, nor within RIDES.bandGap past the first-drop band. */
  from: 300,
  /** Per kind: height of the centre over the terrain profile (m), and the share of sections with one. */
  bands: {
    gull: { minH: 24, maxH: 38, share: 0.5 },
    mine: { minH: 38, maxH: 60, share: 0.65 },
    cloud: { minH: 58, maxH: 85, share: 0.75 },
  },
  /** From growFromTier on, each share grows by growPerTier (of itself) per tier: the far zones have more sky bombs. */
  growFromTier: 4,
  growPerTier: 0,
  /** Sky bombs within gapY in height keep this gap along x between them (no clusters); and this clearance from other objects (x or y). */
  gap: 36,
  gapY: 20,
  clearX: 18,
  clearY: 16,
  tries: 6,
  /** A slow bob (smooth wave): amplitude (m) and period (s) per kind; the phase is seeded per object. */
  bob: {
    gull: { amp: 1.2, period: 1.6 },
    mine: { amp: 0.6, period: 2.4 },
    cloud: { amp: 0.4, period: 3.2 },
  },
  /** The gull's bomb and the mine: their push against a black bomb's, and their reach. */
  gullSpeed: 1.3,
  gullReach: 1.3,
  mineSpeed: 1.7,
  mineReach: 1.5,
  /** The cloud's zap: at least zapSpeed (m/s, per tier and flier), or zapKick times his speed, along tan zapTan over the horizontal. */
  zapSpeed: 125,
  zapKick: 1.2,
  zapTan: 0.27,
} as const;

/**
 * Altitude bands (user, 2026-11-18: "as you climb in height it is quite
 * homogeneous"): the floor of each band in metres over the terrain profile.
 * The sim, the sky backdrop, and the altitude gauge read this table. Real
 * throws peak at about 60 to 110 m (casual median 70 m), so the bands sit
 * where players fly: the low sky, the cloud sea, thin air, and the edge of
 * space, which only a strong climb reaches.
 */
export const ALT_BANDS = {
  low: 28,
  clouds: 56,
  thin: 86,
  space: 118,
} as const;

/**
 * The higher bands' things (sky.ts generateHighSky; user, 2026-11-18:
 * "each altitude band looks clearly different and has its own things to
 * hit"). Each has one rule, and each one is worth more the higher it hangs:
 * - puff (cloud sea): a bouncy cloud top. Landing on it from above throws
 *   him up again, higher the faster he fell, with a little forward speed.
 * - geese (thin air): a V of geese catches him and carries him forward and
 *   up, fast.
 * - meteor (edge of space): a burning rock; a big blast along the rebound.
 * - streams (thin air): long tail-wind lanes; while he is inside one, the
 *   wind pushes him forward (up to a cap) and holds his height a little.
 * - above ALT_BANDS.space gravity is lighter (spaceGravity, blended in over
 *   spaceBlend metres): long, floaty arcs.
 * Placed per FIELD.sectionLength section from SKY.from, with their own seed,
 * so the older sky bombs keep their places.
 */
export const HIGH_SKY = {
  puff: { minH: 60, maxH: 76, share: 0.22, base: 26, gain: 0.45, max: 44, forward: 1.05, minVx: 46 },
  geese: { minH: 90, maxH: 112, share: 0.5, speed: 110, keep: 1.15, up: 18 },
  meteor: { minH: 122, maxH: 148, share: 0.55, speed: 2.1, reach: 1.6 },
  streams: { minH: 92, maxH: 116, share: 0.45, minLen: 70, maxLen: 120, half: 4, accel: 34, cap: 118, hold: 1.2 },
  bob: {
    puff: { amp: 0.3, period: 3.6 },
    geese: { amp: 1, period: 1.8 },
    meteor: { amp: 0.5, period: 2.8 },
  },
  spaceGravity: 0.62,
  spaceBlend: 12,
} as const;

/**
 * The dragon ride (dragonRide.ts; user, 2026-11-16): on about one day in
 * three a big friendly dragon flies slowly along the cloud band, at most one
 * per field, never before `from`. Touch it and he rides it: for `ticks` the
 * dragon carries him forward at `speed` in a long, gentle, wavy glide (no
 * gravity, no ground, no other object). BOOST once makes it dash with fire
 * breath; DIVE does nothing. At the end it tosses him forward and up.
 * Rarer and higher further out: the place is drawn toward `from`, and the
 * height grows from `hMin` at `from` to `hMax` at `to`.
 */
export const SKY_DRAGON = {
  /** Share of days with a dragon: every day (user, 2026-11-18: "it should be easier to get a creature (dragon or other)"). */
  share: 1,
  /** Its start place (m): from..to, drawn toward `from` (u to the power `skew`). */
  from: 420,
  to: 1600,
  skew: 2,
  /** The height of its centre over the terrain profile (m): hMin near `from`, hMax at `to`, plus 0..hJitter. */
  hMin: 24,
  hMax: 40,
  hJitter: 8,
  /** It flies slowly toward the launch (m/s, negative is left), with a soft bob: amplitude (m) and period (s). */
  drift: -4,
  bobAmp: 1.2,
  bobPeriod: 2.2,
  /** Its touch box: half width and half height (m), grown by the flier radius like every box. */
  hw: 6,
  hh: 12,
  /** Clearance from every other object along x (m) when it is placed. */
  clear: 30,
  /** The ride: its length (ticks), its speed (m/s), and how fast the speed eases in (share per tick). */
  ticks: 270,
  speed: 85,
  ease: 0.04,
  /** The glide: a slow wave of this amplitude (m) and period (s) about the boarding height. */
  waveAmp: 3,
  wavePeriod: 1.6,
  /** The glide sinks slowly (m/s), so the toss starts lower than the boarding. */
  sink: 7,
  /** Never lower than this over the ground (m). */
  clearGround: 8,
  /** The fire-breath dash (one per ride, on BOOST): its length (ticks) and its speed share. */
  dashTicks: 72,
  dashBoost: 1.55,
  /** The toss at the end: forward and up (m/s). */
  tossVx: 60,
  tossVy: 22,
  /** The toss gives at least this many times his forward speed when he boarded (a ride never costs distance). */
  tossKeep: 1.1,
  /** Its breath reaches bombs up to this far below him (m): every bomb under the ride blasts. */
  breathReach: 70,
  /** ...and at least this share of the ride's speed: he leaves the dragon flying, not falling. */
  tossRide: 1.25,
  /**
   * Red Dragon Day (REVIEW-13 #7: the day's ride must be bigger than the everyday one): the red dragon's fire ride lasts
   * redTicks ticks (it breathes fire all through it, client) and its fire toss is redToss times the everyday toss,
   * within POT.topSpeed.
   */
  redTicks: 400,
  redToss: 1.25,
} as const;

/**
 * Special items that carry the knight further (docs/fun-roadmap.md parts 2
 * and 3). One per zone from zone 2, never in the first-drop band, mixed by
 * a seed; black bombs near one give way to it.
 */
export const RIDES = {
  /** The first zone (tier) with a special, the share of each zone where it sits, and how high hanging ones hang (m over flat ground). */
  fromTier: 1,
  /** Past the tier table (the loops): one special per this many metres. */
  loopEvery: 400,
  placeMin: 0.3,
  placeMax: 0.75,
  hangMin: 4,
  hangMax: 9,
  /** Black bombs within this distance of a special are removed (m); a special stays this far past the first-drop band's end and its skids. */
  clear: 26,
  bandGap: 70,
  /** The cannon: it holds him fuseTicks (a push fires at once), then fires at speed along its seeded angle (degrees). */
  cannonFuseTicks: 54,
  cannonSpeed: 100,
  cannonMinDeg: 22,
  cannonMaxDeg: 52,
  /** The spring pad: up speed = padBase + padGain x fall speed, at most padMax; forward speed at least padForward (m/s). */
  padBase: 30,
  padGain: 1.0,
  padMax: 65,
  padForward: 45,
  /** The cluster bomb: a blast at this share of a black bomb's push, then pops small bombs under him, one every popTicks. */
  clusterBlast: 0.7,
  clusterPops: 5,
  clusterFirstTicks: 18,
  clusterPopTicks: 16,
  /** Each pop raises his up speed to at least popUp and adds popForward forward (m/s). */
  popUp: 18,
  popForward: 6,
} as const;

export const DRUM = {
  /** Upward speed after a drum hit is at least this. */
  minUpSpeed: 38,
  /** Fraction of the incoming downward speed that the drum returns. */
  restitution: 0.9,
  /** Horizontal speed after a drum hit is at least this. */
  minForwardSpeed: 44,
} as const;

export const DRAGON = {
  /** Upward and forward speed after a dragon are at least these. */
  liftSpeed: 49,
  forwardSpeed: 52,
  /** Range of the box centre height for generated dragons. */
  minY: 6,
  maxY: 14,
  /** Box centre height for player-placed dragons. */
  placedY: 9,
} as const;

export const POT = {
  /** The flier inside this distance from a blast centre gets pushed. */
  blastRadius: 7,
  /**
   * Speed along the push direction that a blast raises the flier to, at the
   * blast centre. It falls off linearly to 0 at blastRadius.
   */
  blastSpeed: 95,
  /**
   * Push angle limits as dy / dx: tan 20 degrees and tan 60 degrees. The
   * touched pot mirrors the incoming direction upward; these keep the result
   * between a long flat shot and a steep pop.
   */
  /** A blast leaves the flier at least this many times faster than it came in. */
  kick: 1.1,
  /**
   * Every blast throws at least this fast (m/s, the knight in tier 0 at
   * drive 1; per flier like a ride, and with the tier's boost): about a
   * mid-throw blast. A bomb reached slowly at the end of a slide is a real
   * relaunch (user, 2026-11-17). Bomb kicks never fade with throw time
   * (LATE.airFrom fades only pushes and FRENZY surges).
   */
  minKick: 58,
  /**
   * A slow arrival (under slowFrom m/s) relaunches like an early blast (user, 2026-11-18, a third time: late bombs
   * "do not have the same effect as at the start"): at least slowBase m/s plus slowCarry of the arrival speed (per
   * flier and drive, with the tier's boost), and at least slowLiftTan steep, so it can reach the next bomb.
   */
  slowFrom: 50,
  /**
   * The slow relaunch keeps slowCarry of the arrival speed on top of slowBase (review 7, R7-1: one fixed relaunch
   * sent every slow arrival on the same arc, and different throws stopped at the same metre).
   */
  slowBase: 70,
  slowCarry: 0.6,
  slowLiftTan: 1,
  /**
   * ...and it aims (like FRENZY's free pushes): at the next bomb from slowAimMin m ahead it takes the flatter arc
   * that lands on it if that is at least tan 30 degrees steep, else the lob (up to slowAimHiTan), modelling the air's
   * drag as slowAimSpeed of its speed.
   * Out of reach it keeps slowLiftTan, so chains form late as easily as early.
   */
  slowAimMin: 8,
  slowAimSpeed: 0.95,
  slowAimLoTan: 0.5773502691896257,
  /** The aimed lob's steepest: tan 75 degrees (a big pop to a near bomb). */
  slowAimHiTan: 3.7320508075688776,
  /** The fastest a blast can throw the flier in tier 0 (m/s); it grows with the tier's boost. */
  maxSpeed: 130,
  /** No blast throws faster than this in tier 0 (m/s); it grows with the tier's boost. */
  topSpeed: 170,
  /** Push angle limits as dy / dx: tan 25 and tan 75 degrees. */
  minPushTan: 0.4663076581549986,
  maxPushTan: 2.1445069205095586,
  /** An entry flatter than tan 20 degrees leaves at tan 40 degrees: the low-entry snap. */
  lowEntryTan: 0.36397023426620234,
  lowLiftTan: 0.8390996311772799,

} as const;

export const BOG = {
  /** Fraction of speed kept on entering a bog. */
  keep: 0.45,
} as const;

export const JACKPOT = {
  forwardSpeed: 60,
  liftSpeed: 44,
  minY: 4,
  maxY: 10,
  minSection: 2,
  maxSection: 8,
} as const;

/** Near-miss events fire when the flier passes within this margin of these object kinds. */
export const NEAR_MISS = {
  margin: 1.2,
  kinds: ['snail', 'jackpot', 'pot', 'keg', 'giantKeg'],
  /**
   * Plain, big, and giant bombs: a pass within bombMargin metres of the
   * trigger without touching it is a near miss (gameplay review 1, item 7:
   * the client shows a small "close!" puff, so a miss is seen).
   */
  bombMargin: 1,
} as const;

export const FIELD = {
  sectionLength: 100,
  /** 20 km: the Edge ends at 2800 m and the zones loop on (zones.ts LOOP); no throw comes near the end. */
  sections: 200,
  /** No generated object before this x, to keep the launch area clear. */
  firstObjectX: 35,
  /** Generated objects in section s: min(baseCount + floor(s * growthPerSection), maxGenerated), or more for required content. */
  baseCount: 10,
  /** Sections below denseFromSection hold only nearCount free objects besides required content. */
  denseFromSection: 2,
  nearCount: 2,
  growthPerSection: 0,
  maxGenerated: 14,
  /** Player-placed objects kept per section. Sections hold at most maxGenerated + this. */
  placedPerSection: 2,
  /** Minimum horizontal gap between generated objects. */
  minGap: 6,
  /** Tries to find a free position before an object is skipped. */
  placementTries: 16,
  /**
   * Single pots, spread along the field: this many per section (fewer before
   * the landing zone), never closer than potGap to another pot, so no blast
   * can reach a second pot.
   */
  potsPerSectionMin: 2,
  /** Two per section since review 6 (passive throws were too long). */
  potsPerSectionMax: 2,
  potsSparse: 2,
  /** Far zones are faster but sparser: this many fewer bombs per section per tier. */
  potsDropPerTier: 0.6,
  /**
   * Share of sections, per tier (zone index), that hold a single bomb: crossing
   * them takes good slams. The Village offsets the surer first drop and the
   * stronger push (bot zone 4 reach); the Old Wood and the Fen thin the far tail
   * (bot zone 6 reach near 30%). A tier missing from the list has none.
   */
  loneShare: [0, 0.1, 0.6, 0.75, 0.9, 0.35, 0.6, 0.35] as readonly number[],
  /** Past the table (the Beyond and the loops): this lone share, rising per loop (zones.ts loopAt) up to loopLoneMax. */
  loopLone: 0.3,
  loopLonePerLoop: 0.1,
  loopLoneMax: 0.9,
  potGap: 32,
  /** Share of pots raised on a stand, and the stand height range (the pot's bottom). */
  potRaisedShare: 0.3,
  /** Hanging bombs (on a balloon or a post): the lowest height, the highest, and how the top grows per tier. */
  potStandMin: 3,
  potStandMax: 16,
  potStandPerTier: 2,
  /** Extra bombs in a landing section. */
  landingExtraPots: 0,
  /**
   * Sections where the strongest throws first land (sim-report: skilled first
   * ground contact, p90 about 245 m). Each gets its pots and extra drums, so
   * a better launch reaches more content.
   */
  landingSections: [2],
  landingDrums: 2,
  /** Relative weights of the free objects (pots are placed on their own). Bogs are not generated. */
  weights: { drum: 7.5, dragon: 1, snail: 0.5 },
  /** No snails before this section, nor in a landing section. */
  snailFromSection: 2,
  /** Drums are more common in the first tiers: weight * (1 + drumWeightPerTier * (earlyDrumTiers - tier)). */
  earlyDrumTiers: 3,
} as const;

/**
 * The first drop: bombs placed where the day's launches come down. The
 * generator samples the launch space (every flier, angle and power on a
 * grid, plus a denser grid of good aims) on the day's empty terrain and
 * wind, then picks bombs one by one where they meet the most first descents
 * not met yet. A meeting in the air before the first ground contact counts
 * fully; a meeting after it, within afterSeconds, counts afterWeight.
 */
/**
 * Something to hit in the first 3 s of every throw (gameplay review 1,
 * item 3): two catch nets in the opening.
 * - Low: ground bombs every gapMin..gapMax metres (seeded) from groundFrom
 *   to groundTo, the first landing band, skipping places within clear of a
 *   first-drop bomb. Their spacing is under FIELD.potGap but over any blast's
 *   reach, so no blast sets off a second one.
 * - High: one gull on the climb of steep launches (angle inputs
 *   steepAngles, all powers), at x climbX and climbH metres up, where most of
 *   those climbs pass.
 */
export const OPENING = {
  groundFrom: 95,
  groundTo: 180,
  gapMin: 20,
  gapMax: 25,
  clear: 20,
  steepAngles: [600, 950] as readonly [number, number],
  climbX: [35, 60] as readonly [number, number],
  climbH: [26, 38] as readonly [number, number],
} as const;

export const FIRST_DROP = {
  /** Bombs in the band: at most this many, spaced at least FIELD.potGap apart. */
  bombs: 5,
  /** A bomb is added only if it meets at least this share of the sampled weight not met yet. */
  minGain: 0.005,
  /** Launch grid over the full input range: angle and power steps; the fliers take the cells in turn. */
  angles: 12,
  powers: 8,
  /** Good aims (the skilled profile of sim-report): their grid per flier and their total weight against the full grid's 1. */
  goodAngle: [250, 500],
  goodPower: [860, 1000],
  goodAngles: 9,
  goodPowers: 1,
  goodWeight: 0.18,
  /** A meeting within afterSeconds after the first ground contact counts afterWeight (sim-report first drop: 1.5 s). */
  afterSeconds: 1.5,
  afterWeight: 0.5,
  /**
   * Candidate places: x from firstMin to maxX each metre; stands 0 (on the
   * ground) or standMin..standMax. The first bomb sits on the ground at
   * firstMin..firstMax, inside the opening view, for weak throws. The second
   * is the aim bomb (Field.aim): where the good aims meet a bomb in the air.
   * The gold angle band (aim.ts perfectAngleBand) is the set of gold-power
   * launches that hit it, so a PERFECT launch starts with a blast.
   */
  firstMin: 52,
  firstMax: 72,
  maxX: 215,
  /** On a tailwind day the band reaches this many metres further per m/s of added wind. */
  windReach: 4,
  standMin: 3,
  standMax: 8,
  /** Reach used to score a meeting: under the true trigger reach, so a meeting in the samples is a sure one. */
  reach: 1.8,
  /** Daily variety: each bomb after the first moves by a seeded whole number of metres in -shift..shift. */
  shift: 10,
  /** Seeded score noise, as a share: days with the same terrain still differ. */
  jitter: 0.04,
} as const;

/**
 * Escalation by distance: each tier (zone index, see zones.ts) raises the
 * boosts and the hazards. Multipliers are 1 + perTier * tier.
 */
export const TIER = {
  /** Blast speed target, drum return and floors, dragon lift. */
  boostPerTier: 0.02,
  /** Bog and giant snail size, and the near-miss margin. */
  hazardSizePerTier: 0.12,
  /** Minimum forward speed after any boost (m/s) in zone 1, and its rise per tier. */
  forwardFloor: 32,
  forwardFloorPerTier: 0.08,
  /** Free-object weights: snails and dragons become more common; drums are more common early. */
  drumWeightPerTier: 0.25,
  snailWeightPerTier: 2.3,
  dragonWeightPerTier: 0.15,
  /** Share of raised pots added per tier. */
  raisedPerTier: 0.06,
} as const;

/**
 * Low bombs (review 4, defect 2): from fromTier on, no stretch longer than
 * gapMax metres lacks a bomb low enough for a slide or a low hop (its bottom
 * at most lowMax over flat ground). A gap is filled with a plain bomb
 * gapMin..gapMax past the last low one, its bottom hangMin..hangMax up, if
 * the bomb gap rule (FIELD.potGap) and FIELD.minGap allow it there.
 */
export const LOW_BOMBS = {
  fromTier: 5,
  gapMin: 60,
  gapMax: 80,
  lowMax: 2.6,
  hangMin: 0.6,
  hangMax: 2.2,
} as const;

/**
 * The field runs dry with distance (advisor, 2026-11-18: pace through space, not a clock). From `from` metres on
 * (zone 5), after every everyMin..everyMax metres of field comes a dry stretch with no generated ground or sky bomb
 * (players' bombs and the rides stay). A stretch is gapBase metres plus gapPerKm per km past `from`, and loopGrow longer per Beyond loop. Long
 * chains end because the field thins, visibly and the same for everyone; pushes and blasts never fade.
 */
export const THIN = {
  from: 500,
  everyMin: 110,
  everyMax: 180,
  gapBase: 330,
  gapPerKm: 1300,
  loopGrow: 0.5,
} as const;

/**
 * The late slowdown (review 4, defect 2): a throw rarely runs past about
 * 25 s of play. Its clock stands still in the arc after a clutch (a bomb
 * blasted on the ground or slow; sim.ts SimState.lateClock), so the next
 * slide grips as the one before it (user, 2026-11-16). From `from` on that clock, ground braking and bounce friction grow
 * by `gain` per `span` ticks, so the next long slide ends the throw. Nothing
 * changes in the air or in a bounce's height (user, 2026-11-18): there is no wall.
 */
export const LATE = {
  /**
   * No late ground grip (user, 2026-11-19, a fourth time: "when slowing down on the floor it brakes too much"): gain 0,
   * so a slide at 25 s brakes like a slide at 3 s on the same ground, and a bounce keeps the same forward share. Pace
   * and balance come only from the field (THIN: fewer bombs far out, longer dry stretches). from and span stay for the
   * FRENZY surge fade (airFrom) and old notes.
   */
  from: TICKS_PER_SECOND * 10.75,
  span: TICKS_PER_SECOND * 3,
  gain: 0,
  /** The slow slide (under GROUND.slideSpeed) grips at most this many times harder: the last glide stays long. */
  slideCap: 2.5,
  /** A slick patch grips at most this many times harder late: a landing on it still slides, and it still ends. */
  slickCap: 10,
  /** A bounce's contact grips at most this many times harder late: he keeps skipping forward, never a dead pop up. */
  bounceCap: 2.5,

  /**
   * Pace safety for an endless FRENZY chain only: from airFrom ticks on, a
   * FRENZY surge's speed floor fades by airFade per span, down to airFloor.
   * Pushes, bounces and blasts never fade (user, 2026-11-17 and 2026-11-18).
   */
  airFrom: TICKS_PER_SECOND * 16,
  airFade: 1,
  airFloor: 0.15,
} as const;

/**
 * Rare far items (user, 2026-11-16): special items (RIDES) and
 * transformation bubbles (FORMS) get rarer and more special with distance.
 * Each one is kept with the share keep[tier] (loopKeep past the table), and
 * from goldFromTier it is gold (grand 1), from legendFromTier legendary
 * (grand 2). A grand item's speeds are 1 + speedPerGrade * grand times the
 * plain one's, and a grand bubble lasts 1 + ticksPerGrade * grand times longer.
 */
export const RARE = {
  keep: [1, 1, 1, 1, 0.8, 0.7, 0.6, 0.5] as readonly number[],
  loopKeep: 0.45,
  goldFromTier: 4,
  /** Legendary (grand 2) from this many metres (user: past about 1500 m), whatever the tier. */
  legendFrom: 1500,
  speedPerGrade: 0.35,
  ticksPerGrade: 0.4,
  /** Sky bombs keep this share of RARE.keep's thinning (they also grow with the tier, SKY.growPerTier). */
  skyKeepWeight: 0.2,
  /**
   * The comet (grand 3, far only): a golden bubble that makes him a rocket knight with its own rule: it lasts
   * cometTicks share longer than a plain rocket, flies cometSpeed share faster, and fills every boost charge.
   * On cometShare of days, one hangs cometHang m up, between cometFrom and cometTo m.
   */
  cometShare: 0.7,
  cometFrom: 1550,
  cometTo: 2700,
  cometHang: 14,
  cometTicks: 2.2,
  cometSpeed: 1.5,
} as const;

/** Powder kegs replace some pots in far zones. */
export const KEG = {
  fromTier: 2,
  share: 0.25,
  /** Push speed and reach compared with a pot. */
  speed: 1.45,
  reach: 1.3,
  giantFromTier: 4,
  giantShare: 0.07,
  giantSpeed: 1.9,
  giantReach: 2.1,
} as const;

/**
 * Zone creatures (user, 2026-11-16; creatures.ts): one themed creature per
 * biome stands in each zone's stretch of the field, clear of every bomb.
 * One rule each, and they only help: a touch on the ground or low in the air
 * launches him. `up` and `forward` are speeds (m/s), scaled per flier and by
 * the launch's drive like a spring pad, and by perTier per tier. He leaves
 * with `up`, and forward at `forward` or his own forward speed plus `add`,
 * whichever is more: a creature never slows him (a catcher keeps the speed
 * he came in with through the hold).
 * `bounce` (the rooster's belly): the up speed is at least bounce x his fall
 * speed, up to bounceMax. `hold` (catchers): he is held still this many ticks
 * first, then flung. The touch box: half width `hw` and half height `hh` (m)
 * over the ground at the creature, its centre `ox` m from the creature's x.
 * The box covers the drawn idle body (art/gba/creatures.ts, 8 px per m,
 * facing left; REVIEW-11: a stop beside the pony's head did nothing). Only
 * the frog (its tongue) and the worm (it bursts up) reach past their art.
 * A creature acts once per throw. It keeps the combo (a launch, not a ground
 * contact) but is not a blast: no combo step, no charge back.
 */
export const CREATURES = {
  /** No creature before this x (m): the launch and the first-drop band stay plain. */
  from: 120,
  /** Per zone of the day: the chance of a first creature and of a second one, on the first pass and in the loops. */
  first: 1,
  second: 0.25,
  loopFirst: 0.6,
  loopSecond: 0,
  /**
   * Easy to meet (user, 2026-11-18: "a bit hard to find"): one per zone, standing afterLanding m past a spot where
   * the field's sample throws land, with a touch box `reach` times its body (they lunge at a knight passing close).
   */
  afterLanding: 4,
  reach: 1.3,
  /** A creature stands in this share of its zone, this far (m) from every object that is not a sky bomb and from lava, and from another creature. */
  placeMin: 0.15,
  placeMax: 0.85,
  /**
   * The shares apply to at most this many metres of a zone (2026-11-26): in a long late zone (the Edge is 1000 m) a
   * creature at 15 to 85% stood past where nearly every casual throw that reached the zone had stopped.
   */
  placeSpan: 300,
  /** A creature kept in a dry stretch (field.ts) stands at least this far (m) into its zone. */
  dryFrom: 20,
  clear: 14,
  lavaClear: 10,
  apart: 45,
  /** It stands on near-level ground: the profile within `footing` m of it rises or falls at most maxRise (m). */
  footing: 2,
  maxRise: 0.6,
  /** Tries to find a clear place: the creature moves forward tryStep m per try. */
  tryStep: 6,
  tries: 14,
  /** The kick grows by this share per tier, like a blast; upScale and forwardScale set every kind's up and forward speeds at once. */
  perTier: 0.02,
  upScale: 0.4,
  forwardScale: 0.25,
  /**
   * Never a loss (review 6, defect 3): he leaves at least keep times his own
   * forward speed, and low along the bomb band: up at most maxTan of the
   * forward speed and at most maxUp m/s (scaled like the kick).
   */
  keep: 1.15,
  /**
   * The kick adds carry times his forward speed (review 7, R7-1: a fixed kick for every slow arrival
   * stopped many different throws at the same metre).
   */
  carry: 0.8,
  maxTan: 0.6,
  maxUp: 30,
  /** A trampoline's bounce (the rooster) adds this share of its extra up speed as forward speed. */
  bounceForward: 0.5,
  kinds: {
    /** The Siege Camp: a goat headbutts him up and on. */
    goat: { biome: 'camp', up: 22, forward: 50, add: 8, bounce: 0, bounceMax: 0, hold: 0, hw: 2.1, hh: 1.9, ox: -0.5 },
    /** The Mill Fields: a cow bucks him high off her rump. */
    cow: { biome: 'fields', up: 28, forward: 46, add: 8, bounce: 0, bounceMax: 0, hold: 0, hw: 2.4, hh: 1.9, ox: -0.2 },
    /** The Village: a fat rooster's belly is a trampoline: the harder he falls, the higher he goes. */
    rooster: { biome: 'village', up: 34, forward: 36, add: 8, bounce: 1.15, bounceMax: 66, hold: 0, hw: 1.6, hh: 1.9, ox: 0 },
    /** The Old Wood: a bear catches him and swats him on like a ball. */
    bear: { biome: 'wood', up: 32, forward: 60, add: 8, bounce: 0, bounceMax: 0, hold: 26, hw: 2, hh: 2.2, ox: -0.3 },
    /** The Fen: a frog's tongue grabs him from afar and flings him. */
    frog: { biome: 'fen', up: 40, forward: 36, add: 8, bounce: 0, bounceMax: 0, hold: 22, hw: 3.2, hh: 3, ox: -2 },
    /** The Moor: a shaggy pony kicks him on with its back hooves as he passes, long and flat. */
    pony: { biome: 'moor', up: 20, forward: 64, add: 8, bounce: 0, bounceMax: 0, hold: 0, hw: 2.5, hh: 2, ox: -0.5 },
    /** The Storm Coast: a whale in a beach pool spouts him straight up, high. */
    whale: { biome: 'coast', up: 66, forward: 22, add: 4, bounce: 0, bounceMax: 0, hold: 0, hw: 2.7, hh: 1.6, ox: 0.5 },
    /** The Dune Sea: a sand worm bursts up under him and flings him high. */
    worm: { biome: 'dunes', up: 48, forward: 30, add: 6, bounce: 0, bounceMax: 0, hold: 0, hw: 1.5, hh: 1.4, ox: 0 },
    /** The Mushroom Grove: a puffball poofs him up and on in a cloud of spores. */
    puffball: { biome: 'grove', up: 50, forward: 42, add: 8, bounce: 0, bounceMax: 0, hold: 0, hw: 1.6, hh: 1.6, ox: 0 },
    /** The Frost Ridge: a yeti catches him, packs him into a snowball, and bowls him on, low and fast. */
    yeti: { biome: 'ridge', up: 18, forward: 68, add: 10, bounce: 0, bounceMax: 0, hold: 30, hw: 2.1, hh: 2.5, ox: 0 },
    /** The Edge of the World: a crystal golem punts him on, the strongest kick. */
    golem: { biome: 'edge', up: 36, forward: 72, add: 10, bounce: 0, bounceMax: 0, hold: 0, hw: 2.2, hh: 2.6, ox: 0.1 },
    /** The Ember Foothills: a lava salamander burps a fireball under him and he shoots on, up and long. */
    salamander: { biome: 'ember', up: 40, forward: 56, add: 8, bounce: 0, bounceMax: 0, hold: 0, hw: 2.8, hh: 1.6, ox: 0.05 },
    /** The Crystal Canyon: a gem mole pops up under him and sneezes him up and on in a cloud of crystal dust. */
    mole: { biome: 'crystal', up: 46, forward: 48, add: 8, bounce: 0, bounceMax: 0, hold: 0, hw: 2.3, hh: 1.8, ox: -0.4 },
    /** The Sunken Reef (zones5a): a sea turtle surfaces under him and flips him up and on with its flipper. */
    turtle: { biome: 'reef', up: 44, forward: 50, add: 8, bounce: 0, bounceMax: 0, hold: 0, hw: 2.6, hh: 1.6, ox: 0 },
    /** The Clockwork Forge (zones5a): a wind-up beetle's spring snaps and flings him long and low. */
    beetle: { biome: 'forge', up: 30, forward: 62, add: 8, bounce: 0, bounceMax: 0, hold: 0, hw: 2.4, hh: 1.6, ox: 0 },
    /** The Giant's Banquet: the giant's cat bats him on with a big paw, up and long. */
    cat: { biome: 'banquet', up: 40, forward: 58, add: 8, bounce: 0, bounceMax: 0, hold: 0, hw: 2.6, hh: 2.2, ox: -0.3 },
    /** The Vine Temple: a vine monkey grabs him, swings once on its vine, and lets go forward. */
    monkey: { biome: 'temple', up: 30, forward: 64, add: 8, bounce: 0, bounceMax: 0, hold: 20, hw: 2, hh: 2.4, ox: 0 },
  },
} as const;

/**
 * Early creatures (from EARLY_SINCE, zones.ts): band A's creatures were met by few casual throws (fields 7%, village
 * 15%), because the throws passed 40 m and more over them. From EARLY_SINCE the creatures of the first `slots` zones of
 * the day (the Camp and band A) stand where the field's casual sample throws come down: the day's cast at each of
 * `angles` and `powers`, with the casual player's taps (BOOST in the air from tapFrom to tapUntil s, `gap` s apart,
 * then on the ground below saveSpeed m/s); creatures.ts placeEarly puts each where the most samples pass low.
 * `leap`: those creatures leap up to catch a knight passing up to this many metres over their touch box.
 */
export const EARLY = {
  /** The day's zones (slots) that get early creatures: band A, slots 1 to 3 (the Camp's first landings lie past it). */
  slots: [1, 3] as readonly number[],
  angles: [260, 300, 340, 380, 420, 460, 500] as readonly number[],
  powers: [870, 935, 1000] as readonly number[],
  tapFrom: 0.6,
  tapUntil: 4,
  gap: 1,
  saveSpeed: 18,
  leap: 8,
  /** And they lunge this far (m) to each side as they leap: their touch box is this much wider. */
  lunge: 2.5,
  /** Creatures per early zone, placed one after another (each catches the samples the others miss), from placeMin to placeMax of the zone. */
  count: 3,
  placeMin: 0.05,
  placeMax: 0.95,
} as const;

/**
 * Ice Day's slide lures (iceLure.ts; from EARLY_SINCE): in each gap longer than minGap m between things on the ground
 * (past `after` m), from `from` m past its start, `count` plain bombs hang `every` m apart (about 5 s of an ending's
 * slide on the ice) with their centre `hang` m over the ground: a sliding knight (his top 2 m up) passes under one, a
 * ground hop (BOOST.hopUp, about 6.6 m up) reaches it.
 */
export const ICE_LURE = {
  on: true as boolean,
  after: 500,
  minGap: 300,
  from: 260,
  every: 85,
  count: 3,
  hang: 4.6,
} as const;

/**
 * From EARLY_SINCE (heroes.ts): a theme's own count and early count of hero things, in place of HERO's. Bell Day: on the
 * traded fields its bells stand on wet ground and its zone 8 fell from 35% to 17%, while its hero met fell to 66% on
 * throw 1; more bell towers in the opening.
 */
export const HERO_EARLY: Partial<Record<string, { count: number; early: number }>> = {
  bellDay: { count: 7, early: 6 },
};

/**
 * From REACH_SINCE (heroes.ts; judge review 2026-12-06: King's, Moon, Balloon and Golden Day hung their first things
 * 27 to 55 m up, and a normal throw met them on 70-80% of throws): the first `low` hero things stand where a normal
 * throw is low in its first `time` s (over the day's gravity scale), at most lowTop m over the ground: where the most
 * reach probes pass (`probes` seeded throws of the skilled band over the fields of the first `throws` throws, every
 * passiveEvery-th with no tap, the rest with the casual taps), at least `apart` m from each other. Every other thing
 * hangs at most `top` m up, but on a day about height (`tall`). Casual taps keep a throw over 12 m for its first 3 s:
 * four low things met at most 25% of casual throws inside 3 s, 86% inside 5 s. Only the themes in `themes`.
 */
export const HERO_REACH = {
  low: 3,
  /** Per theme, its own count of low things in place of `low` (Moon Day: its later rocks may hang high, two low ones met more). */
  lowFor: { lowGravity: 2 } as Readonly<Record<string, number>>,
  lowTop: 12,
  time: 5,
  probes: 150,
  throws: 5,
  passiveEvery: 5,
  power: [850, 1000] as readonly number[],
  to: 800,
  apart: 12,
  top: 20,
  tall: ['lowGravity'] as readonly string[],
  /** The themes that take the reach places; every other theme keeps the probe throws' places. */
  themes: ['kingsDay', 'goldenDay', 'bombRain', 'lowGravity'] as readonly string[],
  /**
   * Per theme, the kick's speed scale (HERO.speed) and the charges a thing gives back (in place of fill or one). A
   * thing met low on the way down saves a throw from its landing, and the charge back was most of the distance it
   * added (King's Day mean +24% with every kick at 0.3): so the day's casual distances stay within about 2% of before
   * (sim-report balance on 10 days of each theme; the passive median, bimodal, moves more).
   */
  kick: { kingsDay: 0.38, goldenDay: 0.7, bombRain: 0.7, lowGravity: 0.6 } as Readonly<Record<string, number>>,
  refill: { kingsDay: 0, goldenDay: 1, bombRain: 0, lowGravity: 0 } as Readonly<Record<string, number>>,
} as const;

/**
 * From REACH2_SINCE (heroes.ts): the second reach batch, as HERO_REACH (its probes, lowTop, top, apart and the rest)
 * for the themes in `themes`, each with its own count of low things (lowFor, else HERO_REACH.low), early window
 * (timeFor s, else HERO_REACH.time), kick scale and charge back. `tall`: a sky theme whose later things keep their
 * heights. A ground thing (a column) counts a probe's early pass up to its own top (it stands from the ground up).
 * Every day before REACH2_SINCE, and the reach1 themes on every day, keep their places (reach-freeze.test.ts).
 */
export const HERO_REACH2 = {
  themes: ['bouncy', 'springDay', 'cannonDay', 'meteorDay', 'starShower', 'fireworkNight', 'gooseDay', 'redDragon', 'boostDay'] as readonly string[],
  lowFor: {} as Readonly<Record<string, number>>,
  timeFor: {} as Readonly<Record<string, number>>,
  /**
   * Reach probes in place of HERO_REACH.probes: 150 made a field of a ground thing (Spring, Firework) take about 2.5x
   * its time before; 100 keep the met shares within a point and the field time under about 1.7x.
   */
  probes: 100,
  tall: ['meteorDay', 'starShower', 'gooseDay', 'redDragon', 'boostDay'] as readonly string[],
  /**
   * Per theme, as HERO_REACH.kick and refill, tuned on sim-report balance (10 days of the theme, DAYS_STEP=20) so the
   * casual mean stays within about 3% of before (the casual median sits in a gap between two clusters and jumps). Super
   * Bounce: casual met 65% -> 89% (reach-check). Spring: 71% -> 89%, no charge back. Cannon: 76% -> 93%, no charge
   * back. Meteor (tall: its later meteors stay in the sky): 80% -> 91%. Star Shower (tall): 81% -> 92%, two charges
   * back in place of all. Firework: 80% -> 91%, the full kick and no charge back. Goose (tall): 82% -> 95%. Red Dragon
   * (tall; a ride, no kick): 81% -> 89%, with a shorter fire ride (redTicks). Boost Day (tall: the first golden gems
   * low on the casual path): 85% -> 92%, one charge back in place of all.
   */
  kick: { bouncy: 0.5, springDay: 0.35, cannonDay: 0.7, meteorDay: 0.5, starShower: 0.35, fireworkNight: 1, gooseDay: 0.35, boostDay: 0.5 } as Readonly<Record<string, number>>,
  refill: { springDay: 0, cannonDay: 0, starShower: 2, fireworkNight: 0, boostDay: 1 } as Readonly<Record<string, number>>,
  /**
   * Red Dragon Day: the red dragon's fire ride (a hero thing) lasts this many ticks in place of SKY_DRAGON.redTicks
   * (still longer than the everyday ride, SKY_DRAGON.ticks; REVIEW-13 #7).
   */
  redTicks: 300,
};

/**
 * Targets for early boosts (REVIEW-8, R8-2): a good aim (balanced flier, power, each of angles) pushed once at each of
 * `at` seconds; where that path first touches the ground, ahead m on, a plain bomb stands, keeping the field's gaps.
 */
export const BOOST_TARGETS = {
  at: [1, 2] as readonly number[],
  angles: [320, 360, 400, 440, 480] as readonly number[],
  power: 960,
  ahead: 2,
} as const;

/**
 * Creature rides (rides.ts has the rules table). Per kind: ride length (s), speed (m/s) and acceleration (m/s^2), the
 * BOOST action (acts allowed, needsGround, actUp and actForward m/s), glide (a gliding rider) with sink (m/s) and the
 * gravity share of its jumps, the toss's speed (m/s) and line (tossTan). keep: the share of his forward speed a ride
 * starts at; tossCarry: the share of the ride's speed the toss adds; top: no ride runs faster.
 */
export const CRIDES = {
  keep: 0.65,
  tossCarry: 0.2,
  /**
   * Whether an armed toss (ARMED: a BOOST before or during the ride) aims at the next thing in reach (sim.ts
   * slowAimTan); an unarmed toss, or any toss when false, takes its kind's own line (tossTan).
   */
  aimToss: true,
  /** The share of his arrival speed a toss keeps going forward, however steep its line. */
  forwardKeep: 0.6,
  top: 95,
  /** A skim gains this much speed per second on slick ground; a burrow pops up when a bomb is this close ahead (m). */
  skimSlick: 30,
  /** Rides a throw: a later rideable creature flings him by its CREATURES rule instead (balance: rides chained). */
  perThrow: 1,
  burrowReach: 9,
  /** The opening's ride windows (m): one creature stands in each on every day (creatures.ts). */
  early: [[150, 250]],
  /**
   * Per kind: mode (how it moves: run along the ground, glide, hop in arcs, roll as a ball and bounce off bombs, slide
   * with no friction, skim fast and faster on slick ground, burrow and pop up under bombs), ride length (s), speed and
   * acceleration, the BOOST action (acts, needsGround, actUp, actForward), the hop height or bounce (hop), the slope
   * pull share (slope), gravity share of its jumps, sink (glide), and the toss's speed and line.
   */
  kinds: {
    goat: { mode: 'run', seconds: 3.6, speed: 35, accel: 3, acts: 9, needsGround: true, actUp: 26, actForward: 0, hop: 0, slope: 0, glide: false, sink: 0, gravity: 1, toss: 48, tossTan: 1 },
    cow: { mode: 'run', seconds: 3.8, speed: 29, accel: 6, acts: 1, needsGround: true, actUp: 34, actForward: 6, hop: 0, slope: 0, glide: false, sink: 0, gravity: 0.9, toss: 50, tossTan: 1.73 },
    rooster: { mode: 'glide', seconds: 3, speed: 30, accel: 2, acts: 3, needsGround: false, actUp: 16, actForward: 2, hop: 0, slope: 0, glide: true, sink: 7, gravity: 0.5, toss: 46, tossTan: 0.7 },
    bear: { mode: 'roll', seconds: 3.4, speed: 30, accel: 0, acts: 3, needsGround: true, actUp: 30, actForward: 4, hop: 24, slope: 0.8, glide: false, sink: 0, gravity: 1, toss: 48, tossTan: 1.2 },
    frog: { mode: 'hop', seconds: 3.2, speed: 27, accel: 0, acts: 1, needsGround: false, actUp: 46, actForward: 8, hop: 26, slope: 0, glide: false, sink: 0, gravity: 1, toss: 48, tossTan: 0.9 },
    pony: { mode: 'run', seconds: 3.6, speed: 38, accel: 2, acts: 1, needsGround: true, actUp: 10, actForward: 22, hop: 0, slope: 0, glide: false, sink: 0, gravity: 1, toss: 48, tossTan: 0.8 },
    whale: { mode: 'skim', seconds: 3.2, speed: 34, accel: 4, acts: 1, needsGround: true, actUp: 40, actForward: 0, hop: 0, slope: 0, glide: false, sink: 0, gravity: 0.8, toss: 48, tossTan: 1.4 },
    worm: { mode: 'burrow', seconds: 3.4, speed: 32, accel: 2, acts: 2, needsGround: true, actUp: 28, actForward: 0, hop: 30, slope: 0, glide: false, sink: 0, gravity: 1, toss: 48, tossTan: 1.1 },
    puffball: { mode: 'glide', seconds: 3, speed: 24, accel: 1, acts: 2, needsGround: false, actUp: 6, actForward: 18, hop: 0, slope: 0, glide: true, sink: 2, gravity: 0.3, toss: 46, tossTan: 1 },
    yeti: { mode: 'slide', seconds: 3.8, speed: 32, accel: 0, acts: 1, needsGround: true, actUp: 0, actForward: 18, hop: 0, slope: 1, glide: false, sink: 0, gravity: 1, toss: 50, tossTan: 0.6 },
    // The Ember Foothills (zones3): the salamander scuttles fast over the hot rock; BOOST is a fiery burp that hops him up.
    salamander: { mode: 'run', seconds: 3.4, speed: 33, accel: 3, acts: 2, needsGround: true, actUp: 30, actForward: 6, hop: 0, slope: 0, glide: false, sink: 0, gravity: 1, toss: 48, tossTan: 1.1 },
    // The Crystal Canyon: the gem mole digs along just under the crystal floor, fast, with him on its back; BOOST is one
    // huge sneeze that blows them both up and on.
    mole: { mode: 'run', seconds: 3.4, speed: 34, accel: 3, acts: 1, needsGround: true, actUp: 40, actForward: 10, hop: 0, slope: 0, glide: false, sink: 0, gravity: 1, toss: 48, tossTan: 1 },
    golem: { mode: 'run', seconds: 3.6, speed: 26, accel: 2, acts: 1, needsGround: true, actUp: 36, actForward: 4, hop: 0, slope: 0, glide: false, sink: 0, gravity: 1, toss: 56, tossTan: 1 },
    // The Sunken Reef (zones5a): the sea turtle swims level at the height he met it (a glide that never sinks) for 3 s;
    // BOOST is one strong stroke up to a new level; then it flicks him up with its flipper.
    turtle: { mode: 'swim', seconds: 3, speed: 31, accel: 2, acts: 1, needsGround: false, actUp: 18, actForward: 4, hop: 0, slope: 0, glide: true, sink: 0, gravity: 0.6, toss: 50, tossTan: 1.5 },
    // The Clockwork Forge (zones5a): the wind-up beetle runs at one fixed top speed, uphill or down (no slope pull, full
    // speed at once); BOOST is a hop; at the end its spring uncoils and springs him up.
    beetle: { mode: 'run', seconds: 3.2, speed: 40, accel: 0, acts: 1, needsGround: true, actUp: 28, actForward: 0, hop: 0, slope: 0, glide: false, sink: 0, gravity: 1, toss: 52, tossTan: 1.6 },
    // The Giant's Banquet (zones5b): the cat crouches, then makes one huge pounce along the table (CRIDE_ARCS); BOOST in
    // the air is a paw swipe forward. The ride ends where it lands.
    cat: { mode: 'pounce', seconds: 4, speed: 32, accel: 0, acts: 1, needsGround: false, actUp: 8, actForward: 14, hop: 34, slope: 0, glide: false, sink: 0, gravity: 0.55, toss: 48, tossTan: 0.9 },
    // The Vine Temple (zones5b): the monkey swings him on its vines, three swings, each higher (CRIDE_ARCS); BOOST is a
    // harder swing. The third swing's end lets him go.
    monkey: { mode: 'swing', seconds: 4.4, speed: 30, accel: 2, acts: 1, needsGround: false, actUp: 12, actForward: 8, hop: 17, slope: 0, glide: false, sink: 0, gravity: 0.8, toss: 50, tossTan: 0.8 },
  },
} as const;

/**
 * The arc rides (zones5b): a ride whose mode is 'pounce' or 'swing' springs up by itself `count` times on the ground,
 * after `crouch` seconds of standing still (the cat's wiggle before the pounce); each arc is (1 + growth x n) times
 * CRIDES hop for its n-th arc (0 first), so the monkey's swings climb. The ride ends where the last arc lands.
 */
export const CRIDE_ARCS: Readonly<Record<string, { count: number; crouch: number; growth: number }>> = {
  cat: { count: 1, crouch: 0.3, growth: 0 },
  monkey: { count: 3, crouch: 0, growth: 0.4 },
};

/**
 * The lure in each dry stretch (THIN; advisor, 2026-11-19: endings need something within reach of the long glide):
 * one ground bomb from..to metres into the stretch (none within endClear of its end). A creature in a dry stretch steps
 * creatureStep metres out past its nearer edge.
 */
export const LURE = {
  from: 18,
  to: 42,
  /** Where in the stretch the lure stands: this share of its length (at least `from` metres in). */
  fromShare: 0.35,
  toShare: 0.55,
  endClear: 20,
  creatureStep: 8,
} as const;

/**
 * The glide's goal (advisor, 2026-11-19): sliding past a distance post (every `every` m) slower than `speed` m/s (about
 * half of casual endings pass one in their final glide) pays
 * stars: starsPost on a post, starsFlag on a 100 m flag, starsMark on a 500 m mark. Stars only, never distance.
 */
export const POST_GOAL = {
  every: 50,
  speed: 14,
  starsPost: 1,
  starsFlag: 2,
  starsMark: 5,
} as const;

/**
 * The glide trail (REVIEW-10 item 1: most casual endings slide 150 m or more with nothing in reach): gold stars just
 * over the ground in each dry stretch (THIN), from `from` metres in to its end, where casual glides stop (scripts
 * sim-report, glide stars). The distance posts (POST_GOAL.every) set the beat: perPost stars evenly spaced between two
 * posts, so every run of stars ends at a post. A star sits `lift` m over the profile, at the sliding knight's centre
 * (FLIER_RADIUS), and gives way to any object on or near the ground within `clear` m. Stars only: they never change the
 * flight, a charge, or the distance.
 */
export const GLIDE_STARS = {
  from: 40,
  perPost: 2,
  lift: 1,
  clear: 5,
} as const;

/**
 * Zone specials (user, 2026-11-18: "each zone its own special bomb and one element you ride or trigger that pushes
 * you"). Per biome: its special bomb (some of the zone's plain bombs become it) and its element (one in the first half of
 * each of its zones, where sample throws land). Rules in specials.ts. They only help.
 */
export const SPECIALS = {
  zones: {
    camp: { bomb: 'firework', element: 'ballista' },
    fields: { bomb: 'hay', element: 'windmill' },
    village: { bomb: 'bell', element: 'bellTower' },
    // zones5a: the Sunken Reef has its bomb only; the Clockwork Forge its bomb and the steam piston.
    reef: { bomb: 'puffer' },
    forge: { bomb: 'cog', element: 'piston' },
    banquet: { bomb: 'pudding', element: 'spoon' },
    temple: { bomb: 'coconut', element: 'idol' },
  },
  /** The share of a zone's plain bombs that become its special bomb (seeded), and at least one in its first half. */
  bombShare: 0.22,
  /** The element's place: from..to of the zone's length, near a sample landing when one falls there. */
  elementFrom: 0.1,
  elementTo: 0.5,
  /** After 30 tries 3 m apart, an element in a sparse zone (band B, THIN) tries farTries more, farStep m apart, within its zone. */
  farTries: 40,
  farStep: 8,
  /** Bombs within this many metres of an element give way to it; in the opening none does: it stands netClear from each. */
  clear: 12,
  netClear: 6,
  /** The firework: the blast's speed, sent up this steep (tan, about 70 degrees). */
  fireworkTan: 2.75,
  /** The hay bale: the blast's speed times haySpeed, sent out flat (tan, about 20 degrees). */
  hayTan: 0.36,
  haySpeed: 1,
  /** The bell bomb: the second ring after bellTicks, a kick up and forward and a combo step. */
  bellTicks: 48,
  ringUp: 26,
  ringForward: 10,
  /**
   * Bell Day (a bell in every zone; zones6, from ZONES6_SINCE): the second ring's forward kick, softer, so the theme's
   * casual zone 8 reach stays under 35% with a margin (35.6% on the 40 days from 2026-11-28 with ringForward 10).
   */
  bellDayRingForward: 5,
  /** The ballista: a cannon at a fixed angle (degrees), firing at cannonSpeed times ballistaSpeed; it stands on the ground. */
  ballistaDeg: 40,
  /** The ballista's catch: this high over the ground (m), as drawn (its seat). */
  ballistaSeat: 3.1,
  ballistaSpeed: 0.95,
  /** The windmill: its hub this high (m); a touch of the sails flings him at least windmillSpeed (or windmillKick x his speed), at windmillTan. */
  windmillHub: 8.6,
  windmillSpeed: 48,
  windmillKick: 1,
  windmillTan: 0.6,
  /** The bell tower: its bell this high (m); a hit bounces him up at least towerUp and its ring sets off the bombs within towerReach m. */
  towerBell: 9,
  towerUp: 24,
  towerReach: 30,
  /** The pufferfish bomb (zones5a): it puffs up into a giant bomb's blast: the giant keg's push speed and reach. */
  pufferSpeed: 1.9,
  pufferReach: 2.1,
  /** The cog bomb (zones5a): the blast's speed, always sent off at 45 degrees (tan 1). */
  cogTan: 1,
  /** The steam piston (zones5a): its ram head this high (m); a touch punches him forward at least pistonSpeed (or pistonKick x his speed), at pistonTan. */
  // 4 m (was 2.4): the piston stands on an iron stand, so its contact reads above the BOOST button (advisor, 2026-11-26).
  pistonLift: 4,
  pistonSpeed: 56,
  pistonKick: 1.1,
  pistonTan: 0.3,
  /**
   * The plum pudding (the Giant's Banquet): a blast, then his next puddingBounces landings bounce him up again on the
   * jelly (at least puddingUp m/s, his forward speed kept): three bounces in all. The bounces keep the combo.
   */
  puddingBounces: 2,
  puddingUp: 30,
  /** The giant spoon: its bowl this high (m); landing in it flips him up at least spoonSpeed (or spoonKick x his speed), at spoonTan. */
  spoonSeat: 1.6,
  spoonSpeed: 54,
  spoonKick: 1,
  spoonTan: 1.15,
  /** The coconut (the Vine Temple): the blast's speed times coconutSpeed, sent out almost flat (tan, about 10 degrees). */
  coconutTan: 0.18,
  coconutSpeed: 1.15,
  /** The golden idol: its gust this high (m) in front of it; it pushes him forward at least idolSpeed (or idolKick x his speed), at idolTan. */
  idolGust: 4,
  idolSpeed: 60,
  idolKick: 1.1,
  idolTan: 0.28,
} as const;

/**
 * Per-throw variety (vary.ts; REVIEW-9, REVIEW-11: "every throw of a day is the same"): on the player's throw k of
 * the day, the opening's set pieces before `until` (m) trade places k steps along their group. Throw 0 is the field.
 */
export const VARY = {
  until: 700,
  /**
   * The drawn size of a zone element (half width, top over the ground, m; art/gba/specials.ts at ART_PX_PER_M): a
   * moved element must not touch anything its slot's own element did not (vary.ts). Windmill 96 x 120 px, bell tower
   * 48 x 112 px, ballista 44 x 52 px.
   */
  element: {
    windmill: { hw: 6, top: 15 },
    bellTower: { hw: 3, top: 14 },
    ballista: { hw: 2.75, top: 6.5 },
    // zones5a: the steam piston on its stand, 56 x 63 px (the valve's top about 7 m up).
    piston: { hw: 3.5, top: 7 },
    spoon: { hw: 5, top: 5 },
    idol: { hw: 3, top: 9.5 },
  },
  /** A zone gate as flags.ts draws it: `gateHw` m each side of its x, `gateTop` m high. */
  gateHw: 4.5,
  gateTop: 6.5,
  /**
   * Past `until` (REVIEW-12 #7: throws that got past the opening stopped at the same post): on throw k each zone's
   * span (from `until` on) turns its generated things round by frac(k * bandStep) of its length, wrapping at its end.
   * When a moved thing would come within `gap` m (in x) of an object it did not stand by before, the next turn
   * frac(k * bandStep + t * retryStep) is tried, t = 1..retries; with none clear the zone stays as generated.
   */
  bandStep: 0.382,
  retryStep: 0.13,
  retries: 6,
  gap: 2,
} as const;
