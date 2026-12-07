/**
 * The far and mid planes of the two zones5a biomes, and their join pieces
 * (registered in scenery.ts PAINTERS and JOINS). Same rules as scenery.ts:
 * flat tones hazed toward the zone's horizon, no outlines, few landmarks,
 * tall shapes ease down near the joins.
 *
 *   reef   kelp forests, a drowned tower, rock arches, god rays     (far ~240,  mid ~90)
 *   forge  gears as big as hills, chimneys and steam, a brass haze  (far ~280,  mid ~80)
 *
 * The Sunken Reef (concept art/zones5/new.py, branch zones5): the knight
 * crosses the sea floor. The whole view is under water (saturated cobalt);
 * coral is the only warm colour. Read test: "under the sea".
 * The Clockwork Forge: giant bronze gears on a golden steam haze, verdigris
 * boilers and pipes, riveted iron floor plates. Read test: "a giant machine".
 */
import { CREAM, WHITE, ramp } from './pal';
import { type Rgb, bayer4, fbm, hash1, rgbOf, smooth01 } from './backdrop';
import { rng } from './canvas';
import type { Ctx, JoinCtx } from './scenery';

const COB = ramp('cobalt');
const CO = ramp('coral');
const KE = ramp('kelp');
const PU = ramp('purple');
const GO = ramp('gold');
const BR = ramp('brass');
const VE = ramp('verdigris');
const PL = ramp('plate');
const SL = ramp('slate');
const ST = ramp('stone');

/** 1 inside the zone, easing to `min` over `ramp` px at each join (scenery.ts taper). */
function taper(c: Ctx, x: number, ramp: number, min: number): number {
  const l = c.first ? 1 : min + (1 - min) * smooth01(x / ramp);
  const r = c.last ? 1 : min + (1 - min) * smooth01((c.len - x) / ramp);
  return Math.min(l, r);
}

/** A colour blended `k` toward another. */
function mixRgb(a: Rgb, b: Rgb, k: number): Rgb {
  return [Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k)];
}

/**
 * Slanting light from the upper left: every painted pixel of the plane inside a band is lit a share toward `light`,
 * fading into the band's depth (as scenery.ts lightShafts). `slope`: px across per px down.
 */
function shafts(c: Ctx, seed: number, light: Rgb, strength: number, every: [number, number], width: [number, number], top: number): void {
  const { P } = c;
  const r = rng(seed);
  for (let x0 = c.xa + every[0] * 0.3 + r() * every[0]; x0 < c.xb; x0 += every[0] + r() * (every[1] - every[0])) {
    const w = width[0] + r() * (width[1] - width[0]);
    for (let x = Math.floor(x0 - top * 0.5 - 10); x < x0 + w + 10; x++) {
      const ax = P.col(x);
      if (ax < 0) continue;
      for (let h = 4; h < top; h++) {
        const u = (x - (x0 + (top - h) * 0.5 - top * 0.5)) / w;
        if (u < 0 || u > 1) continue;
        const k = strength * Math.sin(u * Math.PI) * Math.min(1, (top - h) / 100);
        if (k <= 0.02 || bayer4(x, h) / 16 > k * 4) continue;
        const row = P.row(h) - 1;
        if (row < 0 || row >= P.H) continue;
        const i = (row * P.W + ax) * 4;
        if ((P.d[i + 3] ?? 0) === 0) continue;
        for (let q = 0; q < 3; q++) P.d[i + q] = Math.round((P.d[i + q] ?? 0) + ((light[q] ?? 0) - (P.d[i + q] ?? 0)) * k);
      }
    }
  }
}

/* ==================================================================== reef */

/** One kelp strand: a wavy stem from the floor with leaf blades on alternate sides, swaying a little. */
function kelpStrand(c: Ctx, x: number, h0: number, hgt: number, stem: Rgb, leaf: Rgb, seed: number, thick = 2): void {
  const { P } = c;
  const ph = hash1(seed, 3) * 6;
  for (let h = 0; h < hgt; h++) {
    const sx = x + Math.round(2.4 * Math.sin((h + ph * 9) / 11) * Math.min(1, h / 30));
    for (let d = 0; d < thick; d++) P.px(sx + d, h0 + h, stem);
    // Leaf blades: an ellipse every 13 px, alternating sides, pointing up.
    if (h > 10 && h % 13 === Math.floor(ph) % 13) {
      const side = Math.floor(h / 13) % 2 === 0 ? 1 : -1;
      P.ellipse(sx + side * (3 + thick / 2), h0 + h + 2, 3.2, 1.6, leaf);
    }
  }
  // A float bulb at the tip.
  P.ellipse(x + Math.round(2.4 * Math.sin((hgt + ph * 9) / 11)) + thick / 2, h0 + hgt + 1, 2, 2.4, leaf);
}

/** The drowned tower: a ruined keep with a broken crenellated top and an arched window the water shows through. */
function drownedTower(c: Ctx, x: number, hgt: number, w: number, body: Rgb, lit: Rgb, win: Rgb, seed: number): void {
  const { P } = c;
  const r = rng(seed);
  // The keep, leaning a little, its top broken into a jagged line.
  const broken = (px: number): number => {
    const u = (px - x) / w;
    const notch = Math.floor(u * 6) % 2 === 0 ? 7 : 0;
    const fall = u > 0.55 ? (u - 0.55) * 30 : 0;
    return hgt + notch - fall;
  };
  P.profile(x, x + w, broken, (px, h) => (px < x + 3 || h > broken(px) - 2 ? lit : body), 0);
  // Stone courses: dark rows every 9 px, broken by the joints.
  for (let h = 9; h < hgt - 4; h += 9) for (let px = x + 1; px < x + w - 1; px++) if ((px + h) % 13 !== 0 && P.has(px, h)) P.px(px, h, mixRgb(body, win, 0.35));
  // The arched window: the water behind shows through.
  const wx = x + w * 0.35;
  const ww = Math.max(5, Math.round(w * 0.28));
  const wy = hgt * 0.55;
  P.rect(Math.round(wx), wy, ww, Math.round(hgt * 0.2), win);
  P.ellipse(wx + ww / 2, wy, ww / 2, ww / 2, win);
  // Kelp growing up its foot, and a few bubbles over the broken top.
  for (let k = 0; k < 3; k++) kelpStrand(c, x - 2 + k * (w / 2.5), 0, 20 + r() * 26, mixRgb(body, lit, 0.3), lit, seed + k, 1);
  for (let k = 0; k < 4; k++) P.ellipse(x + w * 0.7 + r() * 6, hgt + 10 + k * 11, 1.5, 1.5, lit);
}

/** A rock arch: two pillars and a span between them, rough edged. */
function rockArch(c: Ctx, x: number, w: number, hgt: number, body: Rgb, lit: Rgb, seed: number): void {
  const { P } = c;
  const n = fbm(seed, [
    [9, 2],
    [4, 1],
  ]);
  const top = (px: number): number => {
    const u = (px - x) / w;
    if (u < 0 || u > 1) return -Infinity;
    return hgt + n(px) - 8 * Math.abs(u - 0.5);
  };
  const hole = (px: number): number => {
    const u = (px - x) / w;
    if (u < 0.22 || u > 0.78) return -Infinity;
    const d = (u - 0.5) / 0.28;
    return (hgt - 18) * Math.sqrt(Math.max(0, 1 - d * d));
  };
  P.profile(x, x + w, top, (px, h) => {
    if (h < hole(px)) return null;
    return top(px) - h < 2 ? lit : body;
  });
}

function reefFar(c: Ctx): void {
  const { P } = c;
  const hz = 0.3;
  const pale = P.t(COB[3], 0.3);
  // A low far reef ridge along the horizon, so the floor is never an empty line.
  const ridge = fbm(2401, [
    [70, 8],
    [22, 3],
  ]);
  const rf = (x: number): number => 16 + ridge(x) * taper(c, x, 160, 0.4);
  P.profile(c.xa, c.xb, rf, (x, h) => (rf(x) - h < 2 ? P.t(COB[3], hz + 0.05) : P.t(COB[2], hz)));
  // The kelp forest: tall strands in two depths, the far one paler.
  const r = rng(2402);
  for (let x = c.xa + r() * 20; x < c.xb + 20; x += 9 + r() * 18) {
    const k = taper(c, x, 200, 0.3);
    const back = r() < 0.5;
    const tone = back ? P.t(COB[2], hz + 0.1) : P.t(COB[1], hz);
    const leaf = back ? P.t(COB[2], hz + 0.06) : P.t(COB[2], hz - 0.04);
    kelpStrand(c, Math.round(x), 4, (back ? 120 : 180) * k * (0.5 + r() * 0.7), tone, leaf, Math.round(x), back ? 2 : 3);
  }
  // The drowned tower and a rock arch: one landmark each about a phone view apart.
  const r2 = rng(2403);
  let k = 0;
  for (let x = c.xa + 140 + r2() * 120; x < c.xb; x += 380 + r2() * 260, k++) {
    const tp = taper(c, x, 260, 0.2);
    if (tp < 0.5) continue;
    if (k % 2 === 0) drownedTower(c, Math.round(x), (150 + r2() * 70) * tp, 30 + r2() * 10, P.t(COB[1], hz - 0.04), P.t(COB[2], hz - 0.08), P.t(COB[2], hz + 0.12), 2410 + k);
    else rockArch(c, Math.round(x), 90 + r2() * 50, (70 + r2() * 40) * tp, P.t(COB[1], hz - 0.02), P.t(COB[2], hz - 0.06), 2420 + k);
  }
  shafts(c, 2404, rgbOf(COB[3]), 0.24, [240, 420], [22, 40], 560);
  // Sand under the ground line (the play surface covers it; dips show it).
  P.profile(c.xa, c.xb, () => -6, pale);
}

/** A brain coral boulder: a fat dome with meandering grooves. */
function brainCoral(c: Ctx, x: number, h0: number, rx: number, rh: number, haze: number): void {
  const { P } = c;
  const lit = P.t(CO[3], haze);
  const base = P.t(CO[2], haze);
  const dark = P.t(CO[1], haze);
  P.ellipse(x, h0, rx, rh, (px, h) => {
    if (h < h0 - 1) return null;
    const dx = (px - x) / rx;
    const dh = (h - h0) / rh;
    if (dx * dx + dh * dh > 0.78 && (dx > 0.2 || dh < 0.3)) return dark;
    if (dx < -0.3 && dh > 0.35) return lit;
    // Grooves: wavy rows across the dome.
    if (Math.round(h + 1.2 * Math.sin((px + h) / 1.6)) % 4 === 0) return dark;
    return base;
  });
}

/** A sea fan: a round lattice on a short stalk. */
function seaFan(c: Ctx, x: number, h0: number, r: number, haze: number): void {
  const { P } = c;
  P.rect(x - 1, h0 + r * 0.4, 2, r * 0.4, P.t(PU[1], haze));
  P.ellipse(x, h0 + r * 1.1, r * 0.85, r, (px, h) => ((px - x) % 4 === 0 || Math.round(h) % 4 === 0 ? P.t(PU[1], haze) : P.t(PU[2], haze)));
}

/** Branching staghorn coral in sponge gold. */
function staghorn(c: Ctx, x: number, h0: number, s: number, haze: number): void {
  const { P } = c;
  const base = P.t(GO[2], haze);
  const lit = P.t(GO[3], haze);
  const branches: [number, number, number, number][] = [
    [0, 0, 0, 22],
    [0, 8, -7, 18],
    [-7, 18, -9, 26],
    [0, 12, 6, 24],
    [6, 24, 5, 31],
    [0, 22, 2, 30],
  ];
  for (const [ax, ah, bx, bh] of branches) {
    const n = 14;
    for (let t = 0; t <= n; t++) {
      const u = t / n;
      P.ellipse(x + (ax + (bx - ax) * u) * s, h0 + (ah + (bh - ah) * u) * s, 1.8 * s, 1.8 * s, u > 0.8 ? lit : base);
    }
  }
}

/** A cluster of tube sponges, the middle one coral, the others purple. */
function tubeSponges(c: Ctx, x: number, h0: number, haze: number, s = 1): void {
  const { P } = c;
  for (const [dx, hh, coral] of [
    [0, 18, false],
    [7, 26, true],
    [14, 13, false],
  ] as const) {
    const R = coral ? CO : PU;
    const w = Math.round(6 * s);
    const X = Math.round(x + dx * s);
    const H = Math.round(hh * s);
    P.rect(X, h0 + H, w, H, P.t(R[2], haze));
    P.rect(X, h0 + H, Math.round(2 * s), H - 1, P.t(R[3], haze));
    P.rect(X + 1, h0 + H, w - 2, Math.max(1, Math.round(s)), P.t(R[0], haze));
  }
}

function reefMid(c: Ctx): void {
  const { P } = c;
  const hz = 0.16;
  // The rock shelf the coral grows on: dark navy rock with a lit lip.
  const n = fbm(2431, [
    [60, 4],
    [17, 2],
  ]);
  const shelf = (x: number): number => 16 + n(x) * taper(c, x, 140, 0.5);
  P.profile(c.xa, c.xb, shelf, (x, h) => {
    const d = shelf(x) - h;
    if (d < 1.5) return P.t(COB[2], hz);
    return Math.round(h * 0.6 + x * 0.15) % 11 === 0 ? P.t(SL[1], hz) : P.t(SL[2], hz);
  });
  const r = rng(2432);
  for (let x = c.xa + 20 + r() * 40; x < c.xb + 60; x += 60 + r() * 60) {
    const k = taper(c, x, 160, 0.35);
    const top = shelf(x) - 2;
    const pick = r();
    if (pick < 0.3) brainCoral(c, x, top, 22 + r() * 10, (18 + r() * 10) * k, hz);
    else if (pick < 0.5) seaFan(c, x, top, (20 + r() * 10) * Math.max(0.6, k), hz);
    else if (pick < 0.7) staghorn(c, x, top, Math.max(0.6, k) * 2, hz);
    else if (pick < 0.85) tubeSponges(c, x, top, hz, 1.8);
    else kelpStrand(c, Math.round(x), top, (90 + r() * 60) * k, P.t(KE[1], hz), P.t(KE[2], hz), Math.round(x), 3);
    // A few bubbles rising over it.
    for (let b = 0; b < 3; b++) if (r() < 0.5) P.ellipse(x + (r() - 0.5) * 20, top + 30 + b * 12 + r() * 6, 1.5, 1.5, P.t(COB[3], hz - 0.1));
  }
  // Sand under the ground line.
  P.profile(c.xa, c.xb, () => -6, P.t(ST[2], 0.1));
}

/* =================================================================== forge */

/** A gear: a disc with `teeth` square teeth, a hub hole and spoke windows, in flat tones with a lit upper-left rim. */
function gear(c: Ctx, cx: number, ch: number, r: number, teeth: number, tooth: number, hole: number, spokes: number, phase: number, body: Rgb, lit: Rgb, shade: Rgb, floor = 0): void {
  const { P } = c;
  const inside = (px: number, h: number): number => {
    const dx = px + 0.5 - cx;
    const dh = h - 0.5 - ch;
    const rad = Math.hypot(dx, dh);
    const ang = Math.atan2(dh, dx);
    const on = (((ang / (2 * Math.PI)) * teeth + phase) % 1 + 1) % 1 < 0.5;
    const outer = on ? r : r - tooth;
    if (rad > outer || rad < hole) return 0;
    if (spokes > 0) {
      const rimIn = r - tooth - Math.max(3, r * 0.12);
      if (rad < rimIn && rad > hole + Math.max(4, r * 0.14)) {
        const sp = (((ang / (2 * Math.PI)) * spokes + phase * 0.3) % 1 + 1) % 1;
        if (sp < 0.62) return 0;
      }
    }
    return outer - rad < 2 ? 2 : 1;
  };
  for (let px = Math.floor(cx - r - 1); px <= cx + r + 1; px++)
    for (let h = Math.max(floor, Math.floor(ch - r - 1)); h <= ch + r + 1; h++) {
      const v = inside(px, h);
      if (v === 0) continue;
      const upLeft = px < cx - r * 0.1 && h > ch + r * 0.1;
      P.px(px, h, v === 2 ? (upLeft ? lit : shade) : body);
    }
  // The hub: a ring of lit tone round the hole.
  if (hole > 0) for (let a = 0; a < 40; a++) P.px(Math.round(cx + Math.cos(a / 6.37) * (hole + 1.5)), Math.round(ch + Math.sin(a / 6.37) * (hole + 1.5)), a < 20 ? lit : shade);
}

/** A steam puff: overlapping round clouds rising to the right, lit on the upper left. */
function steamPuff(c: Ctx, x: number, h0: number, r: number, base: Rgb, lit: Rgb, seed: number): void {
  const { P } = c;
  for (let k = 0; k < 4; k++) {
    const rr = r * (0.6 + 0.22 * k);
    const cx = x + k * r * 0.9;
    const ch = h0 + k * r * 1.1 + hash1(seed + k, 5) * 2;
    P.ellipse(cx, ch, rr, rr * 0.8, (px, h) => (px < cx - rr * 0.2 && h > ch + rr * 0.1 ? lit : base));
  }
}

function forgeFar(c: Ctx): void {
  const { P } = c;
  const hz = 0.2;
  // Gears as big as hills, half sunk under the horizon, in two depths.
  const r = rng(2501);
  let j = 0;
  for (let x = c.xa + 40 + r() * 60; x < c.xb + 160; x += 150 + r() * 110, j++) {
    const k = taper(c, x, 260, 0.3);
    const big = j % 2 === 0;
    const rad = (big ? 120 + r() * 50 : 70 + r() * 30) * k;
    if (rad < 24) continue;
    const back = !big;
    const hzz = back ? hz + 0.1 : hz;
    gear(c, x, rad * (back ? 0.15 : 0.05), rad, Math.max(10, Math.round(rad / 6)), Math.max(4, rad * 0.07), rad * 0.13, 6, j * 0.13, P.t(BR[1], hzz), P.t(BR[2], hzz), P.t(BR[0], hzz + 0.12));
  }
  // Chimneys with steam over the gears.
  const r2 = rng(2502);
  for (let x = c.xa + 200 + r2() * 200; x < c.xb; x += 420 + r2() * 300) {
    const k = taper(c, x, 260, 0.2);
    if (k < 0.5) continue;
    const hgt = (200 + r2() * 80) * k;
    const w = 14 + r2() * 6;
    P.rect(Math.round(x), hgt, Math.round(w), hgt, P.t(PL[2], hz));
    P.rect(Math.round(x), hgt, 3, hgt, P.t(PL[3], hz));
    P.rect(Math.round(x - 3), hgt + 6, Math.round(w + 6), 7, P.t(BR[1], hz));
    for (let b = 40; b < hgt - 10; b += 46) P.rect(Math.round(x), b, Math.round(w), 3, P.t(BR[1], hz + 0.04));
    steamPuff(c, x + w / 2, hgt + 16, 10, P.t(CREAM, 0.12), P.t(WHITE, 0.05), Math.round(x));
  }
  shafts(c, 2503, rgbOf(BR[3]), 0.2, [260, 460], [24, 44], 560);
  // Under the ground line: the iron floor's dark.
  P.profile(c.xa, c.xb, () => -6, P.t(PL[1], 0.1));
}

/** A boiler: a tall rounded verdigris tank with two brass bands, rivets, and a gauge with a red needle. */
function boiler(c: Ctx, x: number, w: number, hgt: number, haze: number): void {
  const { P } = c;
  const r = w / 2;
  const top = (px: number): number => {
    const d = (px - x - r) / r;
    return Math.abs(d) > 1 ? -Infinity : hgt - r + r * Math.sqrt(1 - d * d);
  };
  P.profile(x, x + w, top, (px, h) => {
    if (px < x + 3 || (top(px) - h < 2 && px < x + w * 0.6)) return P.t(VE[3], haze);
    if (px > x + w - 4) return P.t(VE[1], haze);
    return P.t(VE[2], haze);
  }, 0);
  for (const bh of [hgt * 0.3, hgt * 0.7]) {
    P.rect(Math.round(x), Math.round(bh) + 3, Math.round(w), 3, P.t(BR[2], haze));
    P.rect(Math.round(x), Math.round(bh) + 3, Math.round(w), 1, P.t(BR[3], haze));
    for (let k = x + 3; k < x + w - 2; k += 4) P.px(Math.round(k), Math.round(bh) + 1, P.t(BR[1], haze));
  }
  // The gauge.
  const gx = x + w / 2;
  const gh = hgt * 0.5;
  P.ellipse(gx, gh, 5, 5, P.t(BR[1], haze));
  P.ellipse(gx, gh, 4, 4, P.t(CREAM, haze));
  P.line(gx, gh, gx + 2, gh + 3, P.t(CO[2], haze));
}

function forgeMid(c: Ctx): void {
  const { P } = c;
  const hz = 0.14;
  // A long verdigris pipe run behind, with brass couplings.
  const pipeH = 30;
  P.rect(c.xa, pipeH, c.xb - c.xa, 7, P.t(VE[2], hz));
  P.rect(c.xa, pipeH, c.xb - c.xa, 2, P.t(VE[3], hz));
  P.rect(c.xa, pipeH - 6, c.xb - c.xa, 1, P.t(VE[1], hz));
  for (let x = Math.floor(c.xa / 64) * 64; x < c.xb; x += 64) P.rect(x, pipeH + 1, 4, 9, P.t(BR[2], hz));
  const r = rng(2531);
  for (let x = c.xa + 20 + r() * 40; x < c.xb + 60; x += 80 + r() * 60) {
    const k = taper(c, x, 160, 0.35);
    const pick = r();
    if (pick < 0.4) boiler(c, Math.round(x), 24 + r() * 8, (50 + r() * 30) * Math.max(0.6, k), hz);
    else if (pick < 0.7) {
      // A brass gear turning on an iron post.
      const rad = (12 + r() * 10) * Math.max(0.7, k);
      P.rect(Math.round(x) - 2, rad + 6, 4, rad + 6, P.t(PL[2], hz));
      gear(c, x, rad + 6, rad, Math.round(rad * 0.75), 3, 3, 0, r(), P.t(BR[2], hz), P.t(BR[3], hz), P.t(BR[1], hz));
    } else {
      // A piston column: an iron shaft with a brass head and a puff of steam.
      const hgt = (36 + r() * 16) * Math.max(0.6, k);
      P.rect(Math.round(x), hgt, 8, hgt, P.t(PL[2], hz));
      P.rect(Math.round(x), hgt, 2, hgt, P.t(PL[3], hz));
      P.rect(Math.round(x) - 4, hgt + 6, 16, 8, P.t(BR[2], hz));
      P.rect(Math.round(x) - 4, hgt + 6, 16, 2, P.t(BR[3], hz));
      steamPuff(c, x + 14, hgt + 8, 4, P.t(CREAM, 0.1), P.t(WHITE, 0.05), Math.round(x));
    }
  }
  P.profile(c.xa, c.xb, () => -6, P.t(PL[2], 0.1));
}

/* =================================================================== joins */

/** Into the Sunken Reef: a dark rock shoulder with a brain coral and a kelp strand on it. */
export function enterReef(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const hz = far ? 0.3 : 0.12;
  const half = far ? 80 : 120;
  const height = far ? 44 : 56;
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -400, xb: 400, seats: [], first: true, last: true };
  const s = far ? 0.7 : 1;
  kelpStrand(c, Math.round(20 * s), height - 6, 90 * s, P.t(KE[1], hz), P.t(KE[2], hz), 2441, 2);
  kelpStrand(c, Math.round(-30 * s), height - 10, 60 * s, P.t(KE[1], hz), P.t(KE[2], hz), 2442, 2);
  const top = (x: number): number => height * Math.sqrt(Math.max(0, 1 - (x / half) ** 2)) ** 0.8;
  P.profile(-half, half, top, (x, h) => {
    if (h < 0 && bayer4(x, h) / 16 >= Math.min(1, (half - Math.abs(x)) / 28)) return null;
    if (top(x) - h < 1.5) return P.t(COB[2], hz * 0.5);
    return x < -half * 0.25 ? P.t(SL[2], hz * 0.5) : P.t(SL[1], hz * 0.5);
  });
  brainCoral(c, -6 * s, height - 3, 16 * s, 13 * s, hz * 0.5);
}

/** Into the Clockwork Forge: a brass gear half sunk at the join, with an iron plate wall and a steam puff. */
export function enterForge(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const hz = far ? 0.3 : 0.12;
  const s = far ? 0.8 : 1;
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -400, xb: 400, seats: [], first: true, last: true };
  // The plate wall: riveted iron, stepping up toward the forge.
  for (const [x0, w, hh] of [
    [-90, 60, 30],
    [-30, 50, 44],
  ] as const) {
    P.rect(x0 * s, hh * s, w * s, hh * s + 6, P.t(PL[2], hz));
    P.rect(x0 * s, hh * s, w * s, 2, P.t(PL[3], hz));
    for (let x = x0 + 4; x < x0 + w - 2; x += 8) P.px(x * s, hh * s - 4, P.t(BR[3], hz));
  }
  gear(c, 40 * s, 10 * s, 52 * s, 14, 5 * s, 7 * s, 6, 0.2, P.t(BR[2], hz), P.t(BR[3], hz), P.t(BR[1], hz), -6);
  steamPuff(c, -20 * s, 52 * s, 7 * s, P.t(CREAM, 0.12), P.t(WHITE, 0.05), 2551);
}

/** The painters of this file (scenery.ts PAINTERS). */
export const PAINTERS_5A = {
  reef: { far: reefFar, mid: reefMid },
  forge: { far: forgeFar, mid: forgeMid },
} as const;
