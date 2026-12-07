import { CHECKS } from './config';
import type { Img } from './image';
import { paletteSet } from './palette';
import type { Anim } from './sheet';

type FrameStats = {
  colours: Set<number>;
  offPalette: number;
  orphans: number;
  banding: number;
  area: number;
};

function key(img: Img, x: number, y: number): number {
  const i = (y * img.w + x) * 4;
  if ((img.data[i + 3] ?? 0) === 0) return -1;
  return (
    ((img.data[i] ?? 0) << 16) |
    ((img.data[i + 1] ?? 0) << 8) |
    (img.data[i + 2] ?? 0)
  );
}

function luma(c: number): number {
  return 0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255);
}

const PAL = paletteSet();

/**
 * Per-frame measures from research section 9: colours, palette membership,
 * orphans (a pixel no 8-neighbour shares, except the lightest highlight in its
 * neighbourhood), and banding (1 px bands stepping in the same direction along
 * a row or column, three tones in a row, which reads as parallel stripes).
 */
function frameStats(img: Img): FrameStats {
  const colours = new Set<number>();
  let offPalette = 0;
  let orphans = 0;
  let banding = 0;
  let area = 0;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const c = key(img, x, y);
      if (c < 0) continue;
      area++;
      colours.add(c);
      if (!PAL.has(c)) offPalette++;
      let shared = false;
      let brightest = true;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const n =
            x + dx >= 0 && y + dy >= 0 && x + dx < img.w && y + dy < img.h
              ? key(img, x + dx, y + dy)
              : -1;
          if (n === c) shared = true;
          if (n >= 0 && luma(n) >= luma(c)) brightest = false;
        }
      }
      if (!shared && !brightest) orphans++;
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ] as const) {
        if (x + 2 * dx >= img.w || y + 2 * dy >= img.h) continue;
        const a = c;
        const b = key(img, x + dx, y + dy);
        const d = key(img, x + 2 * dx, y + 2 * dy);
        if (b < 0 || d < 0 || a === b || b === d || a === d) continue;
        const la = luma(a);
        const lb = luma(b);
        const ld = luma(d);
        if ((la < lb && lb < ld) || (la > lb && lb > ld)) banding++;
      }
    }
  }
  return { colours, offPalette, orphans, banding, area };
}

/**
 * Flicker between two consecutive frames: changed pixels with no changed
 * 8-neighbour, over the sprite area. Real motion changes connected regions;
 * isolated changes read as popping pixels.
 */
function flicker(a: Img, b: Img): { change: number; flicker: number } {
  const w = Math.min(a.w, b.w);
  const h = Math.min(a.h, b.h);
  const diff = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < w && y < h && key(a, x, y) !== key(b, x, y);
  let changed = 0;
  let isolated = 0;
  let area = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (key(a, x, y) < 0 && key(b, x, y) < 0) continue;
      area++;
      if (!diff(x, y)) continue;
      changed++;
      let alone = true;
      for (let dy = -1; dy <= 1 && alone; dy++)
        for (let dx = -1; dx <= 1; dx++)
          if ((dx !== 0 || dy !== 0) && diff(x + dx, y + dy)) alone = false;
      if (alone) isolated++;
    }
  }
  return area === 0
    ? { change: 0, flicker: 0 }
    : { change: changed / area, flicker: isolated / area };
}

/** Prints the checks for one sheet and returns the number of failed criteria. */
export function check(name: string, anims: readonly Anim[]): number {
  let failures = 0;
  for (const a of anims) {
    const stats = a.frames.map(frameStats);
    const colours = new Set<number>();
    for (const s of stats) for (const c of s.colours) colours.add(c);
    const off = stats.reduce((n, s) => n + s.offPalette, 0);
    const orphans = stats.reduce((n, s) => n + s.orphans, 0);
    const area = stats.reduce((n, s) => n + s.area, 0);
    const banding =
      stats.reduce((n, s) => n + s.banding, 0) / Math.max(1, area);
    const pairs = a.frames.slice(1).map((f, i) => flicker(a.frames[i] ?? f, f));
    const maxFlick =
      pairs.length > 0 ? Math.max(...pairs.map((p) => p.flicker)) : 0;
    const maxChange =
      pairs.length > 0 ? Math.max(...pairs.map((p) => p.change)) : 0;
    const fails: string[] = [];
    if (colours.size > CHECKS.maxColours && !a.effect) fails.push('colours');
    if (off > 0) fails.push('palette');
    if (maxFlick > CHECKS.maxFlicker) fails.push('flicker');
    failures += fails.length;
    console.log(
      `  ${name}/${a.name}: colours ${colours.size}, off-palette ${off}, orphans ${orphans}, ` +
        `banding ${(banding * 100).toFixed(1)}%, max change ${(maxChange * 100).toFixed(0)}%, ` +
        `max flicker ${(maxFlick * 100).toFixed(1)}%` +
        (fails.length > 0 ? `  FAIL: ${fails.join(', ')}` : '')
    );
  }
  return failures;
}
