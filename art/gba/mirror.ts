/**
 * The mirror crystal (sim MIRROR): the Crystal Canyon's landmark that acts.
 * Fly or slide into it and the knight bounces off it like off a mirror, with
 * all his speed, up and on.
 *
 * Design (pixel-drawing skill, section 1):
 * - What: a tall hexagonal crystal of teal glass leaning back a little, its
 *   left face cut flat and polished into a pale mirror with a white shine
 *   band; two small crystals and a slate rock at its foot. The exaggerated
 *   feature is the mirror face: pale, wide, and always catching a glint.
 * - Mood: no face (it is ground); proud and sparkling.
 * - Box: 36 x 96. The crystal stands rows 6-90 (MIRROR.height 11 m at 8 px a
 *   metre is 88 px), row GROUND (90) is the ground surface, rows 91-95 its foot
 *   sunk into the ground. Its width (cols 6-30) is about MIRROR.hw each side.
 * - Colours: teal (4) body, slate (3) rock, gem (2) the small crystal, ink white
 *   for the shine: 10 at most.
 * - Read test at 1x: "a big shiny crystal, like a mirror".
 *
 * Animations: idle (6 frames: a glint sweeps down the mirror face and a star
 * twinkles at the tip), bounce (4 frames: the face flashes white, sparks fly
 * off the face), spent (2 frames: the face dims, a slow twinkle). The game
 * (src/client/scene/mirrors.ts) adds the motes and the bounce's rings.
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { FrameSet } from './sheet';

export const MIRROR_W = 36;
export const MIRROR_H = 96;
/** Row of the ground surface: the game puts this row on the terrain under the crystal. */
export const MIRROR_GROUND = 90;
/** Row of the mirror face's middle: where the bounce's flash centres. */
export const MIRROR_FACE = 46;

const KEY: Readonly<Record<string, Tone>> = {
  W: ['ink', 2],
  C: ['ink', 3],
  t: ['teal', 3],
  T: ['teal', 2],
  g: ['gem', 3],
  G: ['gem', 2],
};

type MirrorPose = {
  /** The glint band's row on the face (0 none). */
  glint: number;
  /** 0 dim (spent), 1 normal, 2 flashing white. */
  shine: number;
  /** Tip twinkle size: 0 none, 1 small, 2 big. */
  star?: number;
  /** Sparks flying off the face (0 none, 1, 2). */
  sparks?: number;
};

export function mirrorFrame(o: MirrorPose): Img {
  const W = MIRROR_W;
  const H = MIRROR_H;
  const g = MIRROR_GROUND;
  // The body leans back (its tip left of its foot), a hexagonal prism with a pointed top.
  const body = new Layer('body', W, H, 'teal', 1, 2).poly([
    [8, H],
    [7, 24],
    [13, 6],
    [21, 3],
    [28, 18],
    [30, H],
  ]);
  // The mirror face: the polished left facet, a pale strip down the body.
  const face = new Layer('face', W, H, 'teal', 2, 0, true).poly([
    [10, g - 2],
    [10, 25],
    [14, 10],
    [18, 9],
    [17, 25],
    [17, g - 2],
  ]);
  // The dark right facet.
  const right = new Layer('right', W, H, 'teal', 1.5, 0, true).poly([
    [25, g],
    [24, 21],
    [21, 6],
    [27, 19],
    [29, g],
  ]);
  // The small crystals and the rock at the foot.
  const gem = new Layer('gem', W, H, 'gem', 3, 1).poly([
    [27, g + 1],
    [29, g - 9],
    [31, g - 13],
    [33, g - 8],
    [34, g + 1],
  ]);
  const small = new Layer('small', W, H, 'teal', 3, 1).poly([
    [1, g + 1],
    [2, g - 6],
    [4, g - 10],
    [6, g - 5],
    [7, g + 1],
  ]);
  const rock = new Layer('rock', W, H, 'slate', 4, 1).ellipse(18, g + 2, 14, 4);
  const layers = [body, face, right, gem, small, rock];
  const patches: Patch[] = [];
  // The face's tone: pale glass, white when it flashes, darker when spent.
  const fill = o.shine === 2 ? 'W' : o.shine === 1 ? 't' : 'T';
  const rows: string[] = [];
  for (let y = 10; y < g - 2; y++) {
    let line = '';
    // Reflection streaks: diagonal cream bands across the pale glass, so the face reads as a mirror.
    for (let x = 10; x <= 17; x++) line += !face.has(x, y) ? '.' : o.shine === 1 && (x + y) % 9 < 2 ? 'C' : fill;
    rows.push(line);
  }
  patches.push({ x: 10, y: 10, rows, key: KEY });
  // The shine band: a diagonal white streak across the face, and the glint sweeping down it.
  if (o.shine > 0) {
    for (let k = 0; k < 3; k++) patches.push({ x: 11 + k, y: 30 + k * 2, rows: ['C', 'C', 'C'], key: KEY });
    if (o.glint > 0) patches.push({ x: 10, y: o.glint, rows: ['..WC', '.WCW', 'WCW.', 'CW..'], key: KEY });
  }
  // The tip star.
  if ((o.star ?? 0) === 1) patches.push({ x: 13, y: 2, rows: ['.W.', 'WCW', '.W.'], key: KEY });
  if ((o.star ?? 0) === 2) patches.push({ x: 12, y: 0, rows: ['..W..', '..W..', 'WWCWW', '..W..', '..W..'], key: KEY });
  // Sparks off the face (the bounce).
  if ((o.sparks ?? 0) >= 1) patches.push({ x: 2, y: 34, rows: ['W...', '....', '.C..', '....', 'W..t'], key: KEY });
  if ((o.sparks ?? 0) >= 2) patches.push({ x: 0, y: 22, rows: ['C.....', '......', '..W...', '......', 't...W.', '......', '.C....'], key: KEY });
  // Glints on the little crystals.
  patches.push({ x: 29, y: g - 9, rows: ['g'], key: KEY });
  patches.push({ x: 3, y: g - 7, rows: ['t'], key: KEY });
  return compose({ w: W, h: H, layers, patches, shadow: { cx: 18, y: g + 1, rx: 15 } });
}

export function mirrorAnims(): FrameSet[] {
  const M = mirrorFrame;
  return [
    {
      name: 'idle',
      frames: [M({ glint: 14, shine: 1, star: 1 }), M({ glint: 26, shine: 1, star: 2 }), M({ glint: 40, shine: 1, star: 1 }), M({ glint: 54, shine: 1 }), M({ glint: 68, shine: 1 }), M({ glint: 0, shine: 1 })],
      holds: [5, 5, 5, 5, 5, 40],
    },
    {
      name: 'bounce',
      frames: [M({ glint: 0, shine: 2, star: 2, sparks: 1 }), M({ glint: 0, shine: 2, star: 2, sparks: 2 }), M({ glint: 30, shine: 1, star: 1, sparks: 2 }), M({ glint: 50, shine: 1, star: 1 })],
      holds: [4, 6, 8, 10],
    },
    { name: 'spent', frames: [M({ glint: 0, shine: 0 }), M({ glint: 0, shine: 0, star: 1 })], holds: [60, 12] },
  ];
}
