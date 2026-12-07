/**
 * The transformations (sim FORMS): the knight turned into something else for
 * a few seconds, and the bubbles that do it. Same rules as bombs.ts.
 *
 * Design (pixel-drawing skill, section 1):
 * - ball (28 x 28): an iron cannonball with the knight's visor slit and two
 *   bright eyes across its face and his red plume on top. Feature: the heavy
 *   round iron. Mood: grim and fast. Rows 1-5 plume, 4-26 ball.
 * - bouncy (28 x 28): a red rubber ball with a cream stripe, his big eyes and
 *   a grin, the plume on top; it squashes and stretches. Feature: the stripe.
 * - bird (32 x 28): his helmet and blue body with two big white wings that
 *   beat; gold tips. Feature: the wings. Mood: delighted.
 * - rocket (34 x 26): a red rocket with a gold nose; his helmet sticks out
 *   of the hatch on top, plume streaming back; a flame at the tail.
 * - bubble (26 x 26): a round soap bubble with a small picture of the form
 *   inside and a glint; it bobs.
 * - Faces look right, the way he flies (the helmet's eyes in its visor).
 * - Read test at 1x: "the knight as a cannonball", "as a bouncy ball", "with
 *   wings", "riding in a rocket", "a bubble with a prize inside".
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { FrameSet } from './sheet';

const KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  C: ['ink', 3],
  R: ['red', 2],
  r: ['red', 1],
  Q: ['red', 3],
  y: ['fire', 3],
  o: ['fire', 2],
  f: ['fire', 1],
  g: ['gold', 2],
  G: ['gold', 3],
  s: ['steel', 3],
  S: ['steel', 2],
  B: ['blue', 2],
  p: ['sky', 3],
  P: ['sky', 2],
  n: ['bomb', 2],
};

/** His red plume: three rows that stream back (left) when `lean` is 1. */
function plume(x: number, y: number, lean: number): Patch {
  return { x, y, rows: lean > 0 ? ['QQRR....', '.QRRRR..', '..rRRRr.', '....rRR.'] : ['..QR.', '.QRRr', 'QRRr.', '.rRr.'], key: KEY };
}

/** The helmet's visor slit with two bright eyes, looking right. */
function visor(x: number, y: number, w: number): Patch {
  const row = 'K'.repeat(w);
  const eyes = 'K'.repeat(w - 5) + 'WK' + 'W' + 'KK';
  return { x, y, rows: [row, eyes.slice(0, w), row], key: KEY };
}

// ---------------------------------------------------------------------------
// The forms

function ballFrame(glint: number): Img {
  const w = 28;
  const h = 28;
  const ball = new Layer('ball', w, h, 'iron', 2, 2);
  ball.ellipse(14, 16, 10.5, 10.5);
  const patches: Patch[] = [plume(8, 2, 1), visor(8, 14, 14), { x: 7 + glint, y: 9, rows: ['.ss', 's..'], key: KEY }];
  // Two rivets on the band under the visor.
  patches.push({ x: 9, y: 19, rows: ['S'], key: KEY }, { x: 19, y: 19, rows: ['S'], key: KEY });
  return compose({ w, h, layers: [ball], patches });
}

function bouncyFrame(squash: number): Img {
  const w = 28;
  const h = 28;
  const rx = 10.5 + squash;
  const ry = 10.5 - squash;
  const cy = 16 + squash;
  const ball = new Layer('ball', w, h, 'red', 2, 2);
  ball.ellipse(14, cy, rx, ry);
  const stripe = new Layer('stripe', w, h, 'gold', 3, 0, true);
  stripe.ellipse(14, cy, rx - 1, ry - 1).cut(new Layer('cut', w, h, 'gold', 0).ellipse(14, cy - 3, rx + 2, ry - 1));
  const top = Math.round(cy - ry);
  const patches: Patch[] = [
    plume(11, Math.max(0, top - 3), 0),
    // Big eyes looking right, and a grin.
    { x: 13, y: Math.round(cy - 4), rows: ['WW.WW', 'WK.WK', 'WK.WK'], key: KEY },
    { x: 13, y: Math.round(cy), rows: ['K...K', '.KKK.'], key: KEY },
    { x: 8, y: Math.round(cy - 6), rows: ['.QQ', 'Q..'], key: KEY },
  ];
  return compose({ w, h, layers: [ball, stripe], patches });
}

function birdFrame(wing: number): Img {
  const w = 32;
  const h = 28;
  const body = new Layer('body', w, h, 'blue', 3, 1);
  body.ellipse(15, 18, 6, 4.5);
  const helm = new Layer('helm', w, h, 'steel', 4, 1);
  helm.ellipse(19, 12, 6, 5.5);
  // Two wings from the shoulder: up, level, or down; the far one darker behind.
  const tipY = wing < 0 ? 1 : wing > 0 ? 19 : 12;
  const far = new Layer('far', w, h, 'steel', 1, 1);
  far.poly([
    [14, 16],
    [8, tipY + 2],
    [4, tipY + 4],
    [11, 19],
  ]);
  const near = new Layer('near', w, h, 'plume', 5, 1);
  near.poly([
    [17, 15],
    [11, tipY - 1],
    [2, tipY],
    [3, tipY + 4],
    [8, tipY + 6],
    [14, 21],
  ]);
  const patches: Patch[] = [
    plume(13, 3, 1),
    visor(14, 11, 11),
    // Gold wing tips, and his feet tucked under.
    { x: 2, y: tipY + 1, rows: ['GG', 'gg'], key: KEY },
    { x: 14, y: 22, rows: ['s.s'], key: KEY },
  ];
  return compose({ w, h, layers: [far, body, helm, near], patches });
}

function rocketFrame(flame: number): Img {
  const w = 34;
  const h = 26;
  const body = new Layer('body', w, h, 'red', 2, 1);
  body.capsule(9, 16, 25, 16, 5);
  const nose = new Layer('nose', w, h, 'gold', 3, 1);
  nose.poly([
    [25, 11],
    [32, 16],
    [25, 21],
  ]);
  const fin = new Layer('fin', w, h, 'steel', 1, 1);
  fin.poly([
    [7, 11],
    [12, 13],
    [12, 19],
    [7, 21],
    [4, 23],
    [5, 16],
    [4, 9],
  ]);
  const helm = new Layer('helm', w, h, 'steel', 4, 1);
  helm.ellipse(18, 8, 5.5, 5);
  const flames = [
    ['..oy', '.foy', 'ffoy', '.foy', '..oy'],
    ['...y', '.ooy', 'fooy', '.ooy', '...y'],
    ['.foy', 'ffoy', 'ffyy', 'ffoy', '.foy'],
  ];
  const patches: Patch[] = [
    plume(10, 0, 1),
    visor(13, 7, 10),
    { x: 0, y: 14 - 2, rows: flames[flame % 3] ?? ['y'], key: KEY },
    // A porthole stripe along the body.
    { x: 13, y: 15, rows: ['QQQQQQQQ'], key: KEY },
  ];
  return compose({ w, h, layers: [fin, body, nose, helm], patches });
}

export const FORM_CENTRES: Record<string, readonly [number, number]> = { ball: [14, 16], bouncy: [14, 16], bird: [16, 15], rocket: [17, 15] };

/** The knight's forms: one sheet per form (each with its own centre point), each a short loop. */
export function formSheets(): { name: string; sets: FrameSet[]; centre: readonly [number, number] }[] {
  return [
    { name: 'form-ball', centre: [14, 16], sets: [{ name: 'fly', frames: [ballFrame(0), ballFrame(1)], holds: [5, 5] }] },
    { name: 'form-bouncy', centre: [14, 16], sets: [{ name: 'fly', frames: [bouncyFrame(0), bouncyFrame(1.5), bouncyFrame(0), bouncyFrame(-1.5)], holds: [4, 4, 4, 4] }] },
    { name: 'form-bird', centre: [16, 15], sets: [{ name: 'fly', frames: [birdFrame(-1), birdFrame(0), birdFrame(1), birdFrame(0)], holds: [3, 3, 3, 3] }] },
    { name: 'form-rocket', centre: [17, 15], sets: [{ name: 'fly', frames: [rocketFrame(0), rocketFrame(1), rocketFrame(2)], holds: [2, 2, 2] }] },
  ];
}

// ---------------------------------------------------------------------------
// The bubble

/** Small pictures of each form for inside the bubble, typed by hand (11 x 11). */
const ICONS: Record<string, readonly string[]> = {
  ball: ['....QR.....', '...rRR.....', '...KKKK....', '.KnnnnnnK..', 'KnnnnnnnnK.', 'KKKKKWKWKK.', 'KnnnnnnnnK.', 'KnnnnnnnnK.', '.KnnnnnnK..', '..KKKKKK...', '...........'],
  bouncy: ['....QR.....', '...rRR.....', '..KKKKKK...', '.KRRRRRRK..', 'KRRWKRWKRK.', 'KRRWKRWKRK.', 'KGGGGGGGGK.', 'KRRKRRRKRK.', '.KRRKKKRK..', '..KKKKKK...', '...........'],
  bird: ['K.........K', 'WK..QR..KW.', 'WWKKKKKKWW.', '.WWKsssKWW.', '..WKKWKWK..', '...KsssK...', '...KBBBK...', '....KBK....', '....s.s....', '...........', '...........'],
  rocket: ['....QRR....', '...KsssK...', '...KKWKWK..', '...KsssK...', '.KKKKKKKKK.', 'yKRRRRRRRgK', 'oKRQQQQRRgg', 'yKRRRRRRRgK', '.KKKKKKKKK.', '.KK.....KK.', '...........'],
};

function bubbleFrame(form: string, bob: number, shine: number): Img {
  const w = 26;
  const h = 26;
  const ring = new Layer('ring', w, h, 'sky', 1, 0);
  ring.ellipse(13, 13 + bob, 11.5, 11.5).cut(new Layer('in', w, h, 'sky', 0).ellipse(13, 13 + bob, 10, 10));
  const fill = new Layer('fill', w, h, 'smoke', 0, 0, true);
  fill.ellipse(13, 13 + bob, 10.5, 10.5);
  const patches: Patch[] = [
    { x: 8, y: 8 + bob, rows: ICONS[form] ?? ['y'], key: KEY },
    // The glint: an arc of white on the upper left, sweeping a little.
    { x: 5 + shine, y: 4 + bob, rows: ['.WW', 'W..', 'W..'], key: KEY },
    { x: 19, y: 18 + bob, rows: ['p'], key: KEY },
  ];
  return compose({ w, h, layers: [fill, ring], patches });
}

export function bubbleAnims(): FrameSet[] {
  return (['ball', 'bouncy', 'bird', 'rocket'] as const).map((f) => ({
    name: f,
    frames: [bubbleFrame(f, 0, 0), bubbleFrame(f, 1, 0), bubbleFrame(f, 1, 1), bubbleFrame(f, 0, 1)],
    holds: [10, 8, 10, 8],
  }));
}
