/**
 * Plumes: whatever sticks out of the top of the hat. Each is drawn rooted
 * at the default helm's crown (12, 3.5 in knight-frame px); the compositor
 * moves it to the worn helmet's root.
 *
 * Shared design rules:
 * - The plume breaks the silhouette: it must stick out above and behind
 *   the head in every frame, and lag the body (pose.plume) by 1 to 2 px.
 * - 3 to 8 px tall above the root, so the head keeps half the height.
 */
import type { Img } from '../image';
import { Rig } from './rig';
import { dot, layer, part, recolourTo } from './parts';

export type Plume = { id: string; draw(rig: Rig): Img };

/** Points along the default plume's curve, lag applied: the root, the bend, the tip. */
export function plumeCurve(rig: Rig): { root: [number, number]; bend: [number, number]; tip: [number, number]; lag: readonly [number, number] } {
  const lag = rig.pose.plume ?? [0, 0];
  const root = rig.R(12, 3.5);
  const [p1x, p1y] = rig.R(9, 1);
  const [p2x, p2y] = rig.R(5.5, 2.5);
  return { root, bend: [p1x + lag[0] * 0.5, p1y + lag[1] * 0.5], tip: [p2x + lag[0], p2y + lag[1]], lag };
}

/** The baked knight's plume: two fat strokes curling back from the crown. */
const red: Plume = {
  id: 'plume-red',
  draw(rig) {
    const c = plumeCurve(rig);
    const plume = layer('plume', 'red', 6, 1).capsule(c.root[0], c.root[1], c.bend[0], c.bend[1], 1.9).capsule(c.bend[0], c.bend[1], c.tip[0], c.tip[1], 1.6);
    return part([plume]);
  },
};

/** A knight-frame point, with `k` times the pose's plume lag added (0 at the root, 1 at the tip). */
function Q(rig: Rig, x: number, y: number, k = 0): [number, number] {
  const lag = rig.pose.plume ?? [0, 0];
  const [px, py] = rig.R(x, y);
  return [px + lag[0] * k, py + lag[1] * k];
}

/**
 * Big Quill: a long white ostrich feather that rises from the crown and
 * sweeps far back, the tip drooping; a shade line marks the spine.
 */
const quill: Plume = {
  id: 'plume-quill',
  draw(rig) {
    const [a, b, c, d] = [Q(rig, 12, 3.5), Q(rig, 10.6, -1.4, 0.3), Q(rig, 6, -3.2, 0.7), Q(rig, 1, -1, 1)];
    const f = layer('quill', 'stone', 6, 1).capsule(a[0], a[1], b[0], b[1], 1.8).capsule(b[0], b[1], c[0], c[1], 3.2).capsule(c[0], c[1], d[0], d[1], 2.4);
    const spine = layer('spine', 'stone', 7, 0, true).capsule(b[0], b[1], c[0], c[1], 0.6);
    const img = part([f]);
    const sp = part([spine]);
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (sp.opaque(x, y) && img.opaque(x, y) && img.opaque(x - 1, y) && img.opaque(x + 1, y) && img.opaque(x, y - 1) && img.opaque(x, y + 1)) dot(img, x, y, 'stone', 1);
    // White, not grey: the base becomes white and the light becomes cream.
    recolourTo(img, 'stone', (st) => (st === 2 ? ['ink', 2] : ['ink', 3]), () => true, [2, 3]);
    return img;
  },
};

/** Daisy: a white daisy on a green stem, nodding with the lag. */
const daisy: Plume = {
  id: 'plume-daisy',
  draw(rig) {
    const [a, b] = [Q(rig, 12, 3.5), Q(rig, 11, -2.5, 1)];
    const stem = layer('stem', 'leaf', 5, 0).capsule(a[0], a[1], b[0], b[1], 0.8);
    const [lx, ly] = Q(rig, 10, 1.6, 0.5);
    const leafL = layer('leafL', 'leaf', 5.5, 0).ellipse(lx - 0.6, ly, 2, 1.3);
    const petals = layer('petals', 'stone', 6, 1).ellipse(b[0], b[1], 3.8, 3.2);
    const centre = layer('centre', 'gold', 7, 1).ellipse(b[0] + 0.3, b[1] + 0.2, 1.8, 1.8);
    return part([stem, leafL, petals, centre]);
  },
};

/** Carrot: a carrot stuck point-first in the helmet, the green top waving. */
const carrot: Plume = {
  id: 'plume-carrot',
  draw(rig) {
    const body = layer('carrot', 'fire', 6, 1).poly([Q(rig, 12.4, 5), Q(rig, 9, -2.4, 0.4), Q(rig, 15, -2.4, 0.4)]).ellipse(...Q(rig, 12, -2.2, 0.4), 3, 1.4);
    const leaves = layer('leaves', 'grass', 5, 1);
    const top = Q(rig, 11.8, -3, 0.4);
    for (const [x, y] of [
      [8.8, -6.2],
      [11.8, -7.2],
      [14.6, -5.8],
    ] as const) {
      const t = Q(rig, x, y, 1);
      leaves.capsule(top[0], top[1], t[0], t[1], 1.1);
    }
    const [m1x, m1y] = Q(rig, 11.6, 0.6, 0.2);
    const img = part([leaves, body]);
    dot(img, Math.round(m1x), Math.round(m1y), 'fire', 1);
    dot(img, Math.round(m1x) + 1, Math.round(m1y) + 2, 'fire', 1);
    return img;
  },
};

/** Tiny Flag: a stick with a little red pennant, fluttering back. */
const pennant: Plume = {
  id: 'plume-pennant',
  draw(rig) {
    const [a, b] = [Q(rig, 12.4, 3.5), Q(rig, 12.4, -5.6)];
    const stick = layer('stick', 'wood', 6, 0).capsule(a[0], a[1], b[0], b[1], 0.65);
    const wave = rig.n % 2 === 0 ? 0 : 0.8;
    const flag = layer('flag', 'red', 5, 1).poly([Q(rig, 12, -6), Q(rig, 12, 0.4), Q(rig, 4.6, -2 + wave, 1), Q(rig, 6.4, -4.4 + wave, 0.8)]);
    return part([flag, stick]);
  },
};

/** Propeller: a beanie propeller on a gold stem, the blades spinning through three shapes. */
const propeller: Plume = {
  id: 'plume-propeller',
  draw(rig) {
    const [a, b] = [Q(rig, 12.5, 3.5), Q(rig, 12.5, -0.8)];
    const stem = layer('stem', 'gold', 5, 0).capsule(a[0], a[1], b[0], b[1], 0.8);
    const blades = layer('blades', 'red', 6, 1);
    const blue = layer('bladesB', 'blue', 6.5, 1);
    const s = rig.n % 3;
    const hub = Q(rig, 12.5, -1.6);
    if (s === 0) {
      const l = Q(rig, 6, -1.6);
      const r = Q(rig, 19, -1.6);
      blades.capsule(hub[0], hub[1], l[0], l[1], 1.4);
      blue.capsule(hub[0], hub[1], r[0], r[1], 1.4);
    } else if (s === 1) {
      const l = Q(rig, 9, -3);
      const r = Q(rig, 16, -0.2);
      blue.capsule(hub[0], hub[1], l[0], l[1], 1.5);
      blades.capsule(hub[0], hub[1], r[0], r[1], 1.5);
    } else {
      const l = Q(rig, 8, -0.4);
      const r = Q(rig, 17, -2.8);
      blades.capsule(hub[0], hub[1], l[0], l[1], 1.2);
      blue.capsule(hub[0], hub[1], r[0], r[1], 1.2);
    }
    const knob = layer('knob', 'gold', 7, 0).ellipse(hub[0], hub[1], 1.4, 1.4);
    return part([stem, blades, blue, knob]);
  },
};

/** Candle: a white candle with a drip, the flame flickering and leaning back. */
const candle: Plume = {
  id: 'plume-candle',
  draw(rig) {
    const [a, b] = [Q(rig, 12.5, 3.8), Q(rig, 12.5, -1.8)];
    const wax = layer('wax', 'stone', 5, 1).capsule(a[0], a[1], b[0], b[1], 2);
    const tall = rig.n % 3 === 1 ? 1 : 0;
    const base = Q(rig, 12.5, -3.8);
    const tip = Q(rig, 12.5 - tall, -9 - tall, 1);
    const flame = layer('flame', 'fire', 6, 1).ellipse(base[0], base[1] - 0.6, 2.2, 2.4).poly([Q(rig, 10.4, -4.4), Q(rig, 14.6, -4.4), tip]);
    const img = part([wax, flame]);
    const [dx, dy] = Q(rig, 11.2, -0.6);
    dot(img, Math.round(dx), Math.round(dy), 'stone', 3);
    dot(img, Math.round(dx), Math.round(dy) + 1, 'stone', 3);
    return img;
  },
};

/** Fish: a goldfish dived head-first into the helmet, tail flapping. */
const fish: Plume = {
  id: 'plume-fish',
  draw(rig) {
    const [a, b] = [Q(rig, 12.5, 3.4), Q(rig, 11.6, -2.2, 0.3)];
    const body = layer('fish', 'fire', 5, 1).capsule(a[0], a[1], b[0], b[1], 2.7);
    const flap = rig.n % 2 === 0 ? 1.6 : -1.6;
    const tail = layer('tail', 'fire', 4, 1).poly([Q(rig, 10.2, -3, 0.5), Q(rig, 4.4 + flap, -8.4, 1), Q(rig, 8.4 + flap, -7.2, 1), Q(rig, 11.6 + flap * 0.5, -8.6, 1), Q(rig, 14.8 + flap, -7.2, 1), Q(rig, 18.8 + flap, -8.4, 1), Q(rig, 13, -3, 0.5)]);
    const img = part([tail, body]);
    // A big round eye near the helmet, looking out: white with a dark pupil.
    const [ex, ey] = Q(rig, 13.2, 0.4);
    const x = Math.round(ex);
    const y = Math.round(ey);
    dot(img, x, y, 'ink', 2);
    dot(img, x - 1, y, 'ink', 2);
    dot(img, x, y + 1, 'ink', 0);
    dot(img, x - 1, y + 1, 'ink', 2);
    return img;
  },
};

export const PLUMES: readonly Plume[] = [red, quill, daisy, carrot, pennant, propeller, candle, fish];
