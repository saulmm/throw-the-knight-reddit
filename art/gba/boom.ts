/**
 * The cartoon blast, the heart of the game. Second art pass.
 *
 * Design (research section 4, pixel-drawing skill):
 * - What: a handheld cartoon bang with punch. One anticipation flash, a
 *   star burst with a white-hot core, a fat round fireball with a dark
 *   outline and two inner tones whose tongues curl outwards, then a fast
 *   collapse into five separate round smoke puffs that shrink and drift up.
 *   Chunks and sparks fly on arcs. The exaggerated feature is the fat,
 *   lumpy fireball.
 * - Smoke: pale cream to light grey, soft light top-left, no outline, no
 *   holes, no rings.
 * - Sizes: frames 51, 64, and 83 px square (unchanged; the game scales them
 *   further). Air blasts are centred; ground blasts stand on the row at 70%
 *   of the frame height (the game's origin for a ground blast) with a flat
 *   bottom and a dirt spray. A slam is a bigger, harder ground or air bang.
 * - Colours: fire 4 (fireball), red 4 (cooling rim), cinder and smoke
 *   (puffs), ink white (flash and core), bomb 4 (chunks), earth 4 (dirt);
 *   the golden look swaps the fire for gold and throws coins; the magma look
 *   (the Ember magma bomb) has dark basalt smoke and throws glowing lava globs
 *   that splash on the ground; the prism look (the Crystal Canyon's prism
 *   bomb) burns teal and magenta in steel smoke and throws crystal shards.
 * - Read test at 1x: "a big cartoon bang".
 */
import { Img as ImgClass, type Img } from '../image';
import { compose, Layer, type Patch } from './draw';
import type { Ramp } from './style';

export const BOOM_BASE = 64;
/** Ticks per frame: flash, burst, and fireball fast; the smoke hangs and drifts. */
export const BOOM_HOLDS = [2, 2, 3, 3, 4, 4, 5, 6, 7, 8, 8, 8];
const SIZES = [0.8, 1, 1.3] as const;

type Look = 'fire' | 'gold' | 'magma' | 'prism';
type Kind = 'air' | 'ground' | 'slam';
type Pal = { hot: Ramp; rim: Ramp; cool: Ramp; chunk: Ramp };
const PALS: Record<Look, Pal> = {
  fire: { hot: 'fire', rim: 'red', cool: 'smoke', chunk: 'bomb' },
  gold: { hot: 'gold', rim: 'fire', cool: 'smoke', chunk: 'gold' },
  magma: { hot: 'fire', rim: 'red', cool: 'basalt', chunk: 'fire' },
  prism: { hot: 'teal', rim: 'gem', cool: 'steel', chunk: 'gem' },
};

/** Fixed pseudo-random numbers per seed, so the frames of one blast agree. */
function seeded(seed: number): () => number {
  let s = seed * 7919 + 13;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Elapsed time in ticks at the start of frame f. */
function timeAt(f: number): number {
  let t = 0;
  for (let i = 0; i < f; i++) t += BOOM_HOLDS[i] ?? 0;
  return t;
}

/** A flying bit: launch angle (radians, 0 = right, up is negative), speed (px per tick), size. */
type Bit = { a: number; v: number; r: number };

export function boomFrame(look: Look, kind: Kind, k: number, f: number, seed: number): Img {
  const size = Math.round(BOOM_BASE * k);
  const P = PALS[look];
  const ground = kind === 'ground' || kind === 'slam';
  const cx = size / 2;
  /** The ground row for ground blasts: the game puts 70% of the frame height on the surface. */
  const gy = Math.round(size * 0.7);
  const cy = ground ? gy - 9 * k : size / 2;
  const punch = kind === 'slam' ? 1.15 : 1;
  const K = k * punch;
  const rnd = seeded(seed);
  const layers: Layer[] = [];
  const patches: Patch[] = [];
  const L = (name: string, ramp: Ramp, z: number, band = 1, noOutline = false): Layer => {
    const l = new Layer(name, size, size, ramp, z, band, noOutline);
    layers.push(l);
    return l;
  };
  const star = (rOut: number, rIn: number, points: number, turn: number, ramp: Ramp, z: number): Layer => {
    const pts: [number, number][] = [];
    for (let i = 0; i < points * 2; i++) {
      const a = (i / (points * 2)) * Math.PI * 2 + turn;
      const r = i % 2 === 0 ? rOut : rIn;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * (ground ? 0.85 : 1)]);
    }
    return L('star', ramp, z, 2).poly(pts);
  };
  // The fireball: a fat ball with lumps round its rim and tongues that curl out and up.
  const fireball = (r: number, lumps: number, lumpR: number, curl: number, ramp: Ramp, z: number): Layer => {
    const l = L('ball', ramp, z, r > 12 ? 3 : 2).ellipse(cx, cy, r, r * (ground ? 0.92 : 1));
    for (let i = 0; i < lumps; i++) {
      const a = (i / lumps) * Math.PI * 2 - Math.PI / 2 + 0.3;
      const lx = cx + Math.cos(a) * r * 0.82;
      const ly = cy + Math.sin(a) * r * 0.82;
      l.ellipse(lx, ly, lumpR, lumpR);
      if (curl > 0) {
        // A tongue: out along the radius, then bent sideways and up.
        const tx = lx + Math.cos(a) * curl;
        const ty = ly + Math.sin(a) * curl - curl * 0.3;
        const bx = tx + Math.cos(a + 1.3) * curl * 0.6;
        const by = ty + Math.sin(a + 1.3) * curl * 0.6 - curl * 0.3;
        l.capsule(lx, ly, tx, ty, lumpR * 0.62).capsule(tx, ty, bx, by, lumpR * 0.42);
      }
    }
    return l;
  };
  // The white-hot core: an irregular blob (a ball with three uneven lumps), never a round disc.
  const core = (x: number, y: number, r: number, ramp: Ramp, z: number): void => {
    const l = L('core', ramp, z, 0, true).ellipse(x, y, r, r * 0.85);
    l.ellipse(x + r * 0.55, y - r * 0.35, r * 0.55, r * 0.5).ellipse(x - r * 0.6, y + r * 0.2, r * 0.5, r * 0.45).ellipse(x + r * 0.15, y + r * 0.6, r * 0.45, r * 0.4);
  };
  // A ground blast's crater lip: lumps of dirt along the surface in front of the fire, so the frame's bottom
  // (the surface row) reads as earth thrown up, never as a straight cut.
  const lip = (halfW: number): void => {
    if (!ground) return;
    const l = L('lip', 'earth', 6, 2);
    // A low mound highest at the middle, made of overlapping clods of uneven size.
    l.ellipse(cx, gy + 2, halfW, 3 * K);
    const n = Math.max(3, Math.round(halfW / (5 * K)));
    for (let i = 0; i <= n; i++) {
      const x = cx - halfW * 0.85 + (1.7 * halfW * i) / n + (rnd() - 0.5) * 2 * K;
      const fall = 1 - 0.45 * Math.abs((x - cx) / halfW);
      l.ellipse(x, gy + 1, (3.5 + 2 * rnd()) * K, (3 + 2.5 * rnd()) * K * fall);
    }
  };
  // Smoke puffs: separate soft balls, no outline, drifting up and out.
  const puffs = (count: number, dist: number, r: number, rise: number, ramp: Ramp, drift: number): void => {
    const n = ground ? Math.min(4, count) : count;
    for (let i = 0; i < n; i++) {
      const a = ground ? Math.PI + ((i + 0.5) / n) * Math.PI : (i / n) * Math.PI * 2 - Math.PI / 2 + 0.35;
      const rr = r * (0.85 + ((i * 37) % 10) / 30);
      const px = cx + Math.cos(a) * dist * (ground ? 1.45 : 1) + (i % 2 === 0 ? drift : -drift);
      const py = cy + Math.sin(a) * dist * (ground ? 0.55 : 0.85) - rise - (ground ? rr * 0.3 : 0);
      const qy = Math.min(py, ground ? gy - rr : py);
      const l = L(`puff${i}`, ramp, 2 + i * 0.01, rr > 5 ? 2 : 1, true).ellipse(px, qy, rr, rr * 0.92);
      // A lumpy cloud, not a disc: two smaller balls hang off the lower sides (mirrored on odd puffs).
      if (rr > 2.5) {
        const m = i % 2 === 0 ? 1 : -1;
        l.ellipse(px - m * rr * 0.62, qy + rr * 0.28, rr * 0.62, rr * 0.55).ellipse(px + m * rr * 0.58, qy + rr * 0.36, rr * 0.48, rr * 0.42);
      }
    }
  };
  const t = timeAt(f);
  switch (f) {
    case 0: {
      // Anticipation (the game holds this frame through the hit-stop): a crisp white
      // eight-point pop with a thin yellow rim, small and sharp before the burst.
      const pop = (rOut: number, rIn: number): [number, number][] =>
        Array.from({ length: 16 }, (_, i) => {
          const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
          const r = i % 2 === 0 ? (i % 4 === 0 ? rOut : rOut * 0.7) : rIn;
          return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
        });
      L('rim', look === 'gold' ? 'gold' : 'fire', 5, 0).poly(pop(14.5 * K, 6.5 * K));
      L('flash', 'ink', 6, 0, true).poly(pop(12.5 * K, 5 * K)).ellipse(cx, cy, 5 * K, 5 * K);
      break;
    }
    case 1:
      // The star burst: eight sharp points, a white core.
      star(24 * K, 10 * K, 8, Math.PI / 8, P.hot, 3);
      core(cx, cy, 7.5 * K, 'ink', 4);
      lip(14 * K);
      break;
    case 2:
      // The fireball swells over the fading star; the core is still white-hot.
      star(27 * K, 14 * K, 8, Math.PI / 8 + 0.2, P.rim, 1);
      fireball(15 * K, 8, 6.5 * K, 0, P.hot, 3);
      core(cx - 2 * K, cy - 2 * K, 5.5 * K, 'ink', 4);
      lip(18 * K);
      break;
    case 3:
      // Biggest: fat and lumpy, tongues curl out, the core cools to pale yellow.
      fireball(18 * K, 8, 7.5 * K, 5 * K, P.hot, 3);
      core(cx - 3 * K, cy - 3 * K, 5.5 * K, P.hot === 'fire' ? 'cinder' : 'ink', 4);
      lip(21 * K);
      break;
    case 4:
      // The rim cools to red; the fire shrinks inside it; the tongues reach furthest.
      fireball(18.5 * K, 8, 7.5 * K, 7 * K, P.rim, 2);
      fireball(12 * K, 6, 5.5 * K, 0, P.hot, 3);
      lip(21 * K);
      break;
    case 5: {
      // The break: the fireball tears into three ragged lobes of cooling fire, off centre, and smoke boils out
      // between them (no round centre, no ring of petals).
      puffs(4, 12 * K, 11 * K, 2 * K, 'cinder', 1);
      lip(19 * K);
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + 0.5 + i * 2.2 + (rnd() - 0.5) * 0.4;
        const d = (12 + i * 2) * K;
        const lx = cx + Math.cos(a) * d;
        const ly = cy + Math.sin(a) * d * (ground ? 0.6 : 0.9) - 2 * K;
        const r = (9.5 - i * 1.5) * K;
        // A ragged lobe: two overlapping balls stretched along its flight, with a flame tongue trailing off it.
        const ox = Math.cos(a) * r * 0.55;
        const oy = Math.sin(a) * r * 0.45;
        L(`lobe${i}`, i === 0 ? P.hot : P.rim, 3 + i * 0.01, 1)
          .ellipse(lx - ox * 0.4, ly - oy * 0.4, r * 0.8, r * 0.7)
          .ellipse(lx + ox, ly + oy - K, r * 0.62, r * 0.55)
          .capsule(lx, ly, lx - Math.cos(a - 0.6) * r * 1.2, ly - Math.sin(a - 0.6) * r * 1.2 - 2 * K, r * 0.3);
      }
      break;
    }
    case 6:
      puffs(5, 15 * K, 9 * K, 3 * K, P.cool, 1);
      L('ember', 'cinder', 3, 1, true).ellipse(cx, cy - K, 3.5 * K, 3.5 * K);
      break;
    case 7:
      puffs(5, 17 * K, 8 * K, 6 * K, P.cool, 2);
      break;
    case 8:
      puffs(5, 18 * K, 6.5 * K, 9 * K, P.cool, 3);
      break;
    case 9:
      puffs(5, 19 * K, 4.8 * K, 12 * K, P.cool, 4);
      break;
    case 10:
      puffs(5, 19.5 * K, 3.2 * K, 14 * K, P.cool, 5);
      break;
    default:
      puffs(4, 20 * K, 1.8 * K, 16 * K, P.cool, 6);
  }
  // Sparks and chunks on arcs, from the burst until the smoke opens.
  const g = 0.09 * K;
  const bits = (n: number, speed: number, rSize: number): Bit[] =>
    Array.from({ length: n }, (_, i) => ({
      a: ground ? -Math.PI * (0.15 + (0.7 * (i + rnd() * 0.6)) / n) : (i / n) * Math.PI * 2 + rnd() * 0.5,
      v: speed * (0.75 + rnd() * 0.5),
      r: rSize,
    }));
  const tt = Math.max(0, t - 2);
  if (f >= 1 && f <= 7) {
    // Many small shards: more for a bigger blast, never bigger shards.
    const chunks = bits(Math.round((kind === 'slam' ? 6 : 4) * Math.max(1, K) * (look === 'magma' ? 1.5 : 1)), 1.5 * K, 1.6 * K);
    const ch = L('chunks', look === 'gold' ? 'gold' : P.chunk, 1.8, look === 'gold' || look === 'magma' ? 1 : 0);
    for (const b of chunks) {
      const x = cx + Math.cos(b.a) * (8 * K + b.v * tt);
      const y = cy + Math.sin(b.a) * (8 * K + b.v * tt) + 0.5 * g * tt * tt;
      if (ground && y > gy - 1) continue;
      // Shards fly out from inside the fireball: hidden until they clear its edge.
      const cover = ([0, 10, 19, 24, 25, 21, 20, 0][f] ?? 0) * K;
      if (Math.hypot(x - cx, y - cy) < cover) continue;
      if (look === 'gold') ch.ellipse(x, y, 2.2 * Math.min(K, 1.2), 2.2 * Math.min(K, 1.2));
      else if (look === 'prism') {
        // A crystal shard: a small faceted diamond, magenta or teal, with a white glint.
        const tealShard = Math.round(b.a * 10) % 3 === 0;
        patches.push({ x: Math.round(x) - 2, y: Math.round(y) - 3, rows: ['..W..', '.WAa.', 'kAAak', '.kak.', '..k..'], key: tealShard ? { W: ['ink', 2], A: ['teal', 3], a: ['teal', 2], k: ['teal', 0] } : { W: ['ink', 2], A: ['gem', 3], a: ['gem', 2], k: ['gem', 0] } });
      } else if (look === 'magma') {
        // A glob of lava, stretched along its fall, with a white-hot core.
        const rr = 3.4 * Math.min(K, 1.3);
        ch.ellipse(x, y, rr, rr * 1.25);
        patches.push({ x: Math.round(x) - 1, y: Math.round(y) - 1, rows: ['yo', 'oo'], key: { y: ['fire', 3], o: ['fire', 2] } });
      } else {
        // A curved bomb-shell shard with a steel glint, turning as it flies.
        const turn = (f + Math.round(b.a * 3)) % 4;
        const rows = [
          ['KKK.', 'KnhK', '.KKK'],
          ['.KK', 'KhK', 'KnK', 'KK.'],
          ['.KKK', 'KhnK', 'KKK.'],
          ['KK.', 'KnK', 'KhK', '.KK'],
        ][turn] ?? ['KK', 'KK'];
        patches.push({ x: Math.round(x) - 1, y: Math.round(y) - 1, rows, key: { K: ['ink', 0], n: ['bomb', 2], h: ['steel', 3] } });
      }
    }
  }
  if (f >= 1 && f <= 6) {
    const sparks = bits(8, 1.7 * K, 0);
    for (const b of sparks) {
      const d = 10 * K + b.v * tt;
      const x = cx + Math.cos(b.a) * d;
      const y = cy + Math.sin(b.a) * d + 0.5 * g * tt * tt;
      // A short streak along its path, bright white then yellow.
      const len = f <= 3 ? 3 : 2;
      const ax = Math.cos(b.a);
      const ay = Math.sin(b.a) + (g * tt) / Math.max(0.5, b.v);
      const m = Math.hypot(ax, ay) || 1;
      const key = { W: ['ink', 2] as const, y: ['fire', 3] as const, o: ['fire', 2] as const };
      for (let i = 0; i < len; i++) {
        const ch = f <= 3 ? (i === 0 ? 'W' : 'y') : i === 0 ? 'y' : 'o';
        const px = Math.round(x - (ax / m) * i);
        const py = Math.round(y - (ay / m) * i);
        if (ground && py >= gy) continue;
        if (px >= 0 && py >= 0 && px < size && py < size) patches.push({ x: px, y: py, rows: [ch], key });
      }
    }
  }
  // The ground blast: a dirt fan and clods thrown up, and a flat bottom on the surface.
  if (ground && f >= 1 && f <= 4) {
    const dirt = L('dirt', 'earth', 1.5, 1);
    const spread = [10, 15, 18, 19][f - 1] ?? 18;
    const tall = [9, 14, 15, 12][f - 1] ?? 12;
    dirt.poly([
      [cx - spread * K, gy],
      [cx - spread * 0.55 * K, gy - tall * 0.8 * K],
      [cx - 4 * K, gy - 3 * K],
      [cx + 4 * K, gy - 3 * K],
      [cx + spread * 0.55 * K, gy - tall * 0.8 * K],
      [cx + spread * K, gy],
    ]);
  }
  if (ground && f >= 1 && f <= 7) {
    const clods = L('clods', 'earth', f >= 5 ? 6.5 : 1.6, 0);
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * (0.18 + (0.64 * i) / 5);
      const v = (0.9 + ((i * 7) % 5) / 10) * K;
      const x = cx + Math.cos(a) * (6 * K + v * tt);
      const y = gy - 2 + Math.sin(a) * (6 * K + v * tt) + 0.5 * g * 1.3 * tt * tt;
      if (y < gy - 1) clods.roundRect(x - 1.2 * K, y - 1.2 * K, 2.4 * K, 2.4 * K, 0.8);
    }
  }
  if (kind === 'slam' && f >= 2 && f <= 4) {
    // The slam's ground wave: a bright flat streak along the surface.
    const sw = L('wave', 'ink', 8, 0, true);
    const reach = [16, 22, 25][f - 2] ?? 22;
    sw.roundRect(cx - reach * K, gy - 2, reach * 2 * K, 2, 1);
  }
  if (look === 'magma' && ground && f >= 4) {
    // The globs splash down: glowing puddles spread on the surface each side, where the lava pool will lie.
    const pud = L('puddles', 'fire', 7.5, 1);
    const spread = Math.min(1, (f - 3) / 4);
    for (const [dx, w] of [[-14, 6], [-5, 9], [7, 7], [16, 5]] as const) pud.ellipse(cx + dx * K * (0.7 + 0.3 * spread), gy - 0.5, w * K * 0.6 * spread + 2, 2.6);
    for (let i = 0; i < pud.mask.length; i++) if (Math.floor(i / size) > gy) pud.mask[i] = 0;
  }
  if (look === 'gold' && f >= 3 && f <= 10) {
    // The jackpot glitters: four-point sparkles twinkle round the smoke.
    const key = { W: ['ink', 2] as const, y: ['gold', 3] as const };
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + f * 0.9;
      const d = (12 + ((i * 5 + f) % 4) * 3) * K;
      const x = Math.round(cx + Math.cos(a) * d);
      const y = Math.round(cy + Math.sin(a) * d * 0.8 - (f - 3) * 1.5 * K);
      const big = (i + f) % 2 === 0;
      if (ground && y + 2 >= gy) continue;
      patches.push({ x: x - (big ? 2 : 1), y: y - (big ? 2 : 1), rows: big ? ['..W..', '..y..', 'WyWyW', '..y..', '..W..'] : ['.y.', 'yWy', '.y.'], key });
    }
  }
  const img = compose({ w: size, h: size, layers, patches });
  if (ground) for (let y = gy + 1; y < size; y++) img.data.fill(0, y * size * 4, (y + 1) * size * 4);
  return img;
}

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

/** The air blasts the game plays today: `size0..2`, same names and frame sizes as before. */
export function boomAnims(look: Look): FrameSet[] {
  return [0, 1, 2].map((si) => ({
    name: `size${si}`,
    frames: BOOM_HOLDS.map((_, f) => boomFrame(look, 'air', SIZES[si] ?? 1, f, 11 + si)),
    holds: [...BOOM_HOLDS],
  }));
}

/**
 * The blasts drawn at native size (the game never scales them): cells of 96,
 * 128, 160, and 208 art px, each re-simulated at its size. Sheets
 * `blast-<fire|gold|ground>-<0..3>`, each with the 12 frames in two rows
 * (`a` frames 0 to 5, `b` frames 6 to 11) to keep the enlarged texture
 * narrow; ground frames are cropped at the surface, and ground size 3 is the
 * slam.
 */
export const BLAST_K = [1.5, 2, 2.5, 3.25] as const;
export function blastSheets(): { name: string; sets: FrameSet[] }[] {
  const out: { name: string; sets: FrameSet[] }[] = [];
  const split = (frames: Img[]): FrameSet[] => [
    { name: 'a', frames: frames.slice(0, 6), holds: BOOM_HOLDS.slice(0, 6) },
    { name: 'b', frames: frames.slice(6), holds: BOOM_HOLDS.slice(6) },
  ];
  BLAST_K.forEach((k, si) => {
    for (const look of ['fire', 'gold'] as const) out.push({ name: `blast-${look}-${si}`, sets: split(BOOM_HOLDS.map((_, f) => boomFrame(look, 'air', k, f, 11 + si))) });
    const gy = Math.round(Math.round(BOOM_BASE * k) * 0.7);
    // The magma bomb's blasts (the Ember Foothills' special): only size 1, the big bomb's, to keep texture memory low.
    if (si === 1) {
      out.push({ name: 'blast-magma-1', sets: split(BOOM_HOLDS.map((_, f) => boomFrame('magma', 'air', k, f, 31))) });
      // The prism bomb's (the Crystal Canyon's special): a teal and magenta flash that throws crystal shards.
      out.push({ name: 'blast-prism-1', sets: split(BOOM_HOLDS.map((_, f) => boomFrame('prism', 'air', k, f, 41))) });
      out.push({ name: 'blast-prism-ground-1', sets: split(BOOM_HOLDS.map((_, f) => cropTo(boomFrame('prism', 'ground', k, f, 41), gy))) });
      out.push({ name: 'blast-magma-ground-1', sets: split(BOOM_HOLDS.map((_, f) => cropTo(boomFrame('magma', 'ground', k, f, 31), gy))) });
    }
    out.push({ name: `blast-ground-${si}`, sets: split(BOOM_HOLDS.map((_, f) => cropTo(boomFrame('fire', si === 3 ? 'slam' : 'ground', k, f, 11 + si), gy))) });
  });
  return out;
}

/** Copies the rows of a frame down to and including `last`. */
function cropTo(img: Img, last: number): Img {
  const out = new ImgClass(img.w, last + 1);
  out.data.set(img.data.subarray(0, img.w * (last + 1) * 4));
  return out;
}

/**
 * The ground blasts (sheet boom-ground, fire look): `ground0..2` for the
 * three sizes and `slam` for a dive slam. Each frame is cropped at the
 * surface: its bottom row is the ground, so the game draws it with origin
 * (0.5, 1) on the surface. Frame widths match size0..2 (51, 64, 83).
 */
export function groundAnims(): FrameSet[] {
  const set = (name: string, kind: Kind, si: number): FrameSet => {
    const k = SIZES[si] ?? 1;
    const size = Math.round(BOOM_BASE * k);
    const gy = Math.round(size * 0.7);
    return { name, frames: BOOM_HOLDS.map((_, f) => cropTo(boomFrame('fire', kind, k, f, 11 + si), gy)), holds: [...BOOM_HOLDS] };
  };
  return [set('ground0', 'ground', 0), set('ground1', 'ground', 1), set('ground2', 'ground', 2), set('slam', 'slam', 2)];
}
