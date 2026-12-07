/**
 * Zone 6, The Moor, 880 to 1150 m. Dusk: violet to orange, first stars.
 * Landmark: a small friendly dragon asleep on a rock, puffing smoke rings.
 * Far: tall snowy mountains lit pink, a long waterfall, a ruined tower on a crag.
 * Mid: heather hills in purple and green, boulders, gorse, a row of standing
 * stones, a shepherd's hut.
 * Near: the dragon, standing stones with faces, a mountain goat on a rock, a
 * waterfall into a pool (4 frames), a cairn with a flag, a signpost to the coast.
 * Ground: heather and gorse on top; stony soil with a crystal geode and a fossil.
 */
import { Canvas, Mask, paint, rng, wave } from './canvas';
import { grassDecor, ground, mountains, type Decor } from './common';
import { fossil, bone } from './buried';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { c, ramp, WHITE, CREAM } from './pal';
import type { ZoneArt } from './types';
import { moorSky, skyFields } from './skies';

const G = ramp('grass');
const S = ramp('sky');
const ST = ramp('stone');
const W = ramp('wood');
const R = ramp('red');
const B = ramp('blue');
const GO = ramp('gold');
const SK = ramp('skin');
const P = ramp('purple');
const F = ramp('fire');

/* ---------------------------------------------------------------- far */

function farLayer(): Canvas {
  const w = 1024;
  const h = 384;
  const hz = 320;
  const cv = new Canvas(w, h, true);
  // A continuous range body behind the peaks, so no deep sky gaps open.
  const body = new Mask(w, h, true).profile((x) => hz - 96 + wave(x, w, [[4, 14, 0.2], [9, 8, 0.6], [19, 4, 0.1]]));
  body.belowInside = true;
  paint(cv, body, { base: P[2], light: P[3] }, { light: 2, shadow: 0 });
  mountains(
    cv,
    hz - 20,
    [
      [70, 130, 90],
      [200, 176, 110],
      [330, 116, 80],
      [470, 160, 104],
      [610, 124, 86],
      [760, 186, 116],
      [900, 140, 96],
    ],
    { lit: P[2], dark: P[1], snow: SK[3], snowDark: P[3] },
    0.32
  );
  // A long waterfall down the face of one mountain.
  const fx = 466;
  for (let y = hz - 130; y < hz - 10; y++) {
    const wv = 3 + Math.floor((y - (hz - 130)) / 40);
    for (let i = 0; i < wv; i++) cv.set(fx + i, y, (y + i * 3) % 7 < 2 ? S[3] : WHITE);
  }
  for (let i = -6; i < 12; i++) cv.set(fx + i, hz - 10, WHITE);
  // Lower ridges in front, violet-blue.
  const ridge = new Mask(w, h, true).profile((x) => hz - 60 + wave(x, w, [[3, 16, 0.4], [7, 8, 0.2], [17, 4, 0.7]]));
  ridge.belowInside = true;
  paint(cv, ridge, { base: P[2], light: P[3] }, { light: 2, shadow: 0 });
  // A ruined tower on a crag.
  const tx = 180;
  const ty = Math.round(hz - 60 + wave(tx, w, [[3, 16, 0.4], [7, 8, 0.2], [17, 4, 0.7]]));
  const crag = new Mask(w, h, true).poly([
    [tx - 24, ty + 6],
    [tx - 10, ty - 14],
    [tx + 12, ty - 16],
    [tx + 26, ty + 6],
  ]);
  paint(cv, crag, { base: P[2], light: P[3], shadow: P[1] }, { light: 2, shadow: 3, right: true });
  const tower = new Mask(w, h, true).poly([
    [tx - 7, ty - 14],
    [tx - 7, ty - 44],
    [tx - 3, ty - 48],
    [tx + 2, ty - 42],
    [tx + 7, ty - 46],
    [tx + 7, ty - 14],
  ]);
  paint(cv, tower, { base: P[3], light: SK[3], shadow: P[2] }, { light: 1, shadow: 3, right: true });
  cv.rect(tx - 1, ty - 34, 2, 4, P[1]);
  cv.set(tx + 3, ty - 40, GO[3]);
  // Heather hills nearest, filling to the bottom.
  const front = new Mask(w, h, true).profile((x) => hz - 28 + wave(x, w, [[4, 8, 0.1], [9, 4, 0.5], [21, 2, 0.3]]));
  front.belowInside = true;
  paint(cv, front, { base: P[3], light: SK[3] }, { light: 2, shadow: 0 });
  const r = rng(141);
  for (let k = 0; k < 60; k++) {
    const x = Math.floor(r() * w);
    const y = hz - 22 + Math.floor(r() * 40) + Math.round(wave(x, w, [[4, 8, 0.1], [9, 4, 0.5], [21, 2, 0.3]]));
    cv.patch(x, y, ['pp.p', '.pp.'], { p: P[2] });
  }
  return cv;
}

/* ---------------------------------------------------------------- mid */

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const r = rng(151);
  const backTop = (x: number): number => gy - 58 + wave(x, w, [[2, 14, 0.7], [5, 8, 0.3], [11, 3, 0.1]]);
  const back = new Mask(w, h, true).profile(backTop);
  back.belowInside = true;
  paint(cv, back, { base: G[2], light: G[3] }, { light: 2, shadow: 0 });
  // Purple heather patches on the green, in rounded drifts.
  for (let k = 0; k < 26; k++) {
    const x = Math.floor(r() * w);
    const y = Math.round(backTop(x)) + 8 + Math.floor(r() * 30);
    const rx = 14 + Math.floor(r() * 16);
    for (let i = 0; i < rx; i++) {
      const px = x + Math.floor((r() - 0.5) * rx * 2);
      const py = y + Math.floor((r() - 0.5) * 8);
      if (back.has(px, py - 2)) cv.patch(px, py, ['.P.', 'PpP', '.p.'], { P: P[3], p: P[2] });
    }
  }
  // Standing stones in a row along the crest.
  for (let x = 300; x < 420; x += 14) {
    const y = Math.round(backTop(x)) + 4;
    const hh = 14 + ((x * 7) % 9);
    const m = new Mask(w, h, true).roundRect(x, y - hh, 8, hh, 3);
    paint(cv, m, { base: ST[2], light: ST[3], shadow: ST[1] }, { light: 1, shadow: 2, right: true });
  }
  // A shepherd's hut with a round roof.
  const hx = 760;
  const hy = Math.round(backTop(hx)) + 8;
  const hut = new Mask(w, h, true).rect(hx - 12, hy - 14, 24, 14);
  paint(cv, hut, { base: ST[2], light: ST[3], shadow: ST[1] }, { light: 1, shadow: 2, right: true });
  const roof = new Mask(w, h, true).ellipse(hx, hy - 14, 15, 9);
  roof.rect(0, hy - 13, w, 30, false);
  paint(cv, roof, { base: GO[2], light: GO[3], shadow: GO[1] }, { light: 2, shadow: 1 });
  cv.rect(hx - 2, hy - 8, 4, 8, W[1]);
  cv.rect(hx + 5, hy - 10, 3, 3, GO[3]);
  // Front hill with boulders and gorse.
  const frontTop = (x: number): number => gy - 24 + wave(x, w, [[3, 7, 0.2], [8, 4, 0.6], [17, 2, 0.4]]);
  const front = new Mask(w, h, true).profile(frontTop);
  front.belowInside = true;
  paint(cv, front, { base: P[2], light: P[3] }, { light: 2, shadow: 0 });
  for (let x = 0; x < w; x += 3) {
    const y = Math.round(frontTop(x)) + 3 + ((x * 7) % 11);
    if (y < gy) cv.patch(x, y, ['p.', '.p'], { p: P[1] });
  }
  for (let x = 20; x < w; x += 70 + Math.floor(r() * 60)) {
    const y = Math.round(frontTop(x)) + 2;
    const m = new Mask(w, h, true).ellipse(x, y, 9 + Math.floor(r() * 6), 7);
    m.rect(0, y + 3, w, h, false);
    paint(cv, m, { base: ST[2], light: ST[3], shadow: ST[1] }, { light: 2, shadow: 2 });
  }
  for (let x = 0; x < w; x += 12 + Math.floor(r() * 14)) {
    const m = new Mask(w, h, true).ellipse(x, gy - 2, 6 + Math.floor(r() * 3), 5);
    paint(cv, m, { base: G[1], light: G[2] }, { light: 2, shadow: 0 });
    cv.patch(x - 3, gy - 6, ['y..y.', '..y.y'], { y: GO[2] });
  }
  cv.rect(0, gy, w, h - gy, G[1]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

function heatherDecor(): Decor {
  return {
    rows: ['.p.P.', 'pPpPp', '.pgp.', 'g.g.g', 'ggdgg'],
    legend: { p: P[2], P: P[3], g: G[2], d: G[1] },
    weight: 4,
  };
}

function gorseDecor(): Decor {
  return {
    rows: ['.y.y..', 'yGyGy.', 'gGgGgy', 'ggdggd'],
    legend: { y: GO[2], G: G[2], g: G[1], d: G[0] },
    weight: 2,
  };
}

function moorGround(): Canvas {
  return ground({
    w: 2560,
    h: 160,
    top: 14,
    seed: 57,
    // Heather and rock: a purple heather crust, grey rock below, a violet bedrock.
    surface: { outline: P[0], light: P[3], base: P[2], shadow: P[1] },
    depth: 10,
    fringe: [P[2], G[2]],
    soil: [
      { y: 0, col: ST[1], speck: ST[2] },
      { y: 52, col: ST[0], speck: ST[1], amp: 4 },
      { y: 104, col: P[0], speck: P[1], amp: 5 },
    ],
    rocks: { y: 50, tones: { base: ST[3], light: WHITE, shadow: ST[2], outline: ST[0] }, every: 16 },
    pebble: { base: ST[3], light: WHITE, shadow: ST[2], outline: ST[1] },
    pebbles: 18,
    roots: { col: W[1], light: W[3], count: 14 },
    top_decor: [...grassDecor(G), heatherDecor(), heatherDecor(), heatherDecor(), gorseDecor()],
    decorCount: 70,
    buried: [],
    soilDetail: (cv) => {
      fossil(cv, 240, 76);
      bone(cv, 1300, 36);
    },
  });
}

/* ---------------------------------------------------------------- props */

function dragon(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(84, 60);
    const base = 57;
    shadowUnder(cv, 40, base + 1, 36, G[1]);
    // The rock it sleeps on.
    const rock = new Mask(cv.w, cv.h).ellipse(40, base - 4, 34, 12);
    rock.rect(0, base + 1, cv.w, 10, false);
    paint(cv, rock, { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, { light: 2, shadow: 3 });
    const br = f === 1 || f === 2 ? 1 : 0;
    // Tail curling round the front of the rock.
    for (let i = 0; i < 26; i++) {
      const tx = 62 - i * 1.6;
      const ty = base - 10 + Math.sin(i * 0.25) * 3 + i * 0.25;
      const m = new Mask(cv.w, cv.h).circle(tx, ty, 3.2 - i * 0.08);
      paint(cv, m, { base: G[2], light: G[3], shadow: G[1] }, { light: 1, shadow: 1 });
    }
    cv.patch(18, base - 9, ['.rr', 'rRr', 'rr.'], { r: R[2], R: R[3] });
    // Body: a round curled lump, belly stripes.
    const body = new Mask(cv.w, cv.h).ellipse(44, base - 20 - br, 18 + br, 12 + br);
    paint(cv, body, { base: G[2], light: G[3], shadow: G[1], outline: G[0] }, { light: 3, shadow: 3 });
    for (let x = 34; x < 58; x += 4) cv.rect(x, base - 12 - br, 2, 3, GO[3]);
    // Back spikes.
    for (const sx of [32, 39, 46, 53]) cv.patch(sx, base - 35 - br + Math.abs(sx - 43) / 4, ['.r.', 'rRr'], { r: R[2], R: R[3] });
    // Little wing folded.
    cv.patch(42, base - 28 - br, ['.ggg...', 'gGGGgg.', 'gGgGgGg', '.g.g.g.'], { g: G[1], G: G[3] });
    // Head resting on its paws, eyes shut, smoke ring from the nose.
    const head = new Mask(cv.w, cv.h).ellipse(22, base - 18, 11, 8);
    paint(cv, head, { base: G[2], light: G[3], shadow: G[1], outline: G[0] }, { light: 2, shadow: 2 });
    cv.patch(16, base - 28, ['.k...k.', 'kk...kk'], { k: GO[2] });
    cv.patch(14, base - 19, ['KKK....KKK'], { K: G[0] });
    cv.patch(13, base - 17, ['pp......pp'], { p: R[3] });
    cv.patch(12, base - 14, ['o.o'], { o: G[0] });
    cv.patch(18, base - 12, ['.KKKK.'], { K: G[0] });
    cv.patch(22, base - 9, ['ww.ww'], { w: CREAM });
    // Smoke ring rises over the frames.
    const sy = [base - 24, base - 30, base - 36, base - 42][f] ?? 0;
    const ring = new Mask(cv.w, cv.h).circle(8, sy, 3 + f * 0.5);
    ring.subtract(new Mask(cv.w, cv.h).circle(8, sy, 1.5 + f * 0.4));
    cv.mask(ring, f < 3 ? ST[3] : WHITE);
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function stones(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(64, 52);
    const base = 49;
    shadowUnder(cv, 32, base + 1, 30, G[1]);
    const t = { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] };
    const defs: [number, number, number][] = [
      [3, 16, 30],
      [22, 20, 46],
      [45, 16, 34],
    ];
    defs.forEach(([x, sw, sh], i) => {
      const m = new Mask(cv.w, cv.h).roundRect(x, base - sh, sw, sh, 6);
      paint(cv, m, t, { light: 2, shadow: 3, right: true });
      // Moss caps.
      cv.patch(x + 2, base - sh, ['.ggg' + '.'.repeat(sw - 8) + 'g.'].map((r) => r.slice(0, sw - 2)), { g: G[2] });
      const cx = x + Math.floor(sw / 2);
      const ey = base - sh + Math.round(sh * 0.4);
      if (i === 0) {
        cv.patch(cx - 4, ey, f === 2 ? ['KK..KK'] : ['KW..KW', 'KK..KK'], { K: c('ink', 1), W: WHITE });
        // A moss moustache.
        cv.patch(cx - 5, ey + 4, ['gg.gg..', 'g...g..'].map((r) => r.slice(0, 5)), { g: G[1] });
      } else if (i === 1) {
        cv.patch(cx - 5, ey, ['.KK..KK.', 'K..KK..K'].map((r) => r), { K: c('ink', 1) });
        cv.patch(cx - 2, ey + 5, ['K..K', '.KK.'], { K: c('ink', 1) });
        cv.patch(cx - 7, ey + 3, ['pp.........pp'].map((r) => r.slice(0, 13)), { p: R[3] });
        // A tiny bird on the big stone.
        cv.patch(cx - 2, base - sh - 5 - (f === 1 ? 1 : 0), ['.bb.', 'bBBo', '.bb.'], { b: B[1], B: B[2], o: GO[2] });
      } else {
        cv.patch(cx - 4, ey, ['KW.KW', 'KK.KK'], { K: c('ink', 1), W: WHITE });
        cv.patch(cx - 1, ey + 4, f === 1 ? ['KK', 'KK'] : ['.K', 'K.'], { K: c('ink', 1) });
      }
    });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function goat(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(44, 50);
    const base = 47;
    shadowUnder(cv, 22, base + 1, 20, G[1]);
    const rock = new Mask(cv.w, cv.h).poly([
      [2, base],
      [8, base - 18],
      [30, base - 22],
      [42, base],
    ]);
    paint(cv, rock, { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, { light: 2, shadow: 3, right: true });
    // Goat body.
    const body = new Mask(cv.w, cv.h).ellipse(20, base - 29, 10, 6);
    paint(cv, body, { base: CREAM, light: WHITE, shadow: ST[3] }, { light: 2, shadow: 1 });
    for (const lx of [13, 16, 23, 26]) cv.rect(lx, base - 24, 2, 5, ST[1]);
    cv.patch(9, base - 31, ['ww', 'w.'], { w: CREAM });
    const chew = f === 1 ? 1 : 0;
    const head = new Mask(cv.w, cv.h).ellipse(32, base - 35 + chew, 5, 4.5);
    paint(cv, head, { base: CREAM, light: WHITE, shadow: ST[3] }, { light: 1, shadow: 1 });
    // Curly horns, beard, eye.
    cv.patch(27, base - 43 + chew, ['.hhh.', 'h...h', 'h..h.', '.h...'], { h: GO[1] });
    cv.patch(33, base - 30 + chew, ['b', 'b', 'b'], { b: CREAM });
    if (f === 2) cv.rect(32, base - 36, 2, 1, c('ink', 1));
    else cv.patch(32, base - 37 + chew, ['WK', 'KK'], { W: WHITE, K: c('ink', 1) });
    cv.set(37, base - 34 + chew, SK[1]);
    if (f === 1) cv.patch(37, base - 32, ['g.', '.g'], { g: G[2] });
    frames.push(cv);
  }
  for (const fr of frames)
    fr.outline((col) => (col === WHITE || col === CREAM || col === ST[3] ? ST[1] : Math.floor(col / 4) * 4));
  return frames;
}

function waterfall(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 4; f++) {
    const cv = new Canvas(64, 84);
    const base = 81;
    // A round mossy cliff with a face; the water pours from its open mouth.
    const cliff = new Mask(cv.w, cv.h).poly([
      [4, base - 6],
      [6, 16],
      [16, 6],
      [46, 5],
      [58, 16],
      [60, base - 6],
    ]);
    paint(cv, cliff, { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, { light: 3, shadow: 4, right: true });
    // Moss cap and hanging vines.
    const moss = new Mask(cv.w, cv.h).ellipse(32, 8, 28, 7);
    moss.rect(0, 10, cv.w, 80, false);
    paint(cv, moss, { base: G[2], light: G[3], shadow: G[1], outline: G[0] }, { light: 1, shadow: 1 });
    for (const [vx, vl] of [
      [10, 18],
      [16, 10],
      [48, 14],
      [54, 22],
    ] as const)
      for (let i = 0; i < vl; i++) cv.set(vx + (i % 6 < 3 ? 0 : 1), 12 + i, i % 4 === 0 ? G[3] : G[1]);
    // Face: big round eyes, cheeks, the mouth is the source.
    const blink = f === 3;
    for (const ex of [19, 39]) {
      if (blink) cv.rect(ex, 24, 6, 1, c('ink', 1));
      else {
        const e = new Mask(cv.w, cv.h).circle(ex + 3, 24, 3.5);
        paint(cv, e, { base: WHITE, outline: c('ink', 1) }, {});
        cv.patch(ex + 3, 23, ['KK', 'KK'], { K: c('ink', 1) });
      }
    }
    cv.patch(15, 29, ['ppp........................ppp'].map((r) => r.slice(0, 33)), { p: R[3] });
    const mouth = new Mask(cv.w, cv.h).ellipse(32, 33, 8, 5);
    cv.mask(mouth, c('ink', 1));
    // Water: stripes move down 3 px a frame.
    for (let y = 33; y < base - 6; y++)
      for (let x = 25; x < 40; x++) {
        const edge = x === 25 || x === 39;
        const k = (y - f * 3 + (x % 5) * 2) % 10;
        cv.set(x, y, edge ? S[1] : k < 2 ? WHITE : k < 6 ? S[3] : S[2]);
      }
    // Pool and splash.
    const pool = new Mask(cv.w, cv.h).ellipse(32, base - 5, 31, 6);
    paint(cv, pool, { base: S[2], light: S[3], shadow: S[1], outline: B[1] }, { light: 1, shadow: 1 });
    const splash = [
      ['.w..w..w..w..w.', 'ww.www.www.ww.w'],
      ['w..w..w..w..w..', '.www.www.www.ww'],
      ['..w..w..w..w..w', 'ww.www.www.ww.w'],
      ['.w..w..w..w..w.', '.www.www.www.ww'],
    ][f] as string[];
    cv.patch(25, base - 12, splash, { w: WHITE });
    if (f % 2 === 0)
      for (let i = 0; i < 6; i++)
        cv.set(46 + i, base - 18 - Math.round(Math.sin((i / 5) * Math.PI) * 3), [R[3], F[3], G[3], S[3], P[3], P[3]][i] ?? WHITE);
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

function cairn(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(30, 50);
    const base = 47;
    shadowUnder(cv, 14, base + 1, 13, G[1]);
    const rocks: [number, number, number, number][] = [
      [14, base - 4, 12, 5],
      [13, base - 12, 10, 4],
      [15, base - 19, 8, 4],
      [14, base - 25, 6, 3],
    ];
    for (const [x, y, rx, ry] of rocks) {
      const m = new Mask(cv.w, cv.h).ellipse(x, y, rx, ry);
      paint(cv, m, { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, { light: 1, shadow: 2 });
    }
    cv.rect(14, base - 44, 1, 17, W[1]);
    const flag = [
      ['RRRRRR', 'RRRRr.', 'RRr...'],
      ['RRRRR.', 'RRRRRr', 'RRRr..'],
      ['RRRRRr', 'RRRr..', 'Rr....'],
    ][f] as string[];
    cv.patch(15, base - 44, flag, { R: R[2], r: R[3] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function moor(): ZoneArt {
  return {
    id: 'moor',
    drama: 0.7,
    shadow: P[1],
    ...skyFields(moorSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: moorGround(), topEdge: 14 },
    props: [
      { name: 'dragon', frames: dragon(), at: [1051], parallax: 1, baseline: 2 },
      { name: 'stones', frames: stones(), at: [939, 1191], parallax: 1, baseline: 2 },
      { name: 'goat', frames: goat(), at: [983, 1250], parallax: 1, baseline: 2 },
      { name: 'waterfall', frames: waterfall(), at: [1129], parallax: 1, baseline: 2 },
      { name: 'cairn', frames: cairn(), at: [911, 1014, 1222], parallax: 1, baseline: 2 },
      { name: 'sign-coast', frames: signpost('COAST', P[1]), at: [1291], parallax: 1, baseline: 2 },
    ],
  };
}
