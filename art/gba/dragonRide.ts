/**
 * The big friendly dragon of the dragon ride (sim dragonRide.ts). Same rules
 * as sky.ts: masses from shapes, the face typed by hand.
 *
 * Design (pixel-drawing skill, section 1):
 * - What: a big round purple dragon, side-on, with wide pink bat wings, a
 *   gold belly, two stubby gold horns, a fat snout, and a curly tail with a
 *   gold spade. The exaggerated feature: the huge round head with a giant
 *   eye and a wide smile, on a small round body.
 * - Mood: cheerful and dozy while it cruises (looking left, towards the
 *   incoming knight), delighted when it notices him, a happy grin while he
 *   rides, a fierce grin for the fire dash, eyes shut in a joyful roar at
 *   the toss.
 * - Box: 64 x 44 px (8 x 5.5 m, the knight is 24 px). Facing right: tail
 *   cols 0-18, body cols 15-39 rows 18-36, head cols 38-63 rows 4-23,
 *   wings rows 0-41 by the beat. The cruise frames are the same drawing
 *   mirrored (masks mirrored before the light pass, so light stays upper left).
 * - Colours: purple (body, far wing), pig pink (wing skin), gold (belly,
 *   horns, spade), ink (eye), red (mouth, cheek): 13 colours.
 * - Read test at 1x: "a cute purple dragon flying".
 * The knight's seat (sheet point `seat`) is where the game puts his centre
 * in the ride; his mount pose holds the horns. The `-front` sheet holds the
 * near horn only, drawn over him, so his mittens sit behind it.
 */
import { Img, hex } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import { GBA } from './style';
import type { FrameSet } from './sheet';

const W = 64;
const H = 44;
/** The knight's centre on its back, facing right (his 24 x 24 frame centre is 12, 13). */
export const DRAGON_SEAT: readonly [number, number] = [30, 10];

const KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  k: ['purple', 0],
  W: ['ink', 2],
  R: ['red', 1],
  r: ['red', 3],
  c: ['red', 3],
  m: ['purple', 1],
  g: ['gold', 1],
  y: ['fire', 3],
  o: ['fire', 2],
};

type Eye = 'open' | 'blink' | 'happy' | 'wide' | 'shut' | 'fierce';
type Mouth = 'smile' | 'grin' | 'roar';

const EYES: Record<Eye, { dx: number; dy: number; rows: readonly string[] }> = {
  open: { dx: 0, dy: 0, rows: ['.KKK.', 'KWWKK', 'KWKKK', 'KKKKK', 'KKKKW', '.KKK.'] },
  blink: { dx: 0, dy: 3, rows: ['.KKK.', 'K...K'] },
  happy: { dx: 0, dy: 2, rows: ['.KKK.', 'K...K', 'K...K'] },
  wide: { dx: -1, dy: -1, rows: ['.KKKK.', 'KWWKKK', 'KWWKKK', 'KKKKKK', 'KKKKKK', 'KKKKKW', '.KKKK.'] },
  shut: { dx: 0, dy: 2, rows: ['K...K', '.KKK.'] },
  fierce: { dx: 0, dy: 0, rows: ['KKK..', 'KKKKK', 'KWWKK', 'KWKKK', '.KKK.'] },
};

const MOUTHS: Record<Mouth, { x: number; y: number; rows: readonly string[] }> = {
  smile: { x: 51, y: 18, rows: ['K.......', '.KKKKKKK'] },
  grin: { x: 51, y: 18, rows: ['K........', '.KKKKKKKK', '.KWRRRRK.', '..KKKKK..'] },
  roar: { x: 50, y: 17, rows: ['K.........', 'KKKKKKKKKK', 'KWRRRRRRK.', 'KRRrrRRK..', '.KRRRRK...', '..KKKK....'] },
};

/** The near wing by beat: -1 up, 0 out, 1 down, 2 swept back (the dash). Points of the skin, then the arm along its leading edge. */
const WINGS: Record<number, { skin: readonly (readonly [number, number])[]; arm: readonly (readonly [number, number])[] }> = {
  [-1]: {
    skin: [[26, 23], [31, 20], [31, 10], [25, 1], [18, 0], [16, 4], [19, 7], [17, 11], [21, 13], [20, 17], [23, 19]],
    arm: [[30, 21], [30, 10], [24, 2], [18, 1]],
  },
  0: {
    skin: [[25, 24], [31, 21], [25, 14], [13, 9], [4, 10], [7, 14], [10, 15], [11, 19], [16, 19], [18, 22], [22, 23]],
    arm: [[30, 21], [24, 14], [13, 10], [5, 11]],
  },
  1: {
    skin: [[25, 23], [32, 22], [31, 31], [26, 41], [20, 42], [22, 37], [18, 35], [21, 31], [19, 28], [22, 26]],
    arm: [[31, 22], [31, 31], [26, 40], [21, 41]],
  },
  2: {
    skin: [[25, 24], [31, 21], [22, 17], [8, 17], [1, 20], [6, 22], [10, 22], [13, 25], [18, 24]],
    arm: [[30, 21], [22, 17], [9, 17], [2, 20]],
  },
};

type Opts = {
  wing: number;
  eye: Eye;
  mouth: Mouth;
  /** Body bob (px, down positive); the head follows a frame late through headLag, the tail through tailLag. */
  bob?: number;
  headLag?: number;
  tailLag?: number;
  /** Head lifted for the roar (px, up negative). */
  headUp?: number;
  /** Only the parts in front of the rider (the near horn). */
  front?: boolean;
  /** Facing left (the cruise): the masks and patches mirrored. */
  left?: boolean;
  /** Red Dragon Day's palette: a red body, fire-orange wing skin, the gold kept. */
  red?: boolean;
};

/** The red dragon's keys: the body letters in red; the mouth in deep fire so it still reads inside a red head. */
const KEY_RED: Readonly<Record<string, Tone>> = { ...KEY, k: ['red', 0], m: ['red', 1], R: ['fire', 0], r: ['fire', 2], c: ['fire', 3] };

function mirrorLayer(l: Layer): Layer {
  const out = new Layer(l.name, l.w, l.h, l.ramp, l.z, l.band, l.noOutline);
  for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) if (l.has(x, y)) out.set(l.w - 1 - x, y);
  return out;
}

function mirrorPatch(p: Patch): Patch {
  const w = p.rows[0]?.length ?? 0;
  return { x: W - p.x - w, y: p.y, rows: p.rows.map((r) => [...r].reverse().join('')), key: p.key };
}

/** A 1 px line in one tone, drawn over a composed frame (wing bones). */
function line(img: Img, a: readonly [number, number], b: readonly [number, number], tone: Tone, left: boolean): void {
  const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1);
  for (let i = 0; i <= n; i++) {
    const x = Math.round(a[0] + ((b[0] - a[0]) * i) / n);
    const y = Math.round(a[1] + ((b[1] - a[1]) * i) / n);
    const xx = left ? W - 1 - x : x;
    if (img.opaque(xx, y)) img.set(xx, y, hex(GBA[tone[0]][tone[1]] ?? '#ff00ff'));
  }
}

export function dragonFrame(o: Opts): Img {
  const P = o.red === true ? 'red' : 'purple';
  const S = o.red === true ? 'fire' : 'pig';
  const K = o.red === true ? KEY_RED : KEY;
  const by = o.bob ?? 0;
  const hb = (o.headLag ?? by) + (o.headUp ?? 0);
  const tl = o.tailLag ?? by;
  const wing = WINGS[o.wing] ?? WINGS[0];
  if (wing === undefined) throw new Error('no wing');
  const shift = (pts: readonly (readonly [number, number])[], dx: number, dy: number): [number, number][] => pts.map(([x, y]) => [x + dx, y + dy]);
  // Far wing: the same beat, behind the body, up and to the right, in the darker purple.
  const far = new Layer('far', W, H, P, 1, 1).poly(shift(wing.skin, 5, -3 + by));
  const tail = new Layer('tail', W, H, P, 2, 1);
  tail.capsule(19, 29 + by, 10, 32 + tl, 3.2);
  tail.capsule(10, 32 + tl, 4, 28 + tl, 2.2);
  const spade = new Layer('spade', W, H, 'gold', 2.5, 1).poly([
    [0, 28 + tl],
    [2, 21 + tl],
    [6, 25 + tl],
    [4, 28 + tl],
  ]);
  const legs = new Layer('legs', W, H, P, 2.8, 1);
  legs.capsule(21, 32 + by, 16, 36 + by, 2.3);
  legs.capsule(32, 33 + by, 28, 38 + by, 2.3);
  const body = new Layer('body', W, H, P, 3, 2).ellipse(27, 27 + by, 12.5, 8.5);
  const neck = new Layer('neck', W, H, P, 3.5, 1).capsule(34, 25 + by, 41, 18 + hb, 6);
  // The belly: the lower part of the body, a crescent along its underside.
  const belly = new Layer('belly', W, H, 'gold', 4, 1).ellipse(29, 32 + by, 11, 5.5);
  for (let i = 0; i < belly.mask.length; i++) if (body.mask[i] !== 1) belly.mask[i] = 0;
  const hornB = new Layer('hornB', W, H, 'gold', 4.6, 1).capsule(46, 5 + hb, 42, 0.5 + hb, 1.6);
  const skin = new Layer('skin', W, H, S, 4.8, 1).poly(shift(wing.skin, 0, by));
  const arm = new Layer('arm', W, H, P, 4.9, 0);
  for (let i = 1; i < wing.arm.length; i++) {
    const a = wing.arm[i - 1];
    const b = wing.arm[i];
    if (a !== undefined && b !== undefined) arm.capsule(a[0], a[1] + by, b[0], b[1] + by, 1.3);
  }
  const head = new Layer('head', W, H, P, 5, 2);
  head.ellipse(47, 12.5 + hb, 10.5, 9.5);
  head.ellipse(55.5, 16.5 + hb, 6.5, 5);
  const hornF = new Layer('hornF', W, H, 'gold', 6, 1).capsule(42, 8.5 + hb, 37.5, 5.5 + hb, 1.7);
  let layers: Layer[] = o.front === true ? [hornF] : [far, tail, spade, legs, body, neck, belly, hornB, skin, arm, head, hornF];
  const patches: Patch[] = [];
  if (o.front !== true) {
    const e = EYES[o.eye];
    patches.push({ x: 47 + e.dx, y: 7 + hb + e.dy, rows: e.rows, key: K });
    if (o.eye !== 'shut') patches.push({ x: 44, y: 14 + hb, rows: ['cc'], key: K });
    // The nostril and a light mark on the snout.
    patches.push({ x: 59, y: 14 + hb, rows: ['K'], key: K });
    const m = MOUTHS[o.mouth];
    patches.push({ x: m.x, y: m.y + hb, rows: m.rows, key: K });
    // Belly scales: two shade marks; two little gold bumps on the tail.
    patches.push({ x: 25, y: 32 + by, rows: ['g....g....g'], key: K });
    patches.push({ x: 12, y: 28 + tl, rows: ['.g', 'gg'], key: K });
  }
  if (o.left === true) {
    layers = layers.map(mirrorLayer);
    for (let i = 0; i < patches.length; i++) patches[i] = mirrorPatch(patches[i] as Patch);
  }
  const img = compose({ w: W, h: H, layers, patches });
  if (o.front !== true) {
    // The wing bones: from the elbow (the arm's second point) out to the trailing edge.
    const elbow = wing.arm[1] ?? [0, 0];
    const tips = wing.skin.filter((_, i) => i >= 5 && i % 2 === 1);
    for (const t of tips.slice(0, 3)) line(img, [elbow[0], elbow[1] + by], [t[0], t[1] + by], [P, 1], o.left === true);
  }
  return img;
}

/** The fire breath of the dash, pointing right: a cone of flame widening from the mouth with licking tongues. `k` 0 a spurt, 1 a full jet, 2 the tongues shifted (a flicker). */
function fireFrame(k: number): Img {
  const w = 40;
  const h = 18;
  const outer = new Layer('outer', w, h, 'fire', 1, 1);
  const core = new Layer('core', w, h, 'cinder', 2, 0, true);
  const len = k === 0 ? 20 : 34;
  const flick = k === 2 ? 2 : 0;
  outer.poly([
    [1, 7.5],
    [len * 0.5, 5],
    [len, 3],
    [len + 4, 9],
    [len, 15],
    [len * 0.5, 13],
    [1, 10.5],
  ]);
  // Tongues licking off the cone, moved along it on the flicker frame.
  outer.ellipse(len * 0.4 + flick, 4.5, 3, 2.2);
  outer.ellipse(len * 0.72 - flick, 2.8, 3.4, 2.4);
  outer.ellipse(len * 0.6 + flick, 14.2, 3, 2.2);
  outer.ellipse(len - 1, 9, 5, 5.5);
  core.poly([
    [2, 8.5],
    [len * 0.6, 7],
    [len + 1, 9],
    [len * 0.6, 11],
    [2, 9.5],
  ]);
  core.ellipse(len - 2, 9, 2.6, 3);
  const patches: Patch[] = k === 0 ? [] : [{ x: len - 6 + flick, y: 1, rows: ['.y.', 'yoy', '.y.'], key: KEY }, { x: len * 0.5 - flick, y: 15, rows: ['o.', '.y'], key: KEY }];
  return compose({ w, h, layers: [outer, core], patches });
}

/**
 * The breath (a breathed bomb under the ride), pointing down and forward at about 50 degrees: a short cone of flame
 * from the mouth at the top left, 24 px at full length, with tongues. `k` 0 a spurt, 1 the full cone, 2 the tongues
 * shifted (a flicker). The dotted trail from its tip to the bomb is drawn in the scene.
 */
function breathFrame(k: number): Img {
  const w = 28;
  const h = 28;
  const outer = new Layer('outer', w, h, 'fire', 1, 1);
  const core = new Layer('core', w, h, 'cinder', 2, 0, true);
  const len = k === 0 ? 14 : 22;
  const flick = k === 2 ? 1.5 : 0;
  // Along the axis (a) and across it (o), from the mouth at (2, 2).
  const dx = 0.64;
  const dy = 0.77;
  const P = (a: number, o: number): [number, number] => [2 + a * dx - o * dy, 2 + a * dy + o * dx];
  outer.poly([P(0, -1.6), P(len * 0.5, -3.4), P(len, -4.6), P(len + 3.5, 0), P(len, 4.6), P(len * 0.5, 3.4), P(0, 1.6)]);
  // Tongues licking off the cone, moved along it on the flicker frame.
  const [t1x, t1y] = P(len * 0.45 + flick, -3.6);
  const [t2x, t2y] = P(len * 0.7 - flick, 4);
  const [t3x, t3y] = P(len - 0.5, 0);
  outer.ellipse(t1x, t1y, 2.2, 2.2);
  outer.ellipse(t2x, t2y, 2.4, 2.4);
  outer.ellipse(t3x, t3y, 4.2, 4.2);
  core.poly([P(0.5, -0.8), P(len * 0.6, -1.6), P(len + 0.5, 0), P(len * 0.6, 1.6), P(0.5, 0.8)]);
  const [cx, cy] = P(len - 1.5, 0);
  core.ellipse(cx, cy, 2.2, 2.2);
  const [sx, sy] = P(len - 4 + flick, -5.5);
  const patches: Patch[] = k === 0 ? [] : [{ x: Math.round(sx), y: Math.round(sy), rows: ['.y.', 'yoy', '.y.'], key: KEY }];
  return compose({ w, h, layers: [outer, core], patches });
}

/** The beat of a flap cycle: up, out, down, out, with the body bobbing against the wings and the head and tail a frame late. */
const BEAT = [
  { wing: -1, bob: 1, headLag: 0, tailLag: -1 },
  { wing: 0, bob: 0, headLag: 1, tailLag: 1 },
  { wing: 1, bob: -1, headLag: 0, tailLag: 1 },
  { wing: 0, bob: 0, headLag: -1, tailLag: -1 },
] as const;
const BEAT_HOLDS = [7, 5, 7, 5];

export function dragonSheets(red = false): { name: string; sets: FrameSet[] }[] {
  const D = (o: Opts): Img => dragonFrame({ ...o, red });
  const cycle = (eye: Eye, mouth: Mouth, extra: Partial<Opts> = {}): Img[] => BEAT.map((b) => D({ ...b, eye, mouth, ...extra }));
  const rideBody = (front: boolean): FrameSet[] => [
    // Carrying him: a happy grin, the flap a little quicker.
    { name: 'ride', frames: cycle('happy', 'grin', { front }), holds: [5, 4, 5, 4] },
    // The breath (a bomb below set off): the mouth open in a roar, the flap unchanged, a fierce look down.
    { name: 'breathe', frames: cycle('fierce', 'roar', { front }), holds: [5, 4, 5, 4] },
    // The fire dash: wings swept back, a fierce grin, roaring fire.
    { name: 'dash', frames: [D({ wing: 2, bob: 0, eye: 'fierce', mouth: 'roar', front }), D({ wing: 2, bob: 1, headLag: 0, eye: 'fierce', mouth: 'roar', front })], holds: [4, 4] },
    // The toss: a dip (head down, wings down), then head up in a joyful roar, wings high, and a hold.
    {
      name: 'toss',
      frames: [D({ wing: 1, bob: 1, headUp: 2, eye: 'happy', mouth: 'grin', front }), D({ wing: -1, bob: -1, headUp: -3, eye: 'shut', mouth: 'roar', front }), D({ wing: -1, bob: -1, headUp: -3, tailLag: 1, eye: 'shut', mouth: 'roar', front }), D({ wing: 0, bob: 0, headUp: -1, eye: 'happy', mouth: 'grin', front })],
      holds: [6, 8, 14, 8],
    },
  ];
  const sheets = [
    {
      name: 'dragon-ride',
      sets: [
        // Cruising toward the launch, dozy and content.
        { name: 'fly', frames: cycle('open', 'smile', { left: true }), holds: BEAT_HOLDS },
        { name: 'blink', frames: cycle('blink', 'smile', { left: true }), holds: BEAT_HOLDS },
        // It sees him coming: eyes wide, a big grin, a quick flap.
        { name: 'notice', frames: [D({ ...BEAT[0], eye: 'wide', mouth: 'grin', left: true }), D({ ...BEAT[2], eye: 'wide', mouth: 'grin', left: true })], holds: [5, 5] },
        ...rideBody(false),
      ],
    },
    { name: 'dragon-ride-front', sets: rideBody(true) },
    {
      name: 'dragon-fire',
      sets: [
        { name: 'a', frames: [fireFrame(0), fireFrame(1), fireFrame(2), fireFrame(1)], holds: [3, 4, 3, 4] },
        { name: 'down', frames: [breathFrame(0), breathFrame(1), breathFrame(2), breathFrame(1)], holds: [3, 4, 3, 4] },
      ],
    },
  ];
  // The red dragon (Red Dragon Day): the same frames in red, as dragon-ride-red and dragon-ride-red-front; the fire is shared.
  return red ? sheets.filter((s) => s.name !== 'dragon-fire').map((s) => ({ ...s, name: s.name.replace('dragon-ride', 'dragon-ride-red') })) : sheets;
}
