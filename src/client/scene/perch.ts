import { LAUNCH } from '../../shared/sim/tuning';

/**
 * A robin on the 100 m posts (docs/delights.md idea 12, "the world notices him"). Presentation only.
 *
 * Design (pixel-drawing method):
 * - What: a round robin on the top of a post; its one feature is a fat round orange breast.
 * - Mood: content while it waits (a blink, a little hop); startled as the knight comes near (a tuft stands up,
 *   the eye goes tall, the beak opens); then it bursts off up and back, wings beating, and drops two feathers.
 * - Box: 12 x 12, feet on the bottom row. Rows 0-2 tuft or raised wings, rows 3-9 the ball of the body
 *   (head in the upper left, tail out to the upper right), rows 10-11 lowered wings or feet.
 * - Colours (9): the wood ramp for the body (o outline, S shade, b base, L light), the red ramp for the breast
 *   (R base, r light), gold beak (y), gold shade feet (f), ink eye (k) with a white glint (w).
 * - Read test at 1x: "a little round bird on the post".
 */
const COLOURS: Record<string, number> = {
  o: 0x522534,
  S: 0x854032,
  b: 0xb87240,
  L: 0xe0b365,
  R: 0xeb493b,
  r: 0xffa273,
  y: 0xfac832,
  f: 0xd97d21,
  k: 0x1b192e,
  w: 0xffffff,
};

/** Sitting, facing left (toward the catapult, where the knight comes from). */
const SIT = [
  '............',
  '............',
  '............',
  '....oooo....',
  '...oLLLbo...',
  '..oLwkbbbooo',
  '.yyLkkbbbSSo',
  '..orrLbbSSo.',
  '..oRRRbbSo..',
  '...oRRSSo...',
  '....oooo....',
  '....f..f....',
];
/** The blink: the eye is a line. */
const BLINK = [
  '............',
  '............',
  '............',
  '....oooo....',
  '...oLLLbo...',
  '..oLLLbbbooo',
  '.yyLkkbbbSSo',
  '..orrLbbSSo.',
  '..oRRRbbSo..',
  '...oRRSSo...',
  '....oooo....',
  '....f..f....',
];
/** Startled: a tuft stands up, the eye goes tall, the beak opens, the tail flicks up. */
const ALERT = [
  '............',
  '......o.....',
  '.....oLo....',
  '....oooo..oo',
  '...oLwkbooSo',
  '..oLLkkbbSo.',
  'yy.LkkbbbSo.',
  '.yorrLbbSSo.',
  '..oRRRbbSo..',
  '...oRRSSo...',
  '....oooo....',
  '....f..f....',
];
/** Flying, wings up: feet tucked. */
const FLY_UP = [
  '.........oo.',
  '........oLSo',
  '.......oLbSo',
  '....oooLbSo.',
  '...oLLLLSo..',
  '..oLwkbbbooo',
  '.yyLkkbbbSSo',
  '..orrLbbSSo.',
  '..oRRRbbSo..',
  '...oRRSSo...',
  '....oooo....',
  '............',
];
/** Flying, wings down. */
const FLY_DOWN = [
  '............',
  '............',
  '............',
  '....oooo....',
  '...oLLLbo...',
  '..oLwkbbbooo',
  '.yyLkkbbbSSo',
  '..orrLooooo.',
  '..oRRoLbbSo.',
  '...oRoLbSo..',
  '....ooLSo...',
  '......oo....',
];

/** Exported for the art check: every frame, 12 x 12. */
export const PERCH_FRAMES = { SIT, BLINK, ALERT, FLY_UP, FLY_DOWN } as const;

/** Which 100 m posts carry a robin today: about two in three, seeded by the day and the metre (copied in scripts/perch-shots.ts). */
export function perchAt(day: string, m: number): boolean {
  let seed = 0;
  for (let i = 0; i < day.length; i++) seed = (seed * 31 + day.charCodeAt(i)) >>> 0;
  return ((((m * 2654435761) ^ ((seed % 9973) * 40503)) >>> 0) / 4294967296) < 0.68;
}

/** Within this many metres along the field (and under PERCH_UP up), the knight startles the robin off its post. */
const PERCH_REACH = 10;
const PERCH_UP = 28;
/** It turns alert from this far ahead of the knight (m). */
const PERCH_WATCH = 32;
/** Seconds of the flight away before it leaves the drawing. */
const FLEE_S = 3.2;

const fled = new Map<number, number>();
/** The throw (its runner) the fled robins belong to; any object, so the capture script can import this file. */
let owner: object | null = null;
/** Listeners for a robin taking off (funSounds.ts chirps), at its world x. */
export const perchHooks: { flee: ((x: number) => void) | null } = { flee: null };

/** Clears the fled robins when a new throw starts (not at the end card, so none pops back in under it). */
export function resetPerches(runner: object | null): void {
  if (runner !== null && runner !== owner) {
    owner = runner;
    fled.clear();
  }
}

type Pen = { fillStyle(c: number, a?: number): Pen; fillRect(x: number, y: number, w: number, h: number): Pen };

function blit(g: Pen, rows: readonly string[], x: number, y: number, u: number, alpha: number): void {
  // Feet on the bottom row, centred on x: the sprite is 12 wide.
  const left = Math.round(x - 6 * u);
  const top = Math.round(y - rows.length * u);
  for (let ry = 0; ry < rows.length; ry++) {
    const row = rows[ry] ?? '';
    for (let rx = 0; rx < row.length; rx++) {
      const col = COLOURS[row.charAt(rx)];
      if (col !== undefined) g.fillStyle(col, alpha).fillRect(left + rx * u, top + ry * u, Math.ceil(u), Math.ceil(u));
    }
  }
}

/**
 * Draws the robin of the 100 m post at metre `m`, its feet on the pole top at screen (`x`, `topY`), `T` device px
 * per texel. `kp` is the knight's world position in flight or at rest (null at the aim); `post` the perch's world x
 * (the post, or the zone gate that stands in for it);
 * `ground` the ground height there (m); `sx`/`sy` turn world metres into screen px for the flight away.
 */
export function drawPerch(
  g: Pen,
  m: number,
  x: number,
  topY: number,
  T: number,
  alpha: number,
  now: number,
  kp: { x: number; y: number } | null,
  ground: number,
  scale: number,
  post = LAUNCH.x + m,
): void {
  let at = fled.get(m);
  if (at === undefined && kp !== null && Math.abs(kp.x - post) < PERCH_REACH && kp.y - ground < PERCH_UP) {
    at = now;
    fled.set(m, now);
    perchHooks.flee?.(post);
  }
  if (at !== undefined) {
    const s = (now - at) / 1000;
    if (s > FLEE_S) return;
    // Up and back over the catapult side, wings beating fast, a little climb wobble.
    const fx = x - (s * 7 + s * s * 3) * scale;
    const fy = topY - (s * 9 + s * s * 4) * scale + Math.sin(s * 30) * T * 0.6;
    blit(g, Math.floor(s * 14) % 2 === 0 ? FLY_UP : FLY_DOWN, fx, fy, T, alpha);
    // Two loose feathers see-saw down from the post top for a moment.
    if (s < 1.4) {
      const a = alpha * (1 - s / 1.4);
      for (let i = 0; i < 2; i++) {
        const dx = (i === 0 ? -3 : 4) * T + Math.sin(s * 6 + i * 2) * 2 * T;
        const dy = (-6 + s * 10) * T;
        g.fillStyle(i === 0 ? COLOURS.L ?? 0 : COLOURS.r ?? 0, a).fillRect(Math.round(x + dx), Math.round(topY + dy), Math.ceil(2 * T), Math.ceil(T));
      }
    }
    return;
  }
  // Waiting: alert once the knight is coming within reach of the watch, else content (a blink now and then, and
  // a little hop on the spot every few seconds, each robin on its own beat).
  const ahead = kp === null ? 1e9 : post - kp.x;
  if (ahead > 0 && ahead < PERCH_WATCH) {
    blit(g, ALERT, x, topY, T, alpha);
    return;
  }
  const beat = (now / 1000 + (m % 700) * 0.013) % 4.2;
  const hop = beat > 3.3 && beat < 3.5 ? -T : 0;
  blit(g, beat > 1.6 && beat < 1.75 ? BLINK : SIT, x, topY + hop, T, alpha);
}
