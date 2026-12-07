import { closestOnSegment, sweepBox, sweepCircle } from './collide';
import { polyCos, polySin } from './math';
import { rideAction, rideKeep, rideState, rideStep, type RideState } from './rides';
import { isValidDay } from './rng';
import { type Crater, cratersOff, cratersOn, heightAt, profileHeight, slopeAt } from './terrain';
import { overridesOf, type TwistId, type TwistOverrides } from './twist';
import { isSky, MAX_BOB, skyOffset, streamAt } from './sky';
import { formOf, formTicks, grandSpeed } from './forms';
import { rideWave, sweepDragon } from './dragonRide';
import { creatureState, holdTick, touchCreature, type CreatureState } from './creatures';
import { afterBlast, airGravity, boostShare, bounceShare, groundDecel, isFlierId, terminalShare, traitTick } from './fliers';
import {
  AIR,
  SPECIAL,
  POST_GOAL,
  DIVE,
  DRIVE,
  FEVER,
  FRENZY,
  ARMED,
  STARS,
  GEMS,
  MAX_INPUTS,
  type FlierTuning,
  TERRAIN,
  BOG,
  DRAGON,
  DRUM,
  DT,
  FLIER_RADIUS,
  FLIERS,
  GRAVITY,
  GROUND,
  INPUT_MAX,
  JACKPOT,
  KEG,
  LATE,
  LAUNCH,
  MAX_TICKS,
  NEAR_MISS,
  OBJECTS,
  PI,
  RIDES,
  POT,
  TAP,
  TIER,
  TRIGGER_PAD,
  AIM_BOMB,
  COMBO,
  SLICK,
  SKY,
  HIGH_SKY,
  ALT_BANDS,
  FORMS,
  SKY_DRAGON,
  LAVA,
  VENT,
  SPECIALS,
  MIRROR,
  HERO,
  HERO_REACH,
  HERO_REACH2,
  WIND,
} from './tuning';
import { REACH2_SINCE, REACH_SINCE, TIER_STARTS, ZONES6_SINCE, tierAt } from './zones';
import type {
  Field,
  FieldObject,
  FlierId,
  FormKind,
  InputKind,
  SimEvent,
  SimResult,
  ThrowRecord,
} from './types';

type NearMissCandidate = {
  object: number;
  clearance: number;
  tick: number;
  x: number;
  y: number;
};

/**
 * The whole simulation state. Plain data: the client can copy it to keep
 * snapshots for slow motion and replays.
 */
export type SimState = {
  field: Field;
  flier: FlierId;
  /** Steps done so far. Launch is tick 0. */
  tick: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Rolling on the ground. Gravity and air drag are off. */
  grounded: boolean;
  atRest: boolean;
  /** Flap charges left: TAP.startCharges at launch, one back per blast, at most TAP.maxCharges. */
  charges: number;
  /** The finger is held down: the flier dives. */
  diving: boolean;
  /** The furthest x the flier reached (m): the distance counts it, so it never falls. */
  farX: number;
  /** The highest y of the flier's centre so far (m). */
  topY: number;
  /** Ticks left on a rocket ride, 0 when not riding. */
  ride: number;
  /** True once an object has acted. Each object acts once per throw. */
  consumed: boolean[];
  /** Boosts (blast, drum, dragon, jackpot) since the last ground contact. */
  combo: number;
  /** Ground bounces since the last hit: each one bounces lower. */
  bounces: number;
  /** Ticks left in which a blast keeps the combo after a ground touch; 0 when none is running. */
  comboGrace: number;
  /**
   * Input in the chain (COMBO.passiveCap): true once the player acted in
   * this combo (a push, a hop, a dive, a tap on a ride); the combo's end clears it.
   */
  chainInput: boolean;
  /** Fever: a combo of FEVER.fromCombo or more; blasts kick harder. feverSaves free ground contacts are left. */
  fever: boolean;
  feverSaves: number;
  /**
   * FRENZY (tuning FRENZY): ticks of free pushes left (0: none), extension
   * ticks it may still gain, ticks until the next free push, and the combo
   * the last tick saw (FRENZY starts when the combo crosses fromCombo).
   */
  frenzyLeft: number;
  frenzyRoom: number;
  frenzyCool: number;
  frenzyCombo: number;
  /**
   * Armed (ARMED, REVIEW-9): a BOOST arms him until his next bomb blast. An armed blast aims at the next thing in
   * reach; an unarmed one is the plain rebound.
   */
  armed: boolean;
  /** The object index the last aim (slowAimTan) picked, or -1: the aimed events carry it for the client's aim line. */
  aimTarget: number;
  nearMiss: NearMissCandidate[];
  /** Appended in step order. A nearMiss event is appended late, when the flier has passed the object. */
  events: SimEvent[];
  /** Craters in the ground: from earlier throws of the day, then this throw's blasts. */
  craters: Crater[];
  /** Stars collected this throw, by index in field.stars, and stars collected per line. */
  starsTaken: boolean[];
  gemsTaken: boolean[];
  /** Lava lakes that have burned him this throw, by index in field.lavas: each acts once. */
  lavaUsed: boolean[];
  /** Lava vents that have thrown him this throw, by index in field.vents: each acts once. */
  ventUsed: boolean[];
  /** Mirror crystals that have bounced him this throw, by index in field.mirrors: each acts once. */
  mirrorUsed: boolean[];
  /** The theme's hero things that have kicked him this throw, by index in field.heroes: each acts once. */
  heroUsed: boolean[];
  lineGot: number[];
  /** Ticks on the ground slower than GROUND.creepSpeed since he last went faster than creepReset or left the ground. */
  creep: number;
  /** Ticks on the ground slower than GROUND.lonelySpeed with no bomb in reach ahead (bombInReach); 0 otherwise. */
  lonely: number;
  /** Ticks of this slide on the ground (0 in the air), and whether nothing lies within its reach after the glide (GROUND.emptyGlide). */
  slid: number;
  empty: boolean;
  /** This tick a ground slide stalled and would have turned back: he is at rest (never backwards). */
  turned: boolean;
  /** The day's twist overrides (twist.ts) from the field: gravity and bounce. */
  twist: TwistOverrides;
  /** Ticks left inside a cannon before it fires (0: not in one), and the cannon's object index. */
  held: number;
  heldBy: number;
  /** Cluster pops still to come, ticks to the next one, and the cluster's object index. */
  pops: number;
  popIn: number;
  popBy: number;
  /** Ticks to the bell bomb's second ring (0: none), and the bell's object index (SPECIALS). */
  ring: number;
  ringBy: number;
  /** Jelly bounces left from a plum pudding (SPECIALS.puddingBounces): each of his next landings bounces him up. */
  jelly: number;
  jellyBy: number;
  /** The knight's transformation (FORMS) and its ticks left, or null; formSpeed is its bubble's grand speed share (RARE). */
  form: FormKind | null;
  formSpeed: number;
  formLeft: number;
  /** Ticks left of a floater's light spell after a blast (fliers.ts), 0 when none. */
  floatLeft: number;
  /** The launch's drive (DRIVE): blasts and the forward floor scale with it for the whole throw. */
  drive: number;
  /** True once he has touched the ground. */
  landed: boolean;
  /** The dragon ride (dragonRide.ts): ticks left on its back (0: not riding), ticks since boarding, the boarding height. */
  mount: number;
  /** A creature ride (rides.ts): ticks left, kind, actions used. */
  cride: RideState;
  mountT: number;
  mountY: number;
  /** His forward speed when he boarded the dragon: the toss gives at least SKY_DRAGON.tossKeep times it. */
  mountVx: number;
  /** The strongest blast the dragon's breath set off on this ride (m/s): the toss carries at least it. */
  breathKick: number;
  /** Ticks left of the fire-breath dash, and whether this ride used it. */
  dash: number;
  dashUsed: boolean;
  /** Slams since the last ground contact (DIVE.chainFade), and the tick of the last one. */
  slamChain: number;
  /**
   * The late grip's clock (LATE.from): it runs with the throw, but stands
   * still from a clutch (a bomb blasted on the ground or slow) until he
   * slides on the ground again (bounces included) or the next blast, so the
   * slide after a clutch grips as the slide before it did. lateHold is true
   * in that arc.
   */
  lateClock: number;
  lateHold: boolean;
  lateHoldAt: number;
  slamAt: number;
  /** True once he has ridden the day's dragon: it flies off and never comes back this throw. */
  dragonUsed: boolean;
  /** The zone creatures (creatures.ts): which have acted, and a catcher holding him. */
  crit: CreatureState;
};

/** The player's input at this tick, or null. */
export type StepInput = { input: InputKind | null };


function isInputInt(v: unknown): boolean {
  return (
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= INPUT_MAX
  );
}

/** Returns null for a well-formed record, or the reason it is malformed. */
export function validateRecord(record: ThrowRecord): string | null {
  if (typeof record.day !== 'string' || !isValidDay(record.day))
    return 'day is not a valid YYYY-MM-DD date';
  if (!isFlierId(record.flier)) return `unknown flier: ${String(record.flier)}`;
  if (!isInputInt(record.power))
    return 'power is not an integer from 0 to INPUT_MAX';
  if (!isInputInt(record.angle))
    return 'angle is not an integer from 0 to INPUT_MAX';
  const inputs: unknown = record.inputs;
  if (!Array.isArray(inputs)) return 'inputs is not a list';
  if (inputs.length > MAX_INPUTS) return `more than ${MAX_INPUTS} inputs`;
  // Whether each input could act is checked by the replay (verify.ts): dives also end on their own.
  let last = 0;
  for (const i of inputs as unknown[]) {
    if (typeof i !== 'object' || i === null) return 'an input is not an object';
    const { tick, kind } = i as { tick: unknown; kind: unknown };
    if (typeof tick !== 'number' || !Number.isInteger(tick) || tick <= last || tick >= MAX_TICKS) return 'input ticks are not increasing integers from 1 to MAX_TICKS - 1';
    if (kind !== 'flap' && kind !== 'diveStart' && kind !== 'diveEnd') return `unknown input kind ${String(kind)}`;
    last = tick;
  }
  return null;
}

/** Whether an object stands on the baseline ground (not raised or hanging): its bottom on the terrain profile. */
export function standsOnGround(field: Field, o: FieldObject): boolean {
  const b = OBJECTS[o.kind];
  return Math.abs(o.y - (b.shape === 'circle' ? b.r : b.hh) - profileHeight(field.terrain, o.x)) < 0.05;
}

/**
 * The field as a throw starts on it: objects standing on the ground sit on
 * the ground with the day's earlier craters (heightAt), not on the baseline,
 * so a bomb in an old crater rests on its floor. Hanging objects stay. The
 * same field when there are no craters.
 */
export function settleOnCraters(field: Field, craters: readonly Crater[]): Field {
  if (craters.length === 0) return field;
  const objects = field.objects.map((o) => {
    if (!standsOnGround(field, o)) return o;
    const drop = heightAt(field.terrain, craters, o.x) - profileHeight(field.terrain, o.x);
    return drop === 0 ? o : { ...o, y: o.y + drop };
  });
  return { ...field, objects };
}

export function createState(record: ThrowRecord, baseField: Field, craters: readonly Crater[] = []): SimState {
  const reason = validateRecord(record);
  if (reason !== null) throw new Error(`invalid throw record: ${reason}`);
  // The day's craters are kept on the generated field: on a later throw they move with their turned bands (vary.ts).
  const local = cratersOn(baseField.bands, craters);
  const field = settleOnCraters(baseField, local);
  if (record.day !== field.day)
    throw new Error(
      `record day ${record.day} does not match field day ${field.day}`
    );

  const f = FLIERS[record.flier];
  const deg =
    LAUNCH.minDeg +
    ((LAUNCH.maxDeg - LAUNCH.minDeg) * record.angle) / INPUT_MAX;
  const rad = (deg * PI) / 180;
  const powerFraction =
    LAUNCH.minPowerFraction +
    ((1 - LAUNCH.minPowerFraction) * record.power) / INPUT_MAX;
  const speed = f.launchSpeed * (record.power >= LAUNCH.goldPowerFrom ? LAUNCH.goldBonus : powerFraction);
  // The bucket at the end of the arm, which points along the launch angle.
  const launchX = LAUNCH.pivotX + LAUNCH.arm * polyCos(rad);
  const launchY = LAUNCH.pivotY + LAUNCH.arm * polySin(rad) + LAUNCH.seat;

  return {
    field,
    flier: record.flier,
    tick: 0,
    x: launchX,
    y: launchY,
    vx: speed * polyCos(rad),
    vy: speed * polySin(rad),
    grounded: false,
    atRest: false,
    charges: startCharges(field.twist),
    diving: false,
    ride: 0,
    consumed: field.objects.map(() => false),
    combo: 0,
    bounces: 0,
    comboGrace: 0,
    chainInput: false,
    fever: false,
    feverSaves: 0,
    frenzyLeft: 0,
    frenzyRoom: 0,
    frenzyCool: 0,
    frenzyCombo: 0,
    armed: false,
    aimTarget: -1,
    nearMiss: [],
    events: [{ type: 'launch', tick: 0, x: launchX, y: launchY, tier: tierAt(launchX) }],
    craters: local,
    starsTaken: field.stars.map(() => false),
    gemsTaken: field.gems.map(() => false),
    lavaUsed: (field.lavas ?? []).map(() => false),
    ventUsed: (field.vents ?? []).map(() => false),
    mirrorUsed: (field.mirrors ?? []).map(() => false),
    heroUsed: (field.heroes ?? []).map(() => false),
    topY: 0,
    farX: 0,
    lineGot: [],
    creep: 0,
    lonely: 0,
    slid: 0,
    empty: false,
    turned: false,
    twist: overridesOf(field.twist, field.day),
    held: 0,
    heldBy: -1,
    pops: 0,
    popIn: 0,
    popBy: -1,
    ring: 0,
    ringBy: -1,
    jelly: 0,
    jellyBy: -1,
    form: null,
    formSpeed: 1,
    formLeft: 0,
    floatLeft: 0,
    drive: launchDrive(record.power, record.angle),
    landed: false,
    mount: 0,
    cride: rideState(),
    mountT: 0,
    mountY: 0,
    mountVx: 0,
    breathKick: 0,
    dash: 0,
    dashUsed: false,
    slamChain: 0,
    lateClock: 0,
    lateHold: false,
    lateHoldAt: 0,
    slamAt: 0,
    dragonUsed: false,
    crit: creatureState(field),
  };
}

/** The drive a launch gives (DRIVE): 1 at gold power and a good angle, less for a weaker launch or a steep or flat one. */
export function launchDrive(power: number, angle: number): number {
  const weak = power >= LAUNCH.goldPowerFrom ? 0 : DRIVE.span * (1 - power / INPUT_MAX);
  const [lo, hi] = DRIVE.goodAngle;
  const off = angle < lo ? lo - angle : angle > hi ? angle - hi : 0;
  return 1 - weak - DRIVE.angleSpan * Math.min(1, off / DRIVE.angleFade);
}

/** Largest distance from an object centre at which the flier can touch it or near-miss it. */
/** Hazards grow with the tier; the last zone has the largest. */
const MAX_HAZARD = 1 + TIER.hazardSizePerTier * (TIER_STARTS.length - 1);

const QUERY_EXTENT =
  Math.max(
    ...Object.values(OBJECTS).map((o) =>
      o.shape === 'circle' ? o.r : Math.max(o.hw, o.hh)
    )
  ) *
    MAX_HAZARD +
  FLIER_RADIUS +
  TRIGGER_PAD +
  NEAR_MISS.margin * MAX_HAZARD +
  MAX_BOB;

/** Boost multiplier at an object: blasts, drums, and dragons grow stronger with the tier. */
function boostAt(o: FieldObject): number {
  return 1 + TIER.boostPerTier * tierAt(o.x);
}

/** Hazard size multiplier at an object: bogs and snails grow with the tier. */
function hazardAt(o: FieldObject): number {
  return 1 + TIER.hazardSizePerTier * tierAt(o.x);
}

export type Shape = { shape: 'circle'; r: number } | { shape: 'box'; hw: number; hh: number };

/** The collision shape of an object at its place: bogs widen and snails grow in far zones. */
export function shapeOf(o: FieldObject): Shape {
  const base = OBJECTS[o.kind];
  const k = o.kind === 'bog' || o.kind === 'snail' ? hazardAt(o) : 1;
  return base.shape === 'circle' ? { shape: 'circle', r: base.r * k } : { shape: 'box', hw: base.hw * k, hh: base.hh };
}

const NEAR_MISS_KINDS: readonly string[] = NEAR_MISS.kinds;
/** How close a pass must come to be a near miss: bombs have their own flat margin, the others grow with the tier. */
function nearMargin(o: FieldObject): number {
  return o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg' ? NEAR_MISS.bombMargin : NEAR_MISS.margin * hazardAt(o);
}

/** Index of the first object with x >= minX. Objects are sorted by x. */
function lowerBound(objects: readonly FieldObject[], minX: number): number {
  let lo = 0;
  let hi = objects.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const o = objects[mid];
    if (o === undefined) throw new Error('lowerBound index out of range');
    if (o.x < minX) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function objectAt(state: SimState, i: number): FieldObject {
  const o = state.field.objects[i];
  if (o === undefined) throw new Error(`object index out of range: ${i}`);
  return o;
}

/** Cancels downward speed, then adds the lift. */
/** The next object ahead within FRENZY.homeMin..homeReach m that has not acted yet, with its place now; or null. */
function homeTarget(state: SimState): { x: number; y: number } | null {
  if (FRENZY.homeReach <= 0) return null;
  const objects = state.field.objects;
  for (let i = lowerBound(objects, state.x + FRENZY.homeMin); i < objects.length; i++) {
    const o = objectAt(state, i);
    if (o.x > state.x + FRENZY.homeReach) return null;
    if (state.consumed[i] || o.x < state.x + FRENZY.homeMin) continue;
    return { x: o.x, y: o.y + skyOffset(o, state.tick) };
  }
  return null;
}

/**
 * A free push in FRENZY (tuning FRENZY): at the next bomb in reach, or else
 * his speed turned turnDeg above his travel line, held between minDeg and
 * maxDeg (highDeg when he is high); with more forward speed. Tangents only:
 * no trigonometry of angles.
 */
function surge(state: SimState): void {
  const deg = (d: number): number => (d * PI) / 180;
  const sp0 = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
  const sp = Math.max(FRENZY.minSpeed * frenzyLate(state.tick), sp0);
  const high = state.y - heightAt(state.field.terrain, state.craters, state.x) > FRENZY.highY;
  const target = homeTarget(state);
  let tan: number;
  if (target !== null) {
    // At the next bomb ahead: the line to it, raised by the fall on the way at the new forward speed.
    const dx = target.x - state.x;
    const lo = polySin(deg(FRENZY.homeMinDeg)) / polyCos(deg(FRENZY.homeMinDeg));
    const hi = polySin(deg(FRENZY.homeMaxDeg)) / polyCos(deg(FRENZY.homeMaxDeg));
    // A few rounds: the line sets the forward speed, which sets the time to get there and so the fall to aim above.
    tan = Math.min(hi, Math.max(lo, (target.y - state.y) / dx));
    for (let k = 0; k < 4; k++) {
      const t = dx / ((sp / Math.sqrt(1 + tan * tan)) * FRENZY.forwardBoost);
      tan = Math.min(hi, Math.max(lo, (target.y - state.y + 0.5 * GRAVITY * FRENZY.homeFall * t * t) / dx));
    }
  } else if (high) tan = polySin(deg(FRENZY.highDeg)) / polyCos(deg(FRENZY.highDeg));
  else {
    // The travel line turned up by turnDeg; backwards or straight down counts as the steepest allowed line.
    const c = polyCos(deg(FRENZY.turnDeg));
    const s = polySin(deg(FRENZY.turnDeg));
    const ux = sp0 > 1e-6 ? state.vx / sp0 : 1;
    const uy = sp0 > 1e-6 ? state.vy / sp0 : 0;
    const rx = ux * c - uy * s;
    const ry = ux * s + uy * c;
    const lo = polySin(deg(FRENZY.minDeg)) / polyCos(deg(FRENZY.minDeg));
    const hi = polySin(deg(FRENZY.maxDeg)) / polyCos(deg(FRENZY.maxDeg));
    tan = rx > 1e-6 ? Math.min(hi, Math.max(lo, ry / rx)) : hi;
  }
  const n = Math.sqrt(1 + tan * tan);
  state.vx = (sp / n) * FRENZY.forwardBoost;
  state.vy = (sp * tan) / n;
  state.grounded = false;
  state.diving = false;
}

/**
 * The boost's aim assist (REVIEW-8, R8-2: an early boost lifted him over the bombs placed for the plain arc): with
 * something to hit between TAP.assistMin and assistReach m ahead, the kick's direction bends by up to assistDeg toward
 * the arc that meets it, speed unchanged. Nothing in reach: the plain kick. Deterministic, so the server agrees.
 */
function assistBoost(state: SimState): void {
  if (TAP.assistDeg <= 0) return;
  const v = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
  if (v < 1e-6 || state.vx <= 0) return;
  const g = GRAVITY * state.twist.gravityScale * TAP.assistFall;
  const objects = state.field.objects;
  let want: number | null = null;
  let tx = 0;
  for (let i = lowerBound(objects, state.x + TAP.assistMin); i < objects.length && want === null; i++) {
    const o = objectAt(state, i);
    const dx = o.x - state.x;
    if (dx > TAP.assistReach) break;
    if (state.consumed[i] || dx < TAP.assistMin) continue;
    const h = o.y + skyOffset(o, state.tick) - state.y;
    const a = (g * dx * dx) / (2 * v * v);
    const disc = dx * dx - 4 * a * (a + h);
    if (disc < 0) continue;
    // The root nearest his present line.
    const r = Math.sqrt(disc);
    const t0 = state.vy / state.vx;
    const lo = (dx - r) / (2 * a);
    const hi = (dx + r) / (2 * a);
    want = Math.abs(lo - t0) <= Math.abs(hi - t0) ? lo : hi;
    tx = dx;
  }
  if (want === null || tx <= 0) return;
  // Turn the velocity a degree at a time toward the wanted line, at most assistDeg.
  const c = polyCos(PI / 180);
  const sn = polySin(PI / 180);
  let ux = state.vx / v;
  let uy = state.vy / v;
  const n = Math.sqrt(1 + want * want);
  const wx = 1 / n;
  const wy = want / n;
  const sign = ux * wy - uy * wx > 0 ? 1 : -1;
  for (let k = 0; k < TAP.assistDeg; k++) {
    const nx = ux * c - uy * sn * sign;
    const ny = ux * sn * sign + uy * c;
    if (nx * wx + ny * wy <= ux * wx + uy * wy) break;
    ux = nx;
    uy = ny;
  }
  state.vx = ux * v;
  state.vy = uy * v;
}

function liftUp(state: SimState, up: number, forward: number): void {
  state.vy = Math.max(state.vy, 0) + up;
  state.vx += forward;
  state.grounded = false;
}

/**
 * After any boost the flier is never slower forward than the floor of the
 * zone it is in; the floor rises with the tier, so far flights stay fast.
 */
function forwardFloor(state: SimState): void {
  const floor = TIER.forwardFloor * (1 + TIER.forwardFloorPerTier * tierAt(state.x)) * state.drive;
  if (state.vx < floor) state.vx = floor;
}

/** Raises each velocity component to at least its target, scaled by pushScale. */
function raiseComponents(state: SimState, forward: number, up: number): void {
  const s = FLIERS[state.flier].pushScale;
  state.vx = Math.max(state.vx, forward * s);
  state.vy = Math.max(state.vy, up * s);
  if (state.vy > 0) state.grounded = false;
}

/**
 * Push direction of a pot blast, as a unit vector: the flier bounces off it
 * like a strong rebound. The incoming direction keeps its horizontal part
 * forward and has its vertical part mirrored upward, then the angle is
 * clamped between POT.minPushTan and POT.maxPushTan (as dy / dx), so a flat
 * roll still lifts and a dive does not push straight up. A steep dive pops
 * high; a shallow skim shoots long and flat.
 */
function blastDirection(state: SimState): [number, number] {
  const speed = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
  // A flier at rest takes the minimum angle.
  let mx = speed > 1e-9 ? Math.abs(state.vx) / speed : 1;
  let my = speed > 1e-9 ? Math.abs(state.vy) / speed : 0;
  if (mx < 1e-9) mx = 1e-9;
  // A low entry snaps upward: a flat skim or a roll leaves at the low-entry angle, so the path visibly turns.
  const floor = my < mx * POT.lowEntryTan ? POT.lowLiftTan : POT.minPushTan;
  if (my < mx * floor) my = mx * floor;
  if (my > mx * POT.maxPushTan) my = mx * POT.maxPushTan;
  const len = Math.sqrt(mx * mx + my * my);
  return [mx / len, my / len];
}

/** A pot the flier touched blasts and throws it along its incoming angle. Pots never ignite each other. */
/** A blast on or near the ground digs a crater into it; the hole stays for the day. */
function dig(state: SimState, o: FieldObject): void {
  const size = o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg' || o.kind === 'jackpot' ? TERRAIN.craters[o.kind] : null;
  if (size === null) return;
  const r = OBJECTS[o.kind].shape === 'circle' ? (OBJECTS[o.kind] as { r: number }).r : 0;
  const above = o.y - r - heightAt(state.field.terrain, state.craters, o.x);
  if (above > TERRAIN.digMaxHeight) return;
  // One crater per spot (REVIEW-12 #6): a bomb blasted again on a later throw of the day sits in its own hole, and the
  // hole stays as it was. Stacked craters sank the day's bombs deeper with each throw, so later throws missed them.
  if (state.craters.some((c) => Math.abs(c.x - o.x) < c.half)) return;
  state.craters.push({ x: o.x, half: size.half, depth: size.depth });
}

/**
 * Whether something to hit lies within GROUND.lonelyLook metres ahead of a
 * sliding knight: an object not yet used, not a sky bomb, whose bottom is at
 * most GROUND.lonelyClear over the ground under it.
 */
function bombInReach(state: SimState): boolean {
  const objects = state.field.objects;
  for (let i = lowerBound(objects, state.x - QUERY_EXTENT); i < objects.length; i++) {
    const o = objectAt(state, i);
    if (o.x > state.x + GROUND.lonelyLook) return false;
    if (state.consumed[i] || isSky(o)) continue;
    const shape = shapeOf(o);
    const half = shape.shape === 'circle' ? shape.r : shape.hh;
    const right = o.x + (shape.shape === 'circle' ? shape.r : shape.hw);
    if (right + FLIER_RADIUS < state.x) continue;
    if (o.y - half - heightAt(state.field.terrain, state.craters, o.x) <= GROUND.lonelyClear) return true;
  }
  return false;
}

/**
 * The empty tail (GROUND.emptyGlide): whether nothing to meet lies within
 * the slide's reach at ground speed v. The reach is the stop distance with
 * the normal braking (the flier's rollDecel above slideSpeed, slideDecel
 * below it) less the slope's pull here, at most emptyMaxReach, plus
 * emptyMargin. Something to meet is a
 * ground bomb as in bombInReach, an unused creature, or unused lava.
 */
function emptyAhead(state: SimState, f: FlierTuning, v: number): boolean {
  const s = GROUND.slideSpeed;
  const slow = v < s ? v : s;
  // The slope here: downhill it carries him further, uphill less (as the ground step pulls him).
  const sl = slopeAt(state.field.terrain, state.craters, state.x);
  const along = (-GRAVITY * state.twist.gravityScale * sl * (sl < 0 ? GROUND.downhillPull : GROUND.uphillPull)) / Math.sqrt(1 + sl * sl);
  const fast = Math.max(GROUND.emptyMinNet, f.rollDecel - along);
  const glide = Math.max(GROUND.emptyMinNet, GROUND.slideDecel - along);
  const reach = Math.min(GROUND.emptyMaxReach, (v > s ? (v * v - s * s) / (2 * fast) : 0) + (slow * slow) / (2 * glide)) + GROUND.emptyMargin;
  const end = state.x + reach;
  const objects = state.field.objects;
  for (let i = lowerBound(objects, state.x - QUERY_EXTENT); i < objects.length; i++) {
    const o = objectAt(state, i);
    if (o.x > end + QUERY_EXTENT) break;
    if (state.consumed[i] || isSky(o)) continue;
    const shape = shapeOf(o);
    const half = shape.shape === 'circle' ? shape.r : shape.hh;
    const left = o.x - (shape.shape === 'circle' ? shape.r : shape.hw);
    const right = o.x + (shape.shape === 'circle' ? shape.r : shape.hw);
    if (right + FLIER_RADIUS < state.x || left - FLIER_RADIUS > end) continue;
    if (o.y - half - heightAt(state.field.terrain, state.craters, o.x) <= GROUND.lonelyClear) return false;
  }
  const crits = state.field.creatures ?? [];
  for (let i = 0; i < crits.length; i++) {
    const c = crits[i];
    if (c === undefined || c.x > end + 8) break;
    if (!state.crit.used[i] && c.x + 8 > state.x) return false;
  }
  const lavas = state.field.lavas ?? [];
  for (let i = 0; i < lavas.length; i++) {
    const l = lavas[i];
    if (l === undefined || l.x0 > end) break;
    if (!state.lavaUsed[i] && l.x1 > state.x) return false;
  }
  const vents = state.field.vents ?? [];
  for (let i = 0; i < vents.length; i++) {
    const v = vents[i];
    if (v === undefined || v.x - VENT.hw > end) break;
    if (!state.ventUsed[i] && v.x + VENT.hw > state.x) return false;
  }
  const mirrors = state.field.mirrors ?? [];
  for (let i = 0; i < mirrors.length; i++) {
    const v = mirrors[i];
    if (v === undefined || v.x - MIRROR.hw > end) break;
    if (!state.mirrorUsed[i] && v.x + MIRROR.hw > state.x) return false;
  }
  const hs = heroShape(state.field.twist);
  if (hs !== null && hs.shape === 'column') {
    const heroes = state.field.heroes ?? [];
    for (let i = 0; i < heroes.length; i++) {
      const v = heroes[i];
      if (v === undefined || v.x - heroReachX(state.field.twist) > end) break;
      if (!state.heroUsed[i] && v.x + heroReachX(state.field.twist) > state.x) return false;
    }
  }
  return true;
}

/** The hero thing's shape on a theme day (tuning HERO), or null on a day without one. */
export function heroShape(twist: TwistId | undefined): (typeof HERO)[HeroTheme] | null {
  return twist !== undefined && isHeroTheme(twist) ? HERO[twist] : null;
}

const HERO_THEMES = ['giantDay', 'lowGravity', 'bouncy', 'slippery', 'tailwind', 'bombRain', 'boostDay', 'rocketDay', 'cannonDay', 'bellDay', 'redDragon', 'goldenDay', 'meteorDay', 'lavaDay', 'stampede', 'gooseDay', 'starShower', 'fireworkNight', 'springDay', 'kingsDay'] as const;
export type HeroTheme = (typeof HERO_THEMES)[number];

export function isHeroTheme(id: string): id is HeroTheme {
  return (HERO_THEMES as readonly string[]).includes(id);
}

/**
 * Whether the point (dx, dy) m from a column hero thing's anchor (its ground centre) is inside its drawn shape
 * (client heroArt.ts draws the same outlines; CLAUDE.md: collisions agree with what is seen):
 * - Ice Day's ramp: under its concave slope, low on the left and `top` high at the lip on the right;
 * - Super Bounce Day's spring: the stem, or the dome of the cap (no hit under the cap's overhang);
 * - Cannon Day's tower: the tower and its platform, the carriage, and the barrel rising forward to its mouth;
 * - Bell Day's tower: the stone shaft and the pointed roof over it;
 * - Lava Day's geyser: a rock cone, the fountain of lava over it, and its splashing crown;
 * - Stampede Day's herd: a cow and a pony running on the ground, a goat leaping over them, a rooster flapping above;
 * - Firework Night's crate: a low wooden crate and the three big rockets standing up out of it, cone tips included;
 * - Spring Day's giant spring: a base plate, the coil, and the wide red pad on top.
 */
export function heroSolid(twist: TwistId | undefined, dx: number, dy: number): boolean {
  const hs = heroShape(twist);
  if (hs === null || hs.shape !== 'column' || dy < -0.5) return false;
  const hw = hs.hw;
  const top = hs.top;
  if (twist === 'slippery') {
    if (Math.abs(dx) > hw) return false;
    const f = (dx + hw) / (2 * hw);
    const lip = dx > hw - 0.875 ? Math.min(0.5, (dx - (hw - 0.875)) * 0.7) : 0;
    return dy <= top * (0.12 + 0.88 * f * f * f) + lip;
  }
  if (twist === 'bouncy') {
    const capH = Math.min(top * 0.45, hw * 1.1);
    const capBot = top - capH;
    if (dy <= capBot) return Math.abs(dx) <= hw * 0.38 + 0.125;
    const u = dx / hw;
    return Math.abs(u) <= 1 && dy <= capBot + capH * Math.sqrt(1 - u * u);
  }
  if (twist === 'cannonDay') {
    const deck = top - hw * 0.9;
    if (Math.abs(dx) <= hw + 0.25 && dy <= deck + 0.4) return true;
    const r = Math.max(0.5, hw * 0.42);
    const cx = -hw * 0.15;
    if ((dx - cx) * (dx - cx) + (dy - deck - r) * (dy - deck - r) <= r * r) return true;
    const x0 = -hw * 0.35;
    if (dx < x0 || dx > x0 + hw * 1.5) return false;
    return Math.abs(dy - (deck + r + 0.25 + 0.55 * (dx - x0))) <= r;
  }
  if (twist === 'lavaDay') {
    const g = lavaGeyser(hw, top);
    if (dy <= g.cone) return Math.abs(dx) <= hw * (1 - (0.55 * dy) / g.cone);
    const cy = (dy - g.crownY) / g.crownRy;
    if (cy >= -1 && cy <= 1 && (dx * dx) / (g.crownRx * g.crownRx) + cy * cy <= 1) return true;
    return dy <= g.crownY && Math.abs(dx) <= g.jet;
  }
  if (twist === 'stampede') {
    // Each animal's body box (m): the sprite less its empty margin (client heroes.ts draws them on these).
    for (const b of STAMPEDE_HERD) if (Math.abs(dx - b.x) <= b.hw && dy >= b.y0 && dy <= b.y1) return true;
    return false;
  }
  if (twist === 'fireworkNight') {
    if (Math.abs(dx) <= hw && dy <= FIREWORK_CRATE_H) return true;
    // Each rocket: its tube, and its cone tip (1.6 half widths long) narrowing to the point.
    for (const r of FIREWORK_RACK) {
      const half = r.hw * hw;
      const rt = r.top * top;
      const cone = 1.6 * half;
      const lim = dy <= rt - cone ? half : half * ((rt - dy) / cone);
      if (dy <= rt && Math.abs(dx - r.x * hw) <= lim) return true;
    }
    return false;
  }
  if (twist === 'springDay') {
    if (dy <= 0.75) return Math.abs(dx) <= hw;
    if (dy >= top - 1.25) return Math.abs(dx) <= hw && dy <= top;
    return Math.abs(dx) <= hw * 0.62;
  }
  if (twist === 'bellDay') {
    const roof = hw * 1.4;
    const body = top - roof;
    if (dy <= body) return Math.abs(dx) <= hw + 0.125;
    return Math.abs(dx) <= (hw + 0.25) * (1 - (dy - body) / roof);
  }
  return Math.abs(dx) <= hw && dy <= top;
}

/**
 * Stampede Day's herd (m from the anchor, x right, y up): the cow behind, the pony in front, both on the ground, the
 * goat leaping over the gap between them, and the rooster flapping high over the goat. Each box is the creature sprite's body (36-40 x 32-34 art px at 8 px/m)
 * less its empty margin; the client draws each sprite on its box.
 */
export const STAMPEDE_HERD: readonly { kind: 'cow' | 'goat' | 'pony' | 'rooster'; x: number; hw: number; y0: number; y1: number }[] = [
  { kind: 'cow', x: -3.4, hw: 2.4, y0: 0, y1: 3.6 },
  { kind: 'pony', x: 3.4, hw: 2.4, y0: 0, y1: 3.9 },
  { kind: 'goat', x: -0.6, hw: 2.1, y0: 5.4, y1: 9 },
  { kind: 'rooster', x: 2.6, hw: 1.7, y0: 11.2, y1: 15.2 },
];
/** Firework Night's crate height (m); the rockets stand out of it to the hero's top. */
export const FIREWORK_CRATE_H = 3;
/** Firework Night's three rockets (x and half width in the crate's half widths, top in the hero's top): red, blue, gold. */
export const FIREWORK_RACK: readonly { x: number; hw: number; top: number }[] = [
  { x: -0.46, hw: 0.25, top: 0.82 },
  { x: 0, hw: 0.28, top: 1 },
  { x: 0.46, hw: 0.25, top: 0.88 },
];

/** Lava Day's geyser parts (m from the ground centre): the cone's height, the jet's half width, the crown's centre and radii. */
export function lavaGeyser(hw: number, top: number): { cone: number; jet: number; crownY: number; crownRx: number; crownRy: number } {
  return { cone: 3, jet: hw * 0.5, crownY: top - 1.5, crownRx: hw * 0.85, crownRy: 1.5 };
}

/** How far along x (m) from its anchor a column hero thing reaches, his radius included (the cannon's mouth sticks out). */
export function heroReachX(twist: TwistId | undefined): number {
  const hs = heroShape(twist);
  if (hs === null) return 0;
  if (hs.shape === 'circle') return hs.r + FLIER_RADIUS;
  return (twist === 'cannonDay' ? hs.hw * 1.2 : hs.hw + 0.25) + FLIER_RADIUS;
}

/** Whether the knight's circle (centre dx, dy m from the anchor) touches a column hero thing: his centre or a rim point inside. */
export function heroTouch(twist: TwistId | undefined, dx: number, dy: number): boolean {
  if (heroSolid(twist, dx, dy)) return true;
  for (let k = 0; k < 8; k++) {
    const [c, sn] = RIM[k] ?? [1, 0];
    if (heroSolid(twist, dx + c * FLIER_RADIUS, dy + sn * FLIER_RADIUS)) return true;
  }
  return false;
}
/** Eight points round the knight's rim (cos, sin), no trig at run time. */
const RIM: readonly (readonly [number, number])[] = [[1, 0], [0.7071, 0.7071], [0, 1], [-0.7071, 0.7071], [-1, 0], [-0.7071, -0.7071], [0, -1], [0.7071, -0.7071]];

/**
 * Index of the unused hero thing he met this step (from x0,y0 to x1,y1, his centre), or -1. A circle meets him
 * within its r plus his radius along the step; a column when his circle touches its drawn shape (heroSolid).
 */
function heroAt(state: SimState, x0: number, y0: number, x1: number, y1: number): number {
  const p = state.field.heroes;
  const hs = heroShape(state.field.twist);
  if (p === undefined || hs === null) return -1;
  const lo = x0 < x1 ? x0 : x1;
  const hi = x0 < x1 ? x1 : x0;
  const reach = heroReachX(state.field.twist);
  for (let i = 0; i < p.length; i++) {
    const v = p[i];
    if (v === undefined || v.x - reach > hi) return -1;
    if (state.heroUsed[i] || v.x + reach < lo) continue;
    if (hs.shape === 'column') {
      // His circle against the drawn shape, at the step's start, middle and end.
      for (const t of [0, 0.5, 1]) if (heroTouch(state.field.twist, x0 + (x1 - x0) * t - v.x, y0 + (y1 - y0) * t - v.y)) return i;
      continue;
    }
    // The closest point of the step to the centre.
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = dx * dx + dy * dy;
    const t = len > 1e-12 ? Math.max(0, Math.min(1, ((v.x - x0) * dx + (v.y - y0) * dy) / len)) : 0;
    const cx = x0 + dx * t - v.x;
    const cy = y0 + dy * t - v.y;
    if (cx * cx + cy * cy <= reach * reach) return i;
  }
  return -1;
}

/**
 * The reach batch a theme day takes (heroes.ts): 1 for HERO_REACH's themes from REACH_SINCE, 2 for HERO_REACH2's from
 * REACH2_SINCE, else 0 (the probe throws' places, the theme's own kick).
 */
export function reachBatch(day: string, twist: TwistId | undefined): 0 | 1 | 2 {
  const id = twist ?? '';
  if (day >= REACH_SINCE && HERO_REACH.themes.includes(id)) return 1;
  if (day >= REACH2_SINCE && HERO_REACH2.themes.includes(id)) return 2;
  return 0;
}

/**
 * The hero moment (HERO): a kick of at least the theme's speed along its tangent, never slower than he was on either
 * axis, scaled per flier and drive and by the tier. A combo step that gives a charge back; used for this throw.
 */
function kickHero(state: SimState, index: number, tick: number): void {
  const hs = heroShape(state.field.twist);
  const v = state.field.heroes?.[index];
  if (hs === null || v === undefined) return;
  state.heroUsed[index] = true;
  if (state.field.twist === 'redDragon') {
    // Red Dragon Day: he lands on the red dragon's back and rides it (the dragon ride, its breath and its toss).
    boardDragon(state, tick, false);
    state.events.push({ type: 'hero', tick, x: state.x, y: state.y, tier: tierAt(state.x), hero: index, combo: state.combo });
    return;
  }
  state.landed = true;
  state.grounded = false;
  state.diving = false;
  state.bounces = 0;
  state.comboGrace = 0;
  // From REACH_SINCE the things stand where most throws meet them, and the theme's kick and charge back are scaled so
  // the day's distances stay as they were (HERO_REACH.kick, refill).
  const reached = state.field.day >= REACH_SINCE;
  const theme = state.field.twist ?? '';
  // From REACH2_SINCE the second batch's themes scale theirs too (HERO_REACH2); never before it.
  const second = reachBatch(state.field.day, state.field.twist) === 2;
  const reach = second ? (HERO_REACH2.kick[theme] ?? 1) : reached ? (HERO_REACH.kick[theme] ?? 1) : 1;
  const speed = hs.speed * reach * (1 + TIER.boostPerTier * tierAt(v.x)) * kickScale(state);
  const n = Math.sqrt(1 + hs.tan * hs.tan);
  state.vx = Math.max(state.vx, speed / n);
  state.vy = Math.max(state.vy, (speed * hs.tan) / n);
  // Boost Day's golden gem fills every charge; any other thing gives one back, as a blast does (from REACH_SINCE,
  // HERO_REACH.refill: that many for the theme).
  const refill = second ? HERO_REACH2.refill[theme] : reached ? HERO_REACH.refill[theme] : undefined;
  state.charges = refill !== undefined ? Math.min(TAP.maxCharges, state.charges + refill) : hs.fill ? TAP.maxCharges : Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
  state.events.push({ type: 'hero', tick, x: state.x, y: state.y, tier: tierAt(state.x), hero: index, combo: comboStep(state) });
  enterFever(state, tick);
}

/**
 * The wind that drags on him in the air, `over` m above the ground profile: the field's wind, less Tail Wind Day's added
 * wind near the ground (WIND.addFull, addNone), so the theme pushes his flights and never his low hops at the end.
 */
function airWind(state: SimState, over: number): number {
  const add = state.twist.windAdd;
  if (add === 0 || !state.twist.theme || over >= WIND.addFull) return state.field.wind;
  const share = over <= WIND.addNone ? 0 : (over - WIND.addNone) / (WIND.addFull - WIND.addNone);
  return state.field.wind - add * (1 - share);
}

/** Red Dragon Day (a theme day): every dragon ride is the red dragon's fire ride (SKY_DRAGON.redToss). */
export function redDay(state: SimState): boolean {
  return state.field.twist === 'redDragon' && state.twist.theme;
}

/** Whether x is on a slick patch (binary search over the sorted patches). */
export function onSlick(field: Field, x: number): boolean {
  const p = field.slicks;
  let lo = 0;
  let hi = p.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const s = p[mid];
    if (s === undefined) return false;
    if (x < s.x0) hi = mid - 1;
    else if (x > s.x1) lo = mid + 1;
    else return true;
  }
  return false;
}

/** Index of the unused lava lake under x (field.lavas, sorted by x0), or -1. */
function lavaAt(state: SimState, x: number): number {
  const p = state.field.lavas;
  if (p === undefined) return -1;
  for (let i = 0; i < p.length; i++) {
    const l = p[i];
    if (l === undefined || l.x0 > x) return -1;
    if (x <= l.x1 && !state.lavaUsed[i]) return i;
  }
  return -1;
}

/**
 * Index of the unused lava vent whose column he crossed this step (from x0 to
 * x1, his base at y), or -1. The column stands VENT.hw each side of the vent
 * and VENT.height above the ground under it.
 */
function ventAt(state: SimState, x0: number, x1: number, y: number): number {
  const p = state.field.vents;
  if (p === undefined) return -1;
  const lo = x0 < x1 ? x0 : x1;
  const hi = x0 < x1 ? x1 : x0;
  for (let i = 0; i < p.length; i++) {
    const v = p[i];
    if (v === undefined || v.x - VENT.hw > hi) return -1;
    if (state.ventUsed[i] || v.x + VENT.hw < lo) continue;
    const g = heightAt(state.field.terrain, state.craters, v.x);
    if (y - FLIER_RADIUS <= g + VENT.height) return i;
  }
  return -1;
}

/**
 * A lava vent's column throws him (VENT): up at least VENT.up and on at least
 * VENT.forward (or VENT.keep of his own), scaled per flier like lava. The
 * combo stays as it is (no step, no break), no charge comes back, and the vent
 * is used for this throw.
 */
function blowVent(state: SimState, index: number, tick: number): void {
  const k = kickScale(state);
  state.ventUsed[index] = true;
  state.landed = true;
  state.grounded = false;
  state.diving = false;
  state.bounces = 0;
  state.comboGrace = 0;
  state.vy = Math.max(state.vy, VENT.up * k);
  state.vx = Math.max(state.vx * VENT.keep, VENT.forward * k);
  state.events.push({ type: 'vent', tick, x: state.x, y: state.y, tier: tierAt(state.x), vent: index });
}

/** Index of the unused mirror crystal he met this step (from x0 to x1, his base at y), or -1 (MIRROR.hw, MIRROR.height). */
function mirrorAt(state: SimState, x0: number, x1: number, y: number): number {
  const p = state.field.mirrors;
  if (p === undefined) return -1;
  const lo = x0 < x1 ? x0 : x1;
  const hi = x0 < x1 ? x1 : x0;
  for (let i = 0; i < p.length; i++) {
    const v = p[i];
    if (v === undefined || v.x - MIRROR.hw > hi) return -1;
    if (state.mirrorUsed[i] || v.x + MIRROR.hw < lo) continue;
    const g = heightAt(state.field.terrain, state.craters, v.x);
    if (y - FLIER_RADIUS <= g + MIRROR.height) return i;
  }
  return -1;
}

/**
 * A mirror crystal bounces him (MIRROR): his speed kept, at least MIRROR.min
 * (scaled per flier like lava); the line is his incoming one mirrored, a fall
 * leaves as a climb of the same slope, kept between MIRROR.minTan and maxTan.
 * The combo stays as it is, no charge comes back, the mirror is used.
 */
function bounceMirror(state: SimState, index: number, tick: number): void {
  const k = kickScale(state);
  state.mirrorUsed[index] = true;
  const speed = Math.max(Math.hypot(state.vx, state.vy), MIRROR.min * k);
  const fwd = Math.abs(state.vx);
  const slope = fwd > 1e-6 ? Math.abs(state.vy) / fwd : MIRROR.maxTan;
  const t = Math.min(MIRROR.maxTan, Math.max(MIRROR.minTan, slope));
  const n = Math.sqrt(1 + t * t);
  state.landed = true;
  state.grounded = false;
  state.diving = false;
  state.bounces = 0;
  state.comboGrace = 0;
  state.vx = speed / n;
  state.vy = (speed * t) / n;
  state.events.push({ type: 'mirror', tick, x: state.x, y: state.y, tier: tierAt(state.x), mirror: index });
}

/**
 * A lava lake burns him (LAVA): he leaves the ground high, mostly up and a
 * little forward. The combo stays as it is (no step, no break, no grace), no
 * charge comes back, and the pool is used for this throw.
 */
function burn(state: SimState, index: number, tick: number, gh: number): void {
  const k = kickScale(state);
  state.lavaUsed[index] = true;
  state.y = gh;
  state.landed = true;
  state.grounded = false;
  state.diving = false;
  state.bounces = 0;
  state.comboGrace = 0;
  state.vy = LAVA.up * k;
  state.vx = Math.max(state.vx * LAVA.keep, LAVA.forward * k);
  state.events.push({ type: 'lava', tick, x: state.x, y: gh, tier: tierAt(state.x), lava: index });
}

/**
 * A FRENZY surge's speed floor late in a long throw (LATE.airFrom): 1 until then, then less, down to LATE.airFloor.
 * Only the endless FRENZY chain fades: pushes, bounces and blasts feel the same at 25 s as at 2 s (user, 2026-11-18).
 */
export function frenzyLate(tick: number): number {
  return tick <= LATE.airFrom ? 1 : Math.max(LATE.airFloor, 1 - (LATE.airFade * (tick - LATE.airFrom)) / LATE.span);
}

/**
 * The braking on normal ground at speed `av` (m/s), GROUND.glide*: continuous in speed, the same at any time in the
 * throw. No grab at any speed.
 */
function glideDecel(av: number, rollDecel: number): number {
  if (av <= GROUND.softBelow) return GROUND.softDecel + (GROUND.glideDecel - GROUND.softDecel) * (av / GROUND.softBelow);
  if (av <= GROUND.glideLow) return GROUND.glideDecel;
  if (av <= GROUND.glideTop) return GROUND.glideDecel + ((GROUND.glideTopDecel - GROUND.glideDecel) * (av - GROUND.glideLow)) / (GROUND.glideTop - GROUND.glideLow);
  const u = Math.min(1, (av - GROUND.glideTop) / (GROUND.rollFrom - GROUND.glideTop));
  return GROUND.glideTopDecel + (rollDecel - GROUND.glideTopDecel) * u * u * (3 - 2 * u);
}

/** Ice Day's share of the normal braking (SLICK.day*): dayShare up to dayTop m/s, back to the normal braking by dayFull. */
function iceShare(av: number): number {
  if (av <= SLICK.dayTop) return SLICK.dayShare;
  const u = Math.min(1, (av - SLICK.dayTop) / (SLICK.dayFull - SLICK.dayTop));
  return SLICK.dayShare + (1 - SLICK.dayShare) * u;
}

/** The late grip at a late clock (SimState.lateClock): 1 until LATE.from, then harder by LATE.gain per span. */
export function lateShare(clock: number): number {
  return clock <= LATE.from ? 1 : 1 + (LATE.gain * (clock - LATE.from)) / LATE.span;
}

/** FRENZY ends: when its time runs out, when the combo ends, or at rest. */
function endFrenzy(state: SimState, tick: number): void {
  if (state.frenzyLeft === 0) return;
  state.frenzyLeft = 0;
  state.frenzyRoom = 0;
  state.frenzyCool = 0;
  state.events.push({ type: 'frenzyEnd', tick, x: state.x, y: state.y, tier: tierAt(state.x) });
}

/**
 * Once per tick, after the hits: FRENZY starts when the combo crosses
 * FRENZY.fromCombo, each later combo step extends it (within maxTicks in
 * all), and it counts down. The cool-down between free pushes runs here too.
 */
function frenzyTick(state: SimState, tick: number): void {
  if (state.frenzyCool > 0) state.frenzyCool--;
  if (state.frenzyLeft > 0) {
    if (state.combo > state.frenzyCombo) {
      const add = Math.min(FRENZY.extendTicks * (state.combo - state.frenzyCombo), state.frenzyRoom);
      state.frenzyLeft += add;
      state.frenzyRoom -= add;
    }
    if (state.frenzyLeft === 1) endFrenzy(state, tick);
    else state.frenzyLeft--;
  } else if (state.combo >= FRENZY.fromCombo && state.frenzyCombo < FRENZY.fromCombo) {
    state.frenzyLeft = FRENZY.ticks;
    state.frenzyRoom = FRENZY.maxTicks - FRENZY.ticks;
    state.frenzyCool = 0;
    state.events.push({ type: 'frenzyStart', tick, x: state.x, y: state.y, tier: tierAt(state.x) });
  }
  state.frenzyCombo = state.combo;
}

/** In FRENZY a push is free, once the cool-down since the last free push has run out; in its cool-down a push does nothing. */
function frenzyPush(state: SimState): boolean {
  return state.frenzyLeft > 0 && state.frenzyCool === 0;
}

/**
 * Whether a push in the air or a hop on the ground can act on the next tick
 * (no rocket, cannon, or dragon): a charge, the bird form, or a free push in
 * FRENZY. The client books inputs with it, so the server's replay agrees.
 */
/** Boost charges at launch: TAP.startCharges, plus the day's twist (Boost Day), within TAP.maxCharges. */
export function startCharges(twist: TwistId | null | undefined, day?: string): number {
  return Math.min(TAP.maxCharges, TAP.startCharges + overridesOf(twist, day).startChargesAdd);
}

export function canPush(state: SimState): boolean {
  if (state.atRest) return false;
  if (state.form === 'bird') return true;
  if (state.frenzyLeft > 0) return state.frenzyCool === 0;
  return state.charges > 0;
}

/**
 * The next combo step (review 6, defect 2): past COMBO.passiveCap the combo
 * climbs only with an input in the chain, so FRENZY and the ladder words
 * need the player. Returns the combo after the step.
 */
function comboStep(state: SimState): number {
  if (state.chainInput || state.combo < COMBO.passiveCap) state.combo++;
  return state.combo;
}

/** The combo ends (and fever with it). */
function endCombo(state: SimState, tick: number): void {
  state.chainInput = false;
  endFrenzy(state, tick);
  if (state.fever) state.events.push({ type: 'feverEnd', tick, x: state.x, y: state.y, tier: tierAt(state.x) });
  state.fever = false;
  state.combo = 0;
  state.comboGrace = 0;
}

/** A combo of FEVER.fromCombo starts fever (once until the combo ends). */
function enterFever(state: SimState, tick: number): void {
  if (state.fever || state.combo < FEVER.fromCombo || (FEVER.needsInput && !state.chainInput)) return;
  state.fever = true;
  state.feverSaves = FEVER.saves;
  state.events.push({ type: 'feverStart', tick, x: state.x, y: state.y, tier: tierAt(state.x) });
}

function detonate(state: SimState, index: number, tick: number): void {
  const pot = objectAt(state, index);
  const slam = state.diving;
  // A BOOST since the last blast makes this one aimed (ARMED); the blast spends it either way. On a ride or the
  // dragon the bombs in its path do not spend it: the arm waits for the toss.
  const riding = state.cride.left > 0 || state.mount > 0;
  const armed = state.armed && !riding;
  if (!riding) state.armed = false;
  // A blast reached on the ground or slow: a clutch at the end of a slide (lateClock).
  const clutch = state.grounded || Math.sqrt(state.vx * state.vx + state.vy * state.vy) < GROUND.slideSpeed;
  // Only a clutch holds the late clock for its arc; any blast in the air lets it run again.
  state.lateHold = clutch;
  state.lateHoldAt = tick;
  // A sky bomb bobs: it blasts where it is this tick.
  const potY = pot.y + skyOffset(pot, tick);
  const blastAt = state.events.length;
  state.events.push({ type: 'blast', tick, x: pot.x, y: potY, tier: tierAt(pot.x), object: index, combo: comboStep(state), slam });
  // A bullseye: the day's aim bomb in the air before any ground contact (the PERFECT arc) raises the drive.
  if (!state.landed && state.field.aim !== undefined && pot.x === state.field.aim) state.drive += DRIVE.aim;
  afterBlast(state);
  dig(state, pot);
  enterFever(state, tick);
  // Every blast gives a flap charge back; a slam ends the dive.
  state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
  state.diving = false;
  // Powder kegs reach further and push much harder; every blast grows with the tier.
  const kind = pot.kind;
  const reach = POT.blastRadius * (kind === 'keg' ? KEG.reach : kind === 'giantKeg' ? KEG.giantReach : kind === 'gull' ? SKY.gullReach : kind === 'mine' ? SKY.mineReach : kind === 'meteor' ? HIGH_SKY.meteor.reach : kind === 'puffer' ? SPECIALS.pufferReach : 1);
  const power =
    POT.blastSpeed *
    boostAt(pot) *
    (kind === 'keg' ? KEG.speed : kind === 'giantKeg' ? KEG.giantSpeed : kind === 'cluster' ? RIDES.clusterBlast * grandSpeed(pot) : kind === 'gull' ? SKY.gullSpeed * grandSpeed(pot) : kind === 'mine' ? SKY.mineSpeed * grandSpeed(pot) : kind === 'meteor' ? HIGH_SKY.meteor.speed : kind === 'puffer' ? SPECIALS.pufferSpeed : 1);
  const dx = state.x - pot.x;
  const dy = state.y - potY;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < reach) {
    // Like a rebound: the flier leaves along the push direction at the larger of the blast's target
    // and a share of its own speed, so a chain of pots cannot pump the speed without limit.
    const vin = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
    const slow = vin < POT.slowFrom;
    let [ux, uy] = blastDirection(state);
    // A slow arrival leaves as steep as an early blast (POT.slowLiftTan): never the flat skim of a crawl.
    if (slow && uy < ux * POT.slowLiftTan) {
      const n = Math.sqrt(1 + POT.slowLiftTan * POT.slowLiftTan);
      ux = 1 / n;
      uy = POT.slowLiftTan / n;
    }
    if (slam && ux > 0) {
      // A slam leaves steeper: the push direction's tangent grows, up to the steepest push.
      const tan = Math.min(POT.maxPushTan, (uy / ux) * DIVE.slamSteep);
      const n = Math.sqrt(1 + tan * tan);
      ux = 1 / n;
      uy = tan / n;
    }
    const target = power * (1 - dist / reach) * FLIERS[state.flier].pushScale;
    // A hard kick: at least the blast's target, and always faster than the flier came in.
    // The kick is capped per tier, so a long chain of bombs cannot snowball without limit.
    // The launch's drive scales the kick and its caps for the whole throw.
    const d = state.drive;
    const cap = POT.maxSpeed * boostAt(pot) * d;
    // Never faster than topSpeed: a giant bomb still throws far, but the flight stays readable.
    const base = Math.min(POT.topSpeed * boostAt(pot) * d, Math.max(target * d, Math.min(cap, POT.kick * Math.sqrt(state.vx * state.vx + state.vy * state.vy))));
    // A bomb never kicks weaker late in a throw (user, 2026-11-17: "when slowing down, bombs should have more
    // impulse"), and a slow arrival is a real relaunch: at least POT.minKick, per flier and drive.
    const floorKick = (slow ? POT.slowBase + POT.slowCarry * vin : POT.minKick) * boostAt(pot) * flierRideScale(state);
    // An armed blast also kicks ARMED.kick harder (within topSpeed): the BOOST before it pays in distance.
    const plain = Math.max(floorKick, (slam ? base * slamShare(state, tick) : base) * (state.fever ? FEVER.kick : 1));
    const speed = ARMED.on && armed ? Math.max(plain, Math.min(plain * ARMED.kick, POT.topSpeed * boostAt(pot) * d)) : plain;
    // An armed blast (ARMED) aims wide: flat arcs, up to ARMED.reach m ahead. Else, as before the rule, a slow relaunch
    // aims at the next bomb in reach: the flattest readable arc that lands on it (POT.slowAim*).
    const wide = ARMED.on && armed ? slowAimTan(state, speed * POT.slowAimSpeed, true) : null;
    // The client draws an armed blast bigger (blasts.ts): the BOOST before it shows.
    const be = state.events[blastAt];
    if (ARMED.on && armed && be !== undefined && be.type === 'blast') be.armed = true;
    const tan = wide ?? (slow ? slowAimTan(state, speed * POT.slowAimSpeed, false) : null);
    if (tan !== null) {
      const n = Math.sqrt(1 + tan * tan);
      ux = 1 / n;
      uy = tan / n;
      const e = state.events[blastAt];
      if (wide !== null && e !== undefined && e.type === 'blast') {
        e.aimed = true;
        e.target = state.aimTarget;
      }
    }
    state.vx = ux * speed;
    state.vy = uy * speed;
    if (state.vy > 0) state.grounded = false;
  }
  forwardFloor(state);
}

/** Whether a ride's toss aims (ARMED): armed by a BOOST, or always when the rule is off. */
function tossArmed(state: SimState): boolean {
  return state.armed || !ARMED.on;
}

/** After a toss (creature or dragon): the arm is spent, and the toss event says whether it aimed. */
function spendTossArm(state: SimState, tick: number, type: 'creatureToss' | 'dragonToss', aimed: boolean): void {
  const was = state.armed;
  state.armed = false;
  if (!ARMED.on || !was) return;
  // An armed toss also leaves ARMED.kick faster, like an armed blast (within topSpeed).
  const sp = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
  const k = sp > 1e-6 ? Math.min(ARMED.kick, Math.max(1, POT.topSpeed / sp)) : 1;
  state.vx *= k;
  state.vy *= k;
  for (let k = state.events.length - 1; k >= 0; k--) {
    const e = state.events[k];
    if (e === undefined || e.tick !== tick) break;
    if (e.type === type) {
      if (aimed) {
        e.aimed = true;
        e.target = state.aimTarget;
      }
      return;
    }
  }
}

/**
 * The tangent of an arc at speed v from the knight to the next unused object at least POT.slowAimMin m ahead: the
 * flatter one when it is at least POT.slowAimLoTan steep, else the lob up to POT.slowAimHiTan; null when none fits. Solves
 * h = dx tan - g dx^2 (1 + tan^2) / (2 v^2) for tan (no trigonometry).
 */
function slowAimTan(state: SimState, v: number, wide: boolean): number | null {
  const g = GRAVITY * state.twist.gravityScale;
  const objects = state.field.objects;
  // Wide (an armed blast or toss, ARMED): it looks on past a thing it cannot reach on a readable arc, up to ARMED.reach
  // m, and takes arcs down to ARMED.loTan. Narrow (the slow relaunch): the first thing in reach, or nothing.
  const most = wide ? Math.min(ARMED.reach, (v * v) / g) : (v * v) / g;
  state.aimTarget = -1;
  for (let i = lowerBound(objects, state.x + POT.slowAimMin); i < objects.length; i++) {
    const o = objectAt(state, i);
    const dx = o.x - state.x;
    if (dx > most) return null;
    if (state.consumed[i] || dx < POT.slowAimMin) continue;
    const h = o.y + skyOffset(o, state.tick) - state.y;
    // A flat arc (ARMED.loTan) only to a thing above him: to a bomb at his own level it skims the ground and lands
    // short, where the readable arc of the plain relaunch hits (armed is a bonus, never a miss the plain blast makes).
    const loTan = wide && h > ARMED.flatAbove ? ARMED.loTan : POT.slowAimLoTan;
    const a = (g * dx * dx) / (2 * v * v);
    const disc = dx * dx - 4 * a * (a + h);
    if (disc < 0) continue;
    // The flatter arc when it is steep enough to read as a launch, else the lob.
    const low = (dx - Math.sqrt(disc)) / (2 * a);
    const high = (dx + Math.sqrt(disc)) / (2 * a);
    if (low >= loTan || high <= POT.slowAimHiTan) state.aimTarget = i;
    if (low >= loTan) return Math.min(POT.slowAimHiTan, low);
    if (high <= POT.slowAimHiTan) return Math.max(loTan, high);
    if (!wide) return null;
  }
  return null;
}

/**
 * The slam's boost for this slam (DIVE.chainFade): each slam in a chain with
 * no ground touch keeps chainFade less of the extra kick than the one
 * before, down to a plain blast; a ground touch or chainReset ticks without
 * a slam restore it.
 */
function slamShare(state: SimState, tick: number): number {
  if (tick - state.slamAt > DIVE.chainReset) state.slamChain = 0;
  const k = 1 + (DIVE.slamBoost - 1) * Math.max(0, 1 - DIVE.chainFade * state.slamChain);
  state.slamChain++;
  state.slamAt = tick;
  return k;
}

/** A special item's speeds per flier: its pushScale against the balanced flier's, as blasts scale their push, times the launch's drive. */
function flierRideScale(state: SimState): number {
  return (FLIERS[state.flier].pushScale / FLIERS.balanced.pushScale) * state.drive;
}

/**
 * A field thing's kick scale (vents, mirrors, lava, specials, sky things, cannons, pops, rings): flierRideScale, times
 * ARMED.plain while he is not armed (REVIEW-11: a BOOST before a thing makes it pay in full). The same at any time.
 */
function kickScale(state: SimState): number {
  return flierRideScale(state) * (ARMED.on && !state.armed ? ARMED.plain : 1);
}

/** The dragon's breath (SKY_DRAGON.breath*): the bombs under the ride between x0 and x1 blast; the ride is untouched. */
function breathe(state: SimState, x0: number, x1: number, tick: number): void {
  const objects = state.field.objects;
  for (let i = lowerBound(objects, x0); i < objects.length; i++) {
    const o = objectAt(state, i);
    if (o.x >= x1) return;
    if (state.consumed[i] || (o.kind !== 'pot' && o.kind !== 'keg' && o.kind !== 'giantKeg')) continue;
    if (o.y > state.y || state.y - o.y > SKY_DRAGON.breathReach) continue;
    const { vx, vy, x, y } = state;
    // The blast he would have had: the toss carries the strongest one (a giant keg under the path still pays).
    const scale = o.kind === 'keg' ? KEG.speed : o.kind === 'giantKeg' ? KEG.giantSpeed : 1;
    state.breathKick = Math.max(state.breathKick, POT.blastSpeed * boostAt(o) * scale * FLIERS[state.flier].pushScale * state.drive);
    state.consumed[i] = true;
    detonate(state, i, tick);
    const e = state.events[state.events.length - 1];
    if (e !== undefined && e.type === 'blast') e.breath = true;
    state.vx = vx;
    state.vy = vy;
    state.x = x;
    state.y = y;
    state.grounded = false;
  }
}

/**
 * He touched the dragon: he lands on its back and rides it (a combo step that
 * gives a charge back). A dive ends, a form wears off at once.
 */
function boardDragon(state: SimState, tick: number, daysDragon = true): void {
  const at = { tick, x: state.x, y: state.y, tier: tierAt(state.x) };
  // The day's dragon flies off once ridden; a red dragon of Red Dragon Day (a hero thing) is spent by heroUsed.
  if (daysDragon) state.dragonUsed = true;
  // From REACH2_SINCE the red dragon (a hero thing, met far more often) rides HERO_REACH2.redTicks, so the day's
  // distances stay as they were; the day's everyday dragon keeps SKY_DRAGON.redTicks.
  const heroRide = !daysDragon && reachBatch(state.field.day, state.field.twist) === 2;
  state.mount = redDay(state) ? (heroRide ? HERO_REACH2.redTicks : SKY_DRAGON.redTicks) : SKY_DRAGON.ticks;
  state.mountT = 0;
  state.mountY = state.y;
  state.mountVx = Math.max(0, state.vx);
  state.breathKick = 0;
  state.dash = 0;
  state.dashUsed = false;
  state.diving = false;
  state.grounded = false;
  state.bounces = 0;
  state.comboGrace = 0;
  if (state.form !== null) {
    state.events.push({ type: 'formEnd', ...at, form: state.form });
    state.form = null;
  }
  state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
  state.events.push({ type: 'dragonBoard', ...at, combo: comboStep(state) });
  enterFever(state, tick);
}

function applyHit(state: SimState, index: number, tick: number): void {
  const o = objectAt(state, index);
  state.consumed[index] = true;
  state.bounces = 0;
  state.comboGrace = 0;
  const at = { tick, x: state.x, y: state.y, tier: tierAt(state.x) };
  const boost = boostAt(o);
  switch (o.kind) {
    case 'drum': {
      // The drum returns part of the fall as upward speed, with a floor.
      state.vy = Math.abs(state.vy) * DRUM.restitution * boost;
      raiseComponents(state, DRUM.minForwardSpeed * boost, DRUM.minUpSpeed * boost);
      forwardFloor(state);
      state.events.push({ type: 'bounce', ...at, object: index, combo: comboStep(state) });
      return;
    }
    case 'dragon': {
      raiseComponents(state, DRAGON.forwardSpeed * boost, DRAGON.liftSpeed * boost);
      forwardFloor(state);
      state.events.push({ type: 'lift', ...at, object: index, combo: comboStep(state) });
      return;
    }
    case 'pot':
    case 'keg':
    case 'giantKeg': {
      if (state.form === 'ball' || state.form === 'rocket') {
        // A cannonball (or a rocket knight) smashes through: the bomb blasts, and he keeps his line, a little faster.
        const vx = state.vx;
        const vy = state.vy;
        const sp = Math.sqrt(vx * vx + vy * vy);
        detonate(state, index, tick);
        const k = sp > 1e-9 ? Math.min(POT.topSpeed * boost, sp * FORMS.ball.smash) / sp : 1;
        state.vx = vx * k;
        state.vy = vy * k;
        return;
      }
      detonate(state, index, tick);
      return;
    }
    case 'formBall':
    case 'formBouncy':
    case 'formBird':
    case 'formRocket': {
      // A transformation bubble: he becomes the form for its ticks; a combo step that gives a charge back.
      const form = formOf(o.kind);
      state.form = form;
      state.formLeft = formTicks(form, o.grand);
      state.formSpeed = grandSpeed(o);
      state.diving = false;
      state.grounded = false;
      // The comet (grand 3) fills every charge: its one extra rule.
      state.charges = (o.grand ?? 0) >= 3 ? TAP.maxCharges : Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
      if (form === 'ball') {
        const k = flierRideScale(state);
        state.vx = Math.max(state.vx, FORMS.ball.speed * boost * k * state.formSpeed);
        state.vy = Math.max(state.vy, 6);
      }
      state.events.push({ type: 'formStart', ...at, object: index, form, combo: comboStep(state) });
      enterFever(state, tick);
      return;
    }
    case 'bog': {
      state.vx *= BOG.keep;
      state.vy *= BOG.keep;
      state.events.push({ type: 'slow', ...at, object: index });
      return;
    }
    case 'snail': {
      state.vx = 0;
      state.vy = Math.min(state.vy, 0);
      state.events.push({ type: 'stop', ...at, object: index });
      return;
    }
    case 'spring': {
      // The blue spring: steeply up and forward (about 65 degrees), so a late spring never throws him straight up to roll back.
      const s = FLIERS[state.flier].pushScale;
      dig(state, o);
      state.diving = false;
      state.grounded = false;
      state.vy = SPECIAL.springUp * boost * Math.sqrt(s);
      state.vx = Math.max(state.vy * SPECIAL.springForwardShare, state.vx * 0.5);
      state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
      state.events.push({ type: 'spring', ...at, object: index, combo: comboStep(state) });
      enterFever(state, tick);
      return;
    }
    case 'rocket': {
      // The red rocket: he grabs on and rides it.
      state.diving = false;
      state.grounded = false;
      state.ride = Math.round(SPECIAL.rocketTicks * state.twist.rocketTicksScale);
      state.vx = SPECIAL.rocketSpeed;
      state.vy = 0;
      state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
      state.events.push({ type: 'rocketStart', ...at, object: index, combo: comboStep(state) });
      enterFever(state, tick);
      return;
    }
    case 'puffer':
      // The pufferfish bomb (zones5a): it puffs up into a giant bomb's blast (detonate: pufferSpeed, pufferReach).
      detonate(state, index, tick);
      return;
    case 'firework':
    case 'hay':
    case 'cog':
    case 'bell':
    case 'pudding':
    case 'coconut': {
      // Zone special bombs (SPECIALS): a blast like a black bomb's, then each one's own rule.
      detonate(state, index, tick);
      const sp = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
      if (o.kind === 'pudding') {
        // The plum pudding: his next landings bounce on the jelly (see step's ground contact).
        state.jelly = SPECIALS.puddingBounces;
        state.jellyBy = index;
      } else if (o.kind === 'firework' || o.kind === 'hay' || o.kind === 'cog' || o.kind === 'coconut') {
        // The firework sends him up steep; the hay bale out long and flat, a little faster; the cog always at 45 degrees;
        // the coconut flatter still, faster.
        const tan = o.kind === 'firework' ? SPECIALS.fireworkTan : o.kind === 'cog' ? SPECIALS.cogTan : o.kind === 'hay' ? SPECIALS.hayTan : SPECIALS.coconutTan;
        const speed = o.kind === 'hay' ? Math.min(POT.topSpeed, sp * SPECIALS.haySpeed) : o.kind === 'coconut' ? Math.min(POT.topSpeed, sp * SPECIALS.coconutSpeed) : sp;
        const n = Math.sqrt(1 + tan * tan);
        state.vx = speed / n;
        state.vy = (speed * tan) / n;
      } else {
        // The bell rings a second time a moment later (see step): another kick and a combo step.
        state.ring = SPECIALS.bellTicks;
        state.ringBy = index;
      }
      return;
    }
    case 'windmill': {
      // The windmill's turning sails fling him forward: at least windmillSpeed, or windmillKick times his speed.
      const sp = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
      const speed = Math.min(POT.topSpeed * boost, Math.max(SPECIALS.windmillSpeed * boost * kickScale(state), sp * SPECIALS.windmillKick));
      const n = Math.sqrt(1 + SPECIALS.windmillTan * SPECIALS.windmillTan);
      state.diving = false;
      state.grounded = false;
      state.vx = speed / n;
      state.vy = (speed * SPECIALS.windmillTan) / n;
      state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
      state.events.push({ type: 'windmill', ...at, object: index, combo: comboStep(state) });
      enterFever(state, tick);
      return;
    }
    case 'piston': {
      // The steam piston (zones5a): its ram punches him forward, low and fast: at least pistonSpeed, or pistonKick times his speed.
      const sp = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
      const speed = Math.min(POT.topSpeed * boost, Math.max(SPECIALS.pistonSpeed * boost * kickScale(state), sp * SPECIALS.pistonKick));
      const n = Math.sqrt(1 + SPECIALS.pistonTan * SPECIALS.pistonTan);
      state.diving = false;
      state.grounded = false;
      state.vx = speed / n;
      state.vy = (speed * SPECIALS.pistonTan) / n;
      state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
      state.events.push({ type: 'piston', ...at, object: index, combo: comboStep(state) });
      enterFever(state, tick);
      return;
    }
    case 'spoon':
    case 'idol': {
      // The giant spoon flips him up high and far; the golden idol's gust pushes him on, fast and low. Each at least its
      // speed, or its kick times his own, never slower than he came forward.
      const spoon = o.kind === 'spoon';
      const sp = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
      const tan = spoon ? SPECIALS.spoonTan : SPECIALS.idolTan;
      const speed = Math.min(POT.topSpeed * boost, Math.max((spoon ? SPECIALS.spoonSpeed : SPECIALS.idolSpeed) * boost * kickScale(state), sp * (spoon ? SPECIALS.spoonKick : SPECIALS.idolKick)));
      const n = Math.sqrt(1 + tan * tan);
      state.diving = false;
      state.grounded = false;
      state.vx = Math.max(speed / n, state.vx);
      state.vy = Math.max((speed * tan) / n, spoon ? 0 : state.vy);
      state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
      state.events.push({ type: spoon ? 'spoon' : 'idol', ...at, object: index, combo: comboStep(state) });
      enterFever(state, tick);
      return;
    }
    case 'bellTower': {
      // The bell tower: he bounces up off the bell, and its ring sets off every bomb within towerReach m (combo steps).
      state.diving = false;
      state.grounded = false;
      state.vy = Math.max(state.vy, SPECIALS.towerUp * boost * kickScale(state));
      state.vx = Math.max(state.vx, 0);
      state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
      const combo = comboStep(state);
      let set = 0;
      const list = state.field.objects;
      for (let j = 0; j < list.length; j++) {
        const b = list[j];
        if (b === undefined || j === index || state.consumed[j] === true || Math.abs(b.x - o.x) > SPECIALS.towerReach) continue;
        if (b.kind !== 'pot' && b.kind !== 'keg' && b.kind !== 'giantKeg' && b.kind !== 'firework' && b.kind !== 'hay' && b.kind !== 'bell' && b.kind !== 'puffer' && b.kind !== 'cog' && b.kind !== 'pudding' && b.kind !== 'coconut') continue;
        state.consumed[j] = true;
        set++;
        state.events.push({ type: 'blast', tick, x: b.x, y: b.y, tier: tierAt(b.x), object: j, combo: comboStep(state), slam: false });
      }
      state.events.push({ type: 'towerRing', ...at, object: index, combo, set });
      enterFever(state, tick);
      return;
    }
    case 'ballista':
    case 'cannon': {
      // The cannon barrel catches him: he sits in it, still, until it fires (see step).
      state.diving = false;
      state.grounded = false;
      state.x = o.x;
      state.y = o.y;
      state.vx = 0;
      state.vy = 0;
      state.held = RIDES.cannonFuseTicks;
      state.heldBy = index;
      state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
      state.events.push({ type: 'cannonIn', ...at, object: index, combo: comboStep(state) });
      enterFever(state, tick);
      return;
    }
    case 'pad': {
      // The spring pad: the faster he falls onto it, the higher it throws him, up to a cap.
      const fall = state.vy < 0 ? -state.vy : 0;
      state.diving = false;
      state.grounded = false;
      // Scaled per flier like a blast's push (relative to the balanced flier), so no flier gains more from it.
      // A gold or legendary pad (RARE) throws higher and further.
      const k = kickScale(state) * grandSpeed(o);
      state.vy = Math.min(RIDES.padMax * boost * k, (RIDES.padBase + RIDES.padGain * fall) * k);
      state.vx = Math.max(state.vx, RIDES.padForward * boost * k);
      state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
      state.events.push({ type: 'padBounce', ...at, object: index, combo: comboStep(state) });
      enterFever(state, tick);
      return;
    }
    case 'cluster': {
      // The cluster bomb: a blast like a black bomb's, a little softer, then small bombs pop under him (see step).
      detonate(state, index, tick);
      state.pops = RIDES.clusterPops;
      state.popIn = RIDES.clusterFirstTicks;
      state.popBy = index;
      return;
    }
    case 'gull':
    case 'mine': {
      // A sky bomb: the gull's bomb or the sky mine blasts like a bomb, along the rebound.
      detonate(state, index, tick);
      return;
    }
    case 'meteor': {
      // The meteor at the edge of space: a big blast along the rebound, stronger than the mine.
      detonate(state, index, tick);
      return;
    }
    case 'puff': {
      // A bouncy cloud top (met only falling onto it): it throws him up again, higher the faster he fell, and keeps him going.
      const fall = state.vy < 0 ? -state.vy : 0;
      const k = kickScale(state);
      const p = HIGH_SKY.puff;
      state.diving = false;
      state.grounded = false;
      state.vy = Math.min(p.max * boost * k, (p.base + p.gain * fall) * k);
      state.vx = Math.max(state.vx * p.forward, p.minVx * boost * k);
      state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
      state.events.push({ type: 'blast', tick, x: o.x, y: o.y + skyOffset(o, tick), tier: tierAt(o.x), object: index, combo: comboStep(state), slam: false });
      afterBlast(state);
      enterFever(state, tick);
      forwardFloor(state);
      return;
    }
    case 'geese': {
      // A V of geese catches him and carries him on: fast forward and a little up.
      const k = kickScale(state);
      const g = HIGH_SKY.geese;
      state.diving = false;
      state.grounded = false;
      state.vx = Math.min(POT.topSpeed * boost, Math.max(g.speed * boost * k, g.keep * state.vx));
      state.vy = Math.max(state.vy, g.up * k);
      state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
      state.events.push({ type: 'blast', tick, x: o.x, y: o.y + skyOffset(o, tick), tier: tierAt(o.x), object: index, combo: comboStep(state), slam: false });
      afterBlast(state);
      enterFever(state, tick);
      forwardFloor(state);
      return;
    }
    case 'cloud': {
      // The storm cloud zaps him forward: nearly flat and fast, at least zapSpeed or zapKick times his speed.
      const sp = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
      const k = kickScale(state);
      // A gold or legendary storm cloud (RARE) zaps harder.
      const gz = grandSpeed(o);
      const speed = Math.min(POT.topSpeed * boost * gz, Math.max(SKY.zapSpeed * boost * k * gz, SKY.zapKick * sp));
      const n = Math.sqrt(1 + SKY.zapTan * SKY.zapTan);
      state.diving = false;
      state.grounded = false;
      state.vx = speed / n;
      state.vy = (speed * SKY.zapTan) / n;
      state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
      state.events.push({ type: 'blast', tick, x: o.x, y: o.y + skyOffset(o, tick), tier: tierAt(o.x), object: index, combo: comboStep(state), slam: false });
      afterBlast(state);
      enterFever(state, tick);
      forwardFloor(state);
      return;
    }
    case 'jackpot': {
      // The jackpot adds speed instead of raising it: there is one per day, and it should feel huge.
      const s = FLIERS[state.flier].pushScale;
      dig(state, o);
      state.charges = TAP.maxCharges;
      state.diving = false;
      liftUp(state, JACKPOT.liftSpeed * s, JACKPOT.forwardSpeed * s);
      forwardFloor(state);
      state.lateHold = false;
      state.events.push({ type: 'jackpot', ...at, object: index, combo: comboStep(state) });
      enterFever(state, tick);
      return;
    }
  }
}

function sweepObject(
  o: FieldObject,
  x0: number,
  y0: number,
  dx: number,
  dy: number,
  tick: number,
  aimBomb: boolean
): number {
  const shape = shapeOf(o);
  // A sky bomb bobs; every other object has no offset.
  const oy = o.y + skyOffset(o, tick);
  return shape.shape === 'circle'
    ? sweepCircle(x0, y0, dx, dy, o.x, oy, (aimBomb ? Math.max(AIM_BOMB.r, shape.r) : shape.r) + TRIGGER_PAD + FLIER_RADIUS)
    : sweepBox(
        x0,
        y0,
        dx,
        dy,
        o.x,
        oy,
        shape.hw + FLIER_RADIUS,
        shape.hh + FLIER_RADIUS
      );
}

/** Radius of a near-miss kind. Near misses are tracked only for circle objects. */
function circleRadius(o: FieldObject): number {
  const shape = shapeOf(o);
  if (shape.shape !== 'circle')
    throw new Error(`near miss needs a circle object, got ${o.kind}`);
  return shape.r;
}

function trackNearMisses(
  state: SimState,
  x0: number,
  y0: number,
  from: number,
  to: number,
  tick: number
): void {
  const dx = state.x - x0;
  const dy = state.y - y0;
  const objects = state.field.objects;
  for (let i = from; i < to; i++) {
    const o = objectAt(state, i);
    if (state.consumed[i] || !NEAR_MISS_KINDS.includes(o.kind)) continue;
    const { dist } = closestOnSegment(x0, y0, dx, dy, o.x, o.y);
    const clearance = dist - circleRadius(o) - FLIER_RADIUS - TRIGGER_PAD;
    // Near misses grow more common in far zones.
    if (clearance >= nearMargin(o)) continue;
    const c = state.nearMiss.find((n) => n.object === i);
    if (c === undefined) {
      state.nearMiss.push({
        object: i,
        clearance,
        tick,
        x: state.x,
        y: state.y,
      });
    } else if (clearance < c.clearance) {
      c.clearance = clearance;
      c.tick = tick;
      c.x = state.x;
      c.y = state.y;
    }
  }
  // Emit once the flier is past the object, because until then it could still hit it.
  state.nearMiss = state.nearMiss.filter((c) => {
    if (state.consumed[c.object]) return false;
    const o = objects[c.object];
    if (o === undefined)
      throw new Error(`near-miss object out of range: ${c.object}`);
    if (state.x - FLIER_RADIUS - TRIGGER_PAD <= o.x + circleRadius(o) + nearMargin(o))
      return true;
    state.events.push({
      type: 'nearMiss',
      tick: c.tick,
      x: c.x,
      y: c.y,
      tier: tierAt(c.x),
      object: c.object,
    });
    return false;
  });
}

/**
 * A landing on the surface, by the impact angle against it. A shallow
 * impact (normal speed small against the speed along the surface) keeps
 * most forward speed and skips low and long; a steep one loses more
 * forward speed and pops up. Below a threshold the flier sticks and slides.
 */
function contact(state: SimState, f: FlierTuning, tick: number): void {
  const sl = slopeAt(state.field.terrain, state.craters, state.x);
  const len = Math.sqrt(1 + sl * sl);
  // Normal (-sl, 1) / len and tangent (1, sl) / len.
  let vn = (-state.vx * sl + state.vy) / len;
  let vt = (state.vx + state.vy * sl) / len;
  if (vn >= 0) return;
  const down = -vn;
  if (down >= GROUND.hitEventSpeed) state.events.push({ type: 'groundHit', tick, x: state.x, y: state.y, tier: tierAt(state.x) });
  state.landed = true;
  // A ground touch restores the full slam (DIVE.chainFade).
  state.slamChain = 0;
  // A dive into the ground costs a little speed: a thud, and the dive ends. It keeps a share of the speed along the
  // surface, never more than his forward speed: the dive's fall never turns into speed on a downslope.
  const dove = state.diving;
  if (state.diving) {
    state.diving = false;
    vt = (vt < 0 ? Math.max(vt, -Math.abs(state.vx)) : Math.min(vt, Math.abs(state.vx))) * DIVE.groundKeep;
  }
  const avt = vt < 0 ? -vt : vt;
  const shallow = down < GROUND.shallowTan * avt;
  // A bounce keeps the same height at any time in the throw (user, 2026-11-18: late arcs felt heavier). Late, the
  // ground grips harder at the contact (LATE): only the forward speed along the surface is lost, the pace safety.
  const late = Math.min(LATE.bounceCap, lateShare(state.lateClock));
  if (down > GROUND.minBounceSpeed) {
    // A ball on turf: lower pops that skip forward, each one lower than the last.
    let decay = 1;
    for (let i = 0; i < state.bounces; i++) decay *= GROUND.bounceDecay;
    state.bounces++;
    // A weak launch (drive under 1) bounces lower all throw long; a bullseye never bounces higher.
    // A dive's bounce comes from at most the soft terminal fall speed: the dive's own pull down is never pumped into height.
    vn = ((dove ? Math.min(down, AIR.terminalFall) : down) * f.restitution * state.twist.restitutionScale * GROUND.bounceUp * decay * (shallow ? GROUND.shallowBounce : 1) * bounceShare(state) * Math.min(1, state.drive));
    const slickK = (onSlick(state.field, state.x) ? (state.twist.slickAll ? (state.twist.theme ? SLICK.dayBounceKeep : SLICK.legacyDayBounceKeep) : SLICK.bounceKeep) : 1) * late;
    vt *= Math.max(0, shallow ? 1 - f.bounceFriction * GROUND.shallowFriction * slickK : 1 - f.bounceFriction * GROUND.bounceKeepFriction * slickK);
    vt += (vt < 0 ? -1 : 1) * down * GROUND.bounceForward;
  } else {
    vn = 0;
    // A landing that sticks starts a slide: the late grip (slides only, LATE) applies from here.
    // At most LATE.slideCap, as the slow slide it starts: every landing still slides (GROUND.landSlide).
    const grip = Math.min(LATE.slideCap, lateShare(state.lateClock));
    vt *= Math.max(0, 1 - f.bounceFriction * GROUND.stickFriction * grip);
    state.grounded = true;
    // Every landing slides (GROUND.landSlide): part of the fall turns into a forward slide, never backwards,
    // fast enough to carry him about landSlide metres against the braking and the slope, even from a straight drop.
    const pull = (GRAVITY * state.twist.gravityScale * sl * (sl > 0 ? GROUND.uphillPull : 1)) / len;
    // Late in a long throw the ground brakes harder (LATE): the landing slide starts faster to match, within the slow-slide range.
    const need = Math.min(GROUND.slideSpeed - 0.01, Math.sqrt(2 * (Math.max(0, pull) + GROUND.landBrake * grip) * GROUND.landSlide));
    if (vt < need) vt = Math.min(need, Math.max(0, vt) + down * GROUND.landTurn);
    if (vt < need) vt = need;
  }
  // A dive into the ground thuds: a low bounce, and never backwards (no pogo off an upslope).
  if (dove) vn *= DIVE.groundBounce;
  if (state.form === 'bouncy') {
    // The rubber ball: every contact bounces him high again, keeping his speed along the ground.
    vn = Math.max(down, FORMS.bouncy.minUp);
    vt = avt * FORMS.bouncy.keep;
    state.grounded = false;
  } else if (state.form === 'ball' || state.form === 'rocket') {
    // The cannonball skips like a stone and keeps its speed.
    vn = Math.max(vn, FORMS.ball.skipUp);
    vt = Math.max(vt, avt);
    state.grounded = false;
  }
  state.vx = (vt - vn * sl) / len;
  state.vy = (vt * sl + vn) / len;
  if (dove && state.vx < 0) state.vx = 0;
}

/**
 * Collects the stars the flier passed this tick: those within STARS.radius
 * of his path segment. The last star of a line gives TAP.lineCharges flap
 * charges. Stars never change the flight itself.
 */
/** Push gems the flier passed this step: each gives a push charge, up to the maximum. */
function collectGems(state: SimState, x0: number, y0: number, tick: number): void {
  const gems = state.field.gems;
  const lo = Math.min(x0, state.x) - GEMS.radius;
  const hi = Math.max(x0, state.x) + GEMS.radius;
  const dx = state.x - x0;
  const dy = state.y - y0;
  for (let i = 0; i < gems.length; i++) {
    const g = gems[i];
    if (g === undefined || g.x < lo) continue;
    if (g.x > hi) break;
    if (state.gemsTaken[i]) continue;
    if (closestOnSegment(x0, y0, dx, dy, g.x, g.y).dist > GEMS.radius) continue;
    state.gemsTaken[i] = true;
    state.charges = Math.min(TAP.maxCharges, state.charges + GEMS.charges);
    state.events.push({ type: 'gem', tick, x: g.x, y: g.y, tier: tierAt(g.x), gem: i });
  }
}

function collectStars(state: SimState, x0: number, y0: number, tick: number): void {
  const stars = state.field.stars;
  if (stars.length === 0) return;
  const lo = Math.min(x0, state.x) - STARS.radius;
  const hi = Math.max(x0, state.x) + STARS.radius;
  // Stars are sorted by x: find the first at or after lo.
  let a = 0;
  let b = stars.length;
  while (a < b) {
    const m = (a + b) >>> 1;
    if ((stars[m]?.x ?? 0) < lo) a = m + 1;
    else b = m;
  }
  const dx = state.x - x0;
  const dy = state.y - y0;
  for (let i = a; i < stars.length; i++) {
    const st = stars[i];
    if (st === undefined || st.x > hi) break;
    if (state.starsTaken[i]) continue;
    const { dist } = closestOnSegment(x0, y0, dx, dy, st.x, st.y);
    if (dist > STARS.radius) continue;
    state.starsTaken[i] = true;
    // A glide trail's star (GLIDE_STARS) is a star only: no line, no charge.
    if (st.ground === true) {
      state.events.push({ type: 'star', tick, x: st.x, y: st.y, tier: tierAt(st.x), star: i, line: st.line, index: st.index, ground: true });
      continue;
    }
    state.events.push({ type: 'star', tick, x: st.x, y: st.y, tier: tierAt(st.x), star: i, line: st.line, index: st.index });
    const got = (state.lineGot[st.line] ?? 0) + 1;
    state.lineGot[st.line] = got;
    if (got === st.lineSize - STARS.lineSlack) {
      // The climb line gives stars only (REVIEW-8: it handed a third charge to most launches in the first 1.5 s).
      if (st.climb !== true) state.charges = Math.min(TAP.maxCharges, state.charges + STARS.lineCharges);
      state.events.push({ type: 'starLine', tick, x: st.x, y: st.y, tier: tierAt(st.x), line: st.line });
    }
  }
}

/** Advances the state by one tick, in place. Appends this tick's events to state.events. */
export function step(state: SimState, stepInput: StepInput): void {
  let input = stepInput;
  if (state.atRest) throw new Error('step called on a state at rest');
  const tick = ++state.tick;
  // Sliding on the ground the late clock runs again (a blast that left him sliding holds it for a few ticks at most).
  if (state.lateHold && state.grounded && tick - state.lateHoldAt > 6) state.lateHold = false;
  if (!state.lateHold) state.lateClock++;
  state.turned = false;
  const f = FLIERS[state.flier];

  const at0 = { tick, x: state.x, y: state.y, tier: tierAt(state.x) };
  // A zone creature holding him (creatures.ts): still until it flings him.
  if (holdTick(state, tick)) return;
  if (state.held > 0) {
    // In a cannon: still until the fuse runs out; a push fires it at once, free of charge.
    const early = input.input === 'flap';
    if (early || --state.held === 0) {
      const o = objectAt(state, state.heldBy);
      const rad = ((o.angle ?? (o.kind === 'ballista' ? SPECIALS.ballistaDeg : RIDES.cannonMinDeg)) * PI) / 180;
      // A gold or legendary cannon (RARE) fires harder; the ballista (SPECIALS) a little harder than a cannon.
      const speed = RIDES.cannonSpeed * (o.kind === 'ballista' ? SPECIALS.ballistaSpeed : 1) * boostAt(o) * kickScale(state) * grandSpeed(o);
      state.held = 0;
      state.vx = speed * polyCos(rad);
      state.vy = speed * polySin(rad);
      state.events.push({ type: 'cannonFire', ...at0, object: state.heldBy, early });
      if (early) state.events.push({ type: 'tap', ...at0 });
      input = { input: null };
    } else {
      // Held: no motion, no ground, no combo timer; only the end-of-tick checks.
      if (tick >= MAX_TICKS) {
        state.atRest = true;
        state.events.push({ type: 'rest', tick, x: state.x, y: state.y, tier: tierAt(state.x) });
      }
      return;
    }
  }
  if (state.mount > 0) {
    // On the dragon: BOOST once is its fire-breath dash, free; DIVE and later pushes do nothing.
    if (input.input === 'flap' && !state.dashUsed) {
      state.dashUsed = true;
      state.dash = SKY_DRAGON.dashTicks;
      state.events.push({ type: 'dragonDash', ...at0 });
      state.events.push({ type: 'tap', ...at0 });
    }
  } else if (state.cride.left > 0) {
    // On a creature: BOOST is its ride's one action, free (rides.ts).
    if (input.input === 'flap' && rideAction(state, tick)) state.events.push({ type: 'tap', ...at0 });
  } else if (state.ride > 0 && input.input === 'flap') {
    // Jumping off the rocket early: a hop, free of charge.
    state.ride = 0;
    state.vy = SPECIAL.rocketOffLift;
    state.events.push({ type: 'rocketEnd', ...at0, burst: false });
    state.events.push({ type: 'tap', ...at0 });
  } else if (input.input === 'flap' && canPush(state)) {
    // A push costs a charge; it is free as a bird, and free in FRENZY (then the cool-down starts).
    const free = state.form !== 'bird' && frenzyPush(state);
    if (free) state.frenzyCool = FRENZY.coolTicks;
    else if (state.form !== 'bird') state.charges--;
    if (free) surge(state);
    else if (state.grounded) {
      // A push on the ground is a hop: it pops him up and forward.
      state.grounded = false;
      state.vy = TAP.hopUp * boostShare(state);
      state.vx += TAP.hopForward * boostShare(state) * state.drive;
    } else {
      state.diving = false;
      // A push is the same at any time in the throw (user, 2026-11-18: late arcs felt heavier).
      liftUp(state, TAP.liftSpeed * boostShare(state), Math.min(TAP.forwardMax, Math.max(TAP.forwardMin, TAP.forwardShare * state.vx)) * boostShare(state) * state.drive);
      assistBoost(state);
    }
    state.events.push(free ? { type: 'tap', ...at0, frenzy: true } : { type: 'tap', ...at0 });
  } else if (input.input === 'diveStart' && !state.grounded && !state.diving) {
    state.diving = true;
    state.events.push({ type: 'diveStart', ...at0 });
  } else if (input.input === 'diveEnd' && state.diving) {
    state.diving = false;
    state.events.push({ type: 'diveEnd', ...at0 });
  }

  // The player acted this tick (a push, a hop, a dive, a tap on a ride): the chain has an input (COMBO.passiveCap).
  for (let k = state.events.length - 1; k >= 0; k--) {
    const e = state.events[k];
    if (e === undefined || e.tick !== tick) break;
    if (e.type === 'tap' || e.type === 'diveStart') {
      state.chainInput = true;
      if (e.type === 'tap') state.armed = true;
      break;
    }
  }
  traitTick(state);
  if (state.form !== null && --state.formLeft <= 0) {
    state.events.push({ type: 'formEnd', ...at0, form: state.form });
    state.form = null;
  }
  const terrain = state.field.terrain;
  // On the dragon this tick (the toss tick included): nothing else is met.
  const onDragon = state.mount > 0;
  if (state.cride.left > 0) {
    // The toss aims only when armed (ARMED): a BOOST before or during the ride.
    let hit = false;
    const aim = (v: number): number | null => {
      const t = tossArmed(state) ? slowAimTan(state, v, ARMED.on) : null;
      hit = t !== null;
      return t;
    };
    if (rideStep(state, tick, aim) && state.cride.left === 0) spendTossArm(state, tick, 'creatureToss', hit);
  } else if (state.mount > 0) {
    // On the dragon: it eases up to its speed (faster in the dash) along a gentle wave, clear of the ground.
    state.mount--;
    state.mountT++;
    const want = SKY_DRAGON.speed * (state.dash > 0 ? SKY_DRAGON.dashBoost : 1);
    if (state.dash > 0) state.dash--;
    state.vx += (want - state.vx) * SKY_DRAGON.ease;
    state.mountY -= SKY_DRAGON.sink * DT;
    const floor = profileHeight(terrain, state.x + state.vx * DT) + SKY_DRAGON.clearGround;
    if (state.mountY < floor) state.mountY = floor;
    state.vy = (state.mountY + rideWave(state.mountT) - state.y) / DT;
    state.grounded = false;
    // Fire breath (advisor, 2026-11-18): every ground or hanging bomb the ride passes over blasts, a combo step, so
    // a ride never skips the chain it flies over. No kick to the ride's path.
    breathe(state, state.x, state.x + state.vx * DT, tick);
    if (state.mount === 0) {
      // The toss: forward and up, with a happy roar; the dragon flies off.
      // Never a loss (advisor, 2026-11-18): at least tossKeep times his boarding forward speed, aimed like a slow
      // relaunch at the next object in reach (else the plain toss line).
      // Red Dragon Day: the fire toss, SKY_DRAGON.redToss times the everyday one (within topSpeed).
      const red = redDay(state) ? SKY_DRAGON.redToss : 1;
      const vx0 = Math.max(state.vx, SKY_DRAGON.tossVx, state.mountVx * SKY_DRAGON.tossKeep, SKY_DRAGON.speed * SKY_DRAGON.tossRide);
      const sp0 = Math.max(Math.sqrt(vx0 * vx0 + SKY_DRAGON.tossVy * SKY_DRAGON.tossVy), Math.min(POT.topSpeed, state.breathKick));
      const sp = red === 1 ? sp0 : Math.max(sp0, Math.min(POT.topSpeed, sp0 * red));
      const k = sp / sp0;
      const vx = vx0 * k;
      const tan = tossArmed(state) ? slowAimTan(state, sp * POT.slowAimSpeed, ARMED.on) : null;
      if (tan !== null) {
        const n = Math.sqrt(1 + tan * tan);
        state.vx = sp / n;
        state.vy = (sp * tan) / n;
      } else {
        state.vx = vx;
        state.vy = SKY_DRAGON.tossVy * k;
      }
      state.events.push({ type: 'dragonToss', tick, x: state.x, y: state.y, tier: tierAt(state.x) });
      spendTossArm(state, tick, 'dragonToss', tan !== null);
    }
  } else if (state.form === 'rocket') {
    // The rocket knight: powered along a rising line, at least its speed (faster if he came in faster).
    const k = flierRideScale(state);
    const sp = Math.max(FORMS.rocket.speed * k * state.formSpeed, Math.min(POT.topSpeed * state.formSpeed, Math.sqrt(state.vx * state.vx + state.vy * state.vy)));
    const n = Math.sqrt(1 + FORMS.rocket.tan * FORMS.rocket.tan);
    state.vx = sp / n;
    state.vy = (sp * FORMS.rocket.tan) / n;
    state.grounded = false;
  } else if (state.ride > 0) {
    // Riding the rocket: flat and fast, no gravity; it bursts at the end and throws him forward.
    state.ride--;
    state.vx = SPECIAL.rocketSpeed;
    state.vy = 0;
    if (state.ride === 0) {
      state.vx = SPECIAL.rocketBurstVx;
      state.vy = SPECIAL.rocketBurstVy;
      state.events.push({ type: 'rocketEnd', tick, x: state.x, y: state.y, tier: tierAt(state.x), burst: true });
    }
  } else if (state.grounded) {
    // On the ground: the speed along the surface feels gravity along the slope and friction.
    const sl = slopeAt(terrain, state.craters, state.x);
    const len = Math.sqrt(1 + sl * sl);
    let v = (state.vx + state.vy * sl) / len;
    // The slope's pull on the ground (GROUND.downhillPull, uphillPull): a run down gathers speed, a climb carries him far.
    const along = (-GRAVITY * state.twist.gravityScale * sl * (sl < 0 ? GROUND.downhillPull : GROUND.uphillPull)) / len;
    const av = v < 0 ? -v : v;
    // On a slick patch the ground has almost no grip: he shoots across and keeps his speed downhill.
    // A slippery day (every patch of ground slick) brakes more than a real patch, or a throw would never stop. Below
    // GROUND.glideTop the day's slide ends with the normal glide (pace dump, 2026-11-20: Slippery days made the longest
    // throws, 20-48 s empty crawls); the twist keeps its fast slides.
    const slick = onSlick(state.field, state.x) && !(state.twist.slickAll && av < GROUND.glideTop);
    // On normal ground the glide (GROUND.glide*): one smooth braking curve over speed, the same at any time in the
    // throw, with no extra brake for an empty stretch or a lonely creep (user, 2026-11-19: pace comes from the field).
    // Ice Day (a theme day) glides by iceShare; a slippery day before the themes keeps its flat legacy braking.
    const ice = state.twist.slickAll && state.twist.theme;
    const decel = (slick ? (ice ? glideDecel(av, f.rollDecel) * iceShare(av) : state.twist.slickAll ? SLICK.legacyDayDecel : SLICK.decel) : glideDecel(av, f.rollDecel)) * groundDecel(state, slick && !ice);
    if (v > 0 && v < GROUND.glideTop && !slick && (sl < 0 ? -sl : sl) <= GROUND.glideGentle) {
      // The glide's end on a gentle slope: at least glideMinNet net braking (GROUND.glideMinNet).
      v = Math.max(0, v + Math.min((along - decel) * DT, -GROUND.glideMinNet * DT));
    } else {
      v += along * DT;
      if (v > 0) v = Math.max(0, v - decel * DT);
    }
    // An ending never goes backwards: a slide that stalls on an upslope (or in a dip) stops where it turns.
    if (v < 0) {
      v = 0;
      state.turned = true;
    }
    // Static friction: almost stopped on a gentle slope, the knight holds still.
    const pullHere = along < 0 ? -along : along;
    if ((v < 0 ? -v : v) < GROUND.restSpeed && pullHere < GROUND.staticPull) v = 0;
    state.vx = v / len;
    state.vy = (v * sl) / len;
  } else {
    // In the air: lighter while rising and at the top (a short hang), heavier while falling (a snappy drop).
    const over = state.y - profileHeight(state.field.terrain, state.x);
    const rx = state.vx - airWind(state, over);
    const ry = state.vy;
    // A cannonball has no drag.
    const k = state.form === 'ball' ? 0 : (f.drag / f.mass) * Math.sqrt(rx * rx + ry * ry);
    // Out of the apex hang the fall gravity blends in over AIR.fallBlend m/s, never in a step.
    let gk: number;
    if (state.diving) gk = AIR.fallGravity;
    else if (ry > AIR.apexSpeed) gk = AIR.riseGravity;
    else if (ry > -AIR.apexSpeed) gk = AIR.apexGravity;
    else {
      const u = Math.min(1, (-AIR.apexSpeed - ry) / AIR.fallBlend);
      gk = AIR.apexGravity + (AIR.fallGravity - AIR.apexGravity) * u;
    }
    // The edge of space (ALT_BANDS.space): lighter gravity, blended in over HIGH_SKY.spaceBlend metres.
    const space = (over - ALT_BANDS.space) / HIGH_SKY.spaceBlend;
    const gs = space <= 0 ? 1 : 1 - (1 - HIGH_SKY.spaceGravity) * (space >= 1 ? 1 : space);
    const g = GRAVITY * state.twist.gravityScale * gk * gs * (state.form === 'ball' ? FORMS.ball.gravity : state.form === 'bird' ? FORMS.bird.gravity : state.form === null ? airGravity(state, ry < -AIR.apexSpeed) : 1);
    state.vx -= k * rx * DT;
    state.vy -= (g + k * ry) * DT;
    // A tail-wind stream in thin air: pushes him forward up to its cap, and holds his height a little.
    const wind = streamAt(state.field.streams, state.x, state.y);
    if (wind !== null) {
      const ws = HIGH_SKY.streams;
      if (state.vx < ws.cap) state.vx = Math.min(ws.cap, state.vx + ws.accel * DT);
      state.vy -= state.vy * ws.hold * DT;
    }
    if (state.diving) {
      // A dive: a hard pull down and forward, with no soft terminal speed.
      state.vy -= DIVE.down * DT;
      state.vx += DIVE.forward * DT;
    } else if (state.vy < -AIR.terminalFall * terminalShare(state)) {
      // A soft terminal fall speed: long drops never become a streak (a glider's is lower).
      state.vy += (-AIR.terminalFall * terminalShare(state) - state.vy) * AIR.terminalPull * DT;
    }
  }

  const x0 = state.x;
  const y0 = state.y;
  const dx = state.vx * DT;
  const dy = state.vy * DT;
  const objects = state.field.objects;
  const from = lowerBound(objects, Math.min(x0, x0 + dx) - QUERY_EXTENT);
  let to = from;
  let hitIndex = -1;
  let hitT = 2;
  for (; to < objects.length; to++) {
    const o = objectAt(state, to);
    if (o.x > Math.max(x0, x0 + dx) + QUERY_EXTENT) break;
    if (state.consumed[to]) continue;
    // A bouncy cloud top only catches him falling onto it: from below he passes through.
    if (o.kind === 'puff' && (state.vy >= 0 || y0 < o.y + skyOffset(o, tick))) continue;
    const t = sweepObject(o, x0, y0, dx, dy, tick, o.x === state.field.aim && (o.kind === 'pot' || o.kind === 'keg'));
    if (t >= 0 && t < hitT) {
      hitT = t;
      hitIndex = to;
    }
  }

  // The dragon: touching it boards it, ahead of any object met later on this step. Riding, nothing else is met.
  const dragon = state.field.dragon;
  let dragonT = -1;
  if (dragon !== undefined && !state.dragonUsed && state.held === 0 && state.ride === 0 && !state.grounded) dragonT = sweepDragon(dragon, x0, y0, dx, dy, tick);
  if (onDragon) hitIndex = -1;
  const wasGrounded = state.grounded;
  if (dragonT >= 0 && (hitIndex < 0 || dragonT <= hitT)) {
    state.x = x0 + dragonT * dx;
    state.y = y0 + dragonT * dy;
    boardDragon(state, tick);
  } else if (hitIndex >= 0) {
    state.x = x0 + hitT * dx;
    state.y = y0 + hitT * dy;
    // On a creature ride the bomb in its path blasts (a combo step) and the ride goes on (rides.ts).
    const rvx = state.vx;
    const rvy = state.vy;
    const rcharges = state.charges;
    applyHit(state, hitIndex, tick);
    rideKeep(state, rvx, rvy, rcharges);
  } else {
    state.x = x0 + dx;
    state.y = y0 + dy;
  }
  if (state.pops > 0 && state.held === 0 && --state.popIn <= 0) {
    // A small bomb of the cluster pops under him: a small kick up and forward, and a combo step.
    const index = RIDES.clusterPops - state.pops;
    state.pops--;
    state.popIn = RIDES.clusterPopTicks;
    state.grounded = false;
    state.bounces = 0;
    state.comboGrace = 0;
    // A gold or legendary cluster (RARE) pops harder.
    const g = grandSpeed(objectAt(state, state.popBy));
    state.vy = Math.max(state.vy, RIDES.popUp * kickScale(state) * g);
    state.vx += RIDES.popForward * kickScale(state) * g;
    state.events.push({ type: 'clusterPop', tick, x: state.x, y: state.y - FLIER_RADIUS, tier: tierAt(state.x), object: state.popBy, index, combo: comboStep(state) });
    enterFever(state, tick);
  }
  // The glide's goal (POST_GOAL): sliding slowly past a distance post pays a few stars, more on a flag or a 500 m mark.
  if (state.grounded) {
    const gsp = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
    const p0 = Math.floor((x0 - LAUNCH.x) / POST_GOAL.every);
    const p1 = Math.floor((state.x - LAUNCH.x) / POST_GOAL.every);
    if (p1 > p0 && p1 > 0 && gsp < POST_GOAL.speed) {
      const post = p1 * POST_GOAL.every;
      const stars = post % 500 === 0 ? POST_GOAL.starsMark : post % 100 === 0 ? POST_GOAL.starsFlag : POST_GOAL.starsPost;
      state.events.push({ type: 'postPass', tick, x: state.x, y: state.y, tier: tierAt(state.x), post, stars });
    }
  }
  if (state.ring > 0 && state.held === 0 && --state.ring === 0) {
    // The bell bomb's second ring (SPECIALS): a kick up and forward where he is, and a combo step.
    state.grounded = false;
    state.bounces = 0;
    state.comboGrace = 0;
    state.vy = Math.max(state.vy, SPECIALS.ringUp * kickScale(state));
    state.vx += (state.field.twist === 'bellDay' && state.field.day >= ZONES6_SINCE ? SPECIALS.bellDayRingForward : SPECIALS.ringForward) * kickScale(state);
    state.charges = Math.min(TAP.maxCharges, state.charges + TAP.refillPerBlast);
    state.events.push({ type: 'bellRing', tick, x: state.x, y: state.y, tier: tierAt(state.x), object: state.ringBy, combo: comboStep(state) });
    enterFever(state, tick);
  }
  trackNearMisses(state, x0, y0, from, to, tick);
  collectStars(state, x0, y0, tick);
  collectGems(state, x0, y0, tick);
  if (state.y > state.topY) state.topY = state.y;
  if (state.x > state.farX) state.farX = state.x;

  const gh = heightAt(terrain, state.craters, state.x) + FLIER_RADIUS;
  // On the dragon he never touches the ground, so never lava either.
  const lava = state.held === 0 && state.mount === 0 && state.y <= gh + LAVA.touch ? lavaAt(state, state.x) : -1;
  // A lava vent's column (VENT): crossed in the air or on the ground, not on a ride or the dragon.
  const vent = state.held === 0 && state.mount === 0 && state.ride === 0 && state.cride.left <= 0 ? ventAt(state, x0, state.x, state.y) : -1;
  // The theme's hero thing (HERO): met in the air or on the ground, not on a ride or the dragon.
  const hero = vent < 0 && state.held === 0 && state.mount === 0 && state.ride === 0 && state.cride.left <= 0 ? heroAt(state, x0, y0, state.x, state.y) : -1;
  // A mirror crystal (MIRROR): met in the air or on the ground, not on a ride or the dragon.
  const mirror = vent < 0 && hero < 0 && state.held === 0 && state.mount === 0 && state.ride === 0 && state.cride.left <= 0 ? mirrorAt(state, x0, state.x, state.y) : -1;
  // A zone creature (creatures.ts): a touch launches him (or catches him), and the ground waits a tick.
  if (state.cride.left > 0) {
    // On a creature ride: it carries him clear of the ground; nothing else on the ground is met.
    if (state.y < gh) state.y = gh;
  } else if (state.held === 0 && state.mount === 0 && state.ride === 0 && touchCreature(state, x0, y0, tick)) {
    // Launched or caught.
  } else if (vent >= 0) {
    if (state.y < gh) state.y = gh;
    blowVent(state, vent, tick);
  } else if (hero >= 0) {
    if (state.y < gh) state.y = gh;
    kickHero(state, hero, tick);
  } else if (mirror >= 0) {
    if (state.y < gh) state.y = gh;
    bounceMirror(state, mirror, tick);
  } else if (lava >= 0) burn(state, lava, tick, gh);
  else if (state.grounded && wasGrounded) {
    // Sliding: follow the surface, unless it falls away faster than a ballistic step (a crest or a crater rim): take off.
    const ballistic = y0 + dy - 0.5 * GRAVITY * state.twist.gravityScale * DT * DT;
    if (ballistic > gh + GROUND.takeoffGap) {
      state.grounded = false;
      state.y = ballistic;
    } else state.y = gh;
  } else if (state.ride > 0 && state.y < gh + SPECIAL.rideClear) {
    // The rocket under him skims over the ground: he eases up to its clearance and never goes below the ground.
    state.y = Math.max(gh, state.y + (gh + SPECIAL.rideClear - state.y) * SPECIAL.rideEase);
  } else if (state.y <= gh && state.jelly > 0 && !state.grounded && state.vy < 0) {
    // A plum pudding's jelly (SPECIALS): this landing bounces him up again, his forward speed kept; the combo stays.
    state.y = gh;
    state.jelly--;
    state.bounces = 0;
    state.comboGrace = 0;
    state.diving = false;
    state.vy = Math.max(-state.vy * f.restitution, SPECIALS.puddingUp * kickScale(state));
    state.vx = Math.max(state.vx, 0);
    state.events.push({ type: 'jelly', tick, x: state.x, y: state.y, tier: tierAt(state.x), object: state.jellyBy, left: state.jelly });
  } else if (state.y <= gh) {
    state.y = gh;
    // Touching the ground starts the combo's grace: a blast within COMBO.graceTicks keeps it going; a second touch, or
    // the grace running out, ends it. Fever forgives one contact on top.
    // In FRENZY the ground never breaks the combo: it lasts until FRENZY's time runs out.
    if (state.frenzyLeft > 0 && FRENZY.groundSafe) state.comboGrace = 0;
    else if (state.fever && state.feverSaves > 0) state.feverSaves--;
    else if (state.combo > 0 && state.comboGrace === 0) state.comboGrace = COMBO.graceTicks;
    else endCombo(state, tick);
    if (!state.grounded) contact(state, f, tick);
  }
  if (state.comboGrace > 0 && --state.comboGrace === 0) endCombo(state, tick);
  frenzyTick(state, tick);
  // At rest: slow, and gravity along the slope weaker than static friction, so it cannot start again.
  const restSl = state.grounded ? slopeAt(terrain, state.craters, state.x) : 0;
  const pull = (GRAVITY * state.twist.gravityScale * (restSl < 0 ? -restSl : restSl)) / Math.sqrt(1 + restSl * restSl);
  // A knight rocking in a crater or a dip never settles by the pull rule: a long creep ends the throw too.
  const groundSpeed = Math.sqrt(state.vx * state.vx + state.vy * state.vy);
  if (!state.grounded || groundSpeed >= GROUND.creepReset) state.creep = 0;
  else if (groundSpeed < GROUND.creepSpeed) state.creep++;
  state.lonely = state.grounded && groundSpeed < GROUND.lonelySpeed && !bombInReach(state) ? state.lonely + 1 : 0;
  state.slid = state.grounded ? state.slid + 1 : 0;
  state.empty = state.slid >= GROUND.emptyGlide && emptyAhead(state, f, groundSpeed);
  const settled = state.grounded && ((Math.abs(state.vx) < GROUND.restSpeed && pull < GROUND.staticPull) || state.turned || state.creep >= GROUND.creepTicks || state.lonely >= GROUND.lonelyTicks);
  // Past the end of the field there is nothing left to meet: the throw is over.
  const offField = state.x >= state.field.length;
  if (settled || offField || tick >= MAX_TICKS) {
    endFrenzy(state, tick);
    state.atRest = true;
    state.vx = 0;
    state.vy = 0;
    state.events.push({ type: 'rest', tick, x: state.x, y: state.y, tier: tierAt(state.x) });
  }
}

/** Distance score of a state: metres from the launch point, floored to 0.1, never negative. */
/** The highest point the flier's base reached, floored to 0.1 m. */
export function maxHeightOf(state: SimState): number {
  return Math.floor(Math.max(0, state.topY - FLIER_RADIUS) * 10) / 10;
}

/** The throw's distance: the furthest point the knight reached, floored to 0.1 m. It never goes backwards. */
export function distanceOf(state: SimState): number {
  return Math.floor(Math.max(0, Math.max(state.farX, state.x) - LAUNCH.x) * 10) / 10;
}

/** Runs one throw to rest. Throws on a malformed record or a record for another day. */
export function simulate(record: ThrowRecord, field: Field, craters: readonly Crater[] = []): SimResult {
  const state = createState(record, field, craters);
  let cursor = 0;
  while (!state.atRest) {
    const next = record.inputs[cursor];
    const input = next !== undefined && next.tick === state.tick + 1 ? next.kind : null;
    if (input !== null) cursor++;
    step(state, { input });
  }
  return resultOf(state);
}

/** The result of a state at rest: the same as simulate() of its record (the client reuses its live throw's state). */
export function resultOf(state: SimState): SimResult {
  // Array.prototype.sort is stable, so events of the same tick keep their step order.
  const events = state.events.slice().sort((a, b) => a.tick - b.tick);
  // The craters back on the generated field, as the next throw's createState takes them.
  return { distance: distanceOf(state), ticks: state.tick, events, craters: cratersOff(state.field.bands, state.craters), maxHeight: maxHeightOf(state) };
}
