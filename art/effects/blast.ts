import { BLAST, LIGHT, type MaterialName } from '../config';
import { Img } from '../image';
import { colour } from '../palette';
import type { Anim } from '../sheet';

/** Variant A burns with grey smoke and leaves a scorch; variant B burns with ink-black smoke and leaves an ink splat. */
export type BlastMode = 'smoke' | 'ink';

/** Deterministic random numbers, so each seed bakes the same blast every time. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Value noise on a lattice with the given period, smooth between lattice points. */
function valueNoise(
  seed: number
): (x: number, y: number, period: number) => number {
  const hash = (ix: number, iy: number): number => {
    let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  return (x, y, period) => {
    const fx = x / period;
    const fy = y / period;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * sx;
    const b = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * sx;
    return a + (b - a) * sy;
  };
}

type Blob = {
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  r0: number;
  life: number;
  cool: number;
};
type Puff = {
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  r0: number;
  r1: number;
  t0: number;
  life: number;
  spin: number;
};
type Live = { x: number; y: number; r: number; temp: number; spin: number };
type Shard = {
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  a0: number;
  w: number;
  size: number;
};
type Drop = { x0: number; y0: number; vx: number; vy: number; size: number };

/** Colour index codes in the reduced grid: -1 empty, 0..6 fire tones, 10..14 smoke tones. */
const SMOKE = 10;

const N4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

function frameTimes(): number[] {
  const out: number[] = [];
  let t = 0;
  for (const h of BLAST.holds) {
    out.push(t / 60);
    t += h;
  }
  return out;
}

type Geometry = {
  cell: number;
  cx: number;
  cy: number;
  ground: number;
  scale: number;
};

function liveBlobs(blobs: readonly Blob[], t: number, scale: number): Live[] {
  return blobs
    .map((b) => {
      const decay = (1 - Math.exp(-BLAST.drag * t)) / BLAST.drag;
      const grow = 1 + BLAST.growAmount * Math.min(1, t / BLAST.growTime);
      const fade =
        t <= BLAST.growTime
          ? 1
          : Math.max(0, 1 - (t - BLAST.growTime) / (b.life - BLAST.growTime));
      return {
        x: b.x0 + b.vx * decay,
        y: b.y0 + b.vy * decay - 0.5 * BLAST.buoyancy * scale * t * t,
        r: b.r0 * grow * fade,
        temp: Math.exp(-t / (BLAST.coolTime * b.cool)),
        spin: 0,
      };
    })
    .filter((b) => b.r > 0.3);
}

function livePuffs(puffs: readonly Puff[], t: number, scale: number): Live[] {
  return puffs
    .filter((p) => t >= p.t0)
    .map((p) => {
      const age = t - p.t0;
      const k = Math.min(1, age / p.life);
      const decay = (1 - Math.exp(-2.2 * age)) / 2.2;
      const r =
        k < 0.66
          ? p.r0 + (p.r1 - p.r0) * Math.sqrt(k / 0.66)
          : p.r1 * (1 - (k - 0.66) / 0.34);
      return {
        x: p.x0 + p.vx * decay,
        y: p.y0 + p.vy * decay - 0.5 * BLAST.smokeRise * scale * age * age,
        r,
        temp: 0,
        spin: p.spin * age,
      };
    })
    .filter((p) => p.r > 0.3);
}

/** One frame of the blast field at 4x, reduced to cell pixels by majority vote, with lobe seams. */
function blastFrame(
  blobs: readonly Blob[],
  puffs: readonly Puff[],
  noise: ReturnType<typeof valueNoise>,
  t: number,
  frame: number,
  g: Geometry
): Int8Array {
  const os = BLAST.oversample;
  const { cell, cx, cy, ground, scale } = g;
  const n = cell * os;
  const threshold =
    1 + Math.max(0, frame - BLAST.holesFrom + 1) * BLAST.holeStep;
  const fire = liveBlobs(blobs, t, scale);
  const smoke = livePuffs(puffs, t, scale);
  const L = Math.hypot(LIGHT.x, LIGHT.y);
  const tongue = BLAST.tongues;
  const tongueAmp = tongue.amplitude * Math.max(0, 1 - t / tongue.fadeTime);
  const coreR =
    BLAST.core.radius * scale * Math.max(0, 1 - t / BLAST.core.life);

  const field = (
    x: number,
    y: number,
    set: readonly Live[],
    polar: boolean
  ): { f: number; temp: number; lobe: number; spin: number } => {
    let f = 0;
    let tw = 0;
    let lobe = -1;
    let lobeW = 0;
    for (const [bi, b] of set.entries()) {
      // r^2/d^2 with compact support: 1 at the blob radius, 0 at twice the radius.
      const d2 = (x - b.x) ** 2 + (y - b.y) ** 2 + 0.5;
      const w = Math.max(0, (b.r * b.r) / d2 - 0.25) / 0.75;
      if (w === 0) continue;
      if (w > lobeW) [lobe, lobeW] = [bi, w];
      f += w;
      tw += w * b.temp;
    }
    if (f === 0) return { f: 0, temp: 0, lobe: -1, spin: 0 };
    const rise = BLAST.noiseRise * t;
    let nz =
      (noise(x, y + rise, BLAST.noisePeriods[0]) - 0.5) *
        2 *
        BLAST.noiseAmplitude +
      (noise(x + 31, y + rise * 1.3, BLAST.noisePeriods[1]) - 0.5) *
        BLAST.noiseAmplitude;
    if (polar && tongueAmp > 0) {
      // Flame tongues: noise along the arc and outwards from the centre, scrolling outwards.
      // It only acts near the rim, so the tongues lick out of the mass instead of breaking it up.
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy);
      const arc = Math.atan2(dy, dx) * 16;
      // Acts from just outside the rim to just inside it, so tongues reach out past the mass.
      const rim = Math.max(0, 1 - Math.abs(f - threshold * 0.85) / 1.2);
      nz +=
        (noise(arc + 200, r - tongue.speed * t, tongue.radialPeriod) * 0.6 +
          noise(arc * 1.7, r * 0.5, tongue.arcPeriod) * 0.4 -
          0.5) *
        2 *
        tongueAmp *
        rim;
    }
    const depth = Math.min(1, Math.max(0, (f - 1) / 2.5));
    const spin = lobe >= 0 ? (set[lobe]?.spin ?? 0) : 0;
    return {
      f: f + nz * Math.min(1, f),
      temp: (tw / f) * (0.55 + 0.6 * depth),
      lobe,
      spin,
    };
  };
  // Light on a field surface: the outward normal is minus the gradient, lit when it faces the key light.
  const lightOn = (
    x: number,
    y: number,
    set: readonly Live[],
    polar: boolean
  ): number => {
    const e = 0.75;
    const gx = field(x + e, y, set, polar).f - field(x - e, y, set, polar).f;
    const gy = field(x, y + e, set, polar).f - field(x, y - e, set, polar).f;
    const len = Math.hypot(gx, gy);
    return len < 1e-6 ? 0 : -(gx * LIGHT.x + gy * LIGHT.y) / (len * L);
  };

  const big = new Int8Array(n * n).fill(-1);
  const bigLobe = new Int16Array(n * n).fill(-1);
  const bigShallow = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / os;
      const y = (j + 0.5) / os;
      // Nothing burns below the ground line.
      if (y > ground) continue;
      const k = j * n + i;
      const fv = field(x, y, fire, true);
      let code = -1;
      if (fv.f > threshold) {
        bigLobe[k] = fv.lobe;
        bigShallow[k] = fv.f < threshold + BLAST.seamDepth ? 1 : 0;
        // The white-hot core: its radius wobbles with the angle, with a ring of yellow round it.
        const ca = Math.atan2(y - cy, x - cx);
        const cr = coreR * (0.8 + 0.45 * noise(ca * 6 + 50, t * 30, 2.5));
        const cd = Math.hypot(x - cx, y - cy);
        if (cd < cr) code = 6;
        else if (cd < cr + 2.5 * scale && coreR > 0) code = 5;
        else {
          BLAST.bands.forEach((band, bi) => {
            if (code < 0 && fv.temp >= band) code = 6 - bi;
          });
          if (code >= 0 && fv.f < threshold + 1.4) {
            const lit = lightOn(x, y, fire, true);
            code = Math.max(
              0,
              Math.min(6, code + (lit > 0.45 ? 1 : lit < -0.3 ? -1 : 0))
            );
          }
        }
      }
      if (code < 0) {
        const sv = field(x, y, smoke, false);
        const burnt = fv.f > threshold;
        if (sv.f > threshold || burnt) {
          if (sv.f > threshold) {
            bigLobe[k] = 1000 + sv.lobe;
            bigShallow[k] = sv.f < threshold + BLAST.seamDepth ? 1 : 0;
          }
          const lit = lightOn(x, y, sv.f > threshold ? smoke : fire, false);
          // Spin: a blotch pattern rotating about the puff centre, so each puff visibly turns.
          const p = smoke[sv.lobe];
          let swirl = 0;
          if (p !== undefined) {
            const a = sv.spin;
            const rx = (x - p.x) * Math.cos(a) - (y - p.y) * Math.sin(a);
            const ry = (x - p.x) * Math.sin(a) + (y - p.y) * Math.cos(a);
            swirl = (noise(rx + 500, ry + 500, 4) - 0.5) * 0.7;
          }
          const s = lit + swirl;
          code = SMOKE + (s > 0.7 ? 4 : s > 0.3 ? 3 : s > -0.2 ? 2 : 1);
        }
      }
      big[k] = code;
    }
  }

  const out = new Int8Array(cell * cell).fill(-1);
  const lobes = new Int16Array(cell * cell).fill(-1);
  const shallow = new Uint8Array(cell * cell);
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      const counts = new Map<number, number>();
      const lobeCounts = new Map<number, number>();
      let shallowN = 0;
      for (let sy = 0; sy < os; sy++) {
        for (let sx = 0; sx < os; sx++) {
          const k = (y * os + sy) * n + x * os + sx;
          const v = big[k] ?? -1;
          counts.set(v, (counts.get(v) ?? 0) + 1);
          shallowN += bigShallow[k] ?? 0;
          const l = bigLobe[k] ?? -1;
          lobeCounts.set(l, (lobeCounts.get(l) ?? 0) + 1);
        }
      }
      let best = -1;
      let bestN = -1;
      for (const [v, c] of counts) if (c > bestN) [best, bestN] = [v, c];
      out[y * cell + x] = best;
      let bl = -1;
      let blN = -1;
      for (const [v, c] of lobeCounts) if (c > blN) [bl, blN] = [v, c];
      lobes[y * cell + x] = bl;
      shallow[y * cell + x] = shallowN * 2 >= os * os ? 1 : 0;
    }
  }
  // Cauliflower: where two lobes meet in the outer layer, the pixel on the shadow side darkens one tone.
  const shaded = out.slice();
  for (let y = 1; y < cell; y++) {
    for (let x = 1; x < cell; x++) {
      const k = y * cell + x;
      const v = out[k] ?? -1;
      if (v < 0) continue;
      const me = lobes[k] ?? -1;
      const left = lobes[k - 1] ?? -1;
      const up = lobes[k - cell] ?? -1;
      const seam =
        (left >= 0 && left !== me && (out[k - 1] ?? -1) >= 0) ||
        (up >= 0 && up !== me && (out[k - cell] ?? -1) >= 0);
      if (!seam || shallow[k] !== 1 || (v < SMOKE && v >= 5)) continue;
      shaded[k] = v >= SMOKE ? Math.max(SMOKE, v - 1) : Math.max(0, v - 1);
    }
  }
  return shaded;
}

/** Removes connected regions smaller than the minimum cluster. */
function removeSmallClusters(g: Int8Array, cell: number): void {
  const seen = new Uint8Array(g.length);
  for (let start = 0; start < g.length; start++) {
    if (seen[start] === 1 || (g[start] ?? -1) < 0) continue;
    const v = g[start] ?? -1;
    const stack = [start];
    const members: number[] = [];
    seen[start] = 1;
    while (stack.length > 0) {
      const p = stack.pop() ?? 0;
      members.push(p);
      for (const [dx, dy] of N4) {
        const qx = (p % cell) + dx;
        const qy = Math.floor(p / cell) + dy;
        if (qx < 0 || qy < 0 || qx >= cell || qy >= cell) continue;
        const q = qy * cell + qx;
        if (seen[q] === 1 || g[q] !== v) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    if (members.length >= BLAST.minCluster) continue;
    const counts = new Map<number, number>();
    for (const p of members) {
      for (const [dx, dy] of N4) {
        const qx = (p % cell) + dx;
        const qy = Math.floor(p / cell) + dy;
        const q = qy * cell + qx;
        if (qx < 0 || qy < 0 || qx >= cell || qy >= cell || g[q] === v)
          continue;
        counts.set(g[q] ?? -1, (counts.get(g[q] ?? -1) ?? 0) + 1);
      }
    }
    let best = -1;
    let bestN = -1;
    for (const [c, k] of counts) if (k > bestN) [best, bestN] = [c, k];
    for (const p of members) g[p] = best;
  }
}

function smokeMaterial(mode: BlastMode): MaterialName {
  return mode === 'ink' ? 'inkfx' : 'smoke';
}

/** Codes to colours: fire crust at the edge, smoke with a dark lower-right rim, late smoke breaking up. */
function toImage(
  img: Img,
  g: Int8Array,
  cell: number,
  frame: number,
  mode: BlastMode
): void {
  const at = (x: number, y: number): number =>
    x < 0 || y < 0 || x >= cell || y >= cell ? -1 : (g[y * cell + x] ?? -1);
  const sm = smokeMaterial(mode);
  for (let y = 0; y < cell; y++) {
    for (let x = 0; x < cell; x++) {
      const v = at(x, y);
      if (v < 0) continue;
      if (v >= SMOKE) {
        const outer = N4.some(([dx, dy]) => at(x + 2 * dx, y + 2 * dy) < 0);
        if (frame >= 13 && outer && (x + y) % 2 === 0) continue;
        const rim = at(x + 1, y) < 0 || at(x, y + 1) < 0;
        // Ink smoke stays dark: its lightest tone is the third step, so it reads as ink, not cloud.
        const tone = mode === 'ink' ? Math.min(2, v - SMOKE - 1) : v - SMOKE;
        img.set(x, y, colour(sm, rim ? 0 : Math.max(0, tone)));
        continue;
      }
      const edge = N4.some(
        ([dx, dy]) => at(x + dx, y + dy) < 0 || at(x + dx, y + dy) >= SMOKE
      );
      img.set(x, y, colour('fire', edge && v <= 3 ? Math.max(0, v - 2) : v));
    }
  }
}

/** Radial streaks from the core in the first frames: white inside, yellow outside. */
function drawStreaks(
  img: Img,
  g: Geometry,
  angles: readonly number[],
  frame: number
): void {
  if (frame >= BLAST.streaks.frames) return;
  const [l0, l1] = BLAST.streaks.length;
  const len = (l0 + ((l1 - l0) * frame) / (BLAST.streaks.frames - 1)) * g.scale;
  for (const [i, a] of angles.entries()) {
    const r0 = len * 0.35 + (i % 3) * 2;
    const r1 = len * (0.75 + (0.25 * ((i * 7) % 5)) / 4);
    for (let r = r0; r < r1; r += 0.5) {
      const x = Math.round(g.cx + Math.cos(a) * r);
      const y = Math.round(g.cy + Math.sin(a) * r);
      if (y > g.ground) break;
      img.set(x, y, colour('fire', r < (r0 + r1) / 2 ? 6 : 5));
    }
  }
}

/**
 * Flame tongues: tapered licks that grow out of the rim and curl upwards.
 * Each finds the rim along its angle, then draws from just inside it outwards,
 * in the colour of the fire at its base, one step darker at the tip.
 */
function drawTongues(
  img: Img,
  g: Geometry,
  angles: readonly number[],
  frame: number
): void {
  const len = BLAST.tongueLengths[frame] ?? 0;
  if (len <= 0) return;
  for (const [i, a] of angles.entries()) {
    let r = 2;
    while (
      r < g.cell &&
      img.opaque(
        Math.round(g.cx + Math.cos(a) * r),
        Math.round(g.cy + Math.sin(a) * r)
      )
    )
      r++;
    if (r < 4) continue;
    const bx = g.cx + Math.cos(a) * (r - 2);
    const by = g.cy + Math.sin(a) * (r - 2);
    const bi = (Math.round(by) * img.w + Math.round(bx)) * 4;
    const base: readonly [number, number, number] = [
      img.data[bi] ?? 0,
      img.data[bi + 1] ?? 0,
      img.data[bi + 2] ?? 0,
    ];
    const l = len * g.scale * (0.7 + 0.6 * (((i * 5) % 7) / 6));
    const w0 = 2.4 * g.scale;
    for (let s = 0; s < l + 2; s += 0.4) {
      const k = s / (l + 2);
      // Curl: the tongue bends towards up as it grows, like flame rising.
      const bend = k * k * 0.9;
      const ang = a + (Math.sin(a) > -0.5 ? -Math.sign(Math.cos(a)) * bend : 0);
      const px = bx + Math.cos(ang) * s;
      const py = by + Math.sin(ang) * s - bend * 3;
      const w = w0 * (1 - k);
      for (let dy = -w; dy <= w; dy += 0.5) {
        for (let dx = -w; dx <= w; dx += 0.5) {
          if (dx * dx + dy * dy > w * w) continue;
          const x = Math.round(px + dx);
          const y = Math.round(py + dy);
          if (y > g.ground) continue;
          img.set(
            x,
            y,
            k > 0.65 ? colour('fire', 2) : k > 0.35 ? colour('fire', 3) : base
          );
        }
      }
    }
  }
}

/** The ground flash line under the first frames. */
function drawFlashLine(img: Img, g: Geometry, frame: number): void {
  if (frame > 2) return;
  const half = (18 + frame * 14) * g.scale;
  for (let x = Math.round(g.cx - half); x <= Math.round(g.cx + half); x++) {
    const d = Math.abs(x - g.cx) / half;
    img.set(x, g.ground, colour('fire', d < 0.5 ? 6 : 5));
    if (d < 0.7 && frame < 2)
      img.set(x, g.ground - 1, colour('fire', d < 0.35 ? 6 : 4));
  }
}

/** The mark left on the ground: a scorch for variant A, an ink splat with spatters for variant B. */
function drawGroundMark(
  img: Img,
  g: Geometry,
  frame: number,
  mode: BlastMode,
  rnd: readonly number[]
): void {
  const s = BLAST.scorch;
  if (frame < s.from) return;
  const k = Math.min(1, (frame - s.from + 1) / s.grow);
  const half = s.halfWidth * g.cell * k;
  const m: MaterialName = mode === 'ink' ? 'inkfx' : 'smoke';
  for (let x = Math.floor(g.cx - half - 2); x <= g.cx + half + 2; x++) {
    const d = Math.abs(x - g.cx) / Math.max(1, half);
    // An irregular rim: the mark is 2 to 4 px deep, deeper in the middle, ragged by a fixed pattern.
    const wobble = (rnd[(x + 200) % rnd.length] ?? 0.5) - 0.5;
    const depth = Math.round((1 - d * d) * 3 + wobble * 1.4);
    for (let dy = 0; dy < depth; dy++)
      if (!img.opaque(x, g.ground + 1 + dy))
        img.set(x, g.ground + 1 + dy, colour(m, dy === 0 ? 0 : 1));
    if (d < 1 && depth > 0 && !img.opaque(x, g.ground))
      img.set(x, g.ground, colour(m, 0));
  }
  if (mode === 'ink' && k >= 0.5) {
    // Spatters beyond the splat, with one light pixel on the larger ones.
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = Math.round(
        g.cx + side * (half + 3 + (rnd[i] ?? 0) * 10 * g.scale)
      );
      const y = g.ground + 1 + Math.round((rnd[i + 8] ?? 0) * 3);
      img.set(x, y, colour('inkfx', 0));
      if (i < 3) {
        img.set(x + 1, y, colour('inkfx', 0));
        img.set(x, y - 1, colour('inkfx', 3));
      }
    }
  }
}

/** Ink drops on arcs, stretched along their path while fast; they fly behind the fire. */
function drawDrops(
  img: Img,
  drops: readonly Drop[],
  t: number,
  frame: number
): void {
  if (frame < 1 || frame > 11) return;
  for (const d of drops) {
    const vx = d.vx;
    const vy = d.vy + BLAST.dropletGravity * t;
    const x = d.x0 + vx * t;
    const y = d.y0 + d.vy * t + 0.5 * BLAST.dropletGravity * t * t;
    const speed = Math.hypot(vx, vy);
    const len = Math.min(4, speed / 60);
    const put = (px: number, py: number, tone: number): void => {
      if (!img.opaque(px, py)) img.set(px, py, colour('inkfx', tone));
    };
    for (let s = 0; s <= len; s += 0.5)
      put(
        Math.round(x - (vx / speed) * s),
        Math.round(y - (vy / speed) * s),
        s === 0 ? 1 : 0
      );
    if (d.size > 1) {
      put(Math.round(x) + 1, Math.round(y), 1);
      put(Math.round(x), Math.round(y) - 1, 3);
    }
  }
}

/** Pot shards: small blue pieces that spin and bounce once on the ground. */
function drawShards(
  img: Img,
  shards: readonly Shard[],
  g: Geometry,
  t: number,
  frame: number
): void {
  if (frame < 1 || frame > 13) return;
  const sh = BLAST.shards;
  for (const s of shards) {
    let x = s.x0 + s.vx * t;
    let y = s.y0 + s.vy * t + 0.5 * sh.gravity * t * t;
    // One bounce: past the ground, mirror the overshoot with the kept energy.
    if (y > g.ground) {
      const over = y - g.ground;
      y = g.ground - over * sh.bounce;
      x = s.x0 + s.vx * t * 0.8;
    }
    const a = s.a0 + s.w * t;
    // A shard is a small quad; its corners turn with the spin, then it is filled at pixel centres.
    const corners: readonly (readonly [number, number])[] = [
      [-s.size, -s.size * 0.4],
      [s.size * 0.8, -s.size * 0.6],
      [s.size, s.size * 0.5],
      [-s.size * 0.6, s.size * 0.6],
    ];
    const pts = corners.map(
      ([px, py]) =>
        [
          x + px * Math.cos(a) - py * Math.sin(a),
          y + px * Math.sin(a) + py * Math.cos(a),
        ] as const
    );
    for (let py = Math.floor(y - s.size - 1); py <= y + s.size + 1; py++) {
      for (let px = Math.floor(x - s.size - 1); px <= x + s.size + 1; px++) {
        let inside = true;
        for (let i = 0; i < 4; i++) {
          const p0 = pts[i];
          const p1 = pts[(i + 1) % 4];
          if (p0 === undefined || p1 === undefined) continue;
          if (
            (p1[0] - p0[0]) * (py + 0.5 - p0[1]) -
              (px + 0.5 - p0[0]) * (p1[1] - p0[1]) <
            0
          )
            inside = false;
        }
        if (inside) img.set(px, py, colour('blue', px + py < x + y ? 3 : 1));
      }
    }
    img.set(Math.round(x), Math.round(y), colour('blue', 4));
  }
}

/** One blast: 16 frames for one seed, one size, one mode. */
function blast(seed: number, scale: number, mode: BlastMode): Img[] {
  const cell = Math.round(BLAST.cell * scale);
  const rnd = mulberry32(seed);
  const g: Geometry = {
    cell,
    cx: cell / 2,
    cy: Math.round(cell * BLAST.centreY),
    ground: Math.round(cell * BLAST.groundY),
    scale,
  };
  const blobs: Blob[] = Array.from({ length: BLAST.blobs }, (_, i) => {
    const lobe = BLAST.lobes[i % BLAST.lobes.length] ?? -90;
    const a = ((lobe + (rnd() - 0.5) * 2 * BLAST.lobeSpread) * Math.PI) / 180;
    const d = rnd() * BLAST.startSpread * scale;
    // A third of the blobs stay near the centre as the body; the rest fly out with their lobe.
    const body = i % 3 === 0;
    const speed =
      (body ? 0.15 : 1) *
      (BLAST.speed[0] + rnd() * (BLAST.speed[1] - BLAST.speed[0])) *
      scale;
    return {
      x0: g.cx + d * Math.cos(a),
      y0: g.cy + d * Math.sin(a) * 0.6,
      vx: speed * Math.cos(a),
      vy: speed * Math.sin(a),
      r0:
        (body ? 0.8 : 1) *
        (BLAST.radius[0] + rnd() * (BLAST.radius[1] - BLAST.radius[0])) *
        scale,
      life: BLAST.life[0] + rnd() * (BLAST.life[1] - BLAST.life[0]),
      cool: 0.6 + 0.8 * rnd(),
    };
  });
  const puffs: Puff[] = [];
  for (const [li, lobe] of BLAST.lobes.entries()) {
    const la = (lobe * Math.PI) / 180;
    for (let k = 0; k < BLAST.puffsPerLobe; k++) {
      const a = la + (rnd() - 0.5) * 0.7;
      const d = (8 + rnd() * 10) * scale;
      const speed = (22 + rnd() * 30) * scale;
      puffs.push({
        x0: g.cx + d * Math.cos(a),
        y0: g.cy + d * Math.sin(a) * 0.8,
        vx: speed * Math.cos(a),
        vy: speed * Math.sin(a) * 0.7,
        r0: (3 + rnd() * 3) * scale,
        r1: (8 + rnd() * 6) * scale,
        t0: 0.08 + rnd() * 0.2,
        life: 0.6 + rnd() * 0.35,
        spin:
          BLAST.puffSpin *
          (li === 0 ? -1 : li === 2 ? 1 : rnd() < 0.5 ? -1 : 1),
      });
    }
  }
  const drops: Drop[] = Array.from({ length: BLAST.droplets }, () => {
    const a = ((-25 - rnd() * 130) * Math.PI) / 180;
    const speed = (170 + rnd() * 110) * scale;
    return {
      x0: g.cx,
      y0: g.cy - 2 * scale,
      vx: speed * Math.cos(a),
      vy: speed * Math.sin(a),
      size: rnd() > 0.4 ? 2 : 1,
    };
  });
  const shards: Shard[] = Array.from({ length: BLAST.shards.count }, () => {
    const a = ((-30 - rnd() * 120) * Math.PI) / 180;
    const sp =
      (BLAST.shards.speed[0] +
        rnd() * (BLAST.shards.speed[1] - BLAST.shards.speed[0])) *
      scale;
    return {
      x0: g.cx,
      y0: g.cy + 2,
      vx: sp * Math.cos(a),
      vy: sp * Math.sin(a),
      a0: rnd() * 6.28,
      w: (rnd() < 0.5 ? -1 : 1) * (8 + rnd() * 10),
      size: (1.3 + rnd() * 1.2) * Math.max(1, scale),
    };
  });
  const streakAngles = Array.from(
    { length: BLAST.streaks.count },
    (_, i) =>
      -Math.PI * (0.04 + (0.92 * i) / (BLAST.streaks.count - 1)) +
      (rnd() - 0.5) * 0.18
  );
  const ragged = Array.from({ length: 400 }, () => rnd());
  const tongueAngles = Array.from(
    { length: BLAST.tongueCount },
    (_, i) =>
      -Math.PI * (0.02 + (0.96 * i) / (BLAST.tongueCount - 1)) +
      (rnd() - 0.5) * 0.25
  );
  const noise = valueNoise(seed);
  return frameTimes().map((t, f) => {
    const grid = blastFrame(blobs, puffs, noise, t, f, g);
    removeSmallClusters(grid, cell);
    const img = new Img(cell, cell);
    drawGroundMark(img, g, f, mode, ragged);
    toImage(img, grid, cell, f, mode);
    drawTongues(img, g, tongueAngles, f);
    drawStreaks(img, g, streakAngles, f);
    drawFlashLine(img, g, f);
    drawDrops(img, drops, t, f);
    drawShards(img, shards, g, t, f);
    return img;
  });
}

/** The white flash under the first frames: a disc, then a thin ring. */
function flash(scale: number): Img[] {
  const cell = Math.round(BLAST.cell * scale);
  const cx = cell / 2;
  const cy = Math.round(cell * BLAST.centreY);
  const r = 0.6 * BLAST.radius[1] * 1.6 * scale;
  return [0, 1, 2].map((k) => {
    const img = new Img(cell, cell);
    for (let y = 0; y < cell; y++) {
      for (let x = 0; x < cell; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const de = Math.hypot((x + 0.5 - cx) * 0.94, y + 0.5 - cy);
        if (k === 0 && de < r)
          img.set(x, y, colour('fire', de < r - 2 ? 6 : 5));
        if (k === 1 && de < r * 1.5 && de > r * 1.5 - 3)
          img.set(x, y, colour('fire', 5));
        if (k === 2 && d < r * 1.9 && d > r * 1.9 - 1.5 && (x + y) % 3 !== 0)
          img.set(x, y, colour('fire', 4));
      }
    }
    return img;
  });
}

export function blastAnims(mode: BlastMode = 'smoke'): Anim[] {
  const out: Anim[] = [];
  for (const scale of BLAST.scales) {
    for (const seed of BLAST.seeds)
      out.push({
        name: `s${scale}-seed${seed}`,
        frames: blast(seed, scale, mode),
        holds: BLAST.holds,
        effect: true,
      });
  }
  return out;
}

export function flashAnims(): Anim[] {
  return BLAST.scales.map((scale) => ({
    name: `s${scale}`,
    frames: flash(scale),
    holds: [2, 2, 2],
    effect: true,
  }));
}
