/**
 * The ride rocket: the rocket bomb from the field, grown big enough to ride.
 * Second art pass: it is now the same round red bomb as the rocket bomb on
 * the ground (same fins, nozzle, steel cap, goggles, and face), not a
 * separate missile.
 *
 * Design:
 * - What: a fat round red bomb lying on its side, nose to the right, with
 *   two big steel fins and a nozzle at the back and a long flame. The
 *   exaggerated features are the round body and the flame.
 * - Mood: a face at the front; determined (brows down, grin) while it
 *   flies, startled when grabbed, alarmed (wide eyes, open mouth, sweat)
 *   while it sputters before the burst.
 * - Box 78 x 26 (unchanged). Body centre (48, 14), radii 13 x 11. RIDE_SEAT
 *   (unchanged) is on the top of the body, under the knight's centre.
 * - Colours: red 4 (body), steel 4 (fins, cap), stone 2 (nozzle), fire 4
 *   (flame), ink 2, sky 2 (goggle lenses).
 * - Read test at 1x: "a bomb with a face, flying on fire".
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';

const W = 78;
const H = 26;
const CX = 48;
const CY = 14;
const RX = 13;
const RY = 11;
/** The nozzle's back end. */
const TAIL = 31;
/** Where the knight's body centre goes, in frame pixels (above the middle of the body). */
export const RIDE_SEAT: readonly [number, number] = [43, 3];

const KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  d: ['red', 0],
  c: ['red', 3],
  y: ['fire', 3],
  o: ['fire', 2],
  s: ['steel', 3],
  S: ['steel', 0],
  p: ['sky', 3],
  B: ['sky', 1],
};

type Face = 'determined' | 'surprised' | 'alarmed';

/** One frame. `flame` is the flame's length behind the nozzle (0 for none), `dy` moves the rocket, `flash` whitens the body. */
function rocketFrame(flame: number, face: Face, dy = 0, flash = false, flicker = 0, squash = 0): Img {
  const cy = CY + dy;
  const body = new Layer('body', W, H, flash ? 'ink' : 'red', 3, 2);
  body.ellipse(CX, cy, RX + squash, RY - squash * 0.6);
  // Fins: a big one above, a big one below, and a short one facing the viewer.
  const fins = new Layer('fins', W, H, 'steel', 2, 1);
  fins
    .poly([
      [CX - 8, cy - 7],
      [TAIL - 2, cy - 12.5],
      [TAIL - 4, cy - 9],
      [CX - 11, cy - 2],
    ])
    .poly([
      [CX - 8, cy + 7],
      [TAIL - 2, cy + 12.5],
      [TAIL - 4, cy + 9],
      [CX - 11, cy + 2],
    ]);
  const finFront = new Layer('finFront', W, H, 'steel', 5, 1);
  finFront.poly([
    [CX - 6, cy + 2],
    [CX - 15, cy + 6],
    [CX - 15, cy + 3],
    [CX - 9, cy],
  ]);
  const nozzle = new Layer('nozzle', W, H, 'stone', 1, 1);
  nozzle.roundRect(TAIL, cy - 4, 7, 8, 1.5);
  // The steel cap with goggles pushed up on it, on the top front of the body.
  const cap = new Layer('cap', W, H, 'steel', 4, 0);
  cap.roundRect(CX + 4, cy - RY - 1, 6, 3, 1);
  const fuse = new Layer('fuse', W, H, 'earth', 4.5, 0);
  fuse.capsule(CX + 7, cy - RY - 1, CX + 9, cy - RY - 3.5, 0.7);
  const layers = [body, fins, finFront, nozzle, cap, fuse];
  if (flame > 0) {
    // The flame: a red outer tongue, a yellow middle, and a white-hot core, flickering at the tip.
    const outer = new Layer('flame', W, H, 'red', 0, 0);
    const tip = TAIL - flame;
    outer.poly([
      [TAIL + 1, cy - 4.5],
      [TAIL - flame * 0.45, cy - 6 + flicker],
      [tip, cy + flicker * 0.5],
      [TAIL - flame * 0.45, cy + 6 - flicker],
      [TAIL + 1, cy + 4.5],
    ]);
    const mid = new Layer('mid', W, H, 'fire', 0.5, 0, true);
    mid.poly([
      [TAIL, cy - 3],
      [TAIL - flame * 0.4, cy - 3.5 + flicker * 0.5],
      [TAIL - 1 - flame * 0.75, cy],
      [TAIL - flame * 0.4, cy + 3.5 - flicker * 0.5],
      [TAIL, cy + 3],
    ]);
    const core = new Layer('core', W, H, 'ink', 0.6, 0, true);
    core.poly([
      [TAIL, cy - 1.5],
      [TAIL - 1 - flame * 0.4, cy],
      [TAIL, cy + 1.5],
    ]);
    layers.push(outer, mid, core);
  }
  const patches: Patch[] = [];
  // The fuse spark.
  patches.push({ x: CX + 9, y: Math.max(0, cy - RY - 5), rows: flicker === 0 ? ['.y.', 'yWy', '.y.'] : ['y.y', '.o.', 'y.y'], key: KEY });
  if (!flash) {
    // Goggles on the cap.
    patches.push({ x: CX + 2, y: cy - RY + 1, rows: ['SSSS.SSSS', 'SpBS.SpBS', 'SSSSSSSSS'], key: KEY });
    // A glossy highlight on the upper left of the body.
    patches.push({ x: CX - 9, y: cy - 8, rows: ['..cccc', '.cc...', 'cc....', 'c.....'], key: KEY });
    // The face at the front, looking ahead (right).
    const ex = CX + 3;
    const ey = cy - 3;
    if (face === 'determined')
      patches.push({ x: ex, y: ey - 1, rows: ['dd...dd..', '..d....d.', 'WWW..WWW.', 'WWK..WWK.', 'WWW..WWW.', '.........', '.d.....d.', '..ddddd..'], key: KEY });
    else if (face === 'surprised') patches.push({ x: ex, y: ey, rows: ['WWW..WWW.', 'WKW..WKW.', 'WWW..WWW.', '.........', '....dd...', '....dd...'], key: KEY });
    else {
      patches.push({ x: ex, y: ey - 1, rows: ['.d.....d.', 'WWWW.WWWW', 'WWKW.WWKW', 'WWWW.WWWW', '.........', '...ddd...', '..d...d..', '...ddd...'], key: KEY });
      patches.push({ x: CX + 10, y: cy - RY - 2, rows: ['.B.', 'BpB', '.B.'], key: KEY });
    }
  }
  return compose({ w: W, h: H, layers, patches });
}

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

export function rocketAnims(): FrameSet[] {
  return [
    // Flying: the flame flickers long and short, the rocket judders 1 px.
    {
      name: 'ride',
      frames: [rocketFrame(26, 'determined', 0, false, 0), rocketFrame(21, 'determined', 0, false, 1), rocketFrame(28, 'determined', 1, false, 0), rocketFrame(19, 'determined', 1, false, 1)],
      holds: [3, 3, 3, 3],
    },
    // The grab: surprised, the engine catching with a short flame, then roaring.
    { name: 'grab', frames: [rocketFrame(0, 'surprised', 1), rocketFrame(8, 'surprised', 0), rocketFrame(16, 'surprised', 0, false, 1)], holds: [4, 4, 4] },
    // The sputter before the burst: alarmed, the flame coughs out and back, a white flash.
    {
      name: 'cough',
      frames: [rocketFrame(6, 'alarmed', 0), rocketFrame(0, 'alarmed', 1), rocketFrame(14, 'alarmed', 0, false, 1), rocketFrame(0, 'alarmed', 1), rocketFrame(4, 'alarmed', 0, true), rocketFrame(0, 'alarmed', 1)],
      holds: [4, 5, 4, 5, 3, 8],
    },
  ];
}
