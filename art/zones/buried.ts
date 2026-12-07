/**
 * Things buried in the soil, drawn with code helpers and finished by hand
 * patches. Each one is small (10 to 30 px) and has one joke or face.
 */
import { Canvas, Mask, outlineOf, paint } from './canvas';
import { c, ramp, WHITE, CREAM } from './pal';

const ST = ramp('stone');
const W = ramp('wood');
const GO = ramp('gold');
const R = ramp('red');
const SK = ramp('skin');
const E = ramp('earth');

/** Draws a part on its own canvas, outlines it, and stamps it with (x, y) as top-left. */
function stamp(cv: Canvas, w: number, h: number, x: number, y: number, draw: (t: Canvas) => void): void {
  const t = new Canvas(w + 2, h + 2);
  draw(t);
  t.outline(outlineOf);
  for (let j = 0; j < t.h; j++)
    for (let i = 0; i < t.w; i++) {
      const v = t.get(i, j);
      if (v >= 0) cv.set(x + i - 1, y + j - 1, v);
    }
}

/** A sleeping mole in a burrow, in a red nightcap. (x, y) is the burrow centre. */
export function mole(cv: Canvas, x: number, y: number, cavity: number): void {
  const hole = new Mask(cv.w, cv.h, cv.wrapX).ellipse(x, y, 16, 9);
  cv.mask(hole, cavity);
  // Tunnel going up-left.
  for (let i = 0; i < 14; i++) {
    const m = new Mask(cv.w, cv.h, cv.wrapX).circle(x - 14 - i, y - 4 - i * 1.2, 3);
    cv.mask(m, cavity);
  }
  stamp(cv, 24, 16, x - 11, y - 8, (t) => {
    const body = new Mask(t.w, t.h).ellipse(12, 10, 10, 6);
    paint(t, body, { base: ST[1], light: ST[2], shadow: ST[0] }, { light: 2, shadow: 1 });
    // Nightcap flopping to the left.
    const cap = new Mask(t.w, t.h).poly([
      [8, 6],
      [17, 5],
      [12, 1],
      [4, 2],
    ]);
    paint(t, cap, { base: R[2], light: R[3], shadow: R[1] }, { light: 1, shadow: 1 });
    t.patch(2, 1, ['WW', 'WW'], { W: WHITE });
    // Pink nose, closed eyes, blush, paws.
    t.patch(19, 9, ['.pp', 'ppP', '.p.'], { p: SK[1], P: SK[2] });
    t.patch(13, 9, ['KK.KK'], { K: c('ink', 1) });
    t.set(14, 11, R[3]);
    t.patch(15, 14, ['pp.pp'], { p: SK[2] });
  });
  // Snore bubble.
  stamp(cv, 4, 4, x + 12, y - 9, (t) => {
    t.patch(0, 0, ['.WW.', 'WllW', 'WllW', '.WW.'], { W: c('sky', 2), l: WHITE });
  });
}

/** A treasure chest, half open, with a glint. (x, y) top-left. */
export function chest(cv: Canvas, x: number, y: number): void {
  stamp(cv, 18, 14, x, y, (t) => {
    const box = new Mask(t.w, t.h).rect(1, 6, 16, 8);
    paint(t, box, { base: W[2], light: W[3], shadow: W[1] }, { light: 1, shadow: 1 });
    const lid = new Mask(t.w, t.h).roundRect(1, 1, 16, 6, 3);
    paint(t, lid, { base: W[2], light: W[3], shadow: W[1] }, { light: 1, shadow: 1 });
    t.rect(1, 6, 16, 1, W[0]);
    for (const bx of [4, 13]) {
      t.rect(bx, 1, 2, 13, GO[2]);
      t.rect(bx, 1, 1, 13, GO[3]);
    }
    t.patch(8, 7, ['GG', 'GK', 'GG'], { G: GO[2], K: W[0] });
  });
  // Coins spilled beside it.
  stamp(cv, 9, 3, x + 18, y + 11, (t) => {
    t.patch(0, 0, ['.gg..gg..', 'gGGggGGg.', '.gg..gg..'], { g: GO[2], G: GO[3] });
  });
}

/** A lost knight's helm with a drooping red plume. (x, y) top-left. */
export function helm(cv: Canvas, x: number, y: number): void {
  stamp(cv, 16, 11, x, y, (t) => {
    const dome = new Mask(t.w, t.h).ellipse(8, 7, 7, 6);
    dome.rect(0, 10, 16, 2, false);
    paint(t, dome, { base: ST[2], light: ST[3], shadow: ST[1] }, { light: 2, shadow: 2 });
    t.rect(3, 6, 10, 2, ST[0]);
    t.rect(4, 6, 1, 1, ST[1]);
    t.patch(9, 0, ['..RRr', '.RRr.', 'RRr..'], { R: R[2], r: R[1] });
  });
}

/** A fossil snail: a spiral in a pale disc. (x, y) top-left. */
export function fossil(cv: Canvas, x: number, y: number): void {
  stamp(cv, 13, 12, x, y, (t) => {
    const cx = 6.5;
    const cy = 6;
    for (let j = 0; j < 12; j++)
      for (let i = 0; i < 13; i++) {
        const dx = i + 0.5 - cx;
        const dy = j + 0.5 - cy;
        const r = Math.hypot(dx, dy * 1.1);
        if (r > 6) continue;
        const a = Math.atan2(dy, dx) / (Math.PI * 2) + 0.5;
        const s = (r / 2.2 - a + 4) % 1;
        t.set(i, j, s < 0.36 ? E[1] : r < 4.8 ? E[3] : CREAM);
      }
  });
}

/** A bone. (x, y) top-left. */
export function bone(cv: Canvas, x: number, y: number): void {
  stamp(cv, 14, 5, x, y, (t) => {
    t.patch(0, 0, ['cc........cc', 'cccccccccccl', '.cllllllllc.', 'cc........cl', 'cl........ll'].map((r) => `${r}..`), {
      c: CREAM,
      l: ST[2],
    });
  });
}

/** A happy pink worm. (x, y) top-left. */
export function worm(cv: Canvas, x: number, y: number): void {
  stamp(cv, 18, 8, x, y, (t) => {
    for (let i = 0; i < 14; i++) {
      const yy = 4 + Math.round(Math.sin(i * 0.55) * 2);
      const m = new Mask(t.w, t.h).circle(i + 2, yy, 1.8);
      t.mask(m, SK[1]);
      t.set(i + 2, yy - 1, SK[2]);
    }
    const hx = 15;
    const hy = 4 + Math.round(Math.sin(13 * 0.55) * 2);
    const head = new Mask(t.w, t.h).circle(hx, hy, 2.6);
    paint(t, head, { base: SK[1], light: SK[2] }, { light: 1, shadow: 0 });
    t.set(hx, hy - 1, c('ink', 1));
    t.set(hx + 1, hy + 1, R[3]);
  });
}

/** A carrot, top leaves up. (x, y) top-left. */
export function carrot(cv: Canvas, x: number, y: number): void {
  stamp(cv, 7, 14, x, y, (t) => {
    t.patch(0, 0, [
      '.g.g.g.',
      '..ggg..',
      '.ooooo.',
      '.oOOoo.',
      '.oOooo.',
      '..Oooo.',
      '..Ooo..',
      '..ooo..',
      '..Oo...',
      '..oo...',
      '...o...',
    ], { g: c('grass', 2), o: c('fire', 1), O: c('fire', 2) });
  });
}

/** A buried old sword. (x, y) top-left. */
export function sword(cv: Canvas, x: number, y: number): void {
  stamp(cv, 20, 5, x, y, (t) => {
    t.patch(0, 0, [
      '..g.................',
      'wwgllllllllllllllll.',
      'wwgsssssssssssssssss',
      '..g.................',
    ], { g: GO[2], w: W[1], l: ST[3], s: ST[2] });
  });
}
