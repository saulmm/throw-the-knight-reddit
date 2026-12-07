/**
 * Helmets: the knight's head. Each helmet draws its own face opening and
 * places the two bright eyes on the same pixels as the baked knight, so
 * every mood (open, wide, blink, happy, dizzy) reads in every frame.
 *
 * Shared design rules:
 * - The head mass is about half the knight's height: 10 to 12 px across.
 * - The eyes sit at rig.eyeAt() in every helmet. A helmet may frame them
 *   in a visor slit, in two holes, or under a brim, but never cover them.
 * - Metal helmets are "tinted": baked once per armour set in its metal.
 * - Each helmet names the root of the plume (plumeRoot), in knight-frame
 *   px. The compositor moves the plume layer by the turned difference
 *   from the default root, so any plume sits on any hat.
 */
import type { Img } from '../image';
import type { Layer, Patch, Tone } from '../gba/draw';
import type { Ramp } from '../gba/style';
import { KEY, Rig } from './rig';
import { dot, layer, part, recolour, recolourTo } from './parts';

export type Helmet = {
  id: string;
  /** Drawn in the armour's metal (one bake per armour set). */
  tinted: boolean;
  /** The plume root in knight-frame px. The default helm's is (12, 3.5). */
  plumeRoot: readonly [number, number];
  draw(rig: Rig, metal: Ramp): Img;
};

export const DEFAULT_PLUME_ROOT: readonly [number, number] = [12, 3.5];

/** The visor slit (a dark band) with the eyes in it, as the baked knight has it. */
function slit(rig: Rig, extraLeft = 2, extraRight = 1, tone: Tone = ['ink', 0]): Patch[] {
  const [ex, ey] = rig.eyeAt();
  const eyes = rig.eyeRows();
  const row = 'K'.repeat(3 + extraLeft + extraRight);
  return [
    { x: ex - extraLeft, y: ey, rows: eyes.map(() => row), key: { K: tone } },
    { x: ex, y: ey, rows: eyes, key: KEY },
  ];
}

/** Two dark eye holes, one around each eye (cardboard box, bucket). */
function holes(rig: Rig): Patch[] {
  const [ex, ey] = rig.eyeAt();
  const eyes = rig.eyeRows();
  return [
    { x: ex - 1, y: ey, rows: eyes.map(() => 'KK.KK'), key: KEY },
    { x: ex, y: ey, rows: eyes, key: KEY },
  ];
}

/** A shine: two or three light pixels on the upper left of a round mass. */
function shine(rig: Rig, x: number, y: number, ramp: Ramp): Patch {
  const [gx, gy] = rig.R(x, y);
  return { x: Math.round(gx), y: Math.round(gy + rig.sq), rows: ['ss', 's.'], key: { s: [ramp, 3] } };
}

/** The round helm of the baked knight: a dome with a visor slit. */
const tin: Helmet = {
  id: 'helmet-tin',
  tinted: true,
  plumeRoot: DEFAULT_PLUME_ROOT,
  draw(rig, metal) {
    const [hx, hy] = rig.head();
    const helm = layer('helmet', metal, 5, 1).ellipse(hx, hy, 5.6, 5.2);
    return part([helm], [...slit(rig), shine(rig, 9.5, 6, metal)]);
  },
};

/** A knight-frame point on the head: turned with the lean, moved by the squash. */
function P(rig: Rig, x: number, y: number): [number, number] {
  const [px, py] = rig.R(x, y);
  return [px, py + rig.sq];
}

/** A list of knight-frame points turned onto the head. */
function poly(rig: Rig, pts: readonly (readonly [number, number])[]): [number, number][] {
  return pts.map(([x, y]) => P(rig, x, y));
}

/**
 * Mop Bucket: a yellow toy pail upside down on his head, the wire handle
 * arched over the top, two moulded ribs, eyes in two punched holes.
 */
const bucket: Helmet = {
  id: 'helmet-bucket',
  tinted: false,
  plumeRoot: [12.5, 2.8],
  draw(rig) {
    const b = layer('bucket', 'gold', 5, 1).poly(poly(rig, [[9.2, 2.6], [15.8, 2.6], [18.4, 13.2], [6.6, 13.2]]));
    const rim = layer('rim', 'gold', 5.5, 0).poly(poly(rig, [[6.3, 11.8], [18.7, 11.8], [18.9, 13.6], [6.1, 13.6]]));
    const handle = layer('handle', 'steel', 6, 0);
    const pts = [P(rig, 7.4, 8.6), P(rig, 7.8, 2), P(rig, 12.5, -1.2), P(rig, 17.2, 2), P(rig, 17.6, 8.6)];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [p0, p1] = [pts[i], pts[i + 1]];
      if (p0 !== undefined && p1 !== undefined) handle.capsule(p0[0], p0[1], p1[0], p1[1], 0.6);
    }
    const ribs: Patch[] = [5.2, 8.6].map((y, i) => {
      const [x0, y0] = P(rig, 8.8 - i * 0.6, y);
      const [x1, y1] = P(rig, 16.2 + i * 0.6, y);
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0)));
      return { x: Math.round(x0), y: Math.round((y0 + y1) / 2), rows: ['r'.repeat(n)], key: { r: ['gold', 1] } };
    });
    return part([b, rim, handle], [...ribs, ...holes(rig), shine(rig, 10, 3.4, 'gold')]);
  },
};

/**
 * Soup Pot: a steel cooking pot upside down, the long wooden handle
 * sticking straight out behind him. A dent and a slit.
 */
const pot: Helmet = {
  id: 'helmet-pot',
  tinted: false,
  plumeRoot: [12.5, 3.2],
  draw(rig) {
    const [x0, y0] = [6.8, 3.2];
    const body = layer('pot', 'stone', 5, 1).poly(poly(rig, [[x0 + 1.2, y0], [x0 + 10.2, y0], [x0 + 11.4, y0 + 1.4], [x0 + 11.4, y0 + 9.6], [x0, y0 + 9.6], [x0, y0 + 1.4]]));
    const lip = layer('lip', 'stone', 5.5, 0).poly(poly(rig, [[x0 - 0.8, y0 + 8.4], [x0 + 12.2, y0 + 8.4], [x0 + 12.2, y0 + 10.4], [x0 - 0.8, y0 + 10.4]]));
    const [h0, h1] = [P(rig, 7.5, 6.5), P(rig, 0.2, 5.6)];
    const handle = layer('handle', 'wood', 4.5, 1).capsule(h0[0], h0[1], h1[0], h1[1], 1.1);
    return part([handle, body, lip], [...slit(rig), shine(rig, 8.6, 4.6, 'stone')]);
  },
};

/**
 * Colander: a steel kitchen colander worn as a helm, a ring of holes on the
 * dome and a little loop handle on each side.
 */
const colander: Helmet = {
  id: 'helmet-colander',
  tinted: false,
  plumeRoot: DEFAULT_PLUME_ROOT,
  draw(rig) {
    const [hx, hy] = rig.head();
    const dome = layer('dome', 'red', 5, 1).ellipse(hx, hy - 0.3, 5.8, 5.4);
    const [fx, fy] = P(rig, 12.5, 3);
    const foot = layer('foot', 'red', 4.5, 0).ellipse(fx, fy, 3.4, 1.4);
    const ears = layer('ears', 'red', 4, 0);
    const [l, r] = [P(rig, 6.4, 9.6), P(rig, 18.6, 9.6)];
    ears.ellipse(l[0], l[1], 1.3, 1.3).ellipse(r[0], r[1], 1.3, 1.3);
    const holesP: Patch[] = [[9.2, 5.8], [12, 5.4], [14.8, 5.8], [8.2, 8.6], [10.6, 7.6], [13.4, 7.4], [16.4, 7.8]].map(([x, y]) => {
      const [px, py] = P(rig, x ?? 0, y ?? 0);
      return { x: Math.round(px), y: Math.round(py), rows: ['o'], key: { o: ['red', 0] } };
    });
    return part([ears, dome, foot], [...holesP, ...slit(rig)]);
  },
};

/** Big Horns: the round helm with two fat curly horns, a little too big. */
const horned: Helmet = {
  id: 'helmet-horned',
  tinted: true,
  plumeRoot: DEFAULT_PLUME_ROOT,
  draw(rig, metal) {
    const [hx, hy] = rig.head();
    const helm = layer('helmet', metal, 5, 1).ellipse(hx, hy, 5.6, 5.2);
    const horn = layer('horn', 'earth', 6, 1);
    const L = [P(rig, 8.4, 6.4), P(rig, 4.4, 4.6), P(rig, 3.6, 0.6)];
    const R = [P(rig, 16.6, 6.4), P(rig, 20.6, 4.6), P(rig, 21.4, 0.6)];
    for (const h of [L, R]) {
      const [a, b, c] = h as [[number, number], [number, number], [number, number]];
      horn.capsule(a[0], a[1], b[0], b[1], 2).capsule(b[0], b[1], c[0], c[1], 1.3);
    }
    return part([helm, horn], [...slit(rig), shine(rig, 9.5, 6, metal)]);
  },
};

/**
 * Jester Cap: a hood in purple and gold halves with two floppy points, a
 * bell on each. The points swing with the plume's lag.
 */
const jester: Helmet = {
  id: 'helmet-jester',
  tinted: false,
  plumeRoot: [12.5, 2.4],
  draw(rig) {
    const [hx, hy] = rig.head();
    const lag = rig.pose.plume ?? [0, 0];
    const hood = layer('hood', 'purple', 5, 1).ellipse(hx, hy, 5.7, 5.3);
    const pts = layer('points', 'purple', 4, 1);
    const [a0, a1, a2] = [P(rig, 10, 4), P(rig, 6.5, 0.4), P(rig, 3.4 + lag[0], 3.6 + lag[1])];
    pts.capsule(a0[0], a0[1], a1[0], a1[1], 1.7).capsule(a1[0], a1[1], a2[0], a2[1], 1);
    const gold = layer('points2', 'gold', 4.5, 1);
    const [b0, b1, b2] = [P(rig, 15, 4), P(rig, 18.6, 0.4), P(rig, 21 + lag[0] * 0.5, 3.8 + lag[1])];
    gold.capsule(b0[0], b0[1], b1[0], b1[1], 1.7).capsule(b1[0], b1[1], b2[0], b2[1], 1);
    const bells = layer('bells', 'gold', 6, 0).ellipse(a2[0], a2[1] + 1.2, 1.3, 1.3).ellipse(b2[0], b2[1] + 1.2, 1.3, 1.3);
    const img = part([pts, gold, hood, bells], slit(rig, 2, 1));
    // The hood's front half is gold: jester colours split down the middle.
    const [cx] = P(rig, 12.5, 8.5);
    recolour(img, 'purple', 'gold', (x, y) => {
      const [ux, uy] = rig.turn(x + 0.5 - cx, y + 0.5 - hy, -rig.tilt);
      void uy;
      return ux > 0.2 && Math.hypot(x + 0.5 - hx, y + 0.5 - hy) < 6;
    }, [0, 1, 2, 3]);
    return img;
  },
};

/**
 * Fishbowl: a round glass bowl of water over his head, a small orange fish
 * swimming past his nose. The helm inside keeps the slit and eyes.
 */
const fishbowl: Helmet = {
  id: 'helmet-fishbowl',
  tinted: true,
  plumeRoot: [12.5, 1.6],
  draw(rig, metal) {
    const [hx, hy] = rig.head();
    const bowl = layer('bowl', 'sky', 5, 1).ellipse(hx, hy - 0.4, 6.8, 6.6);
    const head = layer('head', metal, 6, 1).ellipse(hx + 0.2, hy + 0.6, 4.4, 4.1);
    // The fish moves a pixel across the frames and turns at the ends.
    const n = Math.round(Math.abs(Math.sin(rig.tilt * 0.05 + rig.dy + (rig.pose.plume?.[1] ?? 0))) * 2);
    const [fx, fy] = P(rig, 8.4 + n * 0.5, 4.6);
    const fish: Patch = { x: Math.round(fx) - 1, y: Math.round(fy), rows: ['oOK', 'oo.'], key: { o: ['fire', 2], O: ['fire', 3], K: ['ink', 0] } };
    const [gx, gy] = P(rig, 8.2, 2.6);
    const glint: Patch = { x: Math.round(gx), y: Math.round(gy), rows: ['WW', 'W.'], key: KEY };
    const bubble = P(rig, 16.6, 2.6);
    const bub: Patch = { x: Math.round(bubble[0]), y: Math.round(bubble[1]), rows: ['W'], key: KEY };
    const img = part([bowl, head], [...slit(rig, 2, 1), fish, glint, bub]);
    // Water, not sky: the bowl's base and shade go one step bluer.
    recolourTo(img, 'sky', (st) => (st === 2 ? ['sky', 1] : st === 1 ? ['blue', 2] : ['blue', 3]), () => true);
    return img;
  },
};

/**
 * Huge Crown: a gold crown far too big for him, slid down until it rests on
 * the visor. Three points with red jewels.
 */
const crown: Helmet = {
  id: 'helmet-crown',
  tinted: true,
  plumeRoot: [12.5, 0.6],
  draw(rig, metal) {
    const [hx, hy] = rig.head();
    const helm = layer('helmet', metal, 5, 1).ellipse(hx, hy, 5.6, 5.2);
    const c = layer('crown', 'gold', 6, 1).poly(
      poly(rig, [[5, 8.2], [5, 2.6], [7.2, 4.6], [9.6, -0.4], [12.6, 3.6], [15.4, -0.4], [17.8, 4.6], [20, 2.6], [20, 8.2]]),
    );
    const jewels: Patch[] = [[9.6, 2], [15.4, 2], [12.5, 6]].map(([x, y], i) => {
      const [px, py] = P(rig, x ?? 0, y ?? 0);
      return { x: Math.round(px) - (i === 2 ? 1 : 0), y: Math.round(py), rows: i === 2 ? ['rr'] : ['r'], key: { r: ['red', 2] } };
    });
    return part([helm, c], [...slit(rig, 2, 1), ...jewels]);
  },
};

/**
 * Box Knight: a cardboard box with two eye holes and one flap open on top,
 * an arrow mark on the side.
 */
const box: Helmet = {
  id: 'helmet-box',
  tinted: false,
  plumeRoot: [12.5, 2.4],
  draw(rig) {
    const b = layer('box', 'earth', 5, 1).poly(poly(rig, [[6.2, 2.4], [18.8, 2.4], [18.8, 14], [6.2, 14]]));
    const flap = layer('flap', 'earth', 4, 1).poly(poly(rig, [[6.2, 2.8], [10.4, 2.8], [8.6, -1.2], [4.6, -0.4]]));
    const [ax, ay] = P(rig, 8.4, 9.6);
    const arrow: Patch = { x: Math.round(ax), y: Math.round(ay), rows: ['.a.', 'aaa', '.a.', '.a.'], key: { a: ['earth', 1] } };
    const [tx, ty] = P(rig, 9, 4.2);
    const tape: Patch = { x: Math.round(tx), y: Math.round(ty), rows: ['tttttt'], key: { t: ['gold', 3] } };
    return part([flap, b], [tape, arrow, ...holes(rig)]);
  },
};

/**
 * Beehive: a straw skep of four coils on his head, a dark door at the
 * front where his eyes look out, and one bee doing laps.
 */
const beehive: Helmet = {
  id: 'helmet-beehive',
  tinted: false,
  plumeRoot: [12.5, 1.4],
  draw(rig) {
    const coils: Layer[] = [];
    const rows: [number, number, number][] = [
      [10.6, 6.2, 3.4],
      [7.2, 5.6, 2.8],
      [4, 4.6, 2.4],
      [1.4, 3, 2],
    ];
    rows.forEach(([y, rx, ry], i) => {
      const [cx, cy] = P(rig, 12.5, y);
      coils.push(layer(`coil${i}`, 'gold', 5 - i * 0.1, 1).ellipse(cx, cy, rx, ry));
    });
    const [ex, ey] = rig.eyeAt();
    const eyes = rig.eyeRows();
    const door: Patch = { x: ex - 1, y: ey, rows: eyes.map(() => 'KKKKK'), key: KEY };
    // The bee: one lap around the hive over the frames.
    const t = (rig.tilt * 3 + rig.dy * 40 + (rig.pose.plume?.[0] ?? 0) * 70) * (Math.PI / 180);
    const [bx, by] = P(rig, 12.5 + Math.cos(t) * 8, 2 + Math.sin(t) * 2);
    const bee: Patch = { x: Math.round(bx), y: Math.round(by), rows: ['.W', 'yK'], key: KEY };
    return part(coils, [door, { x: ex, y: ey, rows: eyes, key: KEY }, bee]);
  },
};

/** Wing Helm: the round helm with one proud wing swept back from the side. */
const winged: Helmet = {
  id: 'helmet-winged',
  tinted: true,
  plumeRoot: DEFAULT_PLUME_ROOT,
  draw(rig, metal) {
    const [hx, hy] = rig.head();
    const helm = layer('helmet', metal, 5, 1).ellipse(hx, hy, 5.6, 5.2);
    const lag = rig.pose.plume ?? [0, 0];
    const wing = layer('wing', 'gold', 6, 1).poly(
      poly(rig, [[9.8, 9.6], [9.4, 5.4], [5.4 + lag[0], 3.2 + lag[1]], [1 + lag[0], 3 + lag[1]], [3.4, 5.4], [0.4 + lag[0] * 0.5, 6.6], [3.4, 8], [1.6, 9.8], [6, 10.2]]),
    );
    return part([helm, wing], [...slit(rig), shine(rig, 10.5, 5.6, metal)]);
  },
};

export const HELMETS: readonly Helmet[] = [tin, bucket, pot, colander, horned, jester, fishbowl, crown, box, beehive, winged];

/** Re-exported for the other helmet files. */
export { dot, layer, part, recolour, slit, holes, shine };
export type { Layer };
