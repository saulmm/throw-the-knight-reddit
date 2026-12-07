/**
 * Trails: small particles the game drops along the flight path. Each trail
 * is one animation that plays once from spawn to vanish (about 0.3 s);
 * the game spawns one every few metres and does not rotate them, except
 * the dash and the rainbow, which it may turn along the velocity.
 *
 * Design:
 * - What: one tiny thing per trail that reads at 1x: a spark star, a
 *   bubble that pops, a music note that bobs, a tumbling leaf, a heart
 *   that beats, a soot puff, a rainbow dash, a feather that see-saws.
 * - Box 12 x 12, the particle centred on (6, 6).
 * - Colours: two ramps at most per trail, outline in the ramp's dark.
 * - Every trail shrinks or breaks up in its last two frames, so a row of
 *   them reads as a trail and not as litter.
 */
import type { Img } from '../image';
import { compose, Layer, type Tone } from '../gba/draw';
import type { Ramp } from '../gba/style';
import type { FrameSet } from './atlas';

export const TRAIL_SIZE = 12;
const S = TRAIL_SIZE;

function L(name: string, ramp: Ramp, z: number, band = 1): Layer {
  return new Layer(name, S, S, ramp, z, band);
}

function img(layers: readonly Layer[]): Img {
  return compose({ w: S, h: S, layers });
}

/** A hand-typed sprite, centred in the box. */
function typed(rows: readonly string[], key: Readonly<Record<string, Tone>>, dx = 0, dy = 0): Img {
  const w = rows[0]?.length ?? 0;
  return compose({ w: S, h: S, layers: [], patches: [{ x: Math.floor((S - w) / 2) + dx, y: Math.floor((S - rows.length) / 2) + dy, rows, key }] });
}

const HOLDS = [3, 4, 4, 5, 5];

/** Speed Dashes: the classic white streak, shortening. */
function dash(): FrameSet {
  const frames = [8, 7, 5, 3, 2].map((len, i) => {
    const l = L('dash', 'stone', 1, 0);
    l.capsule(6 - len / 2, 6, 6 + len / 2, 6, i < 3 ? 1.5 : 1.1);
    return img([l]);
  });
  return { name: 'trail-dash', frames, holds: HOLDS };
}

/** Sparks: a four-point gold star that flashes and shrinks. */
function sparks(): FrameSet {
  const k: Record<string, Tone> = { o: ['fire', 1], g: ['gold', 2], y: ['gold', 3], W: ['ink', 2] };
  const big = ['....o....', '....g....', '...ogo...', '.ooyWyoo.', 'ogyWWWygo', '.ooyWyoo.', '...ogo...', '....g....', '....o....'];
  const mid = ['...o...', '...g...', '.ogyog.', 'ogyWygo', '.ogyog.', '...g...', '...o...'];
  const small = ['..o..', '.oyo.', 'oyWyo', '.oyo.', '..o..'];
  const tiny = ['.o.', 'oyo', '.o.'];
  const bits = ['o...o', '.....', '..y..', '.....', 'o...o'];
  return { name: 'trail-sparks', frames: [typed(mid, k), typed(big, k), typed(small, k), typed(tiny, k), typed(bits, k)], holds: [2, 4, 4, 4, 4] };
}

/** Bubbles: a soap bubble that wobbles, then pops into drops. */
function bubbles(): FrameSet {
  const k: Record<string, Tone> = { o: ['blue', 1], b: ['sky', 1], W: ['ink', 2], s: ['sky', 3] };
  const r1 = ['..ooo..', '.oWs.o.', 'oWs...o', 'os....o', 'o.....o', '.o...o.', '..ooo..'];
  const r2 = ['..ooo..', '.oW..o.', 'oW....o', 'o.....o', 'o....bo', '.o..bo.', '..ooo..'];
  const r3 = ['.ooooo.', 'oWs...o', 'oW....o', 'o.....o', '.ooooo.'];
  const pop = ['o.....o', '..b.b..', '.......', 'b.....b', '.......', '..b.b..', 'o.....o'];
  const drops = ['b.......b', '.........', '.........', '.........', 'b.......b'];
  return { name: 'trail-bubbles', frames: [typed(r1, k), typed(r2, k), typed(r3, k), typed(pop, k), typed(drops, k)], holds: [5, 5, 4, 3, 3] };
}

/** Music Notes: a purple eighth note that bobs up and fades to a dot. */
function notes(): FrameSet {
  const k: Record<string, Tone> = { K: ['purple', 0], p: ['purple', 2], l: ['purple', 3] };
  const note = ['...KK..', '...KpK.', '...K.pK', '...K..K', '...K...', '.KKK...', 'KlpK...', 'KppK...', '.KK....'];
  const tilt = ['....KK.', '....KpK', '...K..K', '...K...', '...K...', '.KKK...', 'KlpK...', 'KppK...', '.KK....'];
  const small = ['..KK.', '..KpK', '..K..', 'KKK..', 'KpK..', '.K...'];
  const dotN = ['.K.', 'KpK', '.K.'];
  return { name: 'trail-notes', frames: [typed(note, k, 0, 1), typed(tilt, k, 0, 0), typed(note, k, 0, -1), typed(small, k, 0, -2), typed(dotN, k, 0, -3)].map((f, i) => (i === 2 ? typed(note, k, 0, 0) : f)), holds: [4, 4, 4, 4, 4] };
}

/** Leaves: a green leaf tumbling through four turns, then a sliver. */
function leaves(): FrameSet {
  const k: Record<string, Tone> = { K: ['leaf', 0], g: ['leaf', 2], l: ['leaf', 3], s: ['leaf', 1] };
  const a = ['...KKK.', '..KlgsK', '.KlgsgK', 'KlgsgK.', 'KgsgK..', '.KKK...', 'K......'];
  const b = ['.KKKK..', 'KlggsK.', 'KsssssK', '.KggsgK', '..KKKK.'];
  const c = ['.KKK...', 'KsglK..', 'KgsglK.', '.KgsglK', '..KsgsK', '...KKK.', '......K'];
  const d = ['..KK..', '.KlgK.', 'KlgsK.', '.KsK..', '..K...'];
  const e = ['KK...', '.KgK.', '...KK'];
  return { name: 'trail-leaves', frames: [typed(a, k), typed(b, k), typed(c, k), typed(d, k), typed(e, k)], holds: [4, 4, 4, 4, 4] };
}

/** Hearts: a red heart that beats once and shrinks away. */
function hearts(): FrameSet {
  const k: Record<string, Tone> = { K: ['red', 0], r: ['red', 2], l: ['red', 3], W: ['ink', 2] };
  const big = ['.KK.KK.', 'KWlKrrK', 'KlrrrrK', 'KrrrrrK', '.KrrrK.', '..KrK..', '...K...'];
  const huge = ['.KKK.KKK.', 'KWllKrrrK', 'KlrrrrrrK', 'KrrrrrrrK', '.KrrrrrK.', '..KrrrK..', '...KrK...', '....K....'];
  const mid = ['.K.K.', 'KlKrK', 'KrrrK', '.KrK.', '..K..'];
  const small = ['K.K', 'KrK', '.K.'];
  return { name: 'trail-hearts', frames: [typed(big, k), typed(huge, k), typed(big, k), typed(mid, k), typed(small, k)], holds: [3, 4, 4, 4, 5] };
}

/** Soot Puffs: a dark sooty cloud of round lobes that billows, then thins out. */
function soot(): FrameSet {
  const k: Record<string, Tone> = { K: ['ink', 0], d: ['bomb', 2], s: ['bomb', 3], l: ['stone', 1] };
  const a = ['.KKK.', 'KlsdK', 'KsddK', '.KKK.'];
  const b = ['..KK.KK.', '.KlsKsdK', 'KlsdddK.', 'KsdddddK', '.KKKKKK.'];
  const c = ['...KK..KK.', '.KKlsKKsdK', 'KlsddddddK', 'KsdddKdddK', 'KdddK.KddK', '.KKK...KK.'];
  const d = ['.KK....KK', 'KsdK..KsK', 'KddK...K.', '.KK......'];
  const e = ['K.....K', '.......', '...K...'];
  return { name: 'trail-soot', frames: [typed(a, k), typed(b, k), typed(c, k), typed(d, k, 0, -1), typed(e, k, 0, -2)], holds: [3, 4, 5, 5, 5] };
}

/** Rainbow: a short four-band rainbow dash that shortens, rounded at the ends. */
function rainbow(): FrameSet {
  const k: Record<string, Tone> = { r: ['red', 2], g: ['gold', 2], v: ['grass', 2], b: ['blue', 2] };
  const frames = [10, 8, 6, 4, 2].map((len) => {
    // The outer bands are 1 px shorter at each end: rounded ends.
    const rows = ['r', 'g', 'v', 'b'].map((c, i) => ((i === 0 || i === 3) && len > 2 ? `.${c.repeat(len - 2)}.` : c.repeat(len)));
    return typed(rows, k);
  });
  return { name: 'trail-rainbow', frames, holds: HOLDS };
}

/** Feathers: a white feather see-sawing down, quill and all. */
function feathers(): FrameSet {
  const k: Record<string, Tone> = { K: ['stone', 0], w: ['ink', 2], s: ['stone', 2], c: ['ink', 3], q: ['stone', 1] };
  const a = ['.......KKK', '.....KKwwK', '...KKwwwsK', '..KwwwsqK.', '.KwwsqsK..', '.KcqsKK...', 'Kq.KK.....', 'K.........'];
  const b = ['..KKKKKK..', '.KwwwwwwKK', 'KqqqqqqqqK', '.KssssssK.', '..KKKKKK..'];
  const c = ['KKK.......', 'KwwKK.....', 'KswwwKK...', '.KqswwwK..', '..KKqswwK.', '....KKqcK.', '......KKqK', '.........K'];
  const d = ['.KKKKK.', 'KwwwwsK', 'KqqqqqK', '.KKKKK.'];
  const e = ['.KKK.', 'KwsqK', '.KKK.'];
  return { name: 'trail-feathers', frames: [typed(a, k), typed(b, k, 0, 1), typed(c, k, 0, 1), typed(d, k, 0, 3), typed(e, k, 0, 4)], holds: [5, 4, 5, 4, 4] };
}

export function trailSets(): FrameSet[] {
  return [dash(), sparks(), bubbles(), notes(), leaves(), hearts(), soot(), rainbow(), feathers()];
}
