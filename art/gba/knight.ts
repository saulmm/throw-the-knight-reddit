/**
 * The flier: a little knight. Second art pass.
 *
 * Design (pixel-drawing skill, section 1):
 * - What: a small plucky knight. The exaggerated features are the huge round
 *   helmet (about half the height) with a long visor slit that shows big
 *   bright eyes, and a tall plume. Short arms with leather mittens and
 *   stubby boots do the acting; a cape trails behind with its own lag.
 * - Mood: earnest and brave, a bit reckless. The visor carries the face:
 *   eyes that look where he goes (up, ahead, down), brows made by steel
 *   pixels that close the slit, and a mouth hole below it (shut, open
 *   scream, grin, smirk, wobbly panic).
 * - Box 24 x 24 (unchanged), body centre (12, 13). Standing: plume rows 0-4,
 *   helmet rows 3-13 (cols 7-18), body rows 12-19, legs and boots rows
 *   18-22, ground shadow row 23.
 * - Three fliers: balanced (round helm, red plume, blue cape), heavy (flat
 *   bucket helm, gold plume, red cape), light (pointed helm, green plume,
 *   purple cape). Colours: steel 4, plume 3, cape 4, earth 3 (mittens,
 *   boots), ink 2 = 13 at most.
 * - Read test at 1x: "a little knight with a plume, flying".
 *
 * Poses are built from parts at explicit points (no whole-figure rotation):
 * a lean is a different pose, with the head, arms, legs, cape, and plume
 * placed by hand per frame. Only the round tuck of the tumble turns, and
 * its parts are placed on circles, not rotated as pixels.
 *
 * Frame boxes, animation names, frame counts, holds, and the centre point
 * are the same as before the pass: the cosmetics layers (art/cosmetics/)
 * and the game read them. The comedy frames are in their own sheets
 * (gagAnims, baked as gags-<flier>): adding animations to knight-<flier>
 * would break the cosmetics atlases, which must hold every knight frame.
 */
import type { Img } from '../image';
import { applyPatch, compose, Layer, type Patch, type Tone } from './draw';
import type { Ramp } from './style';

export const KNIGHT_W = 24;
export const KNIGHT_H = 24;
/** The body centre: the point the game puts on the simulated flier position. */
export const KNIGHT_CENTRE: readonly [number, number] = [12, 13];

export type ShellVariant = 'balanced' | 'heavy' | 'light' | CastLook;
/** The daily cast's characters (src/shared/sim/fliers.ts ROSTER): the same poses, their own heads and clothes. */
export type CastLook = 'knight' | 'dragon' | 'monk' | 'pig' | 'priest' | 'king' | 'jester' | 'wizard';
type Kind = 'knight' | 'pig' | 'dragon' | 'monk' | 'priest' | 'king' | 'jester' | 'wizard';
/**
 * A character's look. Knights wear a helmet with a visor slit; the others
 * show an open face (FACE_EYES) on a head of `head` colour, with their own
 * headgear drawn at the head's point in every pose.
 */
type Look = {
  kind: Kind;
  plume: Ramp | null;
  cape: Ramp | null;
  helm: 'round' | 'bucket' | 'point';
  head: Ramp;
  body: Ramp;
  /** The front panel over the torso, or null for none. */
  tabard: Ramp | null;
  limbF: Ramp;
  limbB: Ramp;
  hand: Ramp;
  foot: Ramp;
};
const KNIGHT_PARTS = { head: 'steel', body: 'steel', limbF: 'steel', limbB: 'steel', hand: 'earth', foot: 'earth' } as const;
const LOOKS: Record<ShellVariant, Look> = {
  balanced: { kind: 'knight', plume: 'red', cape: 'blue', helm: 'round', tabard: 'blue', ...KNIGHT_PARTS },
  heavy: { kind: 'knight', plume: 'gold', cape: 'red', helm: 'bucket', tabard: 'red', ...KNIGHT_PARTS },
  light: { kind: 'knight', plume: 'grass', cape: 'purple', helm: 'point', tabard: 'purple', ...KNIGHT_PARTS },
  knight: { kind: 'knight', plume: 'red', cape: 'blue', helm: 'round', tabard: 'blue', ...KNIGHT_PARTS },
  // A small round dragon: a snout, gold horns and belly, red wings for a cape, a tail.
  dragon: { kind: 'dragon', plume: null, cape: 'red', helm: 'round', head: 'grass', body: 'grass', tabard: 'gold', limbF: 'grass', limbB: 'grass', hand: 'grass', foot: 'grass' },
  // A round friar: a brown hood up, a round face, a brown robe, a rope belt.
  monk: { kind: 'monk', plume: null, cape: 'wood', helm: 'round', head: 'skin', body: 'wood', tabard: null, limbF: 'wood', limbB: 'wood', hand: 'skin', foot: 'earth' },
  // A pink pig with a snout, floppy ears, a pale belly, a curly tail, and a little red hero's cape.
  pig: { kind: 'pig', plume: null, cape: 'red', helm: 'round', head: 'pig', body: 'pig', tabard: 'skin', limbF: 'pig', limbB: 'pig', hand: 'pig', foot: 'earth' },
  // A priest in white with a tall mitre and a gold stole.
  priest: { kind: 'priest', plume: null, cape: 'plume', helm: 'round', head: 'skin', body: 'plume', tabard: 'gold', limbF: 'plume', limbB: 'plume', hand: 'skin', foot: 'earth' },
  // A king with a gold crown, a big white beard, a purple robe with an ermine front.
  king: { kind: 'king', plume: null, cape: 'purple', helm: 'round', head: 'skin', body: 'purple', tabard: 'plume', limbF: 'purple', limbB: 'purple', hand: 'skin', foot: 'earth' },
  // A jester in red and gold: a two-tailed cap with bells, legs of two colours.
  jester: { kind: 'jester', plume: 'red', cape: 'gold', helm: 'round', head: 'skin', body: 'red', tabard: 'gold', limbF: 'gold', limbB: 'red', hand: 'skin', foot: 'red' },
  // A wizard with a tall starred hat, a white beard, a blue robe.
  wizard: { kind: 'wizard', plume: null, cape: 'blue', helm: 'round', head: 'skin', body: 'blue', tabard: null, limbF: 'blue', limbB: 'blue', hand: 'skin', foot: 'earth' },
};

type P = readonly [number, number];

export type Eyes = 'open' | 'up' | 'down' | 'back' | 'wide' | 'scream' | 'blink' | 'happy' | 'smug' | 'angry' | 'panic' | 'dizzy' | 'shut' | 'closed';
export type Mouth = 'none' | 'line' | 'scream' | 'grin' | 'smirk' | 'wobble' | 'o' | 'grit';

/** One pose: every part at an explicit point in the 24 x 24 frame. */
export type Pose = {
  /** Helmet centre. */
  head: P;
  /** Helmet squash: positive flattens, negative stretches. */
  headSquash?: number;
  eyes?: Eyes;
  mouth?: Mouth;
  /** Torso centre, radii. */
  body: P;
  bodyR?: P;
  /** Hands (mitten centres); the arm runs from the shoulder. null hides the arm. */
  handF?: P | null;
  handB?: P | null;
  /** Feet (boot centres); the leg runs from the hip. null hides the leg. */
  footF?: P | null;
  footB?: P | null;
  /** Cape outline, clockwise from the back of the neck. */
  cape?: readonly P[] | null;
  /** The cape's colour, when not the flier's own (a flag worn as a cape). */
  capeRamp?: Ramp;
  /** Plume spine from the helmet's crown outwards; the stroke tapers. */
  plume: readonly P[];
  /** Thumb up on the front hand, or the hand at the brow (salute). */
  thumb?: boolean;
  stars?: { cx: number; cy: number; phase: number };
  sweat?: P;
  shadow?: boolean;
  /** Grass caught on the visor (the belly slide). */
  moustache?: boolean;
  /** Upside down: hips above the torso, shoulders below. */
  inverted?: boolean;
  /** Rows at and below this are cut away (buried in the ground). */
  buryRow?: number;
  /** Extra hand-typed patches drawn last. */
  extra?: Patch[];
};

const KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  C: ['ink', 3],
  y: ['gold', 3],
  o: ['gold', 2],
  s: ['steel', 2],
  S: ['steel', 3],
  r: ['red', 2],
  R: ['red', 1],
  b: ['sky', 3],
  B: ['sky', 1],
  g: ['grass', 2],
  G: ['grass', 1],
  e: ['earth', 1],
};

/**
 * Eyes in the 9 x 3 visor slit: `.` keeps the dark slit, `s` is steel that
 * closes it (lids and brows). Both eyes are the same shape on the same rows.
 */
const EYES: Record<Eyes, readonly string[]> = {
  open: ['.WW..WW.', '.WK..WK.', '........'],
  up: ['.WK..WK.', '.WW..WW.', '........'],
  down: ['........', '.WW..WW.', '.WK..WK.'],
  back: ['.WW..WW.', '.KW..KW.', '........'],
  wide: ['.WW..WW.', '.WK..WK.', '.WW..WW.'],
  scream: ['WWW.WWW.', 'WKW.WKW.', 'WWW.WWW.'],
  blink: ['........', '........', '.WW..WW.'],
  happy: ['.W....W.', 'W.W..W.W', '........'],
  smug: ['.ss..ss.', '.WK..WK.', '........'],
  angry: ['..s..s..', '.WW..WW.', '.WK..WK.'],
  panic: ['........', '.W...W..', '........'],
  dizzy: ['y.y..y.y', '.o....o.', 'y.y..y.y'],
  shut: ['W......W', '.W....W.', 'W......W'],
  closed: ['........', '.WW..WW.', '........'],
};

const MOUTHS: Record<Mouth, readonly string[]> = {
  none: [],
  line: ['KK'],
  scream: ['.KK.', 'KrrK', '.KK.'],
  grin: ['K..K', '.KK.'],
  smirk: ['...K', 'KKK.'],
  wobble: ['K.K.', '.K.K'],
  o: ['KK', 'KK'],
  grit: ['KKKK', 'KWWK', 'KKKK'],
};

const v2 = (x: number, y: number): P => [x, y];

/**
 * Open-face eyes for the cast (pixel-drawing skill section 5): tall dark
 * eyes, 2 x 3, a white glint upper left, 3 px apart. Four rows from one row
 * above the visor line, so a look up or down moves the eyes a row. `s` is
 * the head's shade (a lid), `K` ink, `W` white.
 */
const FACE_EYES: Record<Eyes, readonly string[]> = {
  open: ['........', '.WK..WK.', '.KK..KK.', '.KK..KK.'],
  up: ['.WK..WK.', '.KK..KK.', '.KK..KK.', '........'],
  down: ['........', '........', '.WK..WK.', '.KK..KK.'],
  back: ['........', '.KW..KW.', '.KK..KK.', '.KK..KK.'],
  wide: ['WWK.WWK.', 'WKK.WKK.', 'KKK.KKK.', '........'],
  scream: ['........', '.K....K.', '..K..K..', '.K....K.'],
  blink: ['........', '........', '........', '.KK..KK.'],
  happy: ['........', '.K...K..', 'K.K.K.K.', '........'],
  smug: ['........', '.ss..ss.', '.WK..WK.', '.KK..KK.'],
  angry: ['..K..K..', '.WK..WK.', '.KK..KK.', '.KK..KK.'],
  panic: ['........', '.WW..WW.', '.WK..WK.', '.WW..WW.'],
  dizzy: ['........', 'K.K.K.K.', '.K...K..', 'K.K.K.K.'],
  shut: ['........', '........', '.KK..KK.', '........'],
  closed: ['........', '........', '.KK..KK.', '........'],
};

/** Clears the pixels of a layer for which `out` is true. */
function clip(l: Layer, out: (x: number, y: number) => boolean): Layer {
  for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) if (out(x + 0.5, y + 0.5)) l.set(x, y, false);
  return l;
}

/** A spine drawn as a tapering stroke (a plume, a cap's tail, a tail). */
function spine(l: Layer, pts: readonly P[], r0: number, r1: number): Layer {
  const n = pts.length;
  for (let i = 0; i + 1 < n; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (a === undefined || b === undefined) continue;
    l.capsule(a[0], a[1], b[0], b[1], r0 - ((r0 - r1) * i) / Math.max(1, n - 2));
  }
  return l;
}

/**
 * The cast's heads: the head mass, then the headgear and features at the
 * head's point (hx, hy) with its squash (kx, ky). Returns the layers, the
 * patches, and where the face's eyes and mouth go relative to the knight's.
 */
function castHead(L: Look, p: Pose, hx: number, hy: number, kx: number, ky: number, w: number, h: number): { layers: Layer[]; patches: Patch[]; eyeDx: number; mouthDx: number; mouthDy: number; cheeks: boolean } {
  const layers: Layer[] = [];
  const patches: Patch[] = [];
  const T = (r: Ramp, i: number): Tone => [r, i];
  const head = new Layer('head', w, h, L.head, 5, 1);
  let eyeDx = 0;
  let mouthDx = 0;
  let mouthDy = 0;
  let cheeks = true;
  const [bx, by] = p.body;
  const inv = p.inverted === true ? -1 : 1;
  switch (L.kind) {
    case 'pig': {
      head.ellipse(hx - 0.3, hy + 0.3, 6 * kx, 5.2 * ky);
      layers.push(head);
      // Ears: the back one short and up, the front one flopped forward over the brow.
      layers.push(new Layer('earB', w, h, 'pig', 4.9, 0).poly([v2(hx - 5, hy - 2.8), v2(hx - 1.8, hy - 4.8), v2(hx - 5.6, hy - 7)]));
      layers.push(new Layer('earF', w, h, 'pig', 5.6, 0).poly([v2(hx - 0.4, hy - 4.4), v2(hx + 3.2, hy - 5.4), v2(hx + 5.4, hy - 2.2)]));
      // The snout: a big darker-pink button at the front with two nostrils.
      layers.push(new Layer('snout', w, h, 'purple', 5.5, 1).ellipse(hx + 5.2, hy + 1.6, 2.6, 2.3));
      patches.push({ x: Math.floor(hx) + 4, y: Math.round(hy) + 1, rows: ['K.K'], key: { K: T('purple', 0) } });
      // A curly tail at the back of the body.
      patches.push({ x: Math.round(bx) - 8, y: Math.round(by + 0.5 * inv) - 1, rows: ['.PP.', 'P..P', '.P.P', '..P.'], key: { P: T('pig', 0) } });
      eyeDx = -2;
      mouthDx = 1;
      mouthDy = 2;
      cheeks = false;
      break;
    }
    case 'dragon': {
      head.ellipse(hx - 0.5, hy, 5.4 * kx, 5 * ky);
      layers.push(head);
      layers.push(new Layer('snout', w, h, 'grass', 5.5, 0).ellipse(hx + 4.2, hy + 1.8, 3, 2.3));
      // Two gold horns swept back, and the belly in gold (the tabard).
      const horns = new Layer('horns', w, h, 'gold', 4.9, 0);
      horns.poly([v2(hx - 4, hy - 3), v2(hx - 1.4, hy - 4.2), v2(hx - 5.2, hy - 7.6)]);
      horns.poly([v2(hx - 0.6, hy - 4.4), v2(hx + 2, hy - 4), v2(hx - 1.2, hy - 8)]);
      layers.push(horns);
      // A tail from the hip, trailing low behind him.
      layers.push(spine(new Layer('tail', w, h, 'grass', 1.5, 0), [v2(bx - 3, by + 2 * inv), v2(bx - 6.5, by + 3.2 * inv), v2(bx - 9.5, by + 2 * inv)], 1.7, 0.9));
      patches.push({ x: Math.floor(hx) + 6, y: Math.round(hy), rows: ['K'], key: { K: T('ink', 0) } });
      eyeDx = -2;
      mouthDx = 2;
      mouthDy = 1;
      cheeks = false;
      break;
    }
    case 'monk': {
      head.ellipse(hx, hy + 0.3, 5.7 * kx, 5.3 * ky);
      layers.push(head);
      // The hood up: brown over the crown and the back of the head, the round face open at the front.
      const face = new Layer('faceHole', w, h, 'skin', 0, 0).ellipse(hx + 1.6, hy + 1.4, 4.4, 4.1);
      layers.push(new Layer('hood', w, h, 'wood', 5.2, 1).ellipse(hx - 0.4, hy - 0.2, 6.4 * kx, 6 * ky).cut(face));
      // The rope belt.
      patches.push({ x: Math.round(bx) - 3, y: Math.round(by + 1.5 * inv), rows: ['yyoyyo'], key: { y: T('gold', 2), o: T('gold', 1) } });
      break;
    }
    case 'priest': {
      head.ellipse(hx, hy + 0.6, 5.5 * kx, 5 * ky);
      layers.push(head);
      // The mitre: tall and pointed, white, a gold band and a gold cross.
      layers.push(new Layer('mitre', w, h, 'plume', 5.4, 1).poly([v2(hx - 4, hy - 1.6), v2(hx + 3.8, hy - 1.6), v2(hx + 3, hy - 5.6), v2(hx - 0.2, hy - 8.6 * ky), v2(hx - 3.4, hy - 5.6)]));
      patches.push({ x: Math.round(hx) - 1, y: Math.round(hy) - 6, rows: ['.o.', 'ooo', '.o.'], key: { o: T('gold', 2) } });
      patches.push({ x: Math.round(hx) - 3, y: Math.round(hy) - 2, rows: ['ooooooo'], key: { o: T('gold', 1) } });
      break;
    }
    case 'king': {
      head.ellipse(hx, hy + 0.3, 5.6 * kx, 5.2 * ky);
      layers.push(head);
      // A big white beard under the face, and the crown on top.
      layers.push(new Layer('beard', w, h, 'plume', 5.3, 1).ellipse(hx + 1.6, hy + 4.2, 4.2, 3.2).poly([v2(hx - 1, hy + 4), v2(hx + 5, hy + 4), v2(hx + 1.5, hy + 9)]));
      layers.push(
        new Layer('crown', w, h, 'gold', 5.4, 0).poly([
          v2(hx - 4.6, hy - 2.4),
          v2(hx + 4, hy - 2.4),
          v2(hx + 4.4, hy - 7.6),
          v2(hx + 2.2, hy - 5.2),
          v2(hx - 0.2, hy - 8.4),
          v2(hx - 2.6, hy - 5.2),
          v2(hx - 4.9, hy - 7.6),
        ])
      );
      patches.push({ x: Math.round(hx) - 1, y: Math.round(hy) - 5, rows: ['RrR'], key: { R: T('red', 1), r: T('red', 2) } });
      mouthDy = 1;
      cheeks = true;
      break;
    }
    case 'jester': {
      head.ellipse(hx, hy + 0.5, 5.5 * kx, 5 * ky);
      layers.push(head);
      // The cap: red at the back, gold at the front, over the top of the head.
      const cap = (ramp: Ramp, back: boolean): Layer =>
        clip(new Layer(`cap-${ramp}`, w, h, ramp, 5.3, 1).ellipse(hx, hy - 1.2, 6.1 * kx, 4.6 * ky), (x, y) => y > hy - 1.6 || (back ? x > hx : x <= hx));
      layers.push(cap('red', true), cap('gold', false));
      // Two floppy tails with bells: the back one along the pose's plume spine, the front one mirrored forward.
      const back = p.plume;
      const root = back[0] ?? v2(hx, hy - 5);
      const front = back.map(([x, y], i) => v2(root[0] + 2 + (root[0] - x) * 0.8, y + i * 0.6));
      layers.push(spine(new Layer('tailF', w, h, 'gold', 5.1, 1), front, 1.7, 1));
      const tipB = back[back.length - 1];
      const tipF = front[front.length - 1];
      for (const t of [tipB, tipF]) if (t !== undefined) patches.push({ x: Math.round(t[0]) - 1, y: Math.round(t[1]), rows: ['oy', 'oo'], key: { o: T('gold', 1), y: T('gold', 3) } });
      break;
    }
    case 'wizard': {
      head.ellipse(hx, hy + 0.6, 5.5 * kx, 5 * ky);
      layers.push(head);
      layers.push(new Layer('beard', w, h, 'plume', 5.3, 1).ellipse(hx + 1.4, hy + 4.4, 4, 3).poly([v2(hx - 1.4, hy + 4.4), v2(hx + 4.6, hy + 4.4), v2(hx + 0.6, hy + 10)]));
      // The hat: a wide brim and a tall cone with a bent tip and a gold star.
      const hat = new Layer('hat', w, h, 'blue', 5.4, 1);
      hat.ellipse(hx - 0.4, hy - 3.4, 7 * kx, 1.5);
      hat.poly([v2(hx - 4.2, hy - 3.4), v2(hx + 3.4, hy - 3.4), v2(hx + 0.6, hy - 7.4 * ky), v2(hx - 3, hy - 8.4 * ky), v2(hx - 7.4, hy - 7.2 * ky), v2(hx - 4, hy - 6.4 * ky)]);
      layers.push(hat);
      patches.push({ x: Math.round(hx) - 2, y: Math.round(hy) - 7, rows: ['.y.', 'yoy', '.y.'], key: { y: T('gold', 3), o: T('gold', 2) } });
      mouthDy = 1;
      break;
    }
    case 'knight':
      break;
  }
  return { layers, patches, eyeDx, mouthDx, mouthDy, cheeks };
}

/** Draws one pose of one flier. */
export function knightFrame(variant: ShellVariant, pose: Pose): Img {
  let p = pose;
  const w = KNIGHT_W;
  const h = KNIGHT_H;
  const L = LOOKS[variant];
  const knight = L.kind === 'knight';
  const [hx, hy] = p.head;
  const [bx, by] = p.body;
  const [brx, bry] = p.bodyR ?? (L.kind === 'pig' ? [5.4, 4.5] : [4.8, 4]);
  const layers: Layer[] = [];
  // Cape: behind everything, a soft flag with a light top-left edge.
  if (p.cape !== null && p.cape !== undefined && L.cape !== null) layers.push(new Layer('cape', w, h, p.capeRamp ?? L.cape, 1, 1).poly(p.cape));
  // Back arm and back leg, behind the torso.
  const inv = p.inverted === true ? -1 : 1;
  const shoulderB = v2(bx - 2.2, by - 1.6 * inv);
  const shoulderF = v2(bx + 1.6, by - 1.2 * inv);
  const hipB = v2(bx - 1.6, by + 2 * inv);
  const hipF = v2(bx + 1.6, by + 2 * inv);
  // Chibi limbs: a hand or foot further than the reach is pulled in along its line.
  const reach = (from: P, to: P | null | undefined, max: number): P | null => {
    if (to === null || to === undefined) return null;
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const d = Math.hypot(dx, dy);
    return d <= max ? to : v2(from[0] + (dx * max) / d, from[1] + (dy * max) / d);
  };
  p = { ...p, handF: reach(shoulderF, p.handF, 9), handB: reach(shoulderB, p.handB, 9), footF: reach(hipF, p.footF, 4.8), footB: reach(hipB, p.footB, 4.8) };
  if (p.footB != null) {
    layers.push(new Layer('legB', w, h, L.limbB, 1.5, 0).capsule(hipB[0], hipB[1], p.footB[0], p.footB[1] - 0.5, 1.45));
    layers.push(new Layer('bootB', w, h, L.foot, 1.6, 0).ellipse(p.footB[0] + 0.4, p.footB[1], 2.1, 1.6));
  }
  if (p.handB != null) {
    layers.push(new Layer('armB', w, h, L.limbB, 1.7, 0).capsule(shoulderB[0], shoulderB[1], p.handB[0], p.handB[1], 1.4));
    layers.push(new Layer('handB', w, h, L.hand, 1.8, 0).ellipse(p.handB[0], p.handB[1], 2, 2));
  }
  // Torso: a breastplate (or robe, or round belly) with the front panel over it.
  layers.push(new Layer('body', w, h, L.body, 3, 0).ellipse(bx, by, brx, bry));
  if (L.tabard !== null) layers.push(new Layer('tabard', w, h, L.tabard, 3.5, 1).ellipse(bx + 0.3, by + 0.7, brx * (knight ? 0.9 : 0.7), bry * 0.82));
  if (p.footF != null) {
    layers.push(new Layer('legF', w, h, L.limbF, 3.6, 0).capsule(hipF[0], hipF[1], p.footF[0], p.footF[1] - 0.5, 1.45));
    layers.push(new Layer('bootF', w, h, L.foot, 3.7, 0).ellipse(p.footF[0] + 0.4, p.footF[1], 2.1, 1.6));
  }
  const hs = p.headSquash ?? 0;
  const kx = 1 + hs * 0.25;
  const ky = 1 - hs * 0.35;
  const patches: Patch[] = [];
  let face = { eyeDx: 0, mouthDx: 0, mouthDy: 0, cheeks: false, patches: [] as Patch[] };
  if (knight) {
    // Helmet: half the figure; its shape by flier.
    const helmet = new Layer('helmet', w, h, 'steel', 5, 1);
    if (L.helm === 'round') helmet.ellipse(hx, hy, 5.7 * kx, 5.3 * ky);
    else if (L.helm === 'bucket') helmet.roundRect(hx - 5.4 * kx, hy - 5 * ky, 10.8 * kx, 10.2 * ky, 2.2);
    else
      helmet.ellipse(hx, hy + 0.6, 5.5 * kx, 4.8 * ky).poly([
        [hx - 4.2 * kx, hy - 1.5 * ky],
        [hx + 3.8 * kx, hy - 1.5 * ky],
        [hx - 0.6, hy - 8.2 * ky],
      ]);
    layers.push(helmet);
  } else {
    const c = castHead(L, p, hx, hy, kx, ky, w, h);
    layers.push(...c.layers);
    face = c;
  }
  // Plume: a fat stroke along the spine, tapering to the tip (the jester's back cap tail).
  if (L.plume !== null) layers.push(spine(new Layer('plume', w, h, L.plume, 4.8, 1), p.plume, 1.9, 1.2));
  if (p.handF != null) {
    layers.push(new Layer('armF', w, h, L.limbF, 3.4, 0).capsule(shoulderF[0], shoulderF[1], p.handF[0], p.handF[1], 1.4));
    layers.push(new Layer('handF', w, h, L.hand, 6.5, 0).ellipse(p.handF[0], p.handF[1], 2, 2));
  }
  const sx = Math.floor(hx) - 2;
  const sy = Math.round(hy) - 1;
  if (knight) {
    // Visor slit with the eyes, then the mouth hole below it, towards the front.
    const eyes = EYES[p.eyes ?? 'open'];
    patches.push({ x: sx, y: sy, rows: [0, 1, 2].map(() => 'KKKKKKKK'), key: KEY });
    patches.push({ x: sx, y: sy, rows: eyes, key: KEY });
    // A steel shine on the helmet's upper left.
    patches.push({ x: Math.round(hx) - 4, y: Math.round(hy) - 4, rows: ['.S', 'S.'], key: KEY });
  } else {
    patches.push(...face.patches);
    const ex = sx + face.eyeDx;
    patches.push({ x: ex, y: sy - 1, rows: FACE_EYES[p.eyes ?? 'open'], key: { ...KEY, s: [L.head, 1] } });
    // Cheeks: one pink pixel under each eye's outer corner.
    if (face.cheeks) patches.push({ x: ex, y: sy + 3, rows: ['r......r'], key: { r: ['red', 3] } });
  }
  const mouth = MOUTHS[p.mouth ?? 'none'];
  if (mouth.length > 0) patches.push({ x: Math.floor(hx) + 1 + face.mouthDx, y: sy + 3 + face.mouthDy + (mouth.length > 1 ? 0 : 1), rows: mouth, key: KEY });
  if (p.moustache === true) patches.push({ x: Math.floor(hx), y: sy + 3, rows: ['g.g.g.', 'GgGgGg'], key: KEY });
  if (p.thumb === true && p.handF != null) patches.push({ x: Math.round(p.handF[0]) - 1, y: Math.round(p.handF[1]) - 4, rows: ['.e.', 'eCe', 'eCe'], key: { ...KEY, e: [L.hand, 0], C: [L.hand, 2] } });
  if (p.sweat !== undefined) patches.push({ x: Math.round(p.sweat[0]), y: Math.round(p.sweat[1]), rows: ['.B.', 'BbB', 'BbB', '.B.'], key: KEY });
  if (p.stars !== undefined) {
    const { cx, cy, phase } = p.stars;
    for (let i = 0; i < 3; i++) {
      const a = phase + (i / 3) * Math.PI * 2;
      const big = Math.sin(a) > 0;
      patches.push({
        x: Math.round(cx + Math.cos(a) * 6) - 2,
        y: Math.max(0, Math.round(cy + Math.sin(a) * 1.6) - 2),
        rows: big ? ['.d.', 'dyd', 'yWy', 'dyd', '.d.'].map((r, j) => (j === 2 ? 'd' + r + 'd' : '.' + r + '.')) : ['...', '.d.', 'dyd', '.d.', '...'].map((r) => '.' + r + '.'),
        key: { ...KEY, d: ['gold', 1] },
      });
    }
  }
  const img = compose({ w, h, layers, patches, ...(p.shadow === true ? { shadow: { cx: bx, y: 23, rx: 6 } } : {}) });
  if (p.buryRow !== undefined) for (let y = p.buryRow; y < h; y++) for (let x = 0; x < w; x++) img.data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 4);
  for (const pt of p.extra ?? []) applyPatch(img, pt);
  return img;
}

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

/** Standing upright, the default body and head. */
const STAND = { head: v2(12.5, 8), body: v2(12, 15.5) } as const;
/** The plume of an upright knight, curling back from the crown. `lag` moves the tip. */
function plumeUp(hx: number, hy: number, lx = 0, ly = 0, variant: ShellVariant = 'balanced'): P[] {
  // The light flier's plume hangs from the tip of its pointed helm, so it droops instead of rising.
  const top = variant === 'light' ? hy - 7 : hy - 4.8;
  const rise = variant === 'light' ? -1 : 2;
  return [v2(hx - 0.5, top), v2(hx - 3 + lx * 0.5, top - rise + ly * 0.5), v2(hx - 6.5 + lx, top - rise + 1.5 + ly)];
}
/** A plume streaming straight back in the wind (dx, dy is the wind's way). */
function plumeWind(hx: number, hy: number, dx: number, dy: number, curl: number, variant: ShellVariant): P[] {
  const top = variant === 'light' ? hy - 7 : hy - 4.8;
  const r = variant === 'light' ? hx - 0.6 : hx - 0.5;
  return [v2(r, top), v2(r + dx * 3.5, top + dy * 3.5 - curl), v2(r + dx * 7, top + dy * 7 + curl)];
}

/**
 * A cape streaming from the neck along `dir` (pointing away from the wind's
 * source), `len` px long, with a travelling wave of `amp` px at `phase`.
 * It widens from the neck to a flared, softly notched hem.
 */
function capeStream(neck: P, dir: P, len: number, amp: number, phase: number): P[] {
  const d = Math.hypot(dir[0], dir[1]) || 1;
  const ux = dir[0] / d;
  const uy = dir[1] / d;
  // The normal points to the left of the direction of travel along the cape.
  const nx = -uy;
  const ny = ux;
  const top: P[] = [];
  const bottom: P[] = [];
  const steps = 5;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const half = 2 + k * 3;
    const wave = Math.sin(phase + k * 3.2) * amp * k;
    const cx = neck[0] + ux * len * k + nx * wave;
    const cy = neck[1] + uy * len * k + ny * wave;
    top.push(v2(cx + nx * half, cy + ny * half));
    bottom.push(v2(cx - nx * half, cy - ny * half));
  }
  // A small notch in the hem.
  const end = top[steps] ?? neck;
  const endB = bottom[steps] ?? neck;
  const notch = v2((end[0] + endB[0]) / 2 - ux * 1.5, (end[1] + endB[1]) / 2 - uy * 1.5);
  return [...top, notch, ...bottom.reverse()];
}

/** Every animation of one knight. Holds are in 60 Hz ticks. Names, counts, and holds are fixed by the game and the cosmetics. */
export function knightAnims(v: ShellVariant): FrameSet[] {
  const K = (p: Pose): Img => knightFrame(v, p);
  // Seated in the bucket: legs forward, the head and plume above the rim.
  const seat = (o: Partial<Pose> & { dy?: number }, plumeLag: P = [0, 0]): Pose => {
    const d = o.dy ?? 0;
    const hx = 12.5;
    const hy = 8 + d;
    return {
      head: v2(hx, hy),
      body: v2(12, 15.5 + d),
      handF: v2(16.5, 16 + d),
      handB: v2(8.5, 16.5 + d),
      footF: v2(17.5, 19.5),
      footB: v2(15, 20),
      cape: [v2(9, 12 + d), v2(13, 12 + d), v2(12, 20), v2(5, 20.5), v2(6, 16 + d)],
      plume: plumeUp(hx, hy, plumeLag[0], plumeLag[1], v),
      eyes: 'open',
      mouth: 'none',
      ...o,
    };
  };
  // Flight at a lean: t from -2 (steep dive) to 2 (steep climb). The head
  // leads, arms reach along the path, legs and cape trail, the eyes look ahead.
  const fly = (t: number, o: Partial<Pose> = {}): Pose => {
    const hx = 12.5 + (t < 0 ? 1 : 0) + (t === 0 ? 0.5 : 0);
    const hy = 8 - t * 0.6;
    const bx = 11.5 - Math.abs(t) * 0.3;
    const by = 15.5 - t * 0.2;
    const eyes: Eyes = t <= -1 ? 'down' : t >= 1 ? 'up' : 'open';
    // Arms: forward along the path, the back arm lower.
    const handF = v2(18.5 + (t === 0 ? 0.5 : 0), 14 - t * 2.4);
    const handB = v2(6.5 + t * 0.4, 15.5 + t * 1.2);
    // Legs trail opposite the motion.
    const footF = v2(9 - Math.abs(t) * 0.5, 20.5 + t * 0.6 - (t < 0 ? 0 : 0));
    const footB = v2(6.5 - Math.abs(t) * 0.3, 19 + t * 1.2);
    // The cape streams opposite to the path: up and back on a dive, down and back on a climb.
    const cape = capeStream(v2(bx - 0.5, by - 2.5), v2(-1, t * 0.45 + 0.15), 11, 1.3, t * 0.9);
    return {
      head: v2(hx, hy),
      body: v2(bx, by),
      handF,
      handB,
      footF,
      footB,
      cape,
      plume: plumeWind(hx, hy, -1, t * 0.35, 0.8, v),
      eyes,
      mouth: 'line',
      ...o,
    };
  };
  const ground = 21;
  return [
    {
      // In the bucket: fidget, a dip, a blink, a wave.
      name: 'loaded',
      frames: [
        K(seat({ eyes: 'angry', mouth: 'line' })),
        K(seat({ dy: 1, eyes: 'open' }, [0, 1])),
        K(seat({ dy: 1, eyes: 'blink' }, [0, 1])),
        K(seat({ handF: v2(19.5, 7.5), eyes: 'happy', mouth: 'grin' }, [1, -1])),
      ],
      holds: [20, 8, 6, 14],
    },
    {
      // Launch: the scream. Stretched, arms flung back, mouth wide open.
      name: 'launch',
      frames: [
        K({
          head: v2(13.5, 7),
          body: v2(11.5, 15),
          bodyR: [4, 4.1],
          handF: v2(7, 10),
          handB: v2(5, 13.5),
          footF: v2(9.5, 21.5),
          footB: v2(6.5, 20.5),
          cape: [v2(10, 11.5), v2(13, 12), v2(9, 19), v2(2.5, 21.5), v2(1, 18), v2(5, 13)],
          plume: plumeWind(13.5, 7, -1, 0.5, 0, v),
          eyes: 'scream',
          mouth: 'scream',
        }),
      ],
      holds: [6],
    },
    {
      name: 'fly',
      frames: [-2, -1, 0, 1, 2].map((t) => K(fly(t))),
      holds: [6, 6, 6, 6, 6],
    },
    {
      // The push: arms sweep up, then beat down hard (body lifts), then settle. The cape answers a frame late.
      name: 'flap',
      frames: [
        K(fly(0, { handF: v2(17, 6.5), handB: v2(7, 7), eyes: 'angry', mouth: 'line', cape: [v2(10.5, 12), v2(13.5, 12.5), v2(9, 17.5), v2(2, 18), v2(1, 14), v2(6, 12)] })),
        K(
          fly(0, {
            head: v2(13, 7),
            body: v2(11.5, 14.5),
            handF: v2(17.5, 18),
            handB: v2(6.5, 18.5),
            eyes: 'angry',
            mouth: 'grit',
            cape: [v2(10.5, 11), v2(13.5, 11.5), v2(8, 13), v2(1.5, 8), v2(2, 5), v2(7, 9)],
            plume: plumeWind(13, 7, -1, 0.6, -1, v),
          })
        ),
        K(fly(0, { handF: v2(18.5, 13.5), handB: v2(6, 13), eyes: 'open', mouth: 'grin', cape: [v2(10.5, 12), v2(13.5, 12.5), v2(8, 16), v2(1, 12), v2(1, 9), v2(6, 10.5)] })),
      ],
      holds: [3, 5, 4],
    },
    {
      // A blast kick: stretched, eyes wide, an "o" of surprise, limbs thrown back.
      name: 'boost',
      frames: [
        K({
          head: v2(14, 7),
          body: v2(11.5, 14.5),
          bodyR: [4, 4],
          handF: v2(8, 9),
          handB: v2(5, 12),
          footF: v2(7, 20.5),
          footB: v2(4.5, 19),
          cape: [v2(10, 11), v2(13, 11.5), v2(8, 17), v2(1, 18.5), v2(0.5, 14.5), v2(5, 12)],
          plume: plumeWind(14, 7, -1, 0.2, 0.5, v),
          eyes: 'wide',
          mouth: 'o',
        }),
        K({
          head: v2(13.5, 7.5),
          body: v2(11.5, 15),
          handF: v2(17.5, 11),
          handB: v2(6, 12.5),
          footF: v2(8, 20.5),
          footB: v2(5.5, 19.5),
          cape: [v2(10, 11.5), v2(13, 12), v2(8, 18), v2(1, 17), v2(0.5, 13), v2(5, 12.5)],
          plume: plumeWind(13.5, 7.5, -1, 0.3, -0.6, v),
          eyes: 'happy',
          mouth: 'grin',
        }),
      ],
      holds: [4, 6],
    },
    {
      // Hits the ground: a squash with pain eyes, then a tumble: tucked into a ball that rolls forward.
      name: 'bonk',
      frames: [
        K({
          head: v2(12.5, 11),
          body: v2(12, 17.5),
          bodyR: [5.6, 2.8],
          handF: v2(18.5, 18),
          handB: v2(5.5, 18.5),
          footF: v2(16, ground),
          footB: v2(8, ground),
          cape: [v2(8, 15), v2(14, 15), v2(13, 21), v2(3, 21.5)],
          plume: plumeUp(12.5, 11, 1, 3, v),
          eyes: 'shut',
          mouth: 'grit',
          shadow: true,
        }),
        ...[0, 1, 2].map((i) => K(tuck(v, (i * 2 * Math.PI) / 3))),
      ],
      holds: [3, 4, 4, 5],
    },
    {
      // Sitting up, dazed: the head sways, stars go round, the plume droops.
      name: 'dizzy',
      frames: [0, 1, 2, 3].map((i) => {
        const sway = [-1, 0, 1, 0][i] ?? 0;
        const hx = 12.5 + sway;
        const hy = 9 + (i % 2);
        return K({
          head: v2(hx, hy),
          body: v2(12, 16.5),
          handF: v2(16.5, 19.5),
          handB: v2(7.5, 19.5),
          footF: v2(18, 21),
          footB: v2(15.5, 21.5),
          cape: [v2(9, 13), v2(13, 13), v2(12, 21.5), v2(4, 21.5)],
          plume: [v2(hx - 0.5, hy - 4.8), v2(hx - 3, hy - 6 + (i % 2)), v2(hx - 5.5 - sway, hy - 3.5 + (i % 2))],
          eyes: 'dizzy',
          mouth: i % 2 === 0 ? 'wobble' : 'o',
          stars: { cx: hx, cy: hy - 6, phase: (i * Math.PI) / 2 },
          shadow: true,
        });
      }),
      holds: [8, 8, 8, 8],
    },
    {
      // Nose first: face in the dirt, rear up, boots kicking.
      name: 'land-face',
      frames: [0, 1].map((i) =>
        K({
          head: v2(16, 17),
          eyes: 'shut',
          mouth: 'none',
          body: v2(10.5, 14.5),
          bodyR: [4, 3.6],
          handF: v2(19.5, 21),
          handB: v2(13, 21.5),
          footF: i === 0 ? v2(6, 7) : v2(8, 6),
          footB: i === 0 ? v2(4, 9.5) : v2(3, 7.5),
          cape: [v2(8, 12), v2(12, 12), v2(9, 17), v2(3, 15 + i), v2(4, 11)],
          plume: [v2(15.5, 12.5), v2(13, 9 - i), v2(15, 6 - i)],
          sweat: v2(20, 10 - i),
          shadow: true,
        })
      ),
      holds: [24, 24],
    },
    {
      // Flat on the belly, head propped up: a slow blink, then dizzy eyes.
      name: 'land-belly',
      frames: [0, 1].map((i) =>
        K({
          head: v2(16, 15),
          eyes: i === 0 ? 'blink' : 'dizzy',
          mouth: i === 0 ? 'line' : 'wobble',
          body: v2(9.5, 19),
          bodyR: [5.2, 2.9],
          handF: v2(20.5, 21),
          handB: v2(12.5, 21.5),
          footF: v2(3.5, 20.5),
          footB: v2(2.5, 18.5),
          cape: [v2(7, 16.5), v2(12, 16.5), v2(5, 19), v2(1, 17.5)],
          plume: [v2(15.5, 10.2), v2(13, 8.5 + i), v2(9.5, 10 + i)],
          shadow: true,
        })
      ),
      holds: [30, 30],
    },
    {
      // On his back, boots in the air, stars round his head.
      name: 'land-back',
      frames: [0, 1].map((i) =>
        K({
          head: v2(8.5, 15.5),
          eyes: 'dizzy',
          mouth: 'o',
          body: v2(14.5, 18.5),
          bodyR: [4.6, 3.2],
          handF: v2(14.5, 13.5 + i),
          handB: v2(10, 13 - i),
          footF: v2(20.5, 12 + i),
          footB: v2(18.5, 10.5 - i),
          cape: [v2(11, 20), v2(18, 20), v2(21, 22), v2(9, 22.5)],
          plume: [v2(4, 15.5), v2(2.5, 13 - i), v2(1.5, 10)],
          stars: { cx: 8.5, cy: 8.5, phase: i * 1.0 },
          shadow: true,
        })
      ),
      holds: [16, 16],
    },
    {
      // Astride the rocket: legs down its sides, one hand gripping, one waving, mouth open in a whoop.
      name: 'ride',
      frames: [0, 1, 2].map((i) =>
        K({
          head: v2(13.5, 8 - (i === 1 ? 1 : 0)),
          body: v2(12, 15 - (i === 1 ? 0.5 : 0)),
          handF: v2(17, 18),
          handB: i === 0 ? v2(7, 7) : i === 1 ? v2(6, 6) : v2(5.5, 8),
          footF: v2(14.5, 21.5),
          footB: v2(10, 21),
          cape: [v2(10, 11.5), v2(13, 12), v2(8, 15.5), v2(1, 15 - i), v2(0.5, 11 - i), v2(5, 11)],
          plume: plumeWind(13.5, 8 - (i === 1 ? 1 : 0), -1, 0.2, i === 2 ? -1 : 0.7, v),
          eyes: i === 2 ? 'happy' : 'wide',
          mouth: 'scream',
        })
      ),
      holds: [4, 4, 4],
    },
    {
      // The clamp: he lands on the rocket squashed flat, hugging it.
      name: 'clamp',
      frames: [
        K({
          head: v2(13.5, 10),
          body: v2(12, 16.5),
          bodyR: [5.4, 3],
          handF: v2(18, 19.5),
          handB: v2(7, 19.5),
          footF: v2(14, 21.5),
          footB: v2(9.5, 21.5),
          cape: [v2(9, 14), v2(13, 14), v2(7, 11), v2(1, 7.5), v2(3, 13)],
          plume: [v2(13, 5.2), v2(10, 2.5), v2(6, 3)],
          eyes: 'wide',
          mouth: 'grit',
        }),
      ],
      holds: [10],
    },
    {
      // On a spring: squashed flat with eyes shut, then shot up stretched, arms high.
      name: 'squish',
      frames: [
        K({
          head: v2(12.5, 12),
          body: v2(12, 18),
          bodyR: [5.8, 2.6],
          handF: v2(18.5, 18.5),
          handB: v2(5.5, 19),
          footF: v2(15.5, ground),
          footB: v2(8.5, ground),
          cape: [v2(8, 16), v2(14, 16), v2(14, 21), v2(3, 21.5)],
          plume: [v2(12, 7), v2(9, 6.5), v2(5.5, 8.5)],
          eyes: 'shut',
          mouth: 'grit',
          shadow: true,
        }),
        K({
          head: v2(12.5, 7),
          body: v2(12, 14.5),
          bodyR: [3.8, 4.3],
          handF: v2(19, 4.5),
          handB: v2(5.5, 5),
          footF: v2(13.5, 22),
          footB: v2(10.5, 21.5),
          cape: [v2(9.5, 11), v2(13.5, 11), v2(14, 20.5), v2(8, 22), v2(7, 17)],
          plume: [v2(12, 2.2), v2(10, 1), v2(8, 3)],
          eyes: 'wide',
          mouth: 'o',
        }),
      ],
      holds: [5, 8],
    },
    {
      // A jump for joy: arms up, happy arcs, the plume and cape flick.
      name: 'cheer',
      frames: [
        K({
          head: v2(12.5, 6),
          body: v2(12, 13.5),
          bodyR: [4.1, 3.9],
          handF: v2(19.5, 4),
          handB: v2(5, 4.5),
          footF: v2(14, 19.5),
          footB: v2(10, 19),
          cape: [v2(9, 10), v2(13, 10), v2(11, 18), v2(4, 19.5), v2(5, 14)],
          plume: plumeUp(12.5, 6, 0, 2, v),
          eyes: 'happy',
          mouth: 'grin',
          shadow: true,
        }),
        K({
          head: v2(12.5, 8.5),
          body: v2(12, 16),
          bodyR: [4.7, 3.4],
          handF: v2(20, 8.5),
          handB: v2(4.5, 9),
          footF: v2(15, ground),
          footB: v2(9, ground),
          cape: [v2(9, 12.5), v2(13, 12.5), v2(12, 20.5), v2(4, 21)],
          plume: plumeUp(12.5, 8.5, -1, -2, v),
          eyes: 'happy',
          mouth: 'grin',
          shadow: true,
        }),
      ],
      holds: [8, 8],
    },
  ];
}

/**
 * The tumble: the knight tucked into a ball, turned to angle `a` (radians,
 * forward roll). Parts sit on circles round the centre, so nothing is
 * rotated as pixels.
 */
function tuck(v: ShellVariant, a: number): Pose {
  const c = v2(12.5, 14.5);
  const at = (r: number, deg: number): P => {
    const t = a + (deg * Math.PI) / 180;
    return v2(c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r);
  };
  // A ball: the helmet in the middle, the torso peeking out on one side, boots
  // and a mitten sticking out round it, the plume streaming opposite. Only the
  // limbs move round the ball from frame to frame.
  const body = at(3, 150);
  void v;
  return {
    head: c,
    body,
    bodyR: [3.6, 3.6],
    handF: at(7, 40),
    handB: null,
    footF: at(7.5, 175),
    footB: at(7, 205),
    cape: null,
    plume: [v2(c[0] - 0.5, c[1] - 4.8), at(8.5, -110), at(9.5, -140)],
    eyes: 'dizzy',
    mouth: 'o',
    shadow: true,
  };
}

/**
 * The comedy frames (docs/fun-roadmap.md, section 1), one sheet per flier
 * (gags-<flier>), in the same 24 x 24 box with the same centre (12, 13).
 */
export function gagAnims(v: ShellVariant): FrameSet[] {
  const K = (p: Pose): Img => knightFrame(v, p);
  const G = 21;
  const standing = (o: Partial<Pose>): Pose => ({
    head: STAND.head,
    body: STAND.body,
    handF: v2(17, 16.5),
    handB: v2(7.5, 16.5),
    footF: v2(14.5, G),
    footB: v2(9.5, G),
    cape: [v2(9, 12), v2(13, 12), v2(13, 20.5), v2(4, 21)],
    plume: plumeUp(12.5, 8, 0, 0, v),
    eyes: 'open',
    mouth: 'none',
    shadow: true,
    ...o,
  });
  const dirtKey: Readonly<Record<string, Tone>> = { e: ['earth', 1], E: ['earth', 2], k: ['earth', 0], l: ['earth', 3] };
  // A dirt mound where the head went in, on the ground row.
  const mound: Patch = { x: 5, y: 17, rows: ['....kkkkkkk....', '..kkEElEEEEkk..', '.kEEEEEEEEeeek.', 'kEEEEEeeeeeeeek', 'keeeeeeeeeeeeek'], key: dirtKey };
  // A flag worn as a cape: red and cream stripes, waving.
  const flagCape = (i: number): P[] => [v2(9, 12), v2(13, 12), v2(11, 18), v2(2 - (i % 2), 19 + (i === 1 ? 1 : 0)), v2(1 + (i % 2), 15), v2(5, 13)];
  return [
    {
      // Launch scream, held while he leaves the bucket: the mouth and eyes wobble.
      name: 'scream',
      frames: [0, 1, 2].map((i) =>
        K({
          head: v2(13.5, 7 - (i === 1 ? 1 : 0)),
          body: v2(11.5, 15),
          bodyR: [4, 4.1],
          handF: i === 1 ? v2(6, 8) : v2(7, 10),
          handB: i === 1 ? v2(4.5, 12) : v2(5, 13.5),
          footF: v2(9.5, 21.5),
          footB: v2(6.5, 20.5 - (i % 2)),
          cape: [v2(10, 11.5), v2(13, 12), v2(9, 19), v2(2.5, 21.5 - i), v2(1, 18 - i), v2(5, 13)],
          plume: plumeWind(13.5, 7 - (i === 1 ? 1 : 0), -1, 0.5, i === 2 ? -0.8 : 0.5, v),
          eyes: 'scream',
          mouth: 'scream',
        })
      ),
      holds: [4, 4, 4],
    },
    {
      // Diving at a bomb: tiny panic pupils, a wobbly mouth, arms flailing, a sweat drop.
      name: 'panic',
      frames: [0, 1, 2].map((i) =>
        K({
          head: v2(14 + (i === 1 ? 0.5 : 0), 9),
          body: v2(11, 14.5),
          handF: i === 1 ? v2(20, 6) : v2(20.5, 10),
          handB: i === 1 ? v2(5, 8) : v2(6, 5),
          footF: v2(7, 7 + (i % 2)),
          footB: v2(5, 10 - (i % 2)),
          cape: [v2(9.5, 11), v2(13, 11.5), v2(7, 9), v2(2, 3 + i), v2(5, 2 + i), v2(9, 8)],
          plume: [v2(13.5, 4.2), v2(11, 1), v2(7.5, 0.5 + i * 0.5)],
          eyes: 'panic',
          mouth: 'wobble',
          sweat: i === 1 ? v2(18, 1) : v2(19, 2),
        })
      ),
      holds: [4, 4, 4],
    },
    {
      // Braced for the slam: arms forward, teeth gritted, angry brows.
      name: 'brace',
      frames: [0, 1].map((i) =>
        K({
          head: v2(14, 10),
          body: v2(10.5, 13.5),
          handF: v2(19, 15 + i),
          handB: v2(17, 17 + i),
          footF: v2(6, 7 + i),
          footB: v2(4, 9),
          cape: [v2(9, 10), v2(12.5, 10), v2(6, 8), v2(1, 2 + i), v2(4.5, 1.5), v2(8.5, 7)],
          plume: [v2(13.5, 5.2), v2(10.5, 2 - i), v2(6.5, 2)],
          eyes: 'angry',
          mouth: 'grit',
        })
      ),
      holds: [4, 4],
    },
    {
      // Smug in a combo: half-lidded eyes, a smirk, one arm folded, cruising.
      name: 'smug',
      frames: [0, 1].map((i) =>
        K({
          head: v2(13, 8 + i * 0.5),
          body: v2(11.5, 15.5),
          handF: v2(15, 16.5),
          handB: v2(6.5, 14),
          footF: v2(8, 21),
          footB: v2(5.5, 19.5 + i),
          cape: [v2(9.5, 12), v2(13, 12.5), v2(8, 17), v2(1, 16 + i), v2(1, 12 + i), v2(5.5, 11.5)],
          plume: plumeWind(13, 8 + i * 0.5, -1, 0.3, i === 0 ? 0.7 : -0.7, v),
          eyes: 'smug',
          mouth: 'smirk',
        })
      ),
      holds: [12, 12],
    },
    {
      // On the big dragon's back (dragonRide.ts): astride, leaning forward, both mittens
      // out front on its horns, a whoop; the cape and plume stream back in the wind.
      name: 'mount',
      frames: [0, 1, 2].map((i) =>
        K({
          head: v2(14, 8.5 - (i === 1 ? 0.5 : 0)),
          body: v2(11.5, 15),
          handF: v2(19.5, 12.5),
          handB: v2(18, 11.5 - (i === 1 ? 0.5 : 0)),
          footF: v2(14, 21.5),
          footB: v2(9.5, 21),
          cape: [v2(10, 11.5), v2(13, 12), v2(8, 15.5), v2(1, 14.5 - i), v2(0.5, 10.5 - i), v2(5, 11)],
          plume: plumeWind(14, 8.5 - (i === 1 ? 0.5 : 0), -1, 0.2, i === 2 ? -1 : 0.7, v),
          eyes: i === 2 ? 'wide' : 'happy',
          mouth: 'scream',
        })
      ),
      holds: [5, 5, 5],
    },
    {
      // Head stuck in the ground, boots kicking in four beats.
      name: 'stuck',
      frames: [0, 1, 2, 3].map((i) => {
        const kick = [0, 1, 0, -1][i] ?? 0;
        return K({
          head: v2(12.5, 21),
          eyes: 'closed',
          inverted: true,
          body: v2(12, 13.5),
          bodyR: [4.2, 4.2],
          handF: v2(18 + (i % 2), 18 - (i % 2)),
          handB: v2(6 - (i % 2), 17 + (i % 2)),
          footF: v2(14.5 + kick, 4 + (i % 2)),
          footB: v2(9.5 - kick, 5 - (i % 2)),
          cape: [v2(9, 16.5), v2(15, 16.5), v2(17 + kick, 19), v2(7 - kick, 19)],
          plume: [],
          buryRow: 18,
          extra: [mound, ...(i === 1 ? [{ x: 3, y: 15, rows: ['k.', '.k'], key: dirtKey }] : i === 3 ? [{ x: 20, y: 15, rows: ['.k', 'k.'], key: dirtKey }] : [])],
        });
      }),
      holds: [6, 6, 6, 6],
    },
    {
      // Popping out of the ground after the head-stuck gag: stretched tall, eyes wide, an "o", dirt clods flying.
      name: 'pop',
      frames: [0, 1].map((i) =>
        K({
          head: v2(12.5, 7 - i),
          headSquash: -0.35,
          body: v2(12, 14 - i),
          bodyR: [3.4, 5],
          handF: v2(20, 9 - i),
          handB: v2(5, 9 - i),
          footF: v2(14, 20 - i * 1.5),
          footB: v2(10.5, 20.5 - i * 1.5),
          cape: [v2(10, 10 - i), v2(14, 10 - i), v2(15, 19 - i), v2(9, 20 - i)],
          plume: [v2(12, 1.8 - i), v2(9.5, 1), v2(7, 2.5 + i)],
          eyes: 'wide',
          mouth: 'o',
          extra:
            i === 0
              ? [{ ...mound, y: 18, rows: mound.rows.slice(0, 4) }, { x: 2, y: 12, rows: ['k', '.', 'k'], key: dirtKey }, { x: 21, y: 11, rows: ['kk', 'kk'], key: dirtKey }]
              : [{ x: 4, y: 21, rows: ['.kkkk...kkkk.', 'kEEEEk.kEEEEk'], key: dirtKey }, { x: 1, y: 8, rows: ['kk', 'kk'], key: dirtKey }, { x: 21, y: 6, rows: ['k.', '.k'], key: dirtKey }, { x: 19, y: 12, rows: ['k'], key: dirtKey }],
        })
      ),
      holds: [4, 8],
    },
    {
      // Dazed in the air after the face-plant: limbs floppy, dizzy eyes, three stars round the helmet.
      name: 'daze',
      frames: [0, 1, 2, 3].map((i) => {
        const bob = i % 2 === 0 ? 0 : 0.5;
        const hx = 13 + ([0, 0.5, 0, -0.5][i] ?? 0);
        const hy = 9 + bob;
        return K({
          head: v2(hx, hy),
          body: v2(11.5, 15.5),
          handF: v2(16.5, 19 + bob),
          handB: v2(6.5, 18.5 - bob),
          footF: v2(8, 21),
          footB: v2(5.5, 20 - bob),
          cape: [v2(9.5, 12), v2(13, 12.5), v2(8, 17.5), v2(1.5, 17 + bob), v2(1, 13 + bob), v2(5.5, 11.5)],
          plume: [v2(hx - 0.5, hy - 4.8), v2(hx - 3.5, hy - 5 + bob), v2(hx - 6.5, hy - 2.5 + bob)],
          eyes: 'dizzy',
          mouth: i % 2 === 0 ? 'wobble' : 'o',
          stars: { cx: hx, cy: hy - 8, phase: (i * Math.PI) / 2 },
        });
      }),
      holds: [6, 6, 6, 6],
    },
    {
      // A long belly slide on the grass, with a grass moustache caught on the visor.
      name: 'slide',
      frames: [0, 1].map((i) =>
        K({
          head: v2(17, 16),
          eyes: i === 0 ? 'closed' : 'blink',
          mouth: 'none',
          moustache: true,
          body: v2(10.5, 19.5),
          bodyR: [5.2, 2.7],
          handF: v2(21.5, 20),
          handB: v2(14, 21.5),
          footF: v2(4, 19.5 - i),
          footB: v2(3, 17.5 + i),
          cape: [v2(8, 17), v2(13, 17), v2(5, 19), v2(0.5, 15.5 + i)],
          plume: [v2(16.5, 11.2), v2(13.5, 10 + i), v2(9.5, 11.5)],
          shadow: true,
          extra: [{ x: 0, y: 21, rows: i === 0 ? ['.g...g'] : ['g...g.'], key: KEY }],
        })
      ),
      holds: [6, 6],
    },
    {
      // A very hard landing: flat as a pancake, held, then a boing back to shape with an overshoot.
      name: 'pancake',
      frames: [
        K(pancake(0)),
        K(pancake(1)),
        K({
          head: v2(12.5, 6.5),
          headSquash: -0.3,
          body: v2(12, 14),
          bodyR: [3.4, 5],
          handF: v2(16, 12),
          handB: v2(8, 12),
          footF: v2(13, G),
          footB: v2(11, G),
          cape: [v2(10, 10), v2(14, 10), v2(14, 19), v2(9, 20)],
          plume: [v2(12, 1.5), v2(9.5, 1), v2(7, 2.5)],
          eyes: 'wide',
          mouth: 'o',
          shadow: true,
        }),
        K(
          standing({
            head: v2(12.5, 9.5),
            body: v2(12, 16.5),
            bodyR: [5, 3.2],
            handF: v2(18.5, 15),
            handB: v2(6, 15),
            plume: plumeUp(12.5, 9.5, 1, 2, v),
            eyes: 'blink',
          })
        ),
        K(standing({ eyes: 'happy', mouth: 'grin', handF: v2(18, 13) })),
      ],
      holds: [6, 14, 4, 5, 10],
    },
    {
      // Sitting in a crater, a thumbs-up and a grin.
      name: 'thumbs',
      frames: [0, 1].map((i) =>
        K({
          head: v2(12.5, 9 + i * 0.5),
          body: v2(12, 16.5),
          handF: v2(21, 12 - i),
          handB: v2(7.5, 19),
          footF: v2(18, 21),
          footB: v2(15.5, 21.5),
          cape: [v2(9, 13), v2(13, 13), v2(12, 21.5), v2(4, 21.5)],
          plume: plumeUp(12.5, 9 + i * 0.5, 0, i, v),
          eyes: i === 0 ? 'happy' : 'blink',
          mouth: 'grin',
          thumb: true,
          shadow: true,
        })
      ),
      holds: [24, 8],
    },
    {
      // A bomb laughs at him (it stopped him just short): he stands and shakes his fist at it, angry.
      name: 'fist',
      frames: [0, 1, 2, 1].map((i) =>
        K(
          standing({
            head: v2(12.5, 8 + (i === 1 ? 0.5 : 0)),
            handF: v2(19 + (i === 2 ? 1 : i === 0 ? -1 : 0), 4 + (i === 1 ? 1 : 0)),
            handB: v2(8, 17),
            eyes: 'angry',
            mouth: 'line',
            plume: plumeUp(12.5, 8, i === 2 ? 1 : 0, i === 1 ? 1 : 0, v),
          })
        )
      ),
      holds: [5, 4, 5, 4],
    },
    {
      // He rolled into a flag and now wears it as a cape, chest out.
      name: 'flagcape',
      frames: [0, 1, 2, 3].map((i) =>
        K(
          standing({
            head: v2(12.5, 8 - (i % 2 === 0 ? 0 : 0.5)),
            handF: v2(16, 17),
            handB: v2(8, 17),
            cape: flagCape(i),
            capeRamp: 'red',
            eyes: 'smug',
            mouth: 'smirk',
            plume: plumeUp(12.5, 8, i % 2 === 0 ? 0 : -1, i % 2 === 0 ? 0 : 1, v),
            extra: [{ x: 3 - (i % 2), y: 15 + (i === 1 ? 1 : 0), rows: ['CCCC..', '...CCC'], key: KEY }],
          })
        )
      ),
      holds: [10, 8, 10, 8],
    },
    {
      // In the bucket: a smart salute, held, then the hand drops.
      name: 'salute',
      frames: [
        K(seatPose(v, { handF: v2(16.5, 12), eyes: 'open' })),
        K(seatPose(v, { handF: v2(19.5, 4.5), eyes: 'angry', mouth: 'line' })),
        K(seatPose(v, { handF: v2(16.5, 16), eyes: 'happy', mouth: 'grin' })),
      ],
      holds: [6, 30, 10],
    },
    {
      // Aim idle (the player waits): a big yawn in the bucket, arms stretched out in a wide V, then a sleepy blink.
      name: 'yawn',
      frames: [
        K(seatPose(v, { head: v2(12.5, 7.5), handF: v2(20, 8), handB: v2(4.5, 8), eyes: 'shut', mouth: 'o' })),
        // The big stretch: arms out in a wide V, clear of the helmet, so they read at 1x.
        K(seatPose(v, { head: v2(12, 7.5), handF: v2(22, 2.5), handB: v2(2.5, 2.5), eyes: 'shut', mouth: 'scream', plume: plumeUp(12, 7.5, 0, 1, v) })),
        K(seatPose(v, { handF: v2(16.5, 15), eyes: 'closed', mouth: 'line' })),
        K(seatPose(v, { eyes: 'blink', mouth: 'line' })),
      ],
      holds: [10, 40, 14, 18],
    },
    {
      // Aim idle: a cheerful wave at the camera, hand up beside the helmet, two beats.
      name: 'wave',
      frames: [0, 1, 0, 1].map((i) =>
        K(seatPose(v, { handF: i === 0 ? v2(20, 4.5) : v2(21.5, 7), eyes: 'happy', mouth: 'grin', plume: plumeUp(12.5, 8, i === 0 ? 0 : -1, 0, v) }))
      ),
      holds: [10, 10, 10, 16],
    },
    {
      // Aim idle: he ducks into the bucket, peeks over the rim left and right, and pops back up.
      name: 'peek',
      frames: [
        K(seatPose(v, { head: v2(12.5, 13), body: v2(12, 20), handF: v2(17, 14.5), handB: v2(8.5, 14.5), eyes: 'open', plume: plumeUp(12.5, 13, 0, -1, v) })),
        K(seatPose(v, { head: v2(12.5, 12), body: v2(12, 19.5), handF: v2(17, 14), handB: v2(8.5, 14), eyes: 'back', plume: plumeUp(12.5, 12, 0, 0, v) })),
        K(seatPose(v, { head: v2(12.5, 12), body: v2(12, 19.5), handF: v2(17, 14), handB: v2(8.5, 14), eyes: 'open', plume: plumeUp(12.5, 12, 0, 0, v) })),
        K(seatPose(v, { head: v2(12.5, 7), handF: v2(19.5, 6), eyes: 'happy', mouth: 'grin', plume: plumeUp(12.5, 7, 0, 2, v) })),
      ],
      holds: [14, 26, 22, 16],
    },
    {
      // The victory dance: hop, kick, spin of the arms, six beats.
      name: 'dance',
      frames: [0, 1, 2, 3, 4, 5].map((i) => {
        const up = i % 2 === 0 ? 1.5 : 0;
        const side = [-1, 0, 1, 0, -1, 0][i] ?? 0;
        return K(
          standing({
            head: v2(12.5 + side, 8 - up),
            body: v2(12, 15.5 - up),
            handF: i < 3 ? v2(21, 5 + i * 2) : v2(18, 15),
            handB: i < 3 ? v2(7, 15) : v2(3.5, 5 + (i - 3) * 2),
            footF: i % 2 === 0 ? v2(17, 18.5) : v2(14.5, G),
            footB: i % 2 === 0 ? v2(9.5, 20) : v2(9, G),
            plume: plumeUp(12.5 + side, 8 - up, -side, up > 0 ? 2 : -1, v),
            eyes: 'happy',
            mouth: i % 3 === 0 ? 'o' : 'grin',
          })
        );
      }),
      holds: [6, 6, 6, 6, 6, 6],
    },
  ];
}

function seatPose(v: ShellVariant, o: Partial<Pose>): Pose {
  return {
    head: v2(12.5, 8),
    body: v2(12, 15.5),
    handF: v2(16.5, 16),
    handB: v2(8.5, 16.5),
    footF: v2(17.5, 19.5),
    footB: v2(15, 20),
    cape: [v2(9, 12), v2(13, 12), v2(12, 20), v2(5, 20.5), v2(6, 16)],
    plume: plumeUp(12.5, 8, 0, 0, v),
    eyes: 'open',
    mouth: 'none',
    ...o,
  };
}

/** Flat as a pancake: the helmet sits low and wide, limbs splayed. */
function pancake(i: number): Pose {
  return {
    head: v2(12.5, 16.5 + i * 0.5),
    headSquash: 0.9,
    body: v2(12, 20.5),
    bodyR: [7, 1.8],
    handF: v2(21, 20.5),
    handB: v2(3, 20.5),
    footF: v2(17.5, 21.5),
    footB: v2(6.5, 21.5),
    cape: [v2(6, 19), v2(18, 19), v2(20, 22), v2(4, 22)],
    plume: [v2(12, 10.8 + i * 0.5), v2(9, 12), v2(6, 15)],
    eyes: i === 0 ? 'shut' : 'dizzy',
    mouth: 'wobble',
    shadow: true,
  };
}

