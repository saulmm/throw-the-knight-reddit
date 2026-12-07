/**
 * Landing flags: the flag the game plants where each of the player's
 * throws stopped. The best throw's flag stays the game's gold flag; the
 * cosmetic replaces the others.
 *
 * Design:
 * - What: a wooden pole with a gold knob and one cloth (or one silly
 *   thing) flying to the right, in a four-frame wave loop.
 * - Box 20 x 36. The pole's foot is at FLAG_FOOT (3, 35); the game puts
 *   that pixel on the ground at the landing point.
 * - Colours: wood 3 (pole), gold 2 (knob), the cloth's ramps.
 * - Read test at 1x: "a flag", and then the joke (a sock, a carp).
 */
import type { Img } from '../image';
import { applyPatch, compose, Layer, type Patch } from '../gba/draw';
import type { Ramp } from '../gba/style';
import { recolour, recolourTo } from './parts';
import type { FrameSet } from './atlas';

export const FLAG_W = 20;
export const FLAG_H = 36;
export const FLAG_FOOT: readonly [number, number] = [3, 35];

const W = FLAG_W;
const H = FLAG_H;
const WHITE = (s: number): readonly [Ramp, number] => (s === 1 ? ['stone', 2] : s === 2 ? ['ink', 2] : ['ink', 3]);

function L(name: string, ramp: Ramp, z: number, band = 1): Layer {
  return new Layer(name, W, H, ramp, z, band);
}

function pole(): Layer[] {
  const p = L('pole', 'wood', 1, 0).roundRect(2.5, 3, 2, 32.5, 0.5);
  const knob = L('knob', 'gold', 2, 0).ellipse(3.5, 2.5, 1.8, 1.8);
  return [p, knob];
}

/** The wave: a vertical offset along the cloth for frame f, growing towards the free end. */
function wave(x: number, f: number): number {
  return Math.sin(x * 0.55 - f * (Math.PI / 2)) * (0.4 + x * 0.07);
}

/** A cloth from the pole at x0, `len` px long, top at y0, `h` px tall; `taper` narrows the free end (1 = a triangle). */
function cloth(ramp: Ramp, f: number, y0: number, len: number, h: number, taper: number): Layer {
  const l = L('cloth', ramp, 3, 1);
  const top: [number, number][] = [];
  const bottom: [number, number][] = [];
  for (let i = 0; i <= len; i++) {
    const x = 4.5 + i;
    const k = (i / len) * taper * (h / 2);
    top.push([x, y0 + k + wave(i, f)]);
    bottom.push([x, y0 + h - k + wave(i, f)]);
  }
  return l.poly([...top, ...bottom.reverse()]);
}

function flag(name: string, draw: (f: number) => Img): FrameSet {
  return { name, frames: [0, 1, 2, 3].map(draw), holds: [8, 6, 8, 6] };
}

/** Pixels of an image whose cloth-space (x, y) relative to the cloth's top-left passes a test. */
function at(f: number, y0: number, test: (cx: number, cy: number) => boolean): (x: number, y: number) => boolean {
  return (x, y) => {
    const i = x + 0.5 - 4.5;
    return test(i, y + 0.5 - y0 - wave(i, f));
  };
}

const shadow = { cx: 3.5, y: 35, rx: 3 };

const red = flag('flag-red', (f) => compose({ w: W, h: H, layers: [...pole(), cloth('red', f, 3, 14, 9, 1)], shadow }));

const checker = flag('flag-checker', (f) => {
  const img = compose({ w: W, h: H, layers: [...pole(), cloth('bomb', f, 3, 13, 10, 0)], shadow });
  // Squares of 3 px on the pixel grid, each column moved by its own whole-pixel wave, so the checks stay crisp.
  recolourTo(img, 'bomb', WHITE, (x, y) => {
    const i = x - 5;
    return (Math.floor(i / 3) + Math.floor((y - 4 - Math.round(wave(i, f))) / 3)) % 2 === 0;
  }, [2, 3]);
  return img;
});

/** I Surrender: a limp white rag, the pole leaning. */
const white = flag('flag-white', (f) => {
  const img = compose({ w: W, h: H, layers: [...pole(), cloth('stone', f, 4, 11, 8, 0.4)], shadow });
  recolourTo(img, 'stone', WHITE, () => true, [1, 2, 3]);
  // Two ragged notches in the free end.
  const tears: Patch = { x: 14, y: 7 + Math.round(wave(10, f)), rows: ['_', '.', '.', '_'], key: {} };
  return withPatches(img, [tears]);
});

/** Lucky Sock: a striped sock pinned to a crossbar, swinging. */
const sock = flag('flag-sock', (f) => {
  const sway = [0, 1, 0, -1][f] ?? 0;
  const bar = L('bar', 'wood', 1.5, 0).roundRect(3, 3, 11, 1.6, 0.5);
  const s = L('sock', 'red', 3, 1)
    .roundRect(7 + sway * 0.5, 4.5, 5, 11, 1.5)
    .capsule(9.5 + sway, 14, 14 + sway, 15, 2.5);
  const img = compose({ w: W, h: H, layers: [...pole(), bar, s], shadow });
  recolourTo(img, 'red', WHITE, (_x, y) => Math.floor((y - 4) / 2) % 2 === 1 && y < 13, [1, 2, 3]);
  // A toe patch and a heel in gold: a well-loved sock.
  return withPatches(img, [{ x: 14 + sway, y: 14, rows: ['gg', 'gg'], key: { g: ['gold', 2] } }]);
});

/** Wind Carp: an orange fish windsock with an open mouth at the pole. */
const carp = flag('flag-carp', (f) => {
  const img = compose({ w: W, h: H, layers: [...pole(), cloth('fire', f, 3, 13, 10, 0.55)], shadow });
  recolourTo(img, 'fire', WHITE, at(f, 3, (cx) => cx > 3 && Math.floor((cx - 3) / 2.5) % 2 === 1 && cx < 11), [2, 3]);
  // Tail fins at the end and a big eye near the mouth.
  const tail: Patch = { x: 17, y: 5 + Math.round(wave(13, f)), rows: ['KK', 'K.', '..', 'K.', 'KK'], key: { K: ['fire', 0] } };
  const eye: Patch = { x: 6, y: 5 + Math.round(wave(2, f)), rows: ['KK', 'KW'], key: { K: ['ink', 0], W: ['ink', 2] } };
  return withPatches(img, [tail, eye]);
});

/** Gold Banner: a hanging gold banner with a red stripe and a crown. */
const gold = flag('flag-gold', (f) => {
  const sway = [0, 1, 0, -1][f] ?? 0;
  const bar = L('bar', 'wood', 1.5, 0).roundRect(3, 3, 13, 1.6, 0.5);
  const b = L('banner', 'gold', 3, 1).poly([
    [5.5, 4.5],
    [15.5, 4.5],
    [15.5 + sway, 17],
    [10.5 + sway, 14.5],
    [5.5 + sway, 17],
  ]);
  const img = compose({ w: W, h: H, layers: [...pole(), bar, b], shadow });
  recolour(img, 'gold', 'red', (x) => x >= 9 + sway * 0.5 && x <= 11 + sway * 0.5);
  return withPatches(img, [{ x: 8 + Math.round(sway * 0.5), y: 7, rows: ['y.y.y', 'yyyyy', 'yyyyy'], key: { y: ['gold', 3] } }]);
});

/** Applies hand patches over a composed image (`_` clears a pixel). */
function withPatches(img: Img, patches: readonly Patch[]): Img {
  for (const p of patches) applyPatch(img, p);
  return img;
}

export function flagSets(): FrameSet[] {
  return [red, checker, white, sock, carp, gold];
}
