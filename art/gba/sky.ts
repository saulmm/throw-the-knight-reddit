/**
 * The sky bombs (sim SKY): things worth hitting high in the air. Same rules
 * as bombs.ts and rides.ts: masses from shapes, faces typed by hand.
 *
 * Design (pixel-drawing skill, section 1):
 * - gull (32 x 30): a plump white gull with a huge round head, an orange
 *   beak, grey wings, and a lit black bomb clutched in its gold feet. The
 *   exaggerated feature: the head and body are one round ball. Mood: dozy
 *   while gliding, startled awake (eyes wide, a feather pops up), panic
 *   (beak open, flapping hard, sweat), singed after the blast (sooty, dizzy).
 *   Rows 3-19 bird, 17-29 bomb.
 * - mine (26 x 34): a round red sky mine with steel spikes, kept up by a
 *   little gold propeller on its head. The feature: the spikes and the
 *   spinning propeller. Mood: asleep, wakes with angry brows and a grin,
 *   panics; a flash just before it blows. Rows 0-6 propeller, 7-30 body.
 * - cloud (56 x 30): a fat grey storm cloud with a grumpy face and a little
 *   crackle of lightning under it. The feature: the scowl. Mood: dozing,
 *   wakes with brows down, a crackle; the zap: it lights up white and gold.
 * - bolt (48 x 20): the zap's lightning, pointing right, three frames.
 * - Faces look left, towards the incoming knight. Each sprite's centre is
 *   the frame's centre: the game draws them centred on the sim position.
 * - Read test at 1x: "a seagull with a bomb", "a spiky mine with a
 *   propeller", "an angry thundercloud".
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
  g: ['gold', 2],
  G: ['gold', 1],
  h: ['gold', 3],
  c: ['red', 3],
  R: ['red', 0],
  B: ['sky', 1],
  p: ['sky', 3],
  s: ['steel', 3],
  S: ['steel', 1],
  l: ['stone', 2],
  d: ['stone', 0],
  z: ['ink', 3],
  w: ['plume', 2],
  e: ['earth', 0],
};

const SPARKS = [
  ['..y..', '.yWy.', 'yWWWy', '.yWy.', '..y..'],
  ['y...y', '.yoy.', '..W..', '.yoy.', 'y...y'],
  ['.....', '..o..', '.oWo.', '..o..', '.....'],
  ['..y..', 'y.o.y', '.oWo.', 'y.o.y', '..y..'],
];

/** Zz bubbles, `step` 0-3 up. */
function zz(x: number, y: number, step: number): Patch {
  return { x, y: Math.max(0, y - step), rows: step % 2 === 0 ? ['zzz', '.z.', 'zzz'] : ['zz', 'zz'], key: KEY };
}

/** A sweat drop. */
function sweat(x: number, y: number): Patch {
  return { x, y, rows: ['.B.', 'BpB', 'BpB', '.B.'], key: KEY };
}

// ---------------------------------------------------------------------------
// The gull

const GULL_W = 32;
const GULL_H = 30;

type GullMood = 'calm' | 'sleep' | 'wake' | 'panic' | 'singed';

/** Eyes and beaks by mood (one eye: the gull is side-on, facing left). */
const GULL_EYE: Record<GullMood, readonly string[]> = {
  calm: ['KK', 'WK', 'KK'],
  sleep: ['..', '..', 'KK'],
  wake: ['KKK', 'KWK', 'KKK'],
  panic: ['KKK', 'KWK', 'KKK'],
  singed: ['K.K', '.K.', 'K.K'],
};
const GULL_BEAK: Record<GullMood, readonly string[]> = {
  calm: ['..GGg', 'GGggh', '..GG.'],
  sleep: ['..GGg', 'GGggh', '..GG.'],
  wake: ['..GGg', 'GGggh', '...GG'],
  panic: ['.GGgg', 'G..Rh', '.R...', 'GGgg.'],
  singed: ['..GGg', 'GGggh', '..GG.'],
};

/**
 * One gull frame. `wing` -1 up, 0 out, 1 down; `bob` moves the bird 1 px
 * (the bomb follows a frame late through `lag`); `spark` 0-3.
 */
function gullFrame(mood: GullMood, wing: number, spark: number, opts: { bob?: number; lag?: number; zz?: number; feather?: boolean } = {}): Img {
  const w = GULL_W;
  const h = GULL_H;
  const by = opts.bob ?? 0;
  const lag = opts.lag ?? by;
  const singed = mood === 'singed';
  const plume = singed ? 'iron' : 'plume';
  // Far wing behind the body: a short grey stub showing over the back.
  const far = new Layer('far', w, h, 'steel', 1, 1);
  const farTip = wing < 0 ? [25, 1 + by] : wing > 0 ? [27, 14 + by] : [29, 6 + by];
  far.poly([
    [17, 8 + by],
    [22, 6 + by],
    [farTip[0] ?? 0, farTip[1] ?? 0],
    [21, 11 + by],
  ]);
  // The body and head: one plump ball, the head a little forward and up.
  const body = new Layer('body', w, h, plume, 3, 2);
  body.ellipse(17, 12 + by, 8, 6.5);
  body.ellipse(11.5, 9.5 + by, 6, 6);
  // The tail: a short wedge at the back.
  const tail = new Layer('tail', w, h, plume, 2, 1);
  tail.poly([
    [22, 10 + by],
    [29, 9 + by],
    [29, 14 + by],
    [23, 16 + by],
  ]);
  // The near wing, from the shoulder: up, out, or down; broad and grey, with dark tips.
  const wingL = new Layer('wing', w, h, singed ? 'iron' : 'steel', 5, 1);
  const shape: readonly (readonly [number, number])[] =
    wing < 0
      ? [[14, 11], [19, 7], [25, 0], [29, 1], [27, 6], [22, 13]]
      : wing > 0
        ? [[14, 10], [20, 9], [25, 14], [26, 19], [22, 19], [16, 15]]
        : [[14, 10], [20, 7], [30, 6], [31, 9], [28, 12], [19, 14]];
  wingL.poly(shape.map(([x, y]) => [x, y + by] as const));
  const tipRows = wing < 0 ? { x: 25, y: 0, rows: ['.KKK', 'KK.K', '.K..'] } : wing > 0 ? { x: 22, y: 17, rows: ['..K.', '.KK.', 'KKK.'] } : { x: 28, y: 6, rows: ['KKK', '.KK', '..K'] };
  const tips: Patch = { x: tipRows.x, y: tipRows.y + by, rows: tipRows.rows, key: KEY };
  // Gold feet under the belly clutching the fuse, and the bomb hanging below, a frame late.
  const bomb = new Layer('bomb', w, h, 'bomb', 4, 1);
  bomb.ellipse(17, 24 + lag, 4.6, 4.4);
  const cap = new Layer('cap', w, h, 'steel', 4.5, 0);
  cap.roundRect(15, 18.5 + lag, 4, 2, 0.6);
  const patches: Patch[] = [
    tips,
    // Feet gripping the cap.
    { x: 15, y: 17 + Math.round((by + lag) / 2), rows: ['g.g.', 'GgGg'], key: KEY },
    // A glint on the bomb.
    { x: 14, y: 21 + lag, rows: ['S.', '.S'], key: KEY },
    // The lit fuse curling out of the side of the cap, and its spark.
    { x: 19, y: 19 + lag, rows: ['oo'], key: KEY },
    { x: 20, y: 17 + lag, rows: SPARKS[spark % 4] ?? ['y'], key: KEY },
  ];
  // The face: the eye low on the head, the beak in front; a cheek under the eye.
  const eye = GULL_EYE[mood];
  const ew = eye[0]?.length ?? 2;
  patches.push({ x: 10 - (ew - 2), y: 7 + by, rows: eye, key: KEY });
  const beak = GULL_BEAK[mood];
  patches.push({ x: 2, y: 9 + by, rows: beak, key: KEY });
  if (mood === 'calm' || mood === 'wake') patches.push({ x: 11, y: 11 + by, rows: ['c'], key: KEY });
  if (mood === 'wake' || opts.feather === true) patches.push({ x: 12, y: 1 + by, rows: ['.w', 'w.', 'w.'], key: KEY });
  if (mood === 'panic') patches.push(sweat(15, 1 + by));
  if (singed) patches.push({ x: 7, y: 2 + by, rows: ['l.l..', '.l..l', 'l..l.'], key: KEY });
  if (opts.zz !== undefined) patches.push(zz(2, 3 + by, opts.zz));
  const layers = singed ? [far, body, tail, wingL] : [far, body, tail, wingL, bomb, cap];
  return compose({ w, h, layers, patches: singed ? patches.filter((p) => p === tips || p.y < 17 + by) : patches });
}

function gullAnims(): FrameSet[] {
  const G = gullFrame;
  return [
    // Flapping slowly in place: down, out, up, out; the bomb swings a frame late.
    { name: 'idle', frames: [G('calm', 1, 0, { bob: 1, lag: 0 }), G('calm', 0, 1, { bob: 0, lag: 1 }), G('calm', -1, 2, { bob: -1, lag: 0 }), G('calm', 0, 3, { bob: 0, lag: -1 })], holds: [7, 6, 7, 6] },
    // Gliding asleep, wings out, the bomb hanging still.
    { name: 'sleep', frames: [0, 1, 2, 3].map((i) => G('sleep', 0, i, { bob: i % 2, lag: i % 2, zz: i })), holds: [14, 14, 14, 14] },
    // Startled awake: the eye pops wide and a feather flicks up, two quick flaps.
    { name: 'wake', frames: [G('wake', 0, 0, { feather: true }), G('wake', -1, 1, { bob: -1, lag: 0, feather: true }), G('wake', 1, 2, { bob: 1, lag: 0 }), G('calm', 0, 3)], holds: [6, 4, 4, 8] },
    // He comes at it: beak open, flapping hard, shaking.
    { name: 'panic', frames: [G('panic', -1, 0, { bob: -1, lag: 1 }), G('panic', 1, 1, { bob: 1, lag: -1 }), G('panic', -1, 2, { bob: -1, lag: 1 }), G('panic', 1, 3, { bob: 1, lag: -1 })], holds: [3, 3, 3, 3] },
    // After the blast: sooty and dizzy, no bomb, tumbling away.
    { name: 'singed', frames: [G('singed', 1, 0), G('singed', -1, 0, { bob: -1 }), G('singed', 1, 0), G('singed', 0, 0, { bob: 1 })], holds: [5, 5, 5, 5] },
  ];
}

// ---------------------------------------------------------------------------
// The sky mine

const MINE_W = 26;
const MINE_H = 38;
const MINE_CX = 13;
const MINE_CY = 19;

type MineMood = 'calm' | 'sleep' | 'wake' | 'panic' | 'flash';

const MINE_EYE: Record<MineMood, readonly string[]> = {
  calm: ['WW', 'KW', 'WW'],
  sleep: ['..', '..', 'zz'],
  wake: ['WWW', 'KWW', 'KWW', 'WWW'],
  panic: ['WWW', 'WKW', 'WWW'],
  flash: ['zz', 'zz', 'zz'],
};
const MINE_MOUTH: Record<MineMood, readonly string[]> = {
  calm: ['K..K', '.KK.'],
  sleep: ['.zz.'],
  wake: ['KKKK', 'KWWK', '.KK.'],
  panic: ['K.K.', '.K.K'],
  flash: ['.zz.', 'zzzz'],
};

/**
 * One mine frame. `prop` 0-3 is the propeller's turn (wide, edge, wide, edge);
 * `bob` the body's 1 px float; `dx` a shake.
 */
function mineFrame(mood: MineMood, prop: number, opts: { bob?: number; dx?: number; zz?: number } = {}): Img {
  const w = MINE_W;
  const h = MINE_H;
  const by = opts.bob ?? 0;
  const cx = MINE_CX + (opts.dx ?? 0);
  const cy = MINE_CY + by;
  const r = 7.5;
  const flash = mood === 'flash';
  const body = new Layer('body', w, h, flash ? 'cinder' : 'red', 3, 2);
  body.ellipse(cx, cy, r, r);
  // Eight steel spikes round the body: short capsules ending in a ball.
  const spikes = new Layer('spikes', w, h, 'steel', 2, 1);
  const dirs: readonly (readonly [number, number])[] = [
    [0, -1],
    [0.71, -0.71],
    [1, 0],
    [0.71, 0.71],
    [0, 1],
    [-0.71, 0.71],
    [-1, 0],
    [-0.71, -0.71],
  ];
  for (const [ux, uy] of dirs) {
    // The top spike is the propeller's shaft.
    if (uy === -1) continue;
    spikes.capsule(cx + ux * (r - 1), cy + uy * (r - 1), cx + ux * (r + 2), cy + uy * (r + 2), 1.5);
    spikes.ellipse(cx + ux * (r + 2.4), cy + uy * (r + 2.4), 2, 2);
  }
  // The propeller: a steel shaft and a gold blade turning (seen edge-on half the time).
  const shaft = new Layer('shaft', w, h, 'steel', 4, 0);
  shaft.roundRect(cx - 1, cy - r - 5, 2, 5.5, 0.5);
  const blade = new Layer('blade', w, h, 'gold', 5, 1);
  const half = prop % 2 === 0 ? 8.5 : 3;
  const tilt = prop === 2 ? 1 : prop === 0 ? -1 : 0;
  blade.roundRect(cx - half, cy - r - 7 + (tilt > 0 ? 0.5 : 0), 2 * half, 3.4, 1.5);
  const hub = new Layer('hub', w, h, 'gold', 6, 0);
  hub.ellipse(cx, cy - r - 5.3, 1.8, 1.6);
  const patches: Patch[] = [
    // A glossy highlight on the upper left of the body.
    { x: Math.round(cx - 5), y: Math.round(cy - 5), rows: ['.cc', 'c..', 'c..'], key: KEY },
  ];
  const eye = MINE_EYE[mood];
  const ew = eye[0]?.length ?? 2;
  const ex = Math.round(cx - 6);
  const ey = Math.round(cy - 2);
  patches.push({ x: ex, y: ey, rows: eye, key: KEY }, { x: ex + ew + 2, y: ey, rows: eye, key: KEY });
  // Angry brows when awake: one dark pixel over each inner corner, slanting down to the middle.
  if (mood === 'wake' || mood === 'calm') patches.push({ x: ex, y: ey - 2, rows: mood === 'wake' ? ['RR....RR'.slice(0, 2 * ew + 2)] : ['.R' + '.'.repeat(2 * ew - 2) + 'R.'], key: KEY });
  if (mood === 'wake') patches.push({ x: ex + 1, y: ey - 1, rows: ['.R' + '.'.repeat(2 * ew - 2) + 'R.'.slice(0, 1)], key: KEY });
  const mouth = MINE_MOUTH[mood];
  const mw = mouth[0]?.length ?? 2;
  patches.push({ x: Math.round(ex + ew + 1 - mw / 2), y: ey + eye.length + 1, rows: mouth, key: KEY });
  if (mood !== 'panic' && mood !== 'sleep' && mood !== 'flash') patches.push({ x: ex - 1, y: ey + eye.length, rows: ['c'], key: KEY }, { x: ex + 2 * ew + 2, y: ey + eye.length, rows: ['c'], key: KEY });
  if (mood === 'panic') patches.push(sweat(Math.round(cx + 6), Math.round(cy - 9)));
  if (opts.zz !== undefined) patches.push(zz(20, 6 + by, opts.zz));
  return compose({ w, h, layers: [spikes, body, shaft, blade, hub], patches });
}

function mineAnims(): FrameSet[] {
  const M = mineFrame;
  return [
    // Floating: the propeller spins, the body bobs 1 px.
    { name: 'idle', frames: [M('calm', 0), M('calm', 1), M('calm', 2, { bob: 1 }), M('calm', 3, { bob: 1 })], holds: [4, 3, 4, 3] },
    // Asleep: the propeller turns slowly, it sinks and rises.
    { name: 'sleep', frames: [0, 1, 2, 3].map((i) => M('sleep', i, { bob: i < 2 ? 0 : 1, zz: i })), holds: [12, 12, 12, 12] },
    // It wakes: eyes wide, brows down, a nasty grin, the propeller racing.
    { name: 'wake', frames: [M('wake', 0, { bob: -1 }), M('wake', 1, { bob: -1 }), M('wake', 2), M('wake', 3)], holds: [5, 2, 3, 2] },
    // He dives at it: it shakes and sweats.
    { name: 'panic', frames: [0, 1, 2, 3].map((i) => M('panic', i, { dx: i % 2 === 0 ? -1 : 1 })), holds: [2, 2, 2, 2] },
    // The instant before the blast: it glows white hot.
    { name: 'flash', frames: [M('flash', 0), M('flash', 2)], holds: [3, 3] },
  ];
}

// ---------------------------------------------------------------------------
// The storm cloud

const CLOUD_W = 56;
const CLOUD_H = 32;

type CloudMood = 'calm' | 'sleep' | 'wake' | 'zap';

const CLOUD_EYE: Record<CloudMood, readonly string[]> = {
  calm: ['WWW', 'KKW', 'KKW', 'WWW'],
  sleep: ['...', '...', 'KKK', '...'],
  wake: ['WWW', 'KKW', 'KKW', 'WWW'],
  zap: ['K.K', '.K.', 'K.K', '...'],
};
const CLOUD_MOUTH: Record<CloudMood, readonly string[]> = {
  calm: ['.KKKK.', 'K....K'],
  sleep: ['.KK.'],
  wake: ['KKKKKK', 'KWKWKK', 'KKKKKK'],
  zap: ['.KKKK.', 'KhhhhK', '.KKKK.'],
};

/** One cloud frame. `puff` 0-1 swells the puffs; `crackle` 0-2 draws a small bolt under it; `dx` a shake. */
function cloudFrame(mood: CloudMood, opts: { puff?: number; crackle?: number; dx?: number; zz?: number } = {}): Img {
  const w = CLOUD_W;
  const h = CLOUD_H;
  const p = opts.puff ?? 0;
  const dx = opts.dx ?? 0;
  const zap = mood === 'zap';
  const back = new Layer('back', w, h, zap ? 'smoke' : 'storm', 1, 2);
  back.ellipse(21 + dx, 11, 9 + p, 8.5 + p);
  back.ellipse(34 + dx, 8, 9.5 + p, 8 + p);
  back.ellipse(45 + dx, 13, 7 + p, 6.5 + p);
  const front = new Layer('front', w, h, zap ? 'smoke' : 'storm', 2, 2);
  front.ellipse(12 + dx, 18, 9 + p, 7.5 + p);
  front.ellipse(27 + dx, 19, 12 + p, 8 + p);
  front.ellipse(43 + dx, 20, 10 + p, 6.5 + p);
  const patches: Patch[] = [];
  // A few soft light marks on the tops of the puffs.
  patches.push({ x: 16 + dx, y: 4, rows: zap ? ['hhh'] : ['lll'], key: KEY }, { x: 30 + dx, y: 1, rows: zap ? ['hhhh'] : ['llll'], key: KEY }, { x: 7 + dx, y: 12, rows: zap ? ['hh'] : ['ll'], key: KEY });
  // The face on the front puff, looking left; heavy brows when awake.
  const eye = CLOUD_EYE[mood];
  const ew = eye[0]?.length ?? 2;
  const ex = 11 + dx;
  const ey = 15;
  patches.push({ x: ex, y: ey, rows: eye, key: KEY }, { x: ex + ew + 3, y: ey, rows: eye, key: KEY });
  // Brows: slanting down to the middle (cross), a flat line when calm.
  if (mood === 'wake') patches.push({ x: ex - 1, y: ey - 3, rows: ['KK' + '.'.repeat(2 * ew - 1) + 'KK', '.KK' + '.'.repeat(2 * ew - 3) + 'KK.'], key: KEY });
  if (mood === 'calm') patches.push({ x: ex, y: ey - 2, rows: ['KK' + '.'.repeat(2 * ew - 1) + 'KK'], key: KEY });
  const mouth = CLOUD_MOUTH[mood];
  const mw = mouth[0]?.length ?? 2;
  patches.push({ x: Math.round(ex + ew + 1.5 - mw / 2), y: ey + eye.length + 1, rows: mouth, key: KEY });
  if (mood === 'calm') patches.push({ x: ex - 2, y: ey + 4, rows: ['cc'], key: KEY }, { x: ex + 2 * ew + 3, y: ey + 4, rows: ['cc'], key: KEY });
  // The crackle: a small gold bolt under the cloud, growing.
  const bolts = [
    ['.y.', 'y..', '.y.'],
    ['..y.', '.yy.', 'yy..', '.yy.', '..y.'],
    ['...hy', '..hy.', '.hyy.', '..yh.', '.yh..', 'yh...'],
  ];
  if (opts.crackle !== undefined) patches.push({ x: 33 + dx, y: 25, rows: bolts[opts.crackle] ?? ['y'], key: KEY });
  // The zap: bright gold bolts out of both ends.
  if (zap) patches.push({ x: 51 + dx, y: 17, rows: ['h...', 'hhy.', '.yhh', '...h'], key: KEY }, { x: 24 + dx, y: 26, rows: ['.h', 'hy', 'y.', 'hy'], key: KEY });
  if (opts.zz !== undefined) patches.push(zz(48, 4, opts.zz));
  return compose({ w, h, layers: [back, front], patches });
}

function cloudAnims(): FrameSet[] {
  const C = cloudFrame;
  return [
    // Grumbling: it swells and shrinks, a small crackle now and then.
    { name: 'idle', frames: [C('calm'), C('calm', { puff: 0.5 }), C('calm', { puff: 0.5, crackle: 0 }), C('calm', { crackle: 1 }), C('calm')], holds: [14, 12, 4, 4, 14] },
    { name: 'sleep', frames: [0, 1, 2, 3].map((i) => C('sleep', { puff: i % 2 === 0 ? 0 : 0.5, zz: i })), holds: [16, 16, 16, 16] },
    // It wakes cross: brows down, teeth bared, the crackle builds.
    { name: 'wake', frames: [C('wake', { puff: 1 }), C('wake', { crackle: 0 }), C('wake', { crackle: 1, puff: 0.5 }), C('wake', { crackle: 2 })], holds: [6, 4, 4, 6] },
    { name: 'panic', frames: [0, 1, 2, 3].map((i) => C('wake', { dx: i % 2 === 0 ? -1 : 1, crackle: i % 3 })), holds: [3, 3, 3, 3] },
    // The zap: it lights up white and gold, then glowers.
    { name: 'zap', frames: [C('zap', { puff: 1 }), C('zap', { puff: 1, dx: 1 }), C('zap', { puff: 0.5 }), C('wake', { crackle: 2 }), C('wake', { crackle: 1 }), C('calm')], holds: [3, 3, 4, 5, 6, 10] },
  ];
}

// ---------------------------------------------------------------------------
// The zap's bolt

const BOLT_W = 48;
const BOLT_H = 20;

/** The bolt, pointing right: `k` 0 thin, 1 thick and bright, 2 breaking up. */
function boltFrame(k: number): Img {
  const path: readonly (readonly [number, number])[] = [
    [1, 10],
    [9, 6],
    [15, 12],
    [24, 5],
    [30, 13],
    [38, 7],
    [46, 10],
  ];
  const glow = new Layer('glow', BOLT_W, BOLT_H, 'fire', 1, 0);
  const core = new Layer('core', BOLT_W, BOLT_H, 'cinder', 2, 0, true);
  const r = k === 1 ? 2.2 : 1.4;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (a === undefined || b === undefined) continue;
    if (k === 2 && i % 2 === 0) continue;
    glow.capsule(a[0], a[1], b[0], b[1], r + 0.9);
    core.capsule(a[0], a[1], b[0], b[1], r - 0.6);
  }
  const patches: Patch[] = k === 1 ? [{ x: 44, y: 6, rows: ['.h.', 'hWh', '.h.'], key: KEY }] : [];
  return compose({ w: BOLT_W, h: BOLT_H, layers: [glow, core], patches });
}

function boltAnims(): FrameSet[] {
  return [{ name: 'a', frames: [boltFrame(0), boltFrame(1), boltFrame(1), boltFrame(2)], holds: [2, 3, 3, 4] }];
}


// ---------------------------------------------------------------------------
// The bouncy cloud top (sim HIGH_SKY.puff, the cloud sea)
//
// Design: a plump white cloud with a big happy face and a gold spring coil
// under its belly. The feature: the spring (it bounces you). Mood: smiling
// and dozy; wakes with a wide grin; braces (eyes squeezed) as he comes; the
// boing squashes it flat, then stretches it tall. Box 40 x 28: rows 1-21
// cloud, 20-27 spring. Ramps: plume (white), sky (blue belly), gold, red
// cheeks. Read test: "a happy cloud on a spring".

const PUFF_W = 40;
const PUFF_H = 28;

type PuffMood = 'calm' | 'sleep' | 'wake' | 'brace';

const PUFF_EYE: Record<PuffMood, readonly string[]> = {
  calm: ['KK', 'WK', 'KK'],
  sleep: ['..', '..', 'KK'],
  wake: ['.K.', 'K.K', '...'],
  brace: ['K..', '.K.', 'K..'],
};
const PUFF_MOUTH: Record<PuffMood, readonly string[]> = {
  calm: ['K..K', '.KK.'],
  sleep: ['.KK.'],
  wake: ['KKKK', 'KccK', '.KK.'],
  brace: ['KKK'],
};

/** One puff frame: `sq` squash (+) or stretch (-) in px, `coil` 0-2 the spring's length (0 short, 2 long), `bob` 1 px float. */
function puffFrame(mood: PuffMood, opts: { sq?: number; coil?: number; bob?: number; zz?: number } = {}): Img {
  const w = PUFF_W;
  const h = PUFF_H;
  const sq = opts.sq ?? 0;
  const coil = opts.coil ?? 1;
  const by = (opts.bob ?? 0) + Math.round(sq);
  const wx = sq * 1.4;
  const hy = 1 - sq * 0.12;
  const back = new Layer('back', w, h, 'plume', 1, 2);
  back.ellipse(13, 9 + by, (6.5 + wx * 0.4) , 6 * hy);
  back.ellipse(23, 7 + by, (8 + wx * 0.4), 6.5 * hy);
  back.ellipse(31, 10.5 + by, (5.5 + wx * 0.4), 5 * hy);
  const front = new Layer('front', w, h, 'plume', 2, 2);
  front.ellipse(20, 15 + by, 15 + wx, 6.5 * hy);
  front.ellipse(8.5 - wx * 0.5, 14 + by, 5.5, 5 * hy);
  front.ellipse(31.5 + wx * 0.5, 14.5 + by, 6, 5.5 * hy);
  const belly = new Layer('belly', w, h, 'sky', 0, 1);
  belly.roundRect(6 - wx, 18 + by, 28 + 2 * wx, 4, 2);
  // The spring: a gold coil from the belly down, longer when stretched.
  const len = 3 + coil * 2;
  const top = 21 + by;
  const spring = new Layer('spring', w, h, 'gold', -1, 0);
  spring.roundRect(17, top, 6, len, 1);
  spring.roundRect(16, top + len - 1, 8, 2, 0.8);
  const patches: Patch[] = [];
  // The coil's turns: dark lines across the spring.
  for (let r = top + 1; r < top + len - 1; r += 2) patches.push({ x: 18, y: r, rows: ['GGGG'], key: KEY });
  // Soft light marks on the puffs' tops.
  patches.push({ x: 20, y: 2 + by, rows: ['WWW'], key: KEY }, { x: 10, y: 5 + by, rows: ['WW'], key: KEY });
  const eye = PUFF_EYE[mood];
  const ew = eye[0]?.length ?? 2;
  const ex = 13;
  const ey = 12 + by;
  patches.push({ x: ex, y: ey, rows: eye, key: KEY }, { x: ex + ew + 3, y: ey, rows: eye, key: KEY });
  const mouth = PUFF_MOUTH[mood];
  const mw = mouth[0]?.length ?? 2;
  patches.push({ x: Math.round(ex + ew + 1.5 - mw / 2), y: ey + 4, rows: mouth, key: KEY });
  if (mood !== 'brace') patches.push({ x: ex - 2, y: ey + 3, rows: ['cc'], key: KEY }, { x: ex + 2 * ew + 3, y: ey + 3, rows: ['cc'], key: KEY });
  if (mood === 'brace') patches.push(sweat(31, 3 + by));
  if (opts.zz !== undefined) patches.push(zz(33, 2, opts.zz));
  return compose({ w, h, layers: [spring, belly, back, front], patches });
}

function puffAnims(): FrameSet[] {
  const P = puffFrame;
  return [
    // Bobbing on its spring: down (squash 1, coil short), hold, up (coil long), hold.
    { name: 'idle', frames: [P('calm', { sq: 1, coil: 0 }), P('calm', { coil: 1 }), P('calm', { sq: -1, coil: 2, bob: -1 }), P('calm', { coil: 1 })], holds: [8, 6, 8, 6] },
    { name: 'sleep', frames: [0, 1, 2, 3].map((i) => P('sleep', { coil: i % 2 === 0 ? 1 : 0, sq: i % 2 === 0 ? 0 : 1, zz: i })), holds: [16, 16, 16, 16] },
    // It wakes delighted: a hop up, a wide grin.
    { name: 'wake', frames: [P('wake', { sq: -1, coil: 2, bob: -1 }), P('wake', { sq: -2, coil: 2, bob: -2 }), P('wake', { coil: 1 }), P('calm', { sq: 1, coil: 0 })], holds: [5, 5, 5, 8] },
    // He comes at it: it braces, squeezed down on its spring.
    { name: 'panic', frames: [P('brace', { sq: 2, coil: 0 }), P('brace', { sq: 1.5, coil: 0 })], holds: [3, 3] },
    // The boing: squashed flat, then stretched tall, then a settle.
    { name: 'boing', frames: [P('brace', { sq: 3, coil: 0 }), P('wake', { sq: -3, coil: 2, bob: -3 }), P('wake', { sq: -1, coil: 2, bob: -1 }), P('calm', { sq: 1, coil: 0 }), P('calm', { coil: 1 })], holds: [4, 5, 5, 5, 10] },
  ];
}

// ---------------------------------------------------------------------------
// The geese (sim HIGH_SKY.geese, thin air)
//
// Design: three plump geese in a V flying left, the lead one in front. Each
// goose: a grey body, a long navy neck with a white cheek, an orange beak, a
// broad wing. The feature: the V and the long necks. Mood: gliding; honking
// awake (beaks open); flapping frantically when he comes; the carry: wings
// beating hard (drawn flipped by the game, flying right with him). Box
// 48 x 30. Ramps: stone (body), bomb (neck), steel (wings), gold (beak).
// Read test: "a flock of geese in a V".

const GEESE_W = 54;
const GEESE_H = 36;
/** The V: lead, upper back, lower back (body centres). */
const GEESE_AT: readonly (readonly [number, number])[] = [
  [13, 19],
  [34, 10],
  [36, 27],
];

type GooseMood = 'calm' | 'sleep' | 'honk' | 'panic';

/** One geese frame: `wing` per goose (-1 up, 0 out, 1 down), `bob` per goose. */
function geeseFrame(mood: GooseMood, wings: readonly number[], bobs: readonly number[] = [0, 0, 0], zzStep?: number): Img {
  const w = GEESE_W;
  const h = GEESE_H;
  const body = new Layer('body', w, h, 'stone', 2, 1);
  const neck = new Layer('neck', w, h, 'bomb', 3, 0);
  const wingL = new Layer('wing', w, h, 'steel', 4, 1);
  const patches: Patch[] = [];
  const belly = new Layer('belly', w, h, 'plume', 2.5, 0);
  GEESE_AT.forEach(([gx, gy], i) => {
    const by = gy + (bobs[i] ?? 0);
    const wg = wings[i] ?? 0;
    body.ellipse(gx + 5, by, 7, 4);
    // The tail: a short wedge at the back.
    body.poly([
      [gx + 10, by - 2],
      [gx + 14, by - 2],
      [gx + 14, by + 1],
      [gx + 10, by + 2],
    ]);
    // A white belly under the body.
    belly.ellipse(gx + 4, by + 2, 5, 1.6);
    // A short thick neck and a round head.
    neck.capsule(gx + 1, by - 1, gx - 2, by - 3, 1.7);
    neck.ellipse(gx - 3.5, by - 3.5, 3, 2.8);
    // The near wing: a broad paddle from the shoulder (up, out, or down), dark primaries at its tip.
    const shape: readonly (readonly [number, number])[] =
      wg < 0
        ? [[gx + 2, by - 2], [gx + 8, by - 2], [gx + 11, by - 8], [gx + 9, by - 12], [gx + 5, by - 9]]
        : wg > 0
          ? [[gx + 2, by + 1], [gx + 8, by + 1], [gx + 10, by + 7], [gx + 7, by + 10], [gx + 4, by + 6]]
          : [[gx + 2, by - 2], [gx + 8, by - 1], [gx + 15, by - 3], [gx + 14, by - 6], [gx + 6, by - 5]];
    wingL.poly(shape);
    const tip =
      wg < 0 ? { x: gx + 8, y: by - 12, rows: ['.K', 'KK', 'K.'] } : wg > 0 ? { x: gx + 6, y: by + 8, rows: ['K..', 'KK.', '.KK'] } : { x: gx + 13, y: by - 6, rows: ['KK', 'KK', '.K'] };
    patches.push({ x: tip.x, y: Math.round(tip.y), rows: tip.rows, key: KEY });
    // A light leading edge along the wing's front.
    const edge = wg < 0 ? { x: gx + 5, y: by - 8, rows: ['.s', 's.'] } : wg > 0 ? { x: gx + 3, y: by + 2, rows: ['s', 's'] } : { x: gx + 7, y: by - 5, rows: ['sss'] };
    patches.push({ x: edge.x, y: Math.round(edge.y), rows: edge.rows, key: KEY });
    // The face: an eye, a white cheek, the beak (open when honking or panicking).
    const open = mood === 'honk' || mood === 'panic';
    patches.push({ x: gx - 9, y: Math.round(by - 5), rows: open ? ['ooo.', '....', 'ooo.'] : ['....', 'oooo', '....'], key: KEY });
    patches.push({ x: gx - 5, y: Math.round(by - 5), rows: mood === 'sleep' ? ['.KK'] : mood === 'panic' ? ['WWK', 'WKK'] : ['WK', 'KK'], key: KEY });
    patches.push({ x: gx - 3, y: Math.round(by - 3), rows: ['WW', 'W.'], key: KEY });
    if (mood === 'panic' && i === 0) patches.push(sweat(gx + 3, Math.round(by - 11)));
  });
  if (zzStep !== undefined) patches.push(zz(2, 3, zzStep));
  return compose({ w, h, layers: [body, belly, neck, wingL], patches });
}

function geeseAnims(): FrameSet[] {
  const F = geeseFrame;
  // Each goose a beat apart: the V ripples.
  const cyc = [-1, 0, 1, 0];
  const at = (k: number): number[] => [0, 1, 2].map((i) => cyc[(k + i) % 4] ?? 0);
  const bob = (k: number): number[] => at(k).map((v) => (v < 0 ? -1 : v > 0 ? 1 : 0));
  return [
    { name: 'idle', frames: [0, 1, 2, 3].map((k) => F('calm', at(k), bob(k))), holds: [7, 6, 7, 6] },
    { name: 'sleep', frames: [0, 1, 2, 3].map((k) => F('sleep', [0, 0, 0], [k % 2, (k + 1) % 2, k % 2], k)), holds: [14, 14, 14, 14] },
    { name: 'wake', frames: [F('honk', [-1, -1, -1], [-1, -1, -1]), F('honk', [1, 1, 1], [1, 1, 1]), F('honk', at(0), bob(0)), F('calm', at(1), bob(1))], holds: [5, 5, 5, 7] },
    { name: 'panic', frames: [0, 1, 2, 3].map((k) => F('panic', k % 2 === 0 ? [-1, 1, -1] : [1, -1, 1], k % 2 === 0 ? [-1, 1, -1] : [1, -1, 1])), holds: [2, 2, 2, 2] },
    { name: 'carry', frames: [0, 1, 2, 3].map((k) => F('honk', k % 2 === 0 ? [-1, -1, -1] : [1, 1, 1], k % 2 === 0 ? [-1, -1, -1] : [1, 1, 1])), holds: [3, 3, 3, 3] },
  ];
}

// ---------------------------------------------------------------------------
// The meteor (sim HIGH_SKY.meteor, the edge of space)
//
// Design: a round brown rock with a blazing tail streaming up and right
// (it falls toward the incoming knight). The feature: the fire tail. Mood:
// grumpy; wakes with a scowl and gritted teeth; panics; white hot just
// before it blows. Box 34 x 26: rock rows 9-25, tail 0-18. Ramps: earth
// (rock), fire and cinder (tail), red (cheek). Read test: "a burning rock".

const METEOR_W = 34;
const METEOR_H = 26;

type MeteorMood = 'calm' | 'sleep' | 'wake' | 'panic' | 'flash';

const METEOR_EYE: Record<MeteorMood, readonly string[]> = {
  calm: ['KK', 'WK', 'KK'],
  sleep: ['..', '..', 'KK'],
  wake: ['KKK', 'KWK', 'KKK'],
  panic: ['KKK', 'KWK', 'KKK'],
  flash: ['zz', 'zz', 'zz'],
};
const METEOR_MOUTH: Record<MeteorMood, readonly string[]> = {
  calm: ['KKK'],
  sleep: ['.K.'],
  wake: ['KKKK', 'WKWK', 'KKKK'],
  panic: ['.KK.', 'K..K', '.KK.'],
  flash: ['zzzz'],
};

/** One meteor frame: `flick` 0-2 the tail's flicker, `dx` a shake, `bob` 1 px. */
function meteorFrame(mood: MeteorMood, flick: number, opts: { dx?: number; bob?: number; zz?: number } = {}): Img {
  const w = METEOR_W;
  const h = METEOR_H;
  const dx = opts.dx ?? 0;
  const by = opts.bob ?? 0;
  const cx = 10 + dx;
  const cy = 16 + by;
  const low = mood === 'sleep';
  const reach = low ? 0.6 : 1;
  const tipX = cx + (22 + (flick === 1 ? 1 : flick === 2 ? -1 : 0)) * reach;
  const tipY = cy - (15 + (flick === 2 ? 1 : 0)) * reach;
  const tail = new Layer('tail', w, h, 'fire', 1, 1);
  tail.poly([
    [cx - 4, cy - 6],
    [tipX, tipY],
    [cx + 8, cy + 1],
  ]);
  tail.ellipse(cx + 3, cy - 3, 6.5, 6.5);
  const core = new Layer('core', w, h, 'cinder', 1.5, 0, true);
  core.poly([
    [cx - 1, cy - 5],
    [cx + (14 + flick) * reach, cy - (10 + (flick % 2)) * reach],
    [cx + 5, cy - 1],
  ]);
  const rock = new Layer('rock', w, h, mood === 'flash' ? 'cinder' : 'earth', 3, 2);
  rock.ellipse(cx, cy, 7.5, 7);
  const patches: Patch[] = [];
  if (mood !== 'flash') {
    // Two craters on the rock, and a glint.
    patches.push({ x: cx + 1, y: cy + 3, rows: ['.e.', 'e.e'], key: KEY }, { x: cx - 5, y: cy + 2, rows: ['e'], key: KEY });
  }
  // Sparks off the tail.
  const sp = [
    { x: tipX - 4, y: tipY + 7 },
    { x: tipX - 9, y: tipY + 2 },
    { x: tipX - 2, y: tipY + 12 },
  ][flick % 3] ?? { x: 0, y: 0 };
  if (!low) patches.push({ x: Math.round(sp.x), y: Math.round(sp.y), rows: ['.y.', 'yWy', '.y.'], key: KEY });
  const eye = METEOR_EYE[mood];
  const ew = eye[0]?.length ?? 2;
  const ex = cx - 6;
  const ey = cy - 3;
  patches.push({ x: ex, y: ey, rows: eye, key: KEY }, { x: ex + ew + 2, y: ey, rows: eye, key: KEY });
  // Grumpy brows: a dark pixel over each inner corner.
  if (mood === 'calm' || mood === 'wake') patches.push({ x: ex + ew - 1, y: ey - 1, rows: ['K..K'], key: KEY });
  const mouth = METEOR_MOUTH[mood];
  const mw = mouth[0]?.length ?? 2;
  patches.push({ x: Math.round(ex + ew + 1 - mw / 2), y: ey + eye.length + 1, rows: mouth, key: KEY });
  if (mood === 'panic') patches.push(sweat(cx - 9, cy - 9));
  if (opts.zz !== undefined) patches.push(zz(1, 2, opts.zz));
  return compose({ w, h, layers: [tail, core, rock], patches });
}

function meteorAnims(): FrameSet[] {
  const M = meteorFrame;
  return [
    { name: 'idle', frames: [M('calm', 0), M('calm', 1, { bob: 1 }), M('calm', 2, { bob: 1 }), M('calm', 1)], holds: [4, 4, 4, 4] },
    { name: 'sleep', frames: [0, 1, 2, 3].map((i) => M('sleep', i % 3, { bob: i < 2 ? 0 : 1, zz: i })), holds: [12, 12, 12, 12] },
    { name: 'wake', frames: [M('wake', 0, { bob: -1 }), M('wake', 1, { bob: -1 }), M('wake', 2), M('wake', 1)], holds: [5, 3, 3, 4] },
    { name: 'panic', frames: [0, 1, 2, 3].map((i) => M('panic', i % 3, { dx: i % 2 === 0 ? -1 : 1 })), holds: [2, 2, 2, 2] },
    { name: 'flash', frames: [M('flash', 0), M('flash', 2)], holds: [3, 3] },
  ];
}

/** Every sky sheet: name and animations. */
export function skySheets(): { name: string; sets: FrameSet[] }[] {
  return [
    { name: 'sky-gull', sets: gullAnims() },
    { name: 'sky-mine', sets: mineAnims() },
    { name: 'sky-cloud', sets: cloudAnims() },
    { name: 'sky-bolt', sets: boltAnims() },
    { name: 'sky-puff', sets: puffAnims() },
    { name: 'sky-geese', sets: geeseAnims() },
    { name: 'sky-meteor', sets: meteorAnims() },
  ];
}
