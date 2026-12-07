/**
 * The far and mid planes of the Giant's Banquet and the Vine Temple (zones5b, 2026-11-25; concepts art/zones5/new.py on
 * branch zones5). Same method and rules as scenery.ts: flat hazed tones, light from the upper left, few landmarks,
 * tall shapes eased down near the joins, and a drawn piece on each join (JOINS in scenery.ts).
 *
 * Giant's Banquet (band B): the knight crosses a giant's dinner table at night.
 * - Far: the great hall's sandstone wall to the strip top, tall arched windows on a starry night, red banners with a
 *   gold crest, candle sconces, a walnut wainscot; under the strip top a walnut gallery beam. A stone pillar stands at
 *   each end, so the wall never starts on a cut.
 * - Mid: the far end of the table: food and tableware as big as houses (a goblet, candles, a cheese wedge, a roast, a
 *   bread loaf, grapes, a jug) on the cloth.
 * - Hue family: tomato red and cream, warm candle cream, walnut. Read test: "a tiny knight on a giant's table".
 *
 * Vine Temple (band A): a lost jungle temple under a dark canopy.
 * - Far: stepped mossy pyramids against a lime glow, slim bark trunks wrapped in vines, and the canopy roof with
 *   hanging vines.
 * - Mid: ruined mossy columns with gold sun discs, a carved stone head, banana plants with huge fronds, red flowers.
 * - Hue family: deep emerald with a lime glow and mossy grey-green stone; gold only on accents (sun discs, the shrine
 *   door). Unlike the Old Wood (pale mint, green and brown) and the Dune Sea (sand): dark overhead, a lime glow below,
 *   green stone.
 */
import { CREAM, WHITE, ramp } from './pal';
import { type Rgb, bayer4, fbm, hash1 } from './backdrop';
import { rng } from './canvas';
import { type Ctx, type JoinCtx, joinHill, taper } from './scenery';

const HA = ramp('hall');
const WA = ramp('walnut');
const R = ramp('red');
const GO = ramp('gold');
const B = ramp('blue');
const F = ramp('fire');
const ST = ramp('stone');
const E = ramp('earth');
const PU = ramp('purple');
const G = ramp('grass');
const JG = ramp('jungle');
const LI = ramp('lime');
const MS = ramp('mstone');

/** Three tones lit from the upper left: lit for the left share of a span, shade for the right share. */
function lr(x: number, x0: number, x1: number, lit: Rgb, base: Rgb, shade: Rgb, litShare = 0.28, shadeShare = 0.3): Rgb {
  const u = (x - x0) / Math.max(1, x1 - x0);
  return u < litShare ? lit : u > 1 - shadeShare ? shade : base;
}

/* ================================================================ banquet */

/** A stone pillar of the hall: a shaft with a lit left face, a base and a capital, from under the ground to the strip top. */
function hallPillar(c: Ctx, x: number, w: number, haze: number): void {
  const { P } = c;
  const lit = P.t(HA[3], haze);
  const body = P.t(HA[2], haze);
  const shade = P.t(HA[1], haze);
  const dark = P.t(HA[0], haze);
  const top = P.top;
  // The shaft, with two flutes.
  P.profile(x - w / 2, x + w / 2, () => top, (px) => {
    const u = (px - (x - w / 2)) / w;
    if (Math.abs(u - 0.4) < 0.03 || Math.abs(u - 0.62) < 0.03) return shade;
    return u < 0.25 ? lit : u > 0.78 ? shade : body;
  });
  // Base and capital: wider blocks with a lit top row and a dark under row.
  for (const [h0, hh, grow] of [
    [-64, 98, 8],
    [26, 8, 5],
    [430, 10, 6],
    [440, 12, 9],
  ] as const) {
    P.rect(Math.round(x - w / 2 - grow), h0 + hh, Math.round(w + grow * 2), hh, body);
    P.rect(Math.round(x - w / 2 - grow), h0 + hh, Math.round(w + grow * 2), 1, lit);
    P.rect(Math.round(x - w / 2 - grow), h0 + 1, Math.round(w + grow * 2), 1, dark);
    P.rect(Math.round(x + w / 2 + grow - 3), h0 + hh - 1, 3, hh - 2, shade);
  }
}

/** An arched window on the night: a stone frame lit on the left, three bands of night glass, a mullion and stars. */
function hallWindow(c: Ctx, x: number, sill: number, w: number, hgt: number, seed: number, haze: number): void {
  const { P } = c;
  const frameL = P.t(HA[3], haze);
  const frame = P.t(HA[1], haze);
  const frameD = P.t(HA[0], haze);
  const glass = [P.t(B[0], haze * 0.6), P.t(B[1], haze * 0.6), P.t(B[2], haze * 0.7)];
  const star = P.t(CREAM, haze * 0.3);
  const half = w / 2;
  const springH = sill + hgt - half;
  const inside = (px: number, h: number, hw: number, spring: number): boolean => {
    const dx = px + 0.5 - x;
    if (Math.abs(dx) > hw) return false;
    if (h <= spring) return h >= sill - (hw - half);
    return (h - spring) ** 2 + dx * dx <= hw * hw;
  };
  // The frame: three px of stone round the glass, lit on the left, dark on the right.
  for (let px = Math.floor(x - half - 4); px <= x + half + 4; px++)
    for (let h = sill - 5; h <= sill + hgt + 5; h++) {
      if (!inside(px, h, half + 4, springH)) continue;
      if (inside(px, h, half, springH)) {
        // Night glass: dark at the top, lighter toward the sill, in bands with a dithered edge.
        const u = (h - sill) / hgt;
        const band = u > 0.66 ? 0 : u > 0.33 ? 1 : 2;
        const edge = Math.abs(u - (band === 0 ? 0.66 : 0.33)) < 0.03 && bayer4(px, h) < 8;
        P.px(px, h, glass[edge ? Math.max(0, band - 1) : band] ?? glass[0]!);
      } else P.px(px, h, px < x - 1 ? frameL : px > x + half ? frameD : frame);
    }
  // Lead: a mullion down the middle and a transom.
  P.rect(Math.round(x - 1), sill + hgt - 2, 2, hgt - 2, frame);
  P.rect(Math.round(x - half), Math.round(sill + hgt * 0.45) + 1, Math.round(w), 2, frame);
  // Stars, and a sill shadow on the wall under it.
  const r = rng(seed);
  for (let k = 0; k < 5; k++) {
    const sx = Math.round(x - half + 2 + r() * (w - 4));
    const sh = Math.round(sill + hgt * 0.5 + r() * hgt * 0.4);
    if (Math.abs(sx - x) > 1 && inside(sx, sh, half - 1, springH)) P.px(sx, sh, star);
  }
  P.rect(Math.round(x - half - 4), sill - 5, Math.round(w + 8), 2, frameD);
}

/** A red banner hanging from a gold rod: a lit left edge, a shaded right edge, a swallowtail, and a gold crest. */
function hallBanner(c: Ctx, x: number, topH: number, len: number, w: number, haze: number): void {
  const { P } = c;
  const lit = P.t(R[3], haze);
  const body = P.t(R[2], haze);
  const shade = P.t(R[1], haze);
  const gold = P.t(GO[2], haze);
  const goldL = P.t(GO[3], haze);
  const goldD = P.t(GO[1], haze);
  const half = w / 2;
  const bottom = topH - len;
  P.poly(
    [
      [x - half, topH],
      [x + half, topH],
      [x + half, bottom],
      [x, bottom + half * 0.9],
      [x - half, bottom],
    ],
    (px) => lr(px, x - half, x + half, lit, body, shade, 0.2, 0.22)
  );
  // A gold hem band and the rod with knobs.
  P.rect(Math.round(x - half), Math.round(topH - 6), Math.round(w), 2, gold);
  P.rect(Math.round(x - half - 4), Math.round(topH + 2), Math.round(w + 8), 2, goldL);
  P.rect(Math.round(x - half - 4), Math.round(topH), Math.round(w + 8), 1, goldD);
  P.ellipse(x - half - 5, topH + 1, 2, 2, gold);
  P.ellipse(x + half + 5, topH + 1, 2, 2, gold);
  // The crest: a gold disc with a lit upper left.
  const cy = topH - len * 0.38;
  const cr = half * 0.42;
  P.ellipse(x, cy, cr + 1, cr + 1, goldD);
  P.ellipse(x, cy, cr, cr, (px, h) => (px - x - (h - cy) < -cr * 0.5 ? goldL : gold));
}

/** A candle sconce on the wall: a gold bracket, a cream candle, a flame, and a soft glow on the stone round it. */
function hallSconce(c: Ctx, x: number, h0: number, haze: number): void {
  const { P } = c;
  // The glow: wall pixels near the flame one step lighter, dithered by distance.
  const glow = P.t(HA[3], haze * 0.5);
  for (let px = x - 16; px <= x + 16; px++)
    for (let h = h0 - 6; h <= h0 + 34; h++) {
      const d = Math.hypot(px - x, (h - (h0 + 18)) * 1.2) / 17;
      if (d < 1 && bayer4(px, h) / 16 < (1 - d) * 0.8) P.px(px, h, glow);
    }
  P.rect(x - 4, h0 + 2, 9, 2, P.t(GO[1], haze));
  P.rect(x - 3, h0 + 3, 7, 1, P.t(GO[3], haze));
  P.rect(x - 1, h0, 3, 4, P.t(GO[1], haze));
  P.rect(x - 2, h0 + 12, 5, 9, P.t(CREAM, haze * 0.5));
  P.rect(x + 1, h0 + 12, 1, 9, P.t(HA[2], haze * 0.5));
  P.ellipse(x + 0.5, h0 + 16, 2, 3.5, P.t(F[1], haze * 0.3));
  P.ellipse(x + 0.5, h0 + 15.5, 1, 2, P.t(F[3], haze * 0.2));
}

function banquetFar(c: Ctx): void {
  const { P } = c;
  const hz = 0.24;
  const wall = P.t(HA[2], hz);
  const wallLit = P.t(HA[3], hz);
  const joint = P.t(HA[1], hz + 0.06);
  const upper = P.t(HA[1], hz);
  const ceil = P.t(WA[2], hz * 0.6);
  const top = P.top;
  // The wall: sandstone blocks in running bond, a lit top edge on each course; it darkens toward the gallery.
  P.profile(c.xa, c.xb, () => top, (x, h) => {
    const course = Math.floor((h + 64) / 14);
    const inCourse = (h + 64) % 14;
    const off = course % 2 === 0 ? 0 : 14;
    const block = (((Math.floor(x) + off) % 28) + 28) % 28;
    if (inCourse === 0 || block === 0) return joint;
    if (inCourse === 13 && block > 1) return h > 380 ? wall : wallLit;
    // Toward the gallery the wall falls into shade, dithered between two tones.
    const k = (h - 300) / 120;
    if (k > 0 && bayer4(x, h) / 16 < Math.min(1, k)) return upper;
    return wall;
  });
  // The gallery: a walnut beam under the strip top with corbels, and the dark timber ceiling above it.
  const beamH = 470;
  P.profile(c.xa, c.xb, () => top, (x, h) => {
    if (h < beamH) return null;
    if (h < beamH + 2) return P.t(WA[0], hz * 0.5);
    if (h < beamH + 16) return h > beamH + 13 ? P.t(WA[3], hz * 0.6) : P.t(WA[2], hz * 0.6);
    // Rafters: vertical timbers every 56 px over the ceiling boards.
    const rx = ((Math.floor(x) % 56) + 56) % 56;
    if (rx < 8) return rx < 2 ? P.t(WA[3], hz * 0.6) : P.t(WA[1], hz * 0.6);
    return (h + 2 * Math.floor(x / 56)) % 9 === 0 ? P.t(WA[0], hz * 0.6) : ceil;
  });
  for (let x = c.xa + 28; x < c.xb; x += 56) {
    P.poly(
      [
        [x - 4, beamH + 1],
        [x + 5, beamH + 1],
        [x + 3, beamH - 10],
        [x - 2, beamH - 10],
      ],
      (px) => (px < x ? P.t(WA[3], hz * 0.6) : P.t(WA[1], hz * 0.6))
    );
  }
  // A walnut wainscot along the floor: panels with lit top rails.
  P.profile(c.xa, c.xb, () => 34, (x, h) => {
    if (h > 32) return P.t(WA[3], hz * 0.6);
    if (h > 29) return P.t(WA[1], hz * 0.6);
    const px = ((Math.floor(x) % 40) + 40) % 40;
    if (px < 2) return P.t(WA[0], hz * 0.6);
    if (h > 4 && h < 24 && (px === 6 || px === 34)) return P.t(WA[1], hz * 0.6);
    return P.t(WA[2], hz * 0.6);
  });
  // Windows, banners, and sconces in a calm rhythm: window, banner, window, sconce.
  const r = rng(5101);
  let k = 0;
  for (let x = c.xa + 110 + r() * 40; x < c.xb - 70; x += 96 + r() * 26, k++) {
    if (taper(c, x, 90, 0) < 0.4) continue;
    const kind = k % 4;
    if (kind === 0 || kind === 2) hallWindow(c, x, 62, 34, 170 + r() * 26, 5110 + k, hz * 0.7);
    else if (kind === 1) hallBanner(c, x, 360 + r() * 20, 150 + r() * 30, 24, hz * 0.5);
    else {
      hallBanner(c, x, 340, 110, 18, hz * 0.6);
      hallSconce(c, x - 26, 120, hz * 0.4);
      hallSconce(c, x + 26, 120, hz * 0.4);
    }
  }
  // A pillar at each end: the wall never starts or stops on a cut.
  if (!c.first) hallPillar(c, 16, 26, hz);
  if (!c.last) hallPillar(c, c.len - 16, 26, hz);
  // Pilasters along the wall every few windows.
  for (let x = c.xa + 420; x < c.xb - 200; x += 520) hallPillar(c, x, 18, hz + 0.04);
}

/* ---- the table's far end: giant food and tableware (mid plane) ---- */

type Tones3 = { out: Rgb; shade: Rgb; base: Rgb; lit: Rgb };
const tones = (c: Ctx, R4: readonly number[], haze: number): Tones3 => ({
  out: c.P.t(R4[0] ?? 0, haze),
  shade: c.P.t(R4[1] ?? 0, haze),
  base: c.P.t(R4[2] ?? 0, haze),
  lit: c.P.t(R4[3] ?? 0, haze),
});

/** A round mass lit from the upper left: an outline ring, a lit crescent, a shaded crescent. */
function ball(c: Ctx, cx: number, ch: number, rx: number, rh: number, t: Tones3): void {
  c.P.ellipse(cx, ch, rx + 1, rh + 1, t.out);
  c.P.ellipse(cx, ch, rx, rh, (px, h) => {
    const u = (px + 0.5 - cx) / rx;
    const v = (h - ch) / rh;
    if (u * 0.7 - v * 0.7 < -0.55) return t.lit;
    if (u * 0.6 - v * 0.8 > 0.5) return t.shade;
    return t.base;
  });
}

function goblet(c: Ctx, x: number, s: number, haze: number): void {
  const { P } = c;
  const t = tones(c, ST, haze);
  const wine = P.t(R[1], haze);
  const wineL = P.t(R[2], haze);
  // The foot, the stem with a knop, and the bowl with wine at its rim.
  P.ellipse(x, 3 * s, 24 * s, 4 * s, t.out);
  P.ellipse(x, 4 * s, 22 * s, 3 * s, (px) => lr(px, x - 22 * s, x + 22 * s, t.lit, t.base, t.shade));
  P.rect(Math.round(x - 4 * s), 66 * s, Math.round(8 * s), 60 * s, t.base);
  P.rect(Math.round(x - 4 * s), 66 * s, Math.round(2 * s), 60 * s, t.lit);
  P.rect(Math.round(x + 2 * s), 66 * s, Math.round(2 * s), 60 * s, t.shade);
  ball(c, x, 38 * s, 7 * s, 5 * s, t);
  const bowl = (px: number, h: number): boolean => {
    const dx = (px + 0.5 - x) / (32 * s);
    return h >= 66 * s && h <= 66 * s + 62 * s * Math.sqrt(Math.max(0, 1 - dx * dx * dx * dx)) && Math.abs(dx) <= 1;
  };
  P.profile(x - 33 * s, x + 33 * s, (px) => (Math.abs(px + 0.5 - x) <= 32 * s ? 128 * s : -Infinity), (px, h) => {
    if (!bowl(px, h)) return bowl(px - 1, h) || bowl(px + 1, h) || bowl(px, h - 1) ? t.out : null;
    if (h > 116 * s) return h > 124 * s ? t.lit : px < x ? wineL : wine;
    return lr(px, x - 32 * s, x + 32 * s, t.lit, t.base, t.shade, 0.22, 0.26);
  });
  // A glint on the bowl.
  P.rect(Math.round(x - 22 * s), 108 * s, 2, Math.round(26 * s), P.t(WHITE, haze));
}

function candle(c: Ctx, x: number, s: number, hgt: number, haze: number): void {
  const { P } = c;
  const wax = { out: P.t(HA[1], haze), shade: P.t(HA[3], haze), base: P.t(CREAM, haze), lit: P.t(WHITE, haze) };
  const gold = tones(c, GO, haze);
  // The gold holder: a dish with a lit rim.
  P.ellipse(x, 4 * s, 22 * s, 5 * s, gold.out);
  P.ellipse(x, 5 * s, 20 * s, 4 * s, (px) => lr(px, x - 20 * s, x + 20 * s, gold.lit, gold.base, gold.shade));
  P.rect(Math.round(x - 10 * s), 14 * s, Math.round(20 * s), 6 * s, gold.base);
  P.rect(Math.round(x - 10 * s), 14 * s, Math.round(20 * s), 2, gold.lit);
  // The candle with drips down its side.
  const w = 11 * s;
  P.rect(Math.round(x - w - 1), hgt * s + 1, Math.round(w * 2 + 2), (hgt - 14) * s + 2, wax.out);
  P.profile(x - w, x + w, () => hgt * s, (px, h) => {
    if (h < 14 * s) return null;
    return lr(px, x - w, x + w, wax.lit, wax.base, wax.shade, 0.2, 0.25);
  });
  for (const [dx, len] of [
    [-6, 18],
    [3, 30],
    [7, 12],
  ] as const) {
    P.rect(Math.round(x + dx * s), hgt * s, Math.round(3 * s), len * s, wax.base);
    P.ellipse(x + (dx + 1.5) * s, (hgt - len) * s, 1.6 * s, 2 * s, wax.base);
  }
  // The wick and the flame: an outer orange teardrop, a yellow core, a white heart.
  P.rect(Math.round(x), (hgt + 6) * s, Math.max(1, Math.round(1.5 * s)), 6 * s, P.t(WA[0], haze));
  P.ellipse(x + 0.5, (hgt + 15) * s, 6 * s, 10 * s, P.t(F[1], haze * 0.4));
  P.ellipse(x + 0.5, (hgt + 13) * s, 4 * s, 7 * s, P.t(F[2], haze * 0.3));
  P.ellipse(x + 0.5, (hgt + 11) * s, 2 * s, 4 * s, P.t(F[3], haze * 0.2));
}

function cheese(c: Ctx, x: number, s: number, haze: number): void {
  const { P } = c;
  const t = tones(c, GO, haze);
  const w = 70 * s;
  const tall = 52 * s;
  const low = 18 * s;
  // A wedge seen from the side: the high cut face on the right, the rind slope rising to it, holes on the face.
  P.poly(
    [
      [x - w / 2 - 1, -1],
      [x + w / 2 + 1, -1],
      [x + w / 2 + 1, tall + 1],
      [x - w / 2 - 1, low + 1],
    ],
    t.out
  );
  P.poly(
    [
      [x - w / 2, 0],
      [x + w / 2, 0],
      [x + w / 2, tall],
      [x - w / 2, low],
    ],
    (px, h) => {
      const topAt = low + ((tall - low) * (px - (x - w / 2))) / w;
      if (topAt - h < 3) return t.lit;
      return px > x + w * 0.3 ? t.shade : t.base;
    }
  );
  for (const [hx, hh, hr] of [
    [-0.25, 0.25, 4],
    [0.05, 0.5, 6],
    [0.3, 0.2, 3.5],
    [-0.05, 0.12, 2.5],
  ] as const) {
    const cx = x + hx * w;
    const cy = (tall * 0.6 + low * 0.4) * hh * 1.6;
    P.ellipse(cx, cy, hr * s, hr * s * 0.85, t.out);
    P.ellipse(cx + 0.5 * s, cy - 0.5 * s, (hr - 1) * s, (hr - 1.2) * s, t.shade);
  }
}

function roast(c: Ctx, x: number, s: number, haze: number): void {
  const { P } = c;
  const t = tones(c, WA, haze);
  const crisp = { ...t, base: P.t(GO[1], haze), lit: P.t(GO[2], haze), shade: P.t(WA[2], haze) };
  const plate = tones(c, ST, haze);
  P.ellipse(x, 3 * s, 64 * s, 6 * s, plate.out);
  P.ellipse(x, 4 * s, 62 * s, 5 * s, (px) => lr(px, x - 62 * s, x + 62 * s, plate.lit, plate.base, plate.shade));
  // The body, two drumsticks with cream bone ends.
  ball(c, x, 26 * s, 44 * s, 26 * s, crisp);
  ball(c, x + 40 * s, 30 * s, 16 * s, 10 * s, crisp);
  ball(c, x - 42 * s, 28 * s, 14 * s, 9 * s, crisp);
  for (const [bx, dir] of [
    [x + 58 * s, 1],
    [x - 58 * s, -1],
  ] as const) {
    P.rect(Math.round(bx - 3 * s), 36 * s, Math.round(8 * s), 4 * s, P.t(CREAM, haze));
    P.ellipse(bx + dir * 6 * s, 37 * s, 3.5 * s, 3.5 * s, P.t(CREAM, haze));
    P.ellipse(bx + dir * 6 * s, 31 * s, 3.5 * s, 3.5 * s, P.t(CREAM, haze));
  }
  // Glaze highlights: two lit streaks on the back.
  P.rect(Math.round(x - 20 * s), 46 * s, Math.round(16 * s), 2, P.t(GO[3], haze));
  P.rect(Math.round(x - 26 * s), 42 * s, Math.round(8 * s), 2, P.t(GO[3], haze));
}

function loaf(c: Ctx, x: number, s: number, haze: number): void {
  const { P } = c;
  const t = tones(c, E, haze);
  ball(c, x, 22 * s, 48 * s, 24 * s, { ...t, base: P.t(E[2], haze), lit: P.t(E[3], haze) });
  // Scores across the crust.
  for (const dx of [-26, -8, 10, 28]) P.line(x + dx * s, 34 * s, x + (dx + 10) * s, 42 * s, P.t(E[3], haze), Math.max(1, Math.round(2 * s)));
  P.profile(x - 48 * s, x + 48 * s, () => 0, P.t(E[1], haze));
}

function grapes(c: Ctx, x: number, s: number, haze: number): void {
  const { P } = c;
  const t = tones(c, PU, haze);
  const berries: [number, number][] = [
    [-10, 8],
    [0, 8],
    [10, 8],
    [-5, 17],
    [5, 17],
    [-14, 17],
    [14, 17],
    [-9, 26],
    [1, 26],
    [10, 26],
    [-4, 35],
    [6, 35],
  ];
  for (const [bx, bh] of berries) ball(c, x + bx * s, bh * s, 5.5 * s, 5.5 * s, t);
  P.rect(Math.round(x), 50 * s, Math.max(2, Math.round(2 * s)), 10 * s, P.t(WA[1], haze));
  P.ellipse(x + 9 * s, 46 * s, 9 * s, 4 * s, P.t(G[1], haze));
  P.ellipse(x + 8 * s, 47 * s, 6 * s, 2 * s, P.t(G[2], haze));
}

function jug(c: Ctx, x: number, s: number, haze: number): void {
  const { P } = c;
  const t = tones(c, B, haze * 1.2);
  // A round-bellied blue jug with a neck, a lip, and a handle on the right.
  P.ellipse(x + 30 * s, 62 * s, 14 * s, 22 * s, t.out);
  P.ellipse(x + 30 * s, 62 * s, 8 * s, 15 * s, () => null);
  ball(c, x, 44 * s, 36 * s, 42 * s, t);
  P.rect(Math.round(x - 14 * s), 118 * s, Math.round(28 * s), 34 * s, t.base);
  P.rect(Math.round(x - 14 * s), 118 * s, Math.round(6 * s), 34 * s, t.lit);
  P.rect(Math.round(x + 9 * s), 118 * s, Math.round(5 * s), 34 * s, t.shade);
  P.rect(Math.round(x - 18 * s), 124 * s, Math.round(36 * s), 6 * s, t.lit);
  // A painted cream band round the belly.
  P.rect(Math.round(x - 34 * s), 48 * s, Math.round(66 * s), Math.round(4 * s), P.t(CREAM, haze));
}

function banquetMid(c: Ctx): void {
  const { P } = c;
  const hz = 0.12;
  // The cloth on the far edge of the table: small red and cream checks, a lit hem line.
  P.profile(c.xa, c.xb, () => 6, (x, h) => {
    if (h > 4) return P.t(CREAM, hz);
    const cx = Math.floor(x / 6);
    const cy = Math.floor((h + 64) / 4);
    return (cx + cy) % 2 === 0 ? P.t(R[2], hz + 0.06) : P.t(HA[3], hz);
  });
  const r = rng(5201);
  const pieces = ['goblet', 'candle', 'cheese', 'roast', 'candle', 'loaf', 'grapes', 'jug'] as const;
  let k = Math.floor(r() * pieces.length);
  for (let x = c.xa + 70 + r() * 50; x < c.xb - 40; x += 150 + r() * 90, k++) {
    const t = taper(c, x, 140, 0);
    if (t < 0.35) continue;
    const s = 0.75 + 0.35 * t;
    const piece = pieces[k % pieces.length];
    if (piece === 'goblet') goblet(c, x, s * 1.1, hz);
    else if (piece === 'candle') {
      candle(c, x, s, 150 + Math.round(r() * 90), hz);
      if (r() < 0.6) candle(c, x + 44 * s, s * 0.8, 90 + Math.round(r() * 50), hz);
    } else if (piece === 'cheese') cheese(c, x, s * 1.3, hz);
    else if (piece === 'roast') roast(c, x, s, hz);
    else if (piece === 'loaf') loaf(c, x, s, hz);
    else if (piece === 'grapes') grapes(c, x, s * 1.3, hz);
    else jug(c, x, s, hz);
  }
  // Under the ground line the table cloth continues.
  P.profile(c.xa, c.xb, () => -1, P.t(R[1], hz));
}

/** Into the Giant's Banquet: a fat bread roll and a folded napkin on the table's edge (mid); a stone pillar (far). */
function enterBanquet(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -400, xb: 400, seats: [], first: true, last: true };
  if (far) {
    hallPillar(c, 0, 30, 0.24);
    return;
  }
  joinHill(j, 110, 22, P.t(R[1], 0.12), P.t(R[2], 0.1));
  loaf(c, -30, 1.1, 0.12);
  // The napkin: a cream cone folded on the cloth.
  const t = { out: P.t(HA[1], 0.12), base: P.t(CREAM, 0.12), lit: P.t(WHITE, 0.12), shade: P.t(HA[3], 0.12) };
  P.poly(
    [
      [36, 0],
      [92, 0],
      [66, 78],
    ],
    t.out
  );
  P.poly(
    [
      [38, 1],
      [90, 1],
      [66, 75],
    ],
    (x, h) => (x < 66 - (75 - h) * 0.12 ? t.lit : x > 66 + (75 - h) * 0.2 ? t.shade : t.base)
  );
}

/* ================================================================ temple */

/** A stepped temple pyramid in the lime haze: terraces lit on the left, a stair up the middle, a shrine on top. */
function pyramid(c: Ctx, x: number, w: number, hgt: number, haze: number): void {
  const { P } = c;
  const lit = P.t(MS[3], haze);
  const body = P.t(MS[2], haze);
  const shade = P.t(MS[1], haze);
  const dark = P.t(MS[0], haze);
  const moss = P.t(LI[1], haze);
  const steps = 6;
  const stepH = (hgt * 0.78) / steps;
  for (let s = 0; s < steps; s++) {
    const hw = (w / 2) * (1 - s * 0.13);
    const h0 = s * stepH;
    P.rect(Math.round(x - hw), Math.round(h0 + stepH), Math.round(hw * 2), Math.round(stepH) + 1, body);
    P.rect(Math.round(x - hw), Math.round(h0 + stepH), Math.round(hw * 0.35), Math.round(stepH), lit);
    P.rect(Math.round(x + hw * 0.7), Math.round(h0 + stepH), Math.round(hw * 0.3), Math.round(stepH), shade);
    // A lit lip on each terrace and moss hanging over it.
    P.rect(Math.round(x - hw), Math.round(h0 + stepH), Math.round(hw * 2), 2, lit);
    for (let px = Math.round(x - hw); px < x + hw; px += 3) if (hash1(px + s * 97, 5301) < 0.35) P.vspan(px, h0 + stepH - 1, moss, h0 + stepH - 2 - Math.floor(hash1(px, 5302) * 5));
  }
  // The stair up the middle, the shrine with a dark door, and its roof comb.
  const top = steps * stepH;
  const sw = w * 0.09;
  P.profile(x - sw, x + sw, () => top, (px, h) => (Math.round(h) % 4 === 0 ? dark : px < x ? lit : body));
  P.rect(Math.round(x - w * 0.12), Math.round(top + hgt * 0.16), Math.round(w * 0.24), Math.round(hgt * 0.16), body);
  P.rect(Math.round(x - w * 0.12), Math.round(top + hgt * 0.16), Math.round(w * 0.06), Math.round(hgt * 0.16), lit);
  P.rect(Math.round(x - w * 0.035), Math.round(top + hgt * 0.11), Math.round(w * 0.07), Math.round(hgt * 0.11), dark);
  // A gold lintel over the shrine door: the one warm accent on the pyramid.
  P.rect(Math.round(x - w * 0.045), Math.round(top + hgt * 0.12), Math.round(w * 0.09), 2, P.t(GO[2], haze));
  P.rect(Math.round(x - w * 0.05), Math.round(top + hgt * 0.22), Math.round(w * 0.1), Math.round(hgt * 0.06), shade);
}

/**
 * A slim jungle trunk from the ground into the canopy: bark in three tones lit from the left, dark vertical grooves, moss
 * patches, a vine wrapping it in a loose spiral with leaves, and buttress roots at the foot.
 */
function trunk(c: Ctx, x: number, w: number, haze: number): void {
  const { P } = c;
  const lit = P.t(JG[3], haze);
  const body = P.t(JG[2], haze);
  const shade = P.t(JG[1], haze);
  const groove = P.t(JG[0], haze);
  const moss = P.t(LI[1], haze);
  const vineC = P.t(LI[2], haze);
  const leafL = P.t(LI[3], haze);
  const x0 = x - w / 2;
  const x1 = x + w / 2;
  const seed = Math.floor(x);
  P.profile(x0, x1, () => P.top, (px, h) => {
    const col = Math.floor(px - x0);
    // Grooves: broken dark lines down the bark, one every few columns, each with gaps.
    if (col > 1 && col < w - 1 && col % 3 === 1 && hash1(col * 131 + Math.floor(h / 9), seed) < 0.55) return col < w * 0.3 ? body : groove;
    // Moss patches climbing the lit side.
    if (col < w * 0.5 && hash1(Math.floor(h / 6) * 17 + col, seed + 7) < 0.08) return moss;
    return lr(px, x0, x1, lit, body, shade, 0.25, 0.32);
  });
  // A vine wrapping the trunk: it shows on the front half of each turn, with a leaf at every turn.
  const turn = 46 + hash1(seed, 3) * 20;
  for (let h = 30; h < P.top; h++) {
    const a = ((h + seed * 13) % turn) / turn;
    if (a > 0.5) continue;
    const vx = Math.round(x0 + a * 2 * w);
    P.px(vx, h, vineC);
    P.px(vx + 1, h, vineC);
    if (Math.abs(a - 0.25) < 0.012) {
      P.rect(vx - 3, h + 1, 3, 2, leafL);
      P.rect(vx + 2, h - 1, 3, 2, vineC);
    }
  }
  // Buttress roots flaring at the foot.
  for (const dir of [-1, 1]) P.poly([[x + dir * w * 0.4, 30], [x + dir * (w * 0.5 + 12), 0], [x + dir * w * 0.3, 0]], dir < 0 ? lit : shade);
}

/** The canopy roof: a dark mass from `bottom(x)` to the strip top, lobed on its underside with a lime-lit rim. */
function canopy(c: Ctx, bottom: (x: number) => number, haze: number): void {
  const { P } = c;
  const dark = P.t(JG[0], haze);
  const body = P.t(JG[1], haze);
  const rim = P.t(LI[1], haze);
  const rim2 = P.t(JG[3], haze);
  P.profile(c.xa, c.xb, () => P.top, (x, h) => {
    const b = bottom(x);
    if (h < b) return null;
    if (h < b + 1.5) return rim;
    if (h < b + 4) return rim2;
    return body;
  });
  // Leaf clumps over the body: rounded masses, a dark rim below and a lit crescent on the upper left, so the roof reads
  // as foliage, never as a pattern.
  const lit = P.t(JG[2], haze);
  const r = rng(5312);
  for (let x = c.xa - 10; x < c.xb + 10; x += 10 + r() * 10)
  for (let cy0 = bottom(x) + 8; cy0 < P.top + 8; cy0 += 14 + r() * 8) {
    const cy = cy0 + (r() - 0.5) * 6;
    const rr = 7 + r() * 7;
    P.ellipse(x, cy, rr, rr * 0.75, (px, h) => {
      if (h < bottom(px) + 4) return null;
      const u = (px + 0.5 - x) / rr;
      const v = (h - cy) / (rr * 0.75);
      if (u * u + v * v > 0.8 && v < -0.2) return dark;
      return u * 0.6 - v * 0.8 < -0.45 ? lit : body;
    });
  }
}

/** A hanging vine from the canopy: a two-tone stem that sways, with leaves every few px. */
function vine(c: Ctx, x: number, from: number, len: number, seed: number, haze: number): void {
  const { P } = c;
  const stem = P.t(JG[2], haze);
  const stemL = P.t(LI[1], haze);
  const leaf = P.t(LI[2], haze);
  const leafD = P.t(JG[3], haze);
  for (let i = 0; i < len; i++) {
    const h = from - i;
    const sx = Math.round(x + 1.6 * Math.sin((i + seed * 7) / 9));
    P.px(sx, h, stem);
    P.px(sx + 1, h, stemL);
    if (i % 7 === 3) {
      P.rect(sx + 2, h + 1, 3, 2, leaf);
      P.px(sx + 4, h - 1, leafD);
    }
    if (i % 7 === 0) {
      P.rect(sx - 3, h + 1, 3, 2, leafD);
      P.px(sx - 3, h - 1, leaf);
    }
  }
}

function templeFar(c: Ctx): void {
  const { P } = c;
  // Temples in the lime haze, behind the trunks.
  const r = rng(5321);
  for (let x = c.xa + 90 + r() * 60; x < c.xb + 100; x += 230 + r() * 120) {
    const t = taper(c, x, 160, 0.3);
    pyramid(c, x, 220 + r() * 90, (190 + r() * 80) * t, 0.3);
  }
  // A low hazed jungle line in front of the temples' feet.
  const f = fbm(5322, [
    [60, 7],
    [19, 3],
  ]);
  P.profile(c.xa, c.xb, (x) => 26 + f(x), (x, h) => (h > 24 + f(x) ? P.t(LI[2], 0.3) : P.t(JG[2], 0.3)));
  // Slim trunks, spaced out, then the canopy roof with vines; both ease away near the joins.
  for (let x = c.xa + 60 + r() * 60; x < c.xb + 40; x += 150 + r() * 110) {
    if (taper(c, x, 120, 0) < 0.5) continue;
    trunk(c, x, 7 + Math.round(r() * 4), 0.2);
  }
  const lobes = fbm(5323, [
    [70, 22],
    [24, 9],
    [9, 3],
  ]);
  const bottom = (x: number): number => 480 + lobes(x) + (1 - taper(c, x, 260, 0)) * 300;
  canopy(c, bottom, 0.18);
  for (let x = c.xa + 6 + r() * 10; x < c.xb; x += 14 + r() * 26) {
    const b = bottom(x);
    if (b > P.top - 20) continue;
    vine(c, x, b + 2, 40 + r() * 170, Math.floor(x), 0.22);
  }
}

/** A banana plant: a stem with huge arching fronds, the leaflets hanging from each midrib. */
function banana(c: Ctx, x: number, hgt: number, span: number, haze: number): void {
  const { P } = c;
  const L = [P.t(JG[0], haze), P.t(JG[2], haze), P.t(G[1], haze), P.t(LI[2], haze)] as const;
  P.rect(Math.round(x - 2), hgt, 5, hgt, L[1]);
  P.rect(Math.round(x - 2), hgt, 2, hgt, L[2]);
  for (const [dir, len, lift] of [
    [-1, span, 1],
    [1, span, 1],
    [-1, span * 0.65, 1.7],
    [1, span * 0.7, 1.6],
    [1, span * 0.4, 2.4],
  ] as const) {
    for (let t = 0; t < len; t++) {
      const u = t / Math.max(1, len - 1);
      const px = x + dir * t;
      const ph = hgt + lift * 16 * u - 26 * u * u;
      // The leaf blade hangs under the midrib: widest in the middle, lit on top.
      const blade = Math.round(3 + 9 * Math.sin(Math.PI * u));
      for (let k = 0; k <= blade; k++) P.px(Math.round(px), Math.round(ph - k), k === 0 ? L[3] : k > blade - 2 ? L[0] : (t + k) % 9 === 0 ? L[1] : L[2]);
    }
  }
}

/** A temple column, standing or broken: blocks with lit left faces, a capital, and a gold sun disc. */
function column(c: Ctx, x: number, hgt: number, broken: boolean, haze: number): void {
  const { P } = c;
  const t = { out: P.t(MS[0], haze), shade: P.t(MS[1], haze), base: P.t(MS[2], haze), lit: P.t(MS[3], haze) };
  const w = 22;
  P.profile(x - w / 2 - 1, x + w / 2 + 1, () => hgt + 1, (px, h) => {
    if (Math.abs(px + 0.5 - x) > w / 2) return t.out;
    if (Math.round(h) % 16 === 0) return t.shade;
    return lr(px, x - w / 2, x + w / 2, t.lit, t.base, t.shade, 0.25, 0.25);
  });
  if (broken) {
    // A jagged broken top.
    for (let px = Math.round(x - w / 2); px <= x + w / 2; px++) P.vclear(px, hgt + 2, hgt - Math.floor(hash1(px, 5331) * 9));
  } else {
    P.rect(Math.round(x - w / 2 - 5), hgt + 10, w + 10, 10, t.base);
    P.rect(Math.round(x - w / 2 - 5), hgt + 10, w + 10, 2, t.lit);
    P.rect(Math.round(x - w / 2 - 5), hgt + 1, w + 10, 1, t.out);
  }
  const gold = { out: P.t(GO[0], haze), shade: P.t(GO[1], haze), base: P.t(GO[2], haze), lit: P.t(GO[3], haze) };
  ball(c, x, hgt * 0.62, 6, 6, gold);
  // Moss creeping up from the foot.
  for (let px = Math.round(x - w / 2); px <= x + w / 2; px++) P.vspan(px, 6 + Math.floor(hash1(px, 5332) * 14), P.t(LI[1], haze), 0);
}

/** A carved stone head half sunk in the ground: a heavy brow, closed eyes, a wide mouth. Original design. */
function stoneHead(c: Ctx, x: number, s: number, haze: number): void {
  const { P } = c;
  const t = { out: P.t(MS[0], haze), shade: P.t(MS[1], haze), base: P.t(MS[2], haze), lit: P.t(MS[3], haze) };
  ball(c, x, 30 * s, 34 * s, 40 * s, t);
  P.profile(x - 40 * s, x + 40 * s, () => 0, t.shade);
  // The brow, the closed eyes, the nose, and the mouth.
  P.rect(Math.round(x - 24 * s), 48 * s, Math.round(48 * s), Math.round(5 * s), t.lit);
  P.rect(Math.round(x - 24 * s), 43 * s, Math.round(48 * s), 2, t.out);
  for (const ex of [-14, 10]) P.rect(Math.round(x + ex * s), 38 * s, Math.round(9 * s), 2, t.out);
  P.rect(Math.round(x - 4 * s), 34 * s, Math.round(8 * s), Math.round(12 * s), t.base);
  P.rect(Math.round(x + 2 * s), 34 * s, Math.round(2 * s), Math.round(12 * s), t.shade);
  P.rect(Math.round(x - 14 * s), 16 * s, Math.round(28 * s), 3, t.out);
  // Moss and a vine over the crown.
  P.ellipse(x - 10 * s, 66 * s, 16 * s, 5 * s, P.t(LI[1], haze));
  P.ellipse(x - 12 * s, 67 * s, 10 * s, 3 * s, P.t(LI[2], haze));
}

function templeMid(c: Ctx): void {
  const { P } = c;
  const hz = 0.1;
  const r = rng(5341);
  // A mossy bank where the ruins stand.
  const f = fbm(5342, [
    [90, 6],
    [30, 2],
  ]);
  P.profile(c.xa, c.xb, (x) => 12 + f(x), (x, h) => (h > 9 + f(x) ? P.t(LI[2], hz) : P.t(JG[3], hz)));
  let k = 0;
  for (let x = c.xa + 60 + r() * 50; x < c.xb - 30; x += 110 + r() * 80, k++) {
    const t = taper(c, x, 140, 0.2);
    const kind = k % 5;
    if (kind === 0 || kind === 3) {
      column(c, x, (110 + r() * 70) * t, r() < 0.4, hz);
      if (r() < 0.6) column(c, x + 38, (70 + r() * 40) * t, true, hz);
    } else if (kind === 1) banana(c, x, Math.round((70 + r() * 40) * Math.max(0.5, t)), 46 + r() * 20, hz);
    else if (kind === 2) stoneHead(c, x, 0.8 + 0.4 * t, hz);
    else {
      banana(c, x - 18, Math.round((60 + r() * 30) * Math.max(0.5, t)), 40, hz);
      banana(c, x + 22, Math.round((84 + r() * 30) * Math.max(0.5, t)), 50, hz);
    }
    // Red flowers at the foot now and then.
    if (r() < 0.6)
      for (let q = 0; q < 3; q++) {
        const fx = Math.round(x - 30 + r() * 60);
        const fh = 14 + Math.floor(r() * 6);
        P.ellipse(fx, fh, 2.5, 2.5, P.t(R[2], hz));
        P.px(fx, fh, P.t(GO[3], hz));
      }
  }
  P.profile(c.xa, c.xb, () => -1, P.t(JG[2], hz));
}

/** Into the Vine Temple: a giant trunk wrapped in vines with a canopy clump (far); a stone stair ruin under ferns (mid). */
function enterTemple(j: JoinCtx): void {
  const far = j.kind === 'far';
  const { P } = j;
  const c: Ctx = { P, kind: j.kind, len: 1, xa: -400, xb: 400, seats: [], first: true, last: true };
  if (far) {
    joinHill(j, 90, 44, P.t(JG[3], 0.35), P.t(LI[2], 0.32));
    trunk(c, 0, 12, 0.2);
    canopy({ ...c, xa: -90, xb: 90 }, (x) => 470 + Math.abs(x) * 1.6 + Math.sin(x * 0.2) * 6, 0.18);
    for (let x = -60; x <= 60; x += 17) vine(c, x, 470 + Math.abs(x) * 1.6, 60 + ((x * 37) % 50), x, 0.22);
    return;
  }
  joinHill(j, 120, 30, P.t(JG[3], 0.1), P.t(LI[2], 0.1));
  // A stair of temple blocks rising to a broken column.
  const t = { lit: P.t(MS[3], 0.1), base: P.t(MS[2], 0.1), shade: P.t(MS[1], 0.1) };
  for (let s = 0; s < 4; s++) {
    const w = 120 - s * 26;
    const h0 = 6 + s * 12;
    P.rect(-w / 2, h0 + 12, w, 12, t.base);
    P.rect(-w / 2, h0 + 12, w, 2, t.lit);
    P.rect(w / 2 - 8, h0 + 10, 8, 10, t.shade);
  }
  column(c, 0, 110, true, 0.1);
  banana(c, -60, 60, 44, 0.1);
}

export const PAINTERS5 = {
  banquet: { far: banquetFar, mid: banquetMid },
  temple: { far: templeFar, mid: templeMid },
};

export const JOINS5 = {
  banquet: enterBanquet,
  temple: enterTemple,
};
