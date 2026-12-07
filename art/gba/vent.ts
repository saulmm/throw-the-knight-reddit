/**
 * The lava vent (sim VENT): the Ember Foothills' landmark that acts. Fly or
 * slide into the column of fire over it and it throws the knight up and on.
 *
 * Design (pixel-drawing skill, section 1):
 * - What: a squat cone of black basalt with a wide glowing mouth on top, pale
 *   ash on its lit shoulder, and two lava cracks down its face. The
 *   exaggerated feature is the mouth: wide, hot, and always licking a flame.
 * - Mood: no face (it is ground); restless, a little cheeky: the flame
 *   flickers on its own beat.
 * - Box: 40 x 34. Rows 0-14 the flame (idle tongue up to row 2, the blow up
 *   to row 0), rows 12-30 the cone, row GROUND (30) the ground surface, rows
 *   31-33 its foot sunk into the ground.
 * - Colours: basalt (4) cone, ash (2) shoulder, fire (4) mouth, flame and
 *   cracks, ink white for the hottest core: 11 at most.
 * - Read test at 1x: "a little volcano vent, hot".
 *
 * Animations: idle (6 frames: the tongue jumps between low and tall, the
 * mouth glow breathes), blow (4 frames: the mouth flares and a big flame shoots up; the
 * game draws the tall column over it), spent (2 frames: a dim mouth, a wisp).
 * The climbing embers and the blast's fire jet are drawn by the game
 * (src/client/scene/vents.ts), at the sim's VENT.height.
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { FrameSet } from './sheet';

export const VENT_W = 40;
export const VENT_H = 34;
/** Row of the ground surface: the game puts this row on the terrain under the vent. */
export const VENT_GROUND = 30;
/** Row of the mouth's middle: where the column starts. */
export const VENT_MOUTH = 14;

const KEY: Readonly<Record<string, Tone>> = {
  R: ['fire', 0],
  f: ['fire', 1],
  o: ['fire', 2],
  y: ['fire', 3],
  W: ['ink', 2],
  a: ['ash', 2],
  A: ['ash', 3],
  k: ['basalt', 0],
  d: ['basalt', 1],
};

type VentPose = {
  /** Flame tongue height above the mouth (px): 0 none. */
  tongue: number;
  /** Mouth glow: 0 dim (spent), 1 normal, 2 flaring. */
  glow: number;
  /** Lean of the tongue (px at its tip). */
  lean?: number;
  /** A grey wisp over a spent mouth. */
  wisp?: number;
};

export function ventFrame(o: VentPose): Img {
  const W = VENT_W;
  const H = VENT_H;
  const cx = 20;
  const top = VENT_MOUTH;
  const cone = new Layer('cone', W, H, 'basalt', 1, 2).poly([
    [3, H],
    [8, 26],
    [13, top + 1],
    [27, top + 1],
    [32, 26],
    [37, H],
  ]);
  // The pale ash shoulder on the lit (left) side.
  const ash = new Layer('ash', W, H, 'ash', 1.5, 1, true);
  for (let y = top + 2; y < 27; y++) for (let x = 0; x < W; x++) if (cone.has(x, y) && cone.has(x, y - 2) && x < cx - 3 - (y - top) * 0.25 && x > cx - 9 - (y - top) * 0.45) ash.set(x, y);
  // The mouth: a wide ellipse of glowing lava in a dark lip.
  const lip = new Layer('lip', W, H, 'basalt', 2, 1).ellipse(cx, top + 1, 8.5, 2.6);
  const mouth = new Layer('mouth', W, H, 'fire', 3, 0, true).ellipse(cx, top + 1, 6.5, 1.6);
  const layers: Layer[] = [cone, ash, lip, mouth];
  if (o.tongue > 0) {
    // The tongue: a teardrop of flame, red outside to pale inside, leaning with `lean`.
    const lean = o.lean ?? 0;
    const t = o.tongue;
    const flame = new Layer('flame', W, H, 'fire', 4, 1).poly([
      [cx - 5 - (t > 10 ? 2 : 0), top + 1],
      [cx - 3, top - t * 0.5],
      [cx + lean, top - t],
      [cx + 3, top - t * 0.45],
      [cx + 5 + (t > 10 ? 2 : 0), top + 1],
    ]);
    layers.push(flame);
  }
  const patches: Patch[] = [];
  // The mouth's glow: the hot centre and its rim.
  if (o.glow === 0) patches.push({ x: cx - 5, y: top, rows: ['.RRRRRRRRR.', 'RRfffffffRR'], key: KEY });
  else if (o.glow === 1) patches.push({ x: cx - 5, y: top, rows: ['.ffoooooff.', 'ffoyyyyyoff'], key: KEY });
  else patches.push({ x: cx - 5, y: top, rows: ['.ooyyyyyoo.', 'ooyWWWWWyoo'], key: KEY });
  if (o.tongue > 0) {
    // The tongue's hot core.
    const t = o.tongue;
    const rows: string[] = [];
    for (let i = 0; i < Math.max(1, Math.round(t * 0.6)); i++) rows.push(i < t * 0.2 ? '.y.' : 'yWy');
    patches.push({ x: cx - 1 + Math.round((o.lean ?? 0) * 0.3), y: top - rows.length + 1, rows, key: KEY });
  }
  // Two lava cracks down the face, hot near the mouth.
  const crack = o.glow === 0 ? 'R' : 'f';
  patches.push({ x: cx - 6, y: top + 4, rows: ['o..', '.f.', '.' + crack + '.', crack + '..', crack + '..', '.' + crack + '.'], key: KEY });
  patches.push({ x: cx + 5, y: top + 5, rows: ['.o', 'f.', crack + '.', '.' + crack, '.' + crack], key: KEY });
  // Pale glints on the ash shoulder.
  patches.push({ x: cx - 9, y: top + 6, rows: ['A.', '.A'], key: KEY });
  if ((o.wisp ?? 0) > 0) {
    const w = o.wisp ?? 0;
    patches.push({ x: cx - 1 + w, y: top - 6, rows: ['.d', 'd.', '.d', 'd.'], key: KEY });
  }
  return compose({ w: W, h: H, layers, patches, shadow: { cx, y: VENT_GROUND + 1, rx: 15 } });
}

export function ventAnims(): FrameSet[] {
  const V = ventFrame;
  return [
    {
      name: 'idle',
      // A restless flicker (advisor, 2026-11-19: the idle must visibly flicker): the tongue jumps between low and tall.
      frames: [V({ tongue: 5, glow: 1, lean: -1 }), V({ tongue: 10, glow: 2, lean: 1 }), V({ tongue: 7, glow: 1, lean: 0 }), V({ tongue: 12, glow: 2, lean: -1 }), V({ tongue: 6, glow: 1, lean: 1 }), V({ tongue: 9, glow: 2, lean: 0 })],
      holds: [5, 4, 5, 3, 6, 4],
    },
    {
      name: 'blow',
      frames: [V({ tongue: 2, glow: 2 }), V({ tongue: 13, glow: 2 }), V({ tongue: 11, glow: 2, lean: 1 }), V({ tongue: 7, glow: 1 })],
      holds: [3, 6, 6, 8],
    },
    { name: 'spent', frames: [V({ tongue: 0, glow: 0, wisp: 1 }), V({ tongue: 0, glow: 0, wisp: 2 })], holds: [24, 24] },
  ];
}
