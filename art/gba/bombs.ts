/**
 * The bombs: the only objects on the field. Second art pass.
 *
 * Design (pixel-drawing skill, section 1):
 * - What: round cartoon bombs with faces that react. The exaggerated feature
 *   of each kind is different, so each reads at once:
 *   - black (small, 16): a sleepy little bomb with big white eyes, a steel
 *     cap, a curled fuse, and a 4-frame spark.
 *   - big (22): a tough guy: heavy brows, a gap-tooth grin, a steel patch
 *     with two rivets on the cheek.
 *   - giant (30, grey iron): grumpy: angry brows, a frown, a riveted red
 *     band round the middle, a thick fuse. Iron, so it never reads as the
 *     red rocket bomb.
 *   - golden (20): smug: half-lidded eyes, a smirk, a crown cap, and a shine
 *     that sweeps across.
 *   - rocket (16, red): goggles up on the cap, fins and a nozzle at the back.
 *   - spring (16, blue): a happy face on a fat steel coil that squashes.
 * - Faces look left, towards the incoming knight. Moods: calm, asleep,
 *   startled awake, looking up at the knight, panic (sweat, wobbly mouth,
 *   shaking), relieved when missed (the fuse wipes its brow, arc eyes, a sigh).
 * - Boxes and body circles are unchanged (the game reads them): small
 *   20 x 22, big 26 x 28, giant 34 x 36, golden 24 x 26, rocket 26 x 22,
 *   spring 22 x 33; the body centre is (w - 4) / 2 + 1 px above the bottom.
 * - Colours per bomb: body 4, steel 4, earth 2 (fuse), fire 3 (spark), ink 2,
 *   one cheek tone.
 * - Read test at 1x: "a bomb with a face and a lit fuse".
 * Hanging bombs float under a small red balloon.
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { Ramp } from './style';

export type BombKind = 'small' | 'big' | 'giant' | 'golden' | 'rocket' | 'spring' | 'magma' | 'prism';
const SIZE: Record<BombKind, number> = { small: 16, big: 22, giant: 30, golden: 20, rocket: 16, spring: 16, magma: 22, prism: 22 };

/** The bomb body ramp: a navy made of existing ink and steel tones, red, gold, or blue. */
function bodyRamp(kind: BombKind): Ramp {
  return kind === 'rocket' ? 'red' : kind === 'giant' ? 'iron' : kind === 'golden' ? 'gold' : kind === 'spring' ? 'blue' : kind === 'magma' ? 'basalt' : kind === 'prism' ? 'gem' : 'bomb';
}

export type Mood = 'calm' | 'blink' | 'sleep' | 'wake' | 'look' | 'panic' | 'relief' | 'smug' | 'laugh';

/** One bomb pose. */
export type BombPose = {
  mood?: Mood;
  /** Body squash: positive flattens, negative stretches (px of radius). */
  bob?: number;
  /** Spark shape 0-3. */
  spark?: number;
  flash?: boolean;
  /** Sideways jitter in px (panic). */
  dx?: number;
  /** Zz bubbles (sleep), 0-3 steps up. */
  zz?: number;
  /** Shine sweep position 0-1 across the body (golden), or undefined. */
  shine?: number;
  /** A small sigh puff in front of the mouth. */
  sigh?: number;
  /** The fuse bends down over the brow and wipes it (1: across the brow, 2: wiped, a sweat drop flicked off). */
  wipe?: number;
};

/**
 * Face pieces by kind and mood, typed by hand. `E` is one eye; both eyes use
 * the same rows. Chars: W white, K dark, L the closed-eye line (light on dark
 * bodies, dark on bright ones), b brow (body outline), . keep.
 */
type Face = { eye: readonly string[]; gap: number; mouth: readonly string[]; brow?: readonly [string, string] };

const SPARKS = [
  ['..y..', '.yWy.', 'yWWWy', '.yWy.', '..y..'],
  ['y...y', '.yoy.', '..W..', '.yoy.', 'y...y'],
  ['.....', '..o..', '.oWo.', '..o..', '.....'],
  ['..y..', 'y.o.y', '.oWo.', 'y.o.y', '..y..'],
];

function face(kind: BombKind, mood: Mood): Face {
  const big = kind === 'big' || kind === 'giant' || kind === 'magma' || kind === 'prism';
  const eyeOpen = big ? ['WWW', 'KWW', 'KWW', 'WWW'] : ['WW', 'KW', 'WW'];
  const eye: Record<Mood, readonly string[]> = {
    calm: eyeOpen,
    blink: big ? ['...', '...', '...', 'LLL'] : ['..', '..', 'LL'],
    sleep: big ? ['...', '...', 'LLL', '...'] : ['..', '..', 'LL'],
    wake: big ? ['WWWW', 'WKKW', 'WKKW', 'WWWW'] : ['WWW', 'WKW', 'WWW'],
    look: big ? ['KWW', 'KWW', 'WWW', 'WWW'] : ['KW', 'WW', 'WW'],
    panic: big ? ['WWWW', 'WWKW', 'WWWW', '.WW.'] : ['WWW', 'WKW', 'WWW'],
    relief: big ? ['....', '.LL.', 'L..L', '....'] : ['.L.', 'L.L', '...'],
    smug: big ? ['LLL', 'KWW', 'KWW', '...'] : ['LL', 'KW', '..'],
    // Laughing: eyes squeezed shut in arcs.
    laugh: big ? ['....', '.LL.', 'L..L', '....'] : ['.L.', 'L.L', '...'],
  };
  const mouth: Record<BombKind, Partial<Record<Mood, readonly string[]>> & { calm: readonly string[] }> = {
    small: { calm: ['LL'], sleep: ['.L'], wake: ['RR', 'RR'], look: ['RR'], panic: ['L.L.', '.L.L'], relief: ['LLL'], smug: ['..L', 'LL.'], laugh: ['LLLL', 'LRRL', '.LL.'] },
    big: { calm: ['LLLL', 'LWL.'], sleep: ['.LL.'], wake: ['RRR', 'RRR'], look: ['LWWL'], panic: ['L.L.L', '.L.L.'], relief: ['.LLL', 'L...'], smug: ['...L', 'LLL.'], laugh: ['LLLLL', 'LRRRL', 'LRRRL', '.LLL.'] },
    giant: { calm: ['.LLLL.', 'L....L'], blink: ['.LLLL.', 'L....L'], sleep: ['.LLLL.'], wake: ['.RRRR.', 'RRRRRR', '.RRRR.'], look: ['.LLLL.', 'L....L'], panic: ['L.L.L.', '.L.L.L'], relief: ['LLLLL'], smug: ['....L', 'LLLL.'], laugh: ['LLLLLL', 'LRRRRL', 'LRRRRL', '.LLLL.'] },
    golden: { calm: ['..L', 'LL.'], sleep: ['.L.'], wake: ['RR', 'RR'], look: ['LLL'], panic: ['L.L.', '.L.L'], relief: ['LLL'], smug: ['...L', 'LLL.'], laugh: ['LLLL', 'LRRL', 'LRRL', '.LL.'] },
    rocket: { calm: ['LLL'], sleep: ['.L.'], wake: ['RR', 'RR'], look: ['LL'], panic: ['L.L.', '.L.L'], relief: ['LLL'], smug: ['..L', 'LL.'], laugh: ['LLLL', 'LRRL', '.LL.'] },
    // The magma bomb: a hot-headed grin with teeth, a roar when it panics.
    magma: { calm: ['LLLL', 'LWWL', '.LL.'], sleep: ['.LL.'], wake: ['RRR', 'RRR'], look: ['LWWL'], panic: ['LLLL', 'LRRL', 'LRRL'], relief: ['.LLL', 'L...'], smug: ['...L', 'LLL.'], laugh: ['LLLLL', 'LRRRL', 'LRRRL', '.LLL.'] },
    // The prism bomb: a sly sparkling smile, an O of delight when it wakes.
    prism: { calm: ['L...L', '.LLL.'], sleep: ['.LL.'], wake: ['.RR.', 'R..R', '.RR.'], look: ['L...L', '.LLL.'], panic: ['L.L.L', '.L.L.'], relief: ['LLLL'], smug: ['....L', 'LLLL.'], laugh: ['LLLLL', 'LRRRL', 'LRRRL', '.LLL.'] },
    spring: { calm: ['L..L', '.LL.'], sleep: ['.L.'], wake: ['RR', 'RR'], look: ['L..L', '.LL.'], panic: ['L.L.', '.L.L'], relief: ['L..L', '.LL.'], smug: ['..L', 'LL.'], laugh: ['LLLL', 'LRRL', '.LL.'] },
  };
  const m = mouth[kind];
  const brow: readonly [string, string] | undefined =
    kind === 'giant' || (kind === 'magma' && mood !== 'relief' && mood !== 'laugh' && mood !== 'sleep') ? ['bbb.', '..bb'] : kind === 'big' && mood !== 'relief' && mood !== 'panic' && mood !== 'laugh' ? ['bbb', '...'] : mood === 'panic' ? ['.b.', 'b..'] : undefined;
  return { eye: eye[mood], gap: big ? 2 : 2, mouth: m[mood] ?? m.calm, ...(brow !== undefined ? { brow } : {}) };
}

/** One bomb frame. */
export function bombFrame(kind: BombKind, p: BombPose = {}): Img {
  const n = SIZE[kind];
  const mood = p.mood ?? 'calm';
  const bob = p.bob ?? 0;
  const flash = p.flash === true;
  // The rocket needs room for its fins on the left; the spring sits up on its coil.
  const w = n + (kind === 'rocket' ? 10 : 4);
  const lift = kind === 'spring' ? 5 : 0;
  const h = n + 6 + lift;
  const cx = w / 2 - 1 + (kind === 'rocket' ? 3 : 0) + (p.dx ?? 0);
  const r = n / 2 - 1;
  const cy = h - r - 2 - lift + bob * 0.5;
  const ramp = flash ? 'ink' : bodyRamp(kind);
  const body = new Layer('body', w, h, ramp, 2, n > 20 ? 2 : 1);
  body.ellipse(cx, cy, r + bob * 0.4, r - bob * 0.4);
  const layers = [body];
  const patches: Patch[] = [];
  if (kind === 'magma' && !flash) {
    // A ball of dark lava rock with a molten heart: knobs of crust break the round outline, glowing cracks run over
    // it, the heat lights its lower right from inside, and a drip of lava hangs under it. Next to the round navy
    // bomb it reads at once by its glow and its lumpy outline.
    body.ellipse(cx - r * 0.55, cy - r * 0.8, 2.8, 2.4);
    body.ellipse(cx + r * 0.78, cy - r * 0.35, 2.5, 2.4);
    const heat = new Layer('heat', w, h, 'fire', 2.1, 1, true);
    for (let i = 0; i < heat.mask.length; i++) {
      const x = i % w;
      const y = Math.floor(i / w);
      // A thin crescent along the lower right rim (the core's glow through thinner crust).
      const d = Math.hypot((x + 0.5 - cx) / r, (y + 0.5 - cy) / r);
      const side = (x + 0.5 - cx) + (y + 0.5 - cy) * 0.8;
      if (body.mask[i] === 1 && d > 0.72 && d < 1.05 && side > r * 0.35) heat.mask[i] = 1;
    }
    layers.push(heat);
    const drip = new Layer('drip', w, h, 'fire', 1.9, 0);
    drip.ellipse(cx + 2, cy + r + 0.2, 1.3, 1.6);
    layers.push(drip);
  }
  if (kind === 'prism' && !flash) {
    // A cut gem with a fuse: an octagon with flat facets instead of a ball, magenta glass with a teal lit facet on its
    // upper left and a white glint. Next to the round navy bomb it reads at once by its colour and its corners.
    body.mask.fill(0);
    const k = r - bob * 0.3;
    body.poly([
      [cx - k * 0.5, cy - k - 0.5],
      [cx + k * 0.5, cy - k - 0.5],
      [cx + k + 0.6, cy - k * 0.35],
      [cx + k + 0.6, cy + k * 0.3],
      [cx + k * 0.45, cy + k + 0.6],
      [cx - k * 0.45, cy + k + 0.6],
      [cx - k - 0.6, cy + k * 0.3],
      [cx - k - 0.6, cy - k * 0.35],
    ]);
    const facet = new Layer('facet', w, h, 'teal', 2.1, 1, true);
    facet.poly([
      [cx - k * 0.45, cy - k + 1],
      [cx + k * 0.1, cy - k + 1],
      [cx - k * 0.35, cy - k * 0.35],
      [cx - k + 0.5, cy - k * 0.3],
    ]);
    for (let i = 0; i < facet.mask.length; i++) if (body.mask[i] !== 1) facet.mask[i] = 0;
    layers.push(facet);
  }
  // The closed-feature tone: light on the navy body, the outline tone on bright bodies (glowing on the magma bomb).
  const lineTone: Tone = kind === 'small' ? ['steel', 2] : kind === 'magma' ? ['fire', 2] : [bodyRamp(kind), 0];
  const browTone: Tone = kind === 'small' || kind === 'big' ? ['steel', 2] : kind === 'magma' ? ['fire', 1] : [bodyRamp(kind), 0];
  const key: Readonly<Record<string, Tone>> = {
    K: ['ink', 0],
    W: ['ink', 2],
    y: ['fire', 3],
    o: ['fire', 2],
    r: ['fire', 1],
    s: ['steel', 3],
    S: ['steel', 2],
    m: ['steel', 0],
    L: lineTone,
    b: browTone,
    R: ['red', 0],
    c: ['red', 3],
    B: ['sky', 1],
    p: ['sky', 3],
    z: ['ink', 3],
  };
  const top = cy - r + bob * 0.4;
  // The cap: steel on most, a little crown on the golden bomb.
  const cap = new Layer('cap', w, h, kind === 'golden' && !flash ? 'gold' : 'steel', 3, 0);
  const capX = cx + r * 0.25;
  if (kind === 'golden' && !flash)
    cap.poly([
      [capX - 3, top + 1.5],
      [capX - 3, top - 2.5],
      [capX - 1.5, top - 1],
      [capX, top - 3],
      [capX + 1.5, top - 1],
      [capX + 3, top - 2.5],
      [capX + 3, top + 1.5],
    ]);
  else cap.roundRect(capX - 2.5, top - 1.5, 5, 3, 1);
  layers.push(cap);
  // The fuse: a curl from the cap, thicker on the giant.
  const fuse = new Layer('fuse', w, h, 'earth', 4, 0);
  const fr = kind === 'giant' ? 0.9 : 0.6;
  const fx = capX + 0.5;
  // Wiping its brow: the fuse arcs over to the front and down onto the forehead, the spark at its tip.
  const wipe = p.wipe ?? 0;
  const tipX = wipe > 0 ? cx - r * (wipe === 1 ? 0.3 : 0.75) : fx + 4;
  const tipY = wipe > 0 ? top + r * (wipe === 1 ? 0.4 : 0.5) : top - 4.5;
  if (wipe > 0) fuse.capsule(fx, top - 1.5, fx - 1, top - 4, fr).capsule(fx - 1, top - 4, tipX + 1.5, top - 3.5, fr).capsule(tipX + 1.5, top - 3.5, tipX, tipY, fr);
  else fuse.capsule(fx, top - 1.5, fx + 2, top - 4, fr).capsule(fx + 2, top - 4, fx + 4, top - 4.5, fr);
  layers.push(fuse);
  if (kind === 'rocket') {
    // Two steel fins at the back and a stubby nozzle with a flicker of flame.
    const fins = new Layer('fins', w, h, 'steel', 1, 0);
    fins
      .poly([
        [cx - r + 1, cy - 2],
        [cx - r - 5, cy - r - 1],
        [cx - r - 3, cy - 1],
      ])
      .poly([
        [cx - r + 1, cy + 2],
        [cx - r - 5, cy + r + 1],
        [cx - r - 3, cy + 1],
      ]);
    const nozzle = new Layer('nozzle', w, h, 'stone', 1.5, 0);
    nozzle.roundRect(cx - r - 3, cy - 2, 4, 4, 1);
    layers.push(fins, nozzle);
    patches.push({ x: Math.round(cx - r - 6), y: Math.round(cy - 1), rows: (p.spark ?? 0) % 2 === 0 ? ['yo', 'oy'] : ['oy', 'yo'], key });
  }
  if (kind === 'giant' && !flash) {
    // A riveted iron band round the middle.
    const band = new Layer('band', w, h, 'red', 2.5, 1);
    band.roundRect(cx - r - 1, cy + r * 0.5, 2 * r + 2, 4, 1);
    for (let i = 0; i < band.mask.length; i++) {
      const x = i % w;
      const y = Math.floor(i / w);
      const dx = (x + 0.5 - cx) / (r + 0.6);
      const dy = (y + 0.5 - cy) / (r + 0.6);
      if (dx * dx + dy * dy > 1) band.mask[i] = 0;
    }
    layers.push(band);
    for (const rx of [-9, -3, 3, 9]) patches.push({ x: Math.round(cx + rx), y: Math.round(cy + r * 0.5 + 1.5), rows: ['W'], key });
  }
  if (!flash) {
    // A glossy highlight on the upper left: a short curved arc and a dot.
    const gx = Math.round(cx - r * (n >= 20 ? 0.62 : 0.55));
    const gy = Math.round(cy - r * 0.62);
    patches.push({ x: gx, y: gy - (n >= 20 ? 0 : 1), rows: n >= 20 ? ['.sss', 'ss..', 's...'] : ['ss', 's.'], key });
    if (kind === 'big') {
      // A steel patch with two rivets on the right cheek: he has been in scrapes.
      patches.push({ x: Math.round(cx + r * 0.35), y: Math.round(cy + r * 0.05), rows: ['KKKK', 'KsSK', 'KSsK', 'KKKK'], key });
    }
    if (kind === 'rocket') patches.push({ x: Math.round(capX - 4), y: Math.round(top), rows: ['KKK.KKK', 'KpK.KpK', 'KKKKKKK'], key });
    // The face, looking left.
    const f = face(kind, mood);
    const ew = f.eye[0]?.length ?? 2;
    const ex = Math.round(cx - r * 0.42 - ew - f.gap / 2);
    const ey = Math.round(cy - r * 0.2);
    patches.push({ x: ex, y: ey, rows: f.eye, key });
    patches.push({ x: ex + ew + f.gap, y: ey, rows: f.eye, key });
    if (f.brow !== undefined && mood !== 'sleep') {
      // Brows slant down towards the middle: the left one mirrored.
      const [b0, b1] = f.brow;
      const mirror = (row: string): string => [...row].reverse().join('');
      patches.push({ x: ex - 1, y: ey - 2, rows: [b0, b1], key });
      patches.push({ x: ex + ew + f.gap + ew - b0.length + 1, y: ey - 2, rows: [mirror(b0), mirror(b1)], key });
    }
    const mh = f.eye.length + (n >= 20 ? 2 : 1);
    const mw = f.mouth[0]?.length ?? 2;
    patches.push({ x: Math.round(ex + ew + f.gap / 2 - mw / 2), y: ey + mh, rows: f.mouth, key });
    // Cheeks: one warm pixel under each outer eye corner (not on the navy bomb, where it would read as a spot).
    if (kind !== 'small' && kind !== 'giant' && mood !== 'panic') {
      patches.push({ x: ex - 1, y: ey + f.eye.length, rows: ['c'], key });
      patches.push({ x: ex + 2 * ew + f.gap, y: ey + f.eye.length, rows: ['c'], key });
    }
    if (mood === 'panic') patches.push({ x: Math.round(cx + r * 0.55), y: Math.round(cy - r * 0.75), rows: ['.B.', 'BpB', 'BpB', '.B.'], key });
    if (p.zz !== undefined) {
      const zx = Math.round(cx - r - 1);
      const zy = Math.max(0, Math.round(top - 1 - p.zz));
      patches.push({ x: zx, y: zy, rows: p.zz % 2 === 0 ? ['zzzz', '..z.', '.z..', 'zzzz'] : ['zzz', '.z.', 'zzz'].map((r, i) => (i === 1 ? '.z.' : r)), key });
    }
    // The sweat drop flicked off by the wipe, flying up and back.
    if (wipe === 2) patches.push({ x: Math.round(cx - r - 3), y: Math.max(0, Math.round(top - 4)), rows: ['.B.', 'BpB', 'BpB', '.B.'], key });
    if (wipe === 1) patches.push({ x: Math.round(cx - r * 0.6), y: Math.round(top + 2), rows: ['.B.', 'BpB', '.B.'], key });
    if (p.sigh !== undefined && p.sigh > 0) {
      const sx = ex - 3 - p.sigh;
      patches.push({ x: sx, y: ey + mh - 1, rows: p.sigh === 1 ? ['zz', 'zz'] : ['.zz.', 'zzzz', '.zz.'], key });
    }
    if (p.shine !== undefined) {
      // A diagonal white band sweeping left to right across the body, clipped to it.
      const bx = cx - r + p.shine * (2 * r + 6) - 3;
      const shine = new Layer('shine', w, h, 'ink', 2.6, 0, true);
      shine.poly([
        [bx, cy + r],
        [bx + 2, cy + r],
        [bx + 6, cy - r],
        [bx + 4, cy - r],
      ]);
      for (let i = 0; i < shine.mask.length; i++) {
        const x = i % w;
        const y = Math.floor(i / w);
        const dx = (x + 0.5 - cx) / (r - 1);
        const dy = (y + 0.5 - cy) / (r - 1);
        if (dx * dx + dy * dy > 1) shine.mask[i] = 0;
      }
      layers.push(shine);
    }
    if (kind === 'golden' && p.shine === undefined) patches.push({ x: Math.round(cx + r * 0.5), y: Math.round(cy - r * 0.55), rows: ['.W.', 'WWW', '.W.'], key });
  }
  if (kind === 'prism' && !flash) {
    // Facet lines from the crown to the girdle, and a white glint on the lit facet.
    patches.push({ x: Math.round(cx - r * 0.65), y: Math.round(cy - r * 0.8), rows: ['W.', '.W'], key });
    patches.push({ x: Math.round(cx + r * 0.35), y: Math.round(cy - r * 0.9), rows: ['L..', '.L.', '..L'], key });
    patches.push({ x: Math.round(cx + r * 0.5), y: Math.round(cy + r * 0.45), rows: ['.L', 'L.'], key });
    patches.push({ x: Math.round(cx + r * 0.3), y: Math.round(cy - r * 0.4), rows: ['LLLL'], key });
  }
  if (kind === 'magma' && !flash) {
    // Glowing cracks: a vein over the crown and one down the back, white-hot where they meet.
    patches.push({ x: Math.round(cx - r * 0.2), y: Math.round(cy - r * 0.95), rows: ['r....', '.o...', '.ro..', '..yo.', '...or', '....r'], key });
    patches.push({ x: Math.round(cx + r * 0.55), y: Math.round(cy - r * 0.05), rows: ['r.', 'o.', '.o', '.r', 'r.'], key });
    patches.push({ x: Math.round(cx - r * 0.9), y: Math.round(cy + r * 0.45), rows: ['.r', 'o.', 'r.'], key });
  }
  // The spark at the fuse's tip, four shapes in turn.
  const sx = Math.round(tipX);
  const sy = Math.round(wipe > 0 ? tipY - 1 : top - 5.5);
  patches.push({ x: sx - 2, y: sy - 2, rows: SPARKS[(p.spark ?? 0) % 4] ?? ['y'], key });
  return compose({ w, h, layers, patches, shadow: { cx, y: h - 1, rx: r * 0.9 } });
}

/** The tallest coil (px), in the stretch after a launch; every spring frame has room for it, so the base never moves. */
const COIL_MAX = 11;

const SPRING_KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  y: ['fire', 3],
  o: ['fire', 2],
  s: ['steel', 3],
  S: ['steel', 2],
  k: ['steel', 0],
  m: ['steel', 1],
  L: ['blue', 0],
  R: ['red', 0],
  c: ['red', 3],
};

/**
 * One blue spring frame: the bomb body on a fat steel coil `coil` px tall,
 * squashed by `squash` (positive flattens, negative stretches). The coil's
 * base plate is always on the bottom rows, so frames swap without a jump.
 * The face: squeezed shut when flat, a whoop when stretched, a grin at rest.
 */
export function springFrame(coil: number, squash: number, spark: number, mood: 'rest' | 'squeeze' | 'whoop' | 'look' = squash > 0.3 ? 'squeeze' : squash < -0.15 ? 'whoop' : 'rest'): Img {
  const n = SIZE.spring;
  const w = n + 6;
  const h = n + 6 + COIL_MAX;
  const cx = w / 2 - 1;
  const r = n / 2 - 1;
  const rx = r * (1 + squash * 0.35);
  const ry = r * (1 - squash * 0.35);
  const base = h - 2;
  const cy = base - coil - ry;
  const body = new Layer('body', w, h, 'blue', 2, 1);
  body.ellipse(cx, cy, rx, ry);
  const cap = new Layer('cap', w, h, 'steel', 3, 0);
  cap.roundRect(cx - 2.5 + rx * 0.25, cy - ry - 1.5, 5, 3, 1);
  const fuse = new Layer('fuse', w, h, 'earth', 4, 0);
  const fx = cx + rx * 0.25 + 0.5;
  fuse.capsule(fx, cy - ry - 1.5, fx + 2, cy - ry - 4, 0.6).capsule(fx + 2, cy - ry - 4, fx + 4, cy - ry - 4.5, 0.6);
  const patches: Patch[] = [];
  // The coil: a base plate, then turns of a fat steel wire seen side on: a lit
  // front loop over a dark back loop, so it reads as a spring at any height.
  const px0 = Math.round(cx - 5);
  const rows: string[] = ['.kkkkkkkkkk.', 'kmmmmmmmmmmk', '.kkkkkkkkkk.'];
  for (let i = 0; i < coil; i++) rows.unshift(i % 2 === 0 ? '..kSSSSSSk..' : '.kmkkkkkkmk.');
  rows.unshift('..kkkkkkkk..');
  patches.push({ x: px0, y: base - rows.length + 2, rows, key: SPRING_KEY });
  // Face, looking left.
  const ex = Math.round(cx - rx * 0.42) - 3;
  const ey = Math.round(cy - ry * 0.2);
  const eyes = mood === 'squeeze' ? ['L...L', '.L.L.', 'L...L'] : mood === 'whoop' ? ['WWW.WWW', 'WKW.WKW', 'WWW.WWW'] : mood === 'look' ? ['KW..KW', 'WW..WW'] : ['WW..WW', 'KW..KW', 'WW..WW'];
  patches.push({ x: ex, y: ey, rows: eyes, key: SPRING_KEY });
  const mouth = mood === 'squeeze' ? ['LLLL'] : mood === 'whoop' ? ['.RR.', 'RRRR', '.RR.'] : ['L..L', '.LL.'];
  patches.push({ x: ex + 1, y: ey + eyes.length + 1, rows: mouth, key: SPRING_KEY });
  if (mood !== 'squeeze') patches.push({ x: ex - 1, y: ey + eyes.length, rows: ['c'], key: SPRING_KEY }, { x: ex + (eyes[0]?.length ?? 6), y: ey + eyes.length, rows: ['c'], key: SPRING_KEY });
  patches.push({ x: Math.round(cx - rx * 0.62), y: Math.round(cy - ry * 0.62), rows: ['.ss', 's..', 's..'], key: SPRING_KEY });
  patches.push({ x: Math.round(fx + 4) - 2, y: Math.round(cy - ry - 5.5) - 2, rows: SPARKS[spark % 4] ?? ['y'], key: SPRING_KEY });
  return compose({ w, h, layers: [body, cap, fuse], patches, shadow: { cx, y: h - 1, rx: r * 0.9 } });
}

/** The spring's animations: a bouncy idle, the boing after a launch, the flash; then compress (him landing on it) and look. */
export function springAnims(): FrameSet[] {
  return [
    { name: 'idle', frames: [springFrame(5, 0, 0), springFrame(6, -0.1, 1), springFrame(5, 0, 2), springFrame(4, 0.15, 3)], holds: [8, 8, 8, 8] },
    {
      name: 'boing',
      frames: [
        springFrame(1, 0.55, 0),
        springFrame(2, 0.4, 1),
        springFrame(11, -0.35, 2),
        springFrame(8, -0.15, 3),
        springFrame(3, 0.25, 0),
        springFrame(7, -0.1, 1),
        springFrame(4, 0.1, 2),
        springFrame(6, -0.05, 3),
        springFrame(5, 0, 0),
      ],
      holds: [4, 2, 3, 3, 3, 4, 4, 5, 6],
    },
    { name: 'flash', frames: [springFrame(5, 0, 0), springFrame(4, 0.15, 1)], holds: [2, 2] },
    // He lands on it: the coil gives way in three steps, the face squeezes shut.
    { name: 'compress', frames: [springFrame(4, 0.2, 0, 'look'), springFrame(2, 0.4, 1), springFrame(1, 0.55, 2)], holds: [3, 3, 6] },
    { name: 'look', frames: [springFrame(5, 0, 0, 'look'), springFrame(6, -0.05, 2, 'look')], holds: [10, 10] },
  ];
}

const BALLOON_KEY: Readonly<Record<string, Tone>> = { W: ['ink', 2], l: ['red', 3] };

/** The small red balloon that holds a hanging bomb; the string is drawn by the game. `bob` lifts it, `lean` tilts the knot. */
export function balloonFrame(bob: number, lean: number): Img {
  const w = 12;
  const h = 15;
  const b = new Layer('balloon', w, h, 'red', 2, 1);
  b.ellipse(6 + lean * 0.3, 5.8 + bob, 4.7, 5.5);
  const knot = new Layer('knot', w, h, 'red', 1, 0);
  knot.poly([
    [4.8 + lean, 13 + bob],
    [7.2 + lean, 13 + bob],
    [6 + lean * 0.6, 10.5 + bob],
  ]);
  return compose({ w, h, layers: [b, knot], patches: [{ x: 3, y: 2 + bob, rows: ['.W', 'Wl', 'l.'], key: BALLOON_KEY }] });
}

/**
 * The crater a blast leaves: a scorched dip with a raised, lit earth rim, a
 * dark burnt bowl, and a few thrown pebbles. Three variants (the game picks
 * one per crater), all 30 x 7 with the bowl centred.
 */
export function craterFrame(v: number): Img {
  const w = 30;
  const h = 7;
  const rim = new Layer('rim', w, h, 'earth', 1, 1);
  rim.ellipse(15, 3.6, 14 - v * 0.5, 3.4);
  const bowl = new Layer('bowl', w, h, 'bomb', 2, 0, true);
  bowl.ellipse(15 + (v - 1) * 0.5, 3.2, 9.5 - v * 0.6, 1.9);
  const patches: Patch[] = [
    // The far wall of the bowl catches light; scorch streaks on the rim; pebbles.
    { x: 8 + v, y: 4, rows: ['ee' + 'e'.repeat(10 - v) + 'ee'], key: { e: ['earth', 1] } },
    { x: 3 + v, y: 2, rows: ['k.'], key: { k: ['earth', 0] } },
    { x: 25 - v, y: 2, rows: ['.k'], key: { k: ['earth', 0] } },
    { x: 1 + v * 2, y: 5, rows: ['l'], key: { l: ['earth', 3] } },
    { x: 27 - v, y: 5, rows: ['l'], key: { l: ['earth', 3] } },
  ];
  return compose({ w, h, layers: [rim, bowl], patches });
}

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

/** Every bomb's animations. `idle` and `flash` are what the game plays today; the rest are reactions to wire. */
export function bombAnims(kind: BombKind): FrameSet[] {
  const B = (p: BombPose): Img => bombFrame(kind, p);
  const rest: Mood = kind === 'golden' ? 'smug' : 'calm';
  const sets: FrameSet[] = [
    // A breath (1 px squash on frames 3 and 4), a blink on frame 5, the spark on every frame.
    {
      name: 'idle',
      frames: [B({ mood: rest, spark: 0 }), B({ mood: rest, spark: 1 }), B({ mood: rest, spark: 2, bob: 1 }), B({ mood: rest, spark: 3, bob: 1 }), B({ mood: 'blink', spark: 0 }), B({ mood: rest, spark: 1, bob: -0.5 })],
      holds: [7, 6, 6, 7, 4, 6],
    },
    { name: 'flash', frames: [B({ flash: true, spark: 0 }), B({ mood: 'wake', spark: 1, bob: -1 })], holds: [2, 2] },
    // Asleep while the knight is far: eyes shut, a slow breath, Zz rising.
    { name: 'sleep', frames: [0, 1, 2, 3].map((i) => B({ mood: 'sleep', spark: 2, bob: i % 2 === 0 ? 0 : 1, zz: i })), holds: [16, 16, 16, 16] },
    // Woken as the knight comes near: a jump, wide eyes, then a stare.
    { name: 'wake', frames: [B({ mood: 'sleep', bob: 1, spark: 0 }), B({ mood: 'wake', bob: -1.5, spark: 1 }), B({ mood: 'calm', spark: 2 })], holds: [4, 8, 10] },
    // Looking up at the knight as he flies over.
    { name: 'look', frames: [B({ mood: 'look', spark: 0 }), B({ mood: 'look', spark: 2, bob: 1 })], holds: [10, 10] },
    // Panic when he dives at it: shaking, wide eyes, sweat, a wobbly mouth.
    { name: 'panic', frames: [0, 1, 2, 3].map((i) => B({ mood: 'panic', spark: i, dx: i % 2 === 0 ? -1 : 1, bob: i === 1 ? -1 : 0 })), holds: [3, 3, 3, 3] },
    // Relieved when he misses: eyes close happily, a sigh puff, a settle.
    // Relieved when he misses by a hair: startled, then the fuse wipes its brow (a drop flies off), then a happy sigh.
    { name: 'relieved', frames: [B({ mood: 'wake', spark: 0, bob: -1 }), B({ mood: 'relief', spark: 2, wipe: 1 }), B({ mood: 'relief', spark: 1, bob: 1, wipe: 2, sigh: 2 })], holds: [6, 14, 22] },
    // Laughing at him (he stopped just short): eyes shut in arcs, mouth wide open, the body bouncing.
    // A belly laugh: squash, spring up, settle, spring up again, with a deeper squash to start each beat.
    { name: 'laugh', frames: [B({ mood: 'laugh', spark: 0, bob: 2.5 }), B({ mood: 'laugh', spark: 1, bob: -2.5 }), B({ mood: 'laugh', spark: 2, bob: 2 }), B({ mood: 'laugh', spark: 3, bob: -2 })], holds: [4, 6, 4, 6] },
    // The same without the bounce (reduced motion).
    { name: 'laughStill', frames: [0, 1].map((i) => B({ mood: 'laugh', spark: i * 2 })), holds: [10, 10] },
  ];
  if (kind === 'golden') sets.push({ name: 'shine', frames: [0, 0.2, 0.4, 0.6, 0.8, 1].map((t, i) => B({ mood: 'smug', spark: i % 4, shine: t })), holds: [3, 3, 3, 3, 3, 30] });
  return sets;
}

export function decorAnims(): Record<'balloon' | 'crater', FrameSet[]> {
  return {
    balloon: [{ name: 'idle', frames: [balloonFrame(0, 0), balloonFrame(1, 0), balloonFrame(1, 1), balloonFrame(0, 1)], holds: [16, 12, 16, 12] }],
    crater: [{ name: 'idle', frames: [craterFrame(0), craterFrame(1), craterFrame(2)], holds: [1, 1, 1] }],
  };
}
