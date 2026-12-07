/**
 * The special items (sim RIDES): bomb-like objects with faces that carry the
 * knight further. Third art pass, same rules as bombs.ts.
 *
 * Design (pixel-drawing skill, section 1):
 * - cannon (28 wide): a stubby iron barrel-bomb with a steel muzzle pointing
 *   up and to the right, a lit fuse at the back, and a cocky grin. When he
 *   is inside it puffs its cheeks and its eyes go wide; it fires with a
 *   flash at the muzzle and a recoil.
 * - pad (40 x 32, on the ground): a red trampoline drum with a gold top
 *   plate on two steel coils and a wide smile on its skirt. It squashes,
 *   then throws its plate up on the boing.
 * - cluster (22 wide): a purple bomb carrying five tiny black bomblets like
 *   grapes, each with a dot face; a nervous little smile.
 * - Faces look left, towards the incoming knight. Moods: calm, asleep,
 *   looking up, panic, plus each item's own action frames.
 * - Hanging items keep the bomb box rule: the body centre is (w - 4) / 2 + 1
 *   px above the bottom, so the game hangs them under a balloon like bombs.
 * - Read test at 1x: "a cannon", "a trampoline", "a bunch of bombs".
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { FrameSet } from './sheet';

const KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  y: ['fire', 3],
  o: ['fire', 2],
  f: ['fire', 1],
  s: ['steel', 3],
  S: ['steel', 2],
  k: ['steel', 0],
  m: ['steel', 1],
  R: ['red', 0],
  c: ['red', 3],
  g: ['gold', 2],
  G: ['gold', 0],
  l: ['stone', 2],
  z: ['ink', 3],
  B: ['sky', 1],
  p: ['sky', 3],
};

const SPARKS = [
  ['..y..', '.yWy.', 'yWWWy', '.yWy.', '..y..'],
  ['y...y', '.yoy.', '..W..', '.yoy.', 'y...y'],
  ['.....', '..o..', '.oWo.', '..o..', '.....'],
  ['..y..', 'y.o.y', '.oWo.', 'y.o.y', '..y..'],
];

type Mood = 'calm' | 'sleep' | 'look' | 'panic' | 'puff' | 'blast' | 'grin';

/** Eyes (one eye, used twice) and mouths, typed by hand. L is the closed-eye line. */
const EYES: Record<Mood, readonly string[]> = {
  calm: ['WW', 'KW', 'KW'],
  sleep: ['..', '..', 'LL'],
  look: ['KW', 'KW', 'WW'],
  panic: ['WWW', 'WKW', 'WWW'],
  puff: ['WWW', 'WKW', 'WWW'],
  blast: ['L.L', '.L.', 'L.L'],
  grin: ['LL', 'KW', 'KW'],
};
const MOUTHS: Record<Mood, readonly string[]> = {
  calm: ['L..L', '.LL.'],
  sleep: ['.L.'],
  look: ['RR', 'RR'],
  panic: ['L.L.', '.L.L'],
  puff: ['.RR.', 'RRRR', '.RR.'],
  blast: ['RRRR', 'RRRR'],
  grin: ['...L', 'LLL.'],
};

/** A face looking left at (ex, ey), with cheeks; `line` is the closed-feature tone for this body. */
function facePatches(ex: number, ey: number, mood: Mood, line: Tone): Patch[] {
  const key = { ...KEY, L: line };
  const eye = EYES[mood];
  const ew = eye[0]?.length ?? 2;
  const gap = 2;
  const mouth = MOUTHS[mood];
  const mw = mouth[0]?.length ?? 2;
  const out: Patch[] = [
    { x: ex, y: ey, rows: eye, key },
    { x: ex + ew + gap, y: ey, rows: eye, key },
    { x: Math.round(ex + ew + gap / 2 - mw / 2), y: ey + eye.length + 1, rows: mouth, key },
  ];
  if (mood !== 'panic' && mood !== 'sleep') out.push({ x: ex - 1, y: ey + eye.length, rows: ['c'], key }, { x: ex + 2 * ew + gap, y: ey + eye.length, rows: ['c'], key });
  if (mood === 'panic') out.push({ x: ex + 2 * ew + gap + 2, y: ey - 3, rows: ['.B.', 'BpB', 'BpB', '.B.'], key });
  if (mood === 'puff') out.push({ x: ex - 2, y: ey + eye.length + 1, rows: ['cc'], key }, { x: ex + 2 * ew + gap, y: ey + eye.length + 1, rows: ['cc'], key });
  return out;
}

/** Zz bubbles over a sleeping item, `step` 0-3 up. */
function zz(x: number, y: number, step: number): Patch {
  return { x, y: Math.max(0, y - step), rows: step % 2 === 0 ? ['zzz', '.z.', 'zzz'] : ['zz', 'zz'], key: KEY };
}

// ---------------------------------------------------------------------------
// The cannon

const CANNON_W = 28;
const CANNON_H = 34;
/** The action sheet's frames: tall enough over the body for the shot's flash and smoke and the knight's helmet in the muzzle. */
const CANNON_ACT_H = 48;

/**
 * One cannon frame. `recoil` pushes the body down and left (px); `flash` 0-3
 * draws the muzzle blast; `bob` is a 1 px breath.
 */
function cannonFrame(mood: Mood, spark: number, opts: { bob?: number; recoil?: number; flash?: number; dx?: number; zz?: number; knight?: boolean; steam?: number; h?: number } = {}): Img {
  const w = CANNON_W;
  const h = opts.h ?? CANNON_H;
  const r = (w - 4) / 2 - 1;
  const recoil = opts.recoil ?? 0;
  const cx = w / 2 - 1 - recoil * 0.6 + (opts.dx ?? 0);
  const cy = h - (r + 2) + recoil * 0.4 + (opts.bob ?? 0) * 0.5;
  const body = new Layer('body', w, h, 'iron', 2, 2);
  body.ellipse(cx, cy, r + (opts.bob ?? 0) * 0.4, r - (opts.bob ?? 0) * 0.4);
  // The barrel: a steel tube from the body's centre, up and to the right (about 55 degrees), with a thick muzzle ring.
  const ux = 0.57;
  const uy = -0.82;
  const nx = -uy;
  const ny = ux;
  const len = 13 - recoil * 0.5;
  const hw = 4.2;
  const ex = cx + ux * len;
  const ey = cy + uy * len;
  const barrel = new Layer('barrel', w, h, 'steel', 3, 1);
  barrel.poly([
    [cx + nx * hw, cy + ny * hw],
    [ex + nx * hw, ey + ny * hw],
    [ex - nx * hw, ey - ny * hw],
    [cx - nx * hw, cy - ny * hw],
  ]);
  const muzzle = new Layer('muzzle', w, h, 'steel', 4, 1);
  muzzle.ellipse(ex, ey, 5.2, 3.6);
  const bore = new Layer('bore', w, h, 'bomb', 5, 0, true);
  bore.ellipse(ex + ux * 0.6, ey + uy * 0.6, 3.2, 1.9);
  // Two rivets on the band where the barrel meets the body.
  const patches: Patch[] = [
    { x: Math.round(cx + ux * 5 + nx * 2.5), y: Math.round(cy + uy * 5 + ny * 2.5), rows: ['s'], key: KEY },
    { x: Math.round(cx + ux * 5 - nx * 2.5), y: Math.round(cy + uy * 5 - ny * 2.5), rows: ['s'], key: KEY },
  ];
  // The fuse at the back (upper left), and its spark.
  const fuse = new Layer('fuse', w, h, 'earth', 4, 0);
  const fx = cx - r * 0.55;
  const fy = cy - r * 0.8;
  fuse.capsule(fx, fy, fx - 2, fy - 3, 0.7).capsule(fx - 2, fy - 3, fx - 4, fy - 3.5, 0.7);
  patches.push({ x: Math.round(fx - 4) - 2, y: Math.round(fy - 4.5) - 2, rows: SPARKS[spark % 4] ?? ['y'], key: KEY });
  // A glossy highlight on the upper left of the body.
  patches.push({ x: Math.round(cx - r * 0.62), y: Math.round(cy - r * 0.45), rows: ['.ss', 's..', 's..'], key: KEY });
  // The face, low on the body, looking left.
  patches.push(...facePatches(Math.round(cx - r * 0.75), Math.round(cy - 1), mood, ['ink', 0]));
  if (opts.zz !== undefined) patches.push(zz(1, Math.round(cy - r - 2), opts.zz));
  // He is inside: his helmet and plume peek out of the muzzle, so it reads as "the knight is in the cannon".
  if (opts.knight === true) patches.push({ x: Math.round(ex) - 3, y: Math.round(ey) - 6, rows: ['..RR..', '.RcR..', '.kkkk.', 'kSSSSk', 'kSKKSk', 'kSSSSk'], key: KEY });
  // Steam from the burning fuse while he waits: puffs rising, `steam` 0-3 steps up.
  if (opts.steam !== undefined) {
    const sy = Math.round(fy - 9 - opts.steam * 2);
    patches.push({ x: Math.round(fx - 7), y: Math.max(0, sy), rows: opts.steam % 2 === 0 ? ['.ll.', 'llll', '.ll.'] : ['.l.', 'lll', '.l.'], key: KEY });
    patches.push({ x: Math.round(fx - 2), y: Math.max(0, sy - 4), rows: ['l.', '.l'], key: KEY });
  }
  // The muzzle blast: fire puffs growing out along the barrel, then smoke.
  const flash = opts.flash ?? 0;
  if (flash > 0) {
    const shapes = [
      ['...l...', '..lll..', '.lll.l.', '..lll..', '...l...'],
      ['..f.f..', '.oyyyo.', 'foyWyof', '.oyWyo.', 'foyyyof', '.oyyyo.', '..f.f..'],
      ['...f.f...', '..oyyyo..', '.oyyWyyo.', 'foyWWWyof', '.oyyWyyo.', 'foyyyyyof', '..oyyyo..', '...f.f...'],
      ['....f....', '..ffoff..', '.foyyyof.', 'foyyWyyof', 'foyWWWyof', 'foyyWyyof', '.foyyyof.', '..ffoff..', '....f....'],
    ];
    const shape = shapes[Math.min(flash, 4) - 1] ?? ['y'];
    patches.push({ x: Math.round(ex + ux * 5) - Math.floor((shape[0]?.length ?? 1) / 2), y: Math.max(0, Math.round(ey + uy * 5) - Math.floor(shape.length / 2)), rows: shape, key: KEY });
  }
  return compose({ w, h, layers: [body, barrel, muzzle, bore, fuse], patches, shadow: { cx, y: h - 1, rx: r * 0.9 } });
}

function cannonAnims(): FrameSet[] {
  const C = cannonFrame;
  return [
    { name: 'idle', frames: [C('grin', 0), C('grin', 1), C('grin', 2, { bob: 1 }), C('calm', 3, { bob: 1 }), C('grin', 0)], holds: [8, 7, 7, 8, 6] },
    { name: 'sleep', frames: [0, 1, 2, 3].map((i) => C('sleep', 2, { bob: i % 2, zz: i })), holds: [16, 16, 16, 16] },
    { name: 'look', frames: [C('look', 0), C('look', 2, { bob: 1 })], holds: [10, 10] },
    { name: 'panic', frames: [0, 1, 2, 3].map((i) => C('panic', i, { dx: i % 2 === 0 ? -1 : 1 })), holds: [3, 3, 3, 3] },
    // He is inside: the cheeks puff, it trembles with the fuse burning down (the game plays the bigger ride-cannon-act).
    { name: 'hold', frames: [C('puff', 0, { bob: 1, knight: true }), C('puff', 1, { dx: 1, knight: true }), C('puff', 2, { bob: 1, knight: true }), C('puff', 3, { dx: -1, knight: true })], holds: [3, 3, 3, 3] },
    // The shot: a flash at the muzzle and a recoil, then it settles with a grin.
    {
      name: 'fire',
      frames: [C('blast', 0, { recoil: 3, flash: 2 }), C('blast', 1, { recoil: 2, flash: 2 }), C('grin', 2, { recoil: 1, flash: 1 }), C('grin', 3, { bob: -1 }), C('grin', 0)],
      holds: [3, 3, 4, 6, 10],
    },
  ];
}

/**
 * The cannon's action frames, bigger so they read at phone zoom: his helmet
 * in the muzzle, a big tremble and steam while the fuse burns; then a large
 * muzzle flash with smoke, a hard recoil, and a grin. Same width and body
 * place as the main sheet, taller.
 */
function cannonActAnims(): FrameSet[] {
  const h = CANNON_ACT_H;
  const C = (mood: Mood, spark: number, o: Parameters<typeof cannonFrame>[2] = {}): Img => cannonFrame(mood, spark, { ...o, h });
  return [
    {
      name: 'hold',
      frames: [C('puff', 0, { bob: 2, knight: true, steam: 0 }), C('puff', 1, { dx: 2, knight: true, steam: 1 }), C('puff', 2, { bob: -1, knight: true, steam: 2 }), C('puff', 3, { dx: -2, knight: true, steam: 3 })],
      holds: [3, 3, 3, 3],
    },
    {
      name: 'fire',
      frames: [C('blast', 0, { recoil: 4, flash: 4, bob: 2 }), C('blast', 1, { recoil: 3, flash: 3 }), C('blast', 2, { recoil: 2, flash: 2, bob: -2 }), C('grin', 3, { recoil: 1, flash: 1 }), C('grin', 0, { bob: -1 }), C('grin', 1)],
      holds: [3, 3, 3, 4, 6, 10],
    },
  ];
}

// ---------------------------------------------------------------------------
// The spring pad

const PAD_W = 40;
const PAD_H = 20;
/** The action sheet's frames: tall enough for the plate thrown high on long coils. */
const PAD_ACT_H = 32;

/**
 * One pad frame: a red drum skirt on the ground, two steel coils, and a gold
 * plate `lift` px over the skirt (2 at rest, 0 squashed, 5 thrown up).
 */
function padFrame(mood: Mood, lift: number, opts: { zz?: number; dx?: number; squash?: number; h?: number } = {}): Img {
  const w = PAD_W;
  const h = opts.h ?? PAD_H;
  const dx = opts.dx ?? 0;
  // A squash flattens the skirt and bulges it out to the sides (px).
  const sq = opts.squash ?? 0;
  const skirtH = 9 - sq;
  const skirt = new Layer('skirt', w, h, 'red', 2, 1);
  skirt.roundRect(3 + dx - sq, h - 1 - skirtH, w - 6 + 2 * sq, skirtH, 2);
  const plate = new Layer('plate', w, h, 'gold', 3, 1);
  const py = h - 1 - skirtH - lift - 3;
  plate.roundRect(1 + dx, py, w - 2, 3, 1.5);
  const patches: Patch[] = [];
  // The coils between the skirt and the plate: steel zigzags, one turn per 2 px of lift.
  for (const cxc of [10, w - 12]) {
    const rows: string[] = [];
    for (let i = 0; i < lift; i++) rows.push(i % 2 === 0 ? 'kSSk' : '.mm.');
    if (rows.length > 0) patches.push({ x: cxc + dx, y: py + 3, rows, key: KEY });
  }
  // Studs along the skirt's lower edge, and a light line along the plate.
  for (let x = 6; x < w - 6; x += 6) patches.push({ x: x + dx, y: h - 3, rows: ['G'], key: KEY });
  // Dust kicked out at both sides on a hard squash.
  if (sq >= 3) patches.push({ x: 0, y: h - 4, rows: ['.l', 'll'], key: KEY }, { x: w - 2, y: h - 4, rows: ['l.', 'll'], key: KEY });
  patches.push({ x: 4 + dx, y: py, rows: ['g'.repeat(w - 12)], key: { g: ['gold', 3] } });
  // The face on the skirt, looking left; a wide smile at rest.
  const smile = mood === 'calm' || mood === 'grin';
  const face = facePatches(13 + dx, h - skirtH, mood, ['ink', 0]);
  // At rest the pad has its own wide smile instead of the small mouth.
  if (smile) face.splice(2, 1);
  patches.push(...face);
  if (smile) patches.push({ x: 12 + dx, y: h - 5 + Math.round(sq / 2), rows: ['K....K', '.KKKK.'], key: KEY });
  if (opts.zz !== undefined) patches.push(zz(w - 6, Math.max(0, py - 4), opts.zz));
  return compose({ w, h, layers: [skirt, plate], patches, shadow: { cx: w / 2 - 1, y: h - 1, rx: w / 2 - 3 } });
}

function padAnims(): FrameSet[] {
  const P = padFrame;
  return [
    { name: 'idle', frames: [P('calm', 3), P('calm', 4), P('calm', 3), P('calm', 2)], holds: [10, 8, 8, 10] },
    { name: 'sleep', frames: [0, 1, 2, 3].map((i) => P('sleep', i % 2 === 0 ? 3 : 2, { zz: i })), holds: [16, 16, 16, 16] },
    { name: 'look', frames: [P('look', 3), P('look', 4)], holds: [10, 10] },
    { name: 'panic', frames: [0, 1, 2, 3].map((i) => P('panic', 3, { dx: i % 2 === 0 ? -1 : 1 })), holds: [3, 3, 3, 3] },
    // He lands: squashed flat, then the plate flies up on long coils, then it wobbles to rest.
    {
      name: 'boing',
      frames: [P('puff', 0, { squash: 2 }), P('puff', 0, { squash: 3 }), P('blast', 7), P('grin', 5), P('grin', 2), P('grin', 4), P('calm', 3)],
      holds: [3, 2, 4, 4, 4, 5, 8],
    },
  ];
}

/** The pad's boing, bigger for phone zoom: a hard squash that bulges the skirt and kicks dust, the plate thrown high on long coils. */
function padActAnims(): FrameSet[] {
  const h = PAD_ACT_H;
  const P = (mood: Mood, lift: number, o: Parameters<typeof padFrame>[2] = {}): Img => padFrame(mood, lift, { ...o, h });
  return [
    {
      name: 'boing',
      frames: [P('puff', 0, { squash: 2 }), P('blast', 0, { squash: 4 }), P('blast', 16), P('grin', 12), P('grin', 6), P('grin', 1, { squash: 2 }), P('grin', 5), P('calm', 3)],
      holds: [2, 4, 3, 3, 4, 4, 5, 8],
    },
  ];
}

/** The cluster's bomblets: a tiny black bomb (7 x 9) with a dot face and a spark, typed by hand; idle and the pop squash. */
const BOMBLET: Record<string, readonly string[]> = {
  a: ['....y..', '...K...', '.KKKK..', 'KkkkkK.', 'KWkWkK.', 'KkkkkK.', 'KkKKkK.', '.KKKK..', '.......'],
  b: ['...y...', '...K...', '.KKKK..', 'KkkkkK.', 'KWkWkK.', 'KkkkkK.', 'KkkkkK.', '.KKKK..', '.......'],
  pop: ['.......', '...y...', '.......', '.KKKKK.', 'KkWkWkK', 'KkkKkkK', '.KKKKK.', '.......', '.......'],
};
const BOMBLET_KEY: Readonly<Record<string, Tone>> = { K: ['ink', 0], k: ['bomb', 2], W: ['ink', 2], y: ['fire', 3] };

function bombletAnims(): FrameSet[] {
  const F = (rows: readonly string[]): Img => compose({ w: 7, h: 9, layers: [], patches: [{ x: 0, y: 0, rows, key: BOMBLET_KEY }] });
  return [
    { name: 'idle', frames: [F(BOMBLET.a ?? []), F(BOMBLET.b ?? [])], holds: [5, 5] },
    { name: 'pop', frames: [F(BOMBLET.pop ?? [])], holds: [4] },
  ];
}

// ---------------------------------------------------------------------------
// The cluster bomb

const CLUSTER_W = 22;
const CLUSTER_H = 28;

/** The five bomblets on its shoulders: centre offsets from the body centre (px). */
const BOMBLETS: readonly (readonly [number, number])[] = [
  [-7, -6],
  [-3, -9],
  [2, -10],
  [7, -7],
  [9, -2],
];

/** One cluster frame: `left` bomblets still on it (they burst off one by one in the game, not in the sprite). */
function clusterFrame(mood: Mood, spark: number, opts: { bob?: number; dx?: number; zz?: number } = {}): Img {
  const w = CLUSTER_W;
  const h = CLUSTER_H;
  const r = (w - 4) / 2 - 1;
  const bob = opts.bob ?? 0;
  const cx = w / 2 - 1 + (opts.dx ?? 0);
  const cy = h - (r + 2) + bob * 0.5;
  const body = new Layer('body', w, h, 'purple', 2, 1);
  body.ellipse(cx, cy, r + bob * 0.4, r - bob * 0.4);
  const layers: Layer[] = [body];
  const patches: Patch[] = [];
  BOMBLETS.forEach(([bx, by], i) => {
    const b = new Layer(`bomblet${i}`, w, h, 'bomb', 3 + (i % 2), 1);
    b.ellipse(cx + bx, cy + by + bob * 0.3, 2.6, 2.6);
    layers.push(b);
    // A dot face on each bomblet, looking left.
    patches.push({ x: Math.round(cx + bx - 1.5), y: Math.round(cy + by + bob * 0.3 - 0.5), rows: ['W.W'], key: KEY });
  });
  // The fuse from the top bomblet, and its spark.
  const fuse = new Layer('fuse', w, h, 'earth', 5, 0);
  const fx = cx + 2;
  const fy = cy - 12.5;
  fuse.capsule(fx, fy, fx + 2, fy - 2.5, 0.6);
  layers.push(fuse);
  patches.push({ x: Math.round(fx + 2) - 2, y: Math.max(0, Math.round(fy - 3.5) - 2), rows: SPARKS[spark % 4] ?? ['y'], key: KEY });
  patches.push({ x: Math.round(cx - r * 0.7), y: Math.round(cy - r * 0.1), rows: ['.s', 's.'], key: { s: ['purple', 3] } });
  patches.push(...facePatches(Math.round(cx - r * 0.6), Math.round(cy - 1), mood, ['ink', 0]));
  if (opts.zz !== undefined) patches.push(zz(0, Math.round(cy - r - 4), opts.zz));
  return compose({ w, h, layers, patches, shadow: { cx, y: h - 1, rx: r * 0.9 } });
}

function clusterAnims(): FrameSet[] {
  const C = clusterFrame;
  return [
    { name: 'idle', frames: [C('calm', 0), C('calm', 1), C('calm', 2, { bob: 1 }), C('grin', 3, { bob: 1 }), C('calm', 0, { bob: -0.5 })], holds: [7, 6, 6, 7, 6] },
    { name: 'sleep', frames: [0, 1, 2, 3].map((i) => C('sleep', 2, { bob: i % 2, zz: i })), holds: [16, 16, 16, 16] },
    { name: 'look', frames: [C('look', 0), C('look', 2, { bob: 1 })], holds: [10, 10] },
    { name: 'panic', frames: [0, 1, 2, 3].map((i) => C('panic', i, { dx: i % 2 === 0 ? -1 : 1 })), holds: [3, 3, 3, 3] },
  ];
}

/** Every special item's sheet: name and animations. */
export function rideSheets(): { name: string; sets: FrameSet[] }[] {
  return [
    { name: 'ride-cannon', sets: cannonAnims() },
    { name: 'ride-pad', sets: padAnims() },
    { name: 'ride-cluster', sets: clusterAnims() },
    { name: 'ride-cannon-act', sets: cannonActAnims() },
    { name: 'ride-pad-act', sets: padActAnims() },
    { name: 'ride-bomblet', sets: bombletAnims() },
  ];
}
