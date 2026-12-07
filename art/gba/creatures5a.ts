/**
 * The zones5a creatures and their ride sheets: the sea turtle (the Sunken Reef)
 * and the wind-up beetle (the Clockwork Forge). Same method and animation set
 * as creatures.ts (masses from shapes on named layers, the automatic outline
 * and light passes, faces typed by hand) and as creatureRidesCrystal.ts for the
 * rides (each ride frame is built facing left in the creature's coordinates,
 * shifted by a margin, then mirrored before the light pass so the light stays
 * upper left; the knight is drawn by the game at `seat` / `seats`).
 *
 * Creature sheets: idle (4-frame loop), blink, notice, act, recover; points
 * `feet` (ground row), `mid`, `actFrom`, `seat`. Ride sheets: mount, ride, act,
 * toss; points `seat`, `seats`, `feet`, `size`.
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { FrameSet } from './sheet';
import type { Ramp } from './style';

const IDLE_HOLDS = [14, 9, 14, 9];
/** The game puts the rider's centre this many px above the top of the creature's back (as creatureRides.ts). */
const SEAT_ABOVE = 8;

type Eye = 'open' | 'wide' | 'shut' | 'happy' | 'squeeze';
const EYES: Record<Eye, readonly string[]> = {
  open: ['.KK.', 'KWKK', 'KWKK', 'KKKK', '.KK.'],
  wide: ['.KKK.', 'KWWKK', 'KWWKK', 'KKKKK', 'KKKKK', '.KKK.'],
  shut: ['....', '....', '....', 'oooo', '....'],
  happy: ['....', '.oo.', 'o..o', '....', '....'],
  squeeze: ['o...', '.oo.', '..oo', '.oo.', 'o...'],
};

/** A frame's parts in creature coordinates (facing left); `keep` patches are not mirrored on a ride (eyes). */
type Parts = { layers: Layer[]; patches: (Patch & { keep?: boolean })[]; shadow: { cx: number; rx: number } };

/** A layer factory for a canvas of w x h whose shape calls are shifted by (ox, oy). */
function factory(w: number, h: number, ox: number, oy: number): (name: string, ramp: Ramp, z: number, band?: number, noOutline?: boolean) => Layer {
  class OL extends Layer {
    override ellipse(cx: number, cy: number, rx: number, ry: number): this {
      return super.ellipse(cx + ox, cy + oy, rx, ry);
    }
    override roundRect(x0: number, y0: number, ww: number, hh: number, r: number): this {
      return super.roundRect(x0 + ox, y0 + oy, ww, hh, r);
    }
    override capsule(x0: number, y0: number, x1: number, y1: number, r: number): this {
      return super.capsule(x0 + ox, y0 + oy, x1 + ox, y1 + oy, r);
    }
    override poly(points: readonly (readonly [number, number])[]): this {
      return super.poly(points.map(([x, y]) => [x + ox, y + oy] as const));
    }
  }
  return (name, ramp, z, band = 1, noOutline = false) => new OL(name, w, h, ramp, z, band, noOutline);
}

function mirror(l: Layer): Layer {
  const out = new Layer(l.name, l.w, l.h, l.ramp, l.z, l.band, l.noOutline);
  for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) if (l.has(x, y)) out.set(l.w - 1 - x, y);
  return out;
}

function topAt(l: Layer, x: number): number {
  for (let y = 0; y < l.h; y++) if (l.has(x, y)) return y;
  return -1;
}

/** Composes parts facing left (a creature sheet) or mirrored facing right (a ride sheet), shifted by (ox, oy). */
function render(parts: Parts, w: number, h: number, ox: number, oy: number, feet: number, ride: boolean): Img {
  const patches: Patch[] = parts.patches.map((p) => {
    const pw = p.rows[0]?.length ?? 0;
    const x = p.x + ox;
    return ride ? { x: w - x - pw, y: p.y + oy, rows: p.keep === true ? p.rows : p.rows.map((r) => [...r].reverse().join('')), key: p.key } : { x, y: p.y + oy, rows: p.rows, key: p.key };
  });
  const cx = parts.shadow.cx + ox;
  return compose({ w, h, layers: ride ? parts.layers.map(mirror) : parts.layers, patches, shadow: { cx: ride ? w - cx : cx, y: feet, rx: parts.shadow.rx } });
}

function eyeAt(eye: Eye, x: number, y: number, key: Readonly<Record<string, Tone>>): Patch & { keep: boolean } {
  const rows = EYES[eye];
  const big = (rows[0]?.length ?? 4) === 5;
  return { x: x - (big ? 1 : 0), y: y - (big ? 1 : 0), rows, key, keep: true };
}

// ---------------------------------------------------------------- turtle ----

/**
 * The sea turtle (the Sunken Reef). Rule: it surfaces under him and flips him
 * up and on with a flipper. Rideable (rides.ts, mode swim): it swims level for
 * 3 s with him on its shell, then flicks him up.
 * - What: a chubby green sea turtle with a high domed amber shell of plates,
 *   huge paddle flippers, and a big friendly head with a sleepy smile. The
 *   exaggerated feature: the front flipper, nearly as long as the shell.
 * - Mood: drowsy and kind; blinks awake at him; winds the flipper back, then a
 *   big flick (a smear frame); pleased after.
 * - Box: 46 x 30, facing left; head cols 0-15 rows 7-22, shell cols 12-40 rows
 *   4-23, flippers rows 18-28, ground row 29.
 * - Colours: grass (skin), earth (shell), gold (plastron), pig (cheeks), ink
 *   (eyes): 15 at most. Warm shell and bright green on purpose: it must read on
 *   the reef's cobalt.
 * - Read test at 1x: "a happy sea turtle".
 */
const TU_W = 46;
const TU_H = 30;
const TUK: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  o: ['grass', 0],
  e: ['earth', 1],
  E: ['earth', 0],
  p: ['pig', 2],
  h: ['earth', 3],
};

type TurtlePose = {
  bob?: number;
  /** Head up (px). */
  hy?: number;
  eye: Eye;
  mouth: 'smile' | 'o' | 'grin';
  /** Front flipper: -1 wound back, 0 rest, 1 up (the flick), 2 the smear. */
  flip?: number;
  /** Swim stroke phase 0-3, or -1 at rest (the back flipper paddles opposite). */
  stroke?: number;
  /** Bubbles: 0 none, 1-2. */
  bubbles?: number;
};

function turtleParts(o: TurtlePose, L: ReturnType<typeof factory>): Parts & { shell: Layer } {
  const by = o.bob ?? 0;
  const hy = o.hy ?? 0;
  const flip = o.flip ?? 0;
  const st = o.stroke ?? -1;
  const paddle = st < 0 ? 0 : ([2, 0, -2, 0][st % 4] ?? 0);
  // The back flippers, behind the shell.
  const finB = L('finB', 'grass', 0.5, 1);
  finB.poly([
    [34, 20 + by],
    [44, 24 + by - paddle * 0.5],
    [43, 27 + by - paddle * 0.5],
    [33, 24 + by],
  ]);
  finB.poly([
    [18, 20 + by],
    [13, 26 + by + paddle * 0.5],
    [17, 27 + by + paddle * 0.5],
    [22, 23 + by],
  ]);
  const tail = L('tail', 'grass', 0.6, 1).poly([
    [38, 19 + by],
    [43, 19 + by],
    [39, 22 + by],
  ]);
  // The shell: a high dome over a gold rim.
  const shell = L('shell', 'earth', 1, 2).ellipse(26, 17 + by, 14, 11);
  const cut = L('cut', 'earth', 0).roundRect(0, 23 + by, TU_W, 10, 0);
  shell.cut(cut);
  const rim = L('rim', 'gold', 1.4, 1).roundRect(12, 20 + by, 28, 3.5, 1.5);
  // The neck and the head.
  const hcx = 9;
  const hcy = 15 + by - hy;
  const neck = L('neck', 'grass', 1.6, 1).capsule(hcx + 3, hcy + 2, 15, 19 + by, 3);
  const head = L('head', 'grass', 2, 2).ellipse(hcx, hcy, 7.5, 6.2);
  // The big front flipper: a long paddle sweeping down and forward; it winds back and flicks up.
  // Raised (the flick), it swings up behind the head, never over the face.
  const fin = L('fin', 'grass', flip >= 1 ? 1.8 : 3, 1);
  if (flip === 2) fin.poly([
    [16, 18 + by],
    [6, 4 + by],
    [2, 6 + by],
    [12, 21 + by],
  ]);
  else if (flip === 1) fin.poly([
    [17, 19 + by],
    [8, 9 + by],
    [4, 11 + by],
    [13, 22 + by],
  ]);
  else if (flip === -1) fin.poly([
    [16, 19 + by],
    [30, 26 + by],
    [29, 28 + by],
    [14, 23 + by],
  ]);
  else
    fin.poly([
      [17, 19 + by],
      [5 + paddle, 25 + by - paddle],
      [5 + paddle, 28 + by - paddle],
      [15, 24 + by],
    ]);
  const layers = [finB, tail, shell, rim, neck, head, fin];
  const patches: Parts['patches'] = [];
  // Shell plates: a few dark seams in a loose hex pattern, a lit plate top left.
  patches.push(
    { x: 19, y: 10 + by, rows: ['..eeee..', '.e....e.', 'e......e', '.e....e.', '..eeee..'], key: TUK },
    { x: 28, y: 12 + by, rows: ['.eee.', 'e...e', 'e...e', '.eee.'], key: TUK },
    { x: 15, y: 16 + by, rows: ['e..e', '.ee.'], key: TUK },
    { x: 34, y: 16 + by, rows: ['e.', '.e'], key: TUK },
    { x: 21, y: 11 + by, rows: ['hh', 'h.'], key: TUK }
  );
  // The face: big eyes low on the head, a cheek, a smile.
  patches.push(eyeAt(o.eye, hcx - 6, hcy - 3, TUK), eyeAt(o.eye, hcx, hcy - 3, TUK));
  if (o.eye === 'open' || o.eye === 'happy') patches.push({ x: hcx - 7, y: hcy + 2, rows: ['p.......p'], key: TUK });
  const mouths: Record<TurtlePose['mouth'], readonly string[]> = { smile: ['o....o', '.oooo.'], o: ['.oo.', 'oKKo', '.oo.'], grin: ['oooooo', 'oKKKKo', '.oooo.'] };
  patches.push({ x: hcx - 5, y: hcy + 3, rows: mouths[o.mouth], key: TUK });
  // Flick streaks behind the smeared flipper.
  if (flip === 2) patches.push({ x: 1, y: 9 + by, rows: ['.W.', 'W..', '...', '.W.', 'W..'], key: TUK });
  if ((o.bubbles ?? 0) > 0) patches.push({ x: 41, y: 9 + by, rows: o.bubbles === 2 ? ['.W.', 'W.W', '.W.', '...', 'W..'] : ['W.', '..', '.W'], key: TUK });
  return { layers, patches, shadow: { cx: 25, rx: 16 }, shell };
}

function turtleFrame(o: TurtlePose): Img {
  const p = turtleParts(o, factory(TU_W, TU_H, 0, 0));
  return render(p, TU_W, TU_H, 0, 0, 29, false);
}

function turtleSheet(): CreatureSheet {
  const T = turtleFrame;
  const loop = (eye: Eye): Img[] => [
    T({ bob: 0, eye, mouth: 'smile', stroke: 1 }),
    T({ bob: 1, eye, mouth: 'smile', stroke: 2 }),
    T({ bob: 1, hy: 1, eye, mouth: 'smile', stroke: 3 }),
    T({ bob: 0, eye, mouth: 'smile', stroke: 0 }),
  ];
  return {
    name: 'creature-turtle',
    points: { feet: 29, mid: 22, actFrom: 8, seat: [26, 6] },
    sets: [
      { name: 'idle', frames: loop('open'), holds: IDLE_HOLDS },
      { name: 'blink', frames: loop('shut'), holds: IDLE_HOLDS },
      { name: 'notice', frames: [T({ bob: -1, hy: 3, eye: 'wide', mouth: 'o', flip: 1 }), T({ bob: 0, hy: 2, eye: 'wide', mouth: 'smile' })], holds: [6, 30] },
      {
        name: 'act',
        frames: [
          // Wind-up: the flipper swept back, eyes squeezed.
          T({ bob: 1, hy: 1, eye: 'squeeze', mouth: 'o', flip: -1 }),
          // FLIP: the smear, then the flipper high.
          T({ bob: -1, hy: 2, eye: 'shut', mouth: 'grin', flip: 2, bubbles: 2 }),
          T({ bob: 0, hy: 1, eye: 'happy', mouth: 'grin', flip: 1, bubbles: 1 }),
          T({ bob: 0, eye: 'happy', mouth: 'smile' }),
        ],
        holds: [8, 4, 10, 10],
      },
      { name: 'recover', frames: [T({ bob: 1, eye: 'happy', mouth: 'grin' }), T({ bob: 0, eye: 'happy', mouth: 'smile' }), T({ bob: 0, eye: 'open', mouth: 'smile' })], holds: [12, 12, 12] },
    ],
  };
}

// ---------------------------------------------------------------- beetle ----

/**
 * The wind-up beetle (the Clockwork Forge). Rule: its spring snaps and flings
 * him long and low. Rideable (rides.ts, mode run): it runs at one fixed top
 * speed, uphill or down, then its spring uncoils and springs him up.
 * - What: a round tin toy beetle with a verdigris shell edged in brass, an iron
 *   head with big googly eyes and two springy antennae, two red toy wheels,
 *   and a huge brass wind-up key on its back. The exaggerated feature: the key,
 *   turning all the time.
 * - Mood: perky and busy; googly-eyed at him; squashes down with the key
 *   whirring, then SPROING: a coil spring shoots out under it; dizzy-happy
 *   after.
 * - Box: 40 x 32, facing left; head cols 0-13 rows 14-27, shell cols 8-37 rows
 *   10-26, key cols 20-32 rows 0-11, wheels rows 23-30, ground row 31.
 * - Colours: verdigris (shell), brass (trim, key, antennae), plate (head),
 *   red (wheels), plume (spring), ink (eyes): 15 at most. Teal and red on
 *   purpose: it must read on the forge's gold haze.
 * - Read test at 1x: "a wind-up toy beetle".
 */
const BE_W = 40;
const BE_H = 32;
const BEK: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  o: ['plate', 0],
  h: ['brass', 3],
  b: ['brass', 1],
  s: ['plume', 2],
  S: ['plume', 1],
  r: ['red', 3],
};

type BeetlePose = {
  bob?: number;
  eye: Eye;
  mouth: 'smile' | 'o' | 'grin';
  /** Key turn 0-3 (the bow wide, three-quarter, edge-on, three-quarter). */
  key?: number;
  /** Wheel spin 0-1 (the spokes). */
  spin?: number;
  /** The spring out under the body (px of lift; 0 none). */
  spring?: number;
  /** Antennae lean (px). */
  ant?: number;
};

function beetleParts(o: BeetlePose, L: ReturnType<typeof factory>): Parts & { shell: Layer } {
  const sp = o.spring ?? 0;
  const by = (o.bob ?? 0) - sp;
  const k = (o.key ?? 0) % 4;
  const ant = o.ant ?? 0;
  // The wheels: red toy wheels with a hub; they stay on the ground unless the spring lifts the body.
  const wy = 27 - sp;
  const wheels = L('wheels', 'red', 0.8, 1);
  wheels.ellipse(13, wy, 3.6, 3.6).ellipse(30, wy, 3.6, 3.6);
  // The key: a shaft out of the shell top, a bow of two lobes that turns.
  const key = L('key', 'brass', 0.6, 1);
  key.roundRect(25, 6 + by, 2, 6, 0.5);
  // The bow: two lobes joined at the shaft, narrowing as it turns edge-on.
  const lobe = [4, 3, 1.2, 3][k] ?? 4;
  key.ellipse(26 - lobe, 3.5 + by, lobe + 0.6, 3).ellipse(26 + lobe, 3.5 + by, lobe + 0.6, 3);
  // The shell: a round tin dome with a brass skirt.
  const shell = L('shell', 'verdigris', 1, 2).ellipse(23, 20 + by, 15, 11);
  shell.cut(L('cut', 'verdigris', 0).roundRect(0, 25 + by, BE_W, 10, 0));
  const skirt = L('skirt', 'brass', 1.4, 1).roundRect(8, 22 + by, 30, 3.5, 1.5);
  // The head: an iron dome with antennae.
  const hcx = 7;
  const hcy = 20 + by;
  const antL = L('ant', 'brass', 1.5, 0);
  antL.capsule(hcx - 2, hcy - 5, hcx - 5 - ant, hcy - 11, 0.5).capsule(hcx + 2, hcy - 5, hcx + 1 - ant, hcy - 12, 0.5);
  const head = L('head', 'plate', 2, 2).ellipse(hcx, hcy, 6.5, 5.6);
  const layers = [wheels, key, shell, skirt, antL, head];
  if (sp > 0) {
    // The coil spring under the body.
    const spring = L('spring', 'plume', 0.4, 0);
    for (let y = 0; y < sp + 3; y += 2) spring.roundRect(16, 26 - sp + y + (o.bob ?? 0), 10, 1, 0);
    layers.push(spring);
  }
  const patches: Parts['patches'] = [];
  // Antenna knobs, shell seam and rivets, wheel spokes.
  patches.push({ x: hcx - 6 - ant, y: hcy - 13, rows: ['hh'], key: BEK }, { x: hcx - ant, y: hcy - 14, rows: ['hh'], key: BEK });
  patches.push({ x: 22, y: 10 + by, rows: ['o..', 'o..', '.o.', '.o.', '.o.', '..o', '..o', '..o', '..o', '..o', '..o'], key: BEK });
  for (const [x, y] of [
    [14, 15],
    [30, 14],
    [33, 19],
    [12, 20],
  ] as const)
    patches.push({ x, y: y + by, rows: ['h'], key: BEK });
  for (const cx of [13, 30]) patches.push({ x: cx - 1, y: wy - 1, rows: (o.spin ?? 0) === 0 ? ['r.r', '.b.', 'r.r'] : ['.r.', 'rbr', '.r.'], key: BEK });
  // The googly eyes: big white rounds with black pupils (on the dark iron head), the mouth under them.
  const googly: Partial<Record<Eye, readonly string[]>> = { open: ['.WWW.', 'WKKWW', 'WKKWW', '.WWW.'], wide: ['.WWW.', 'WWWWW', 'WWKKW', 'WWKKW', '.WWW.'] };
  const g = googly[o.eye];
  if (g !== undefined) patches.push({ x: hcx - 7, y: hcy - 4, rows: g, key: BEK, keep: true }, { x: hcx - 1, y: hcy - 4, rows: g, key: BEK, keep: true });
  else patches.push(eyeAt(o.eye, hcx - 6, hcy - 3, { ...BEK, o: ['plume', 3] }), eyeAt(o.eye, hcx, hcy - 3, { ...BEK, o: ['plume', 3] }));
  const mouths: Record<BeetlePose['mouth'], readonly string[]> = { smile: ['W...W', '.WWW.'], o: ['.WW.', 'WKKW', '.WW.'], grin: ['WWWWW', 'WKKKW', '.WWW.'] };
  patches.push({ x: hcx - 4, y: hcy + 2, rows: mouths[o.mouth], key: BEK });
  // Whirr lines round the key when it spins fast (wound up).
  if (o.eye === 'squeeze') patches.push({ x: 18, y: 0, rows: ['s......s', '.s....s.'], key: BEK });
  return { layers, patches, shadow: { cx: 22, rx: 15 }, shell };
}

function beetleFrame(o: BeetlePose): Img {
  const p = beetleParts(o, factory(BE_W, BE_H, 0, 0));
  return render(p, BE_W, BE_H, 0, 0, 31, false);
}

function beetleSheet(): CreatureSheet {
  const B = beetleFrame;
  const loop = (eye: Eye): Img[] => [0, 1, 2, 3].map((i) => B({ bob: i === 1 || i === 2 ? 1 : 0, eye, mouth: 'smile', key: i, spin: i % 2, ant: i === 2 ? 1 : 0 }));
  return {
    name: 'creature-beetle',
    points: { feet: 31, mid: 24, actFrom: 8, seat: [18, 9] },
    sets: [
      { name: 'idle', frames: loop('open'), holds: IDLE_HOLDS },
      { name: 'blink', frames: loop('shut'), holds: IDLE_HOLDS },
      { name: 'notice', frames: [B({ bob: -1, eye: 'wide', mouth: 'o', key: 1, ant: -2 }), B({ bob: 0, eye: 'wide', mouth: 'smile', key: 2, ant: -1 })], holds: [6, 30] },
      {
        name: 'act',
        frames: [
          // Wound up: squashed down, the key whirring.
          B({ bob: 2, eye: 'squeeze', mouth: 'o', key: 2, ant: 2 }),
          // SPROING: the spring shoots out under it.
          B({ bob: 0, spring: 7, eye: 'shut', mouth: 'grin', key: 0, ant: -3 }),
          B({ bob: 0, spring: 4, eye: 'happy', mouth: 'grin', key: 1, ant: -1 }),
          B({ bob: 0, eye: 'happy', mouth: 'smile', key: 2 }),
        ],
        holds: [8, 4, 10, 10],
      },
      { name: 'recover', frames: [B({ bob: 1, eye: 'happy', mouth: 'grin', key: 3 }), B({ bob: 0, eye: 'happy', mouth: 'smile', key: 0 }), B({ bob: 0, eye: 'open', mouth: 'smile', key: 1 })], holds: [12, 12, 12] },
    ],
  };
}

export type CreatureSheet = { name: string; sets: FrameSet[]; points: Record<string, unknown> };

/** creature-turtle and creature-beetle (build.ts adds them to creatures.ts's sheets). */
export function creatureSheets5a(): CreatureSheet[] {
  return [turtleSheet(), beetleSheet()];
}

// ----------------------------------------------------------------- rides ----

type RideFrame = { img: Img; seat: [number, number] };
type Sets = { name: string; frames: RideFrame[]; holds: number[] }[];

/** One ride frame of a creature: its parts shifted by (ox, oy) on a w x h canvas, mirrored to face right; the seat on its back. */
function rideFrame<P>(parts: (o: P, L: ReturnType<typeof factory>) => Parts & { shell: Layer }, o: P, w: number, h: number, ox: number, oy: number, feet: number, seatX: number, lift = 0): RideFrame {
  const p = parts(o, factory(w, h, ox, oy));
  const img = render(p, w, h, ox, oy, feet, true);
  const sx = seatX + ox;
  return { img, seat: [w - 1 - sx, topAt(p.shell, sx) - SEAT_ABOVE - lift] };
}

/** The turtle ride (54 x 42; ground row 39): it swims level, flippers stroking; BOOST is one big stroke up; the flick at the end. */
function turtleRideSets(): Sets {
  const W = 54;
  const H = 42;
  const F = (o: TurtlePose, lift = 0): RideFrame => rideFrame(turtleParts, o, W, H, 4, 10, 39, 26, lift);
  return [
    { name: 'mount', frames: [F({ bob: 2, hy: 2, eye: 'wide', mouth: 'o' }), F({ bob: 0, hy: 1, eye: 'happy', mouth: 'grin', stroke: 0 })], holds: [8, 10] },
    { name: 'ride', frames: [0, 1, 2, 3].map((i) => F({ bob: i === 1 ? -1 : i === 3 ? 1 : 0, hy: i === 1 ? 1 : 0, eye: 'open', mouth: i === 2 ? 'grin' : 'smile', stroke: i, bubbles: i === 0 ? 1 : 0 })), holds: [7, 7, 7, 7] },
    { name: 'act', frames: [F({ bob: 1, eye: 'squeeze', mouth: 'o', flip: -1 }), F({ bob: -3, hy: 2, eye: 'happy', mouth: 'grin', flip: 1, bubbles: 2 })], holds: [6, 12] },
    {
      name: 'toss',
      frames: [F({ bob: 1, hy: 1, eye: 'squeeze', mouth: 'o', flip: -1 }), F({ bob: -1, hy: 2, eye: 'shut', mouth: 'grin', flip: 2, bubbles: 2 }, 4), F({ bob: 0, hy: 1, eye: 'happy', mouth: 'grin', flip: 1 }, 10)],
      holds: [7, 4, 14],
    },
  ];
}

/** The beetle ride (48 x 44; ground row 41): it rolls at full speed, wheels spinning, key turning; BOOST is a spring hop; the sproing at the end. */
function beetleRideSets(): Sets {
  const W = 48;
  const H = 44;
  const F = (o: BeetlePose, lift = 0): RideFrame => rideFrame(beetleParts, o, W, H, 4, 10, 41, 18, lift);
  return [
    { name: 'mount', frames: [F({ bob: 2, eye: 'wide', mouth: 'o', key: 1 }), F({ bob: 0, eye: 'happy', mouth: 'grin', key: 2, spin: 1 })], holds: [8, 10] },
    { name: 'ride', frames: [0, 1, 2, 3].map((i) => F({ bob: i % 2 === 1 ? 1 : 0, eye: 'open', mouth: i === 2 ? 'grin' : 'smile', key: i, spin: i % 2, ant: i % 2 === 0 ? 2 : 1 })), holds: [3, 3, 3, 3] },
    { name: 'act', frames: [F({ bob: 2, eye: 'squeeze', mouth: 'o', key: 2, ant: 2 }), F({ bob: 0, spring: 6, eye: 'shut', mouth: 'grin', key: 0, ant: -3 })], holds: [6, 12] },
    {
      name: 'toss',
      frames: [F({ bob: 2, eye: 'squeeze', mouth: 'o', key: 2, ant: 2 }), F({ bob: 0, spring: 8, eye: 'shut', mouth: 'grin', key: 0, ant: -3 }, 4), F({ bob: 0, spring: 4, eye: 'happy', mouth: 'grin', key: 1 }, 10)],
      holds: [7, 4, 14],
    },
  ];
}

export type CreatureRideSheet = { name: string; sets: FrameSet[]; points: Record<string, unknown> };

function rideSheet(name: string, sets: Sets, feet: number, size: [number, number]): CreatureRideSheet {
  const seat = sets.find((s) => s.name === 'ride')?.frames[0]?.seat ?? [0, 0];
  const seats: Record<string, [number, number][]> = {};
  for (const s of sets) seats[s.name] = s.frames.map((f) => f.seat);
  return { name, sets: sets.map((s) => ({ name: s.name, frames: s.frames.map((f) => f.img), holds: s.holds })), points: { seat, seats, feet, size } };
}

/** The ride sheets ride-turtle and ride-beetle. Points as creatureRides.ts: `seat`, `seats`, `feet`, `size`. */
export function creatureRideSheets5a(): CreatureRideSheet[] {
  return [rideSheet('ride-turtle', turtleRideSets(), 39, [54, 42]), rideSheet('ride-beetle', beetleRideSets(), 41, [48, 44])];
}
