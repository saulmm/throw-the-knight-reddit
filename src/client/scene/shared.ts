import type * as Phaser from 'phaser';
import { ART_PX_PER_M, INPUT_MAX, LAUNCH, PI } from '../../shared/sim/tuning';
import type { FlierId } from '../../shared/sim/types';
import { COLORS } from '../tuning';
import { type FxColors } from './fx';
import { ThrowRunner } from './runner';
export type Phase =
  /** The monk turns the crank; the arm sweeps. */
  | { kind: 'angle'; t: number }
  /** The crank stops with a click; the monk lets go and takes the hammer. */
  | { kind: 'lock'; t: number; angle: number }
  /** The hammer rises with the power. */
  | { kind: 'power'; t: number; angle: number }
  /** The hammer is falling: the throw is chosen, the release comes when the hammer hits the trigger. */
  | { kind: 'fire'; t: number; power: number; angle: number }
  | { kind: 'flight'; runner: ThrowRunner; angle: number; power: number; t: number }
  | { kind: 'landed'; t: number; runner: ThrowRunner; angle: number; power: number }
  | { kind: 'result' };

export type TrailPoint = { x: number; y: number; t: number };

/** Below this ground speed the slide is shown as suspense: look-ahead camera, gap line, dust. */
export const SLIDE_SHOW = 12;
/** The gap line shows when the next bomb is this close, in metres. */
export const GAP_SHOW = 20;
/** Sim time runs at this share in the last metre before a bomb. */
export const LAST_METRE_SLOW = 0.55;
/** A stop this close to a bomb is called out in big numerals. */
export const SHORT_GAP = 3;
/**
 * The visible width (m) that frames the knight and the bomb ahead in the "almost!" ending, `gap` metres apart: their
 * span plus a fixed margin, so the pair fills most of the width (REVIEW-13 #9: the old (gap + 3) / 0.6 held the
 * widest zoom from a 12 m gap, the knight about 45 CSS px). The camera clamps it at zoom 1.0.
 */
export function almostWidth(gap: number): number {
  return Math.max(0, gap) + 6;
}
/** Flag colours per flier: its plume's ramp. */
export const FLIER_FLAG: Record<FlierId, { fill: number; light: number }> = {
  balanced: { fill: 0xeb493b, light: 0xffa273 },
  heavy: { fill: 0xd97d21, light: 0xfac832 },
  light: { fill: 0x75c74c, light: 0xd7f073 },
  knight: { fill: 0xeb493b, light: 0xffa273 },
  dragon: { fill: 0x75c74c, light: 0xd7f073 },
  monk: { fill: 0xb87240, light: 0xe0b365 },
  pig: { fill: 0xf5b0e4, light: 0xffecd1 },
  priest: { fill: 0xfac832, light: 0xfff58c },
  king: { fill: 0x804394, light: 0xcc76cc },
  jester: { fill: 0xeb493b, light: 0xfac832 },
  wizard: { fill: 0x323ba6, light: 0x5584e0 },
};

/** The best distance stored for a day, or 0. Storage can be missing or blocked. */
export function readBest(day: string): number {
  try {
    const v = Number(localStorage.getItem(`moe:best:${day}`));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

export function storeBest(day: string, best: number): void {
  try {
    if (best > readBest(day)) localStorage.setItem(`moe:best:${day}`, String(best));
  } catch {
    // No storage: yesterday's flag is a convenience only.
  }
}

/** The UTC day before a YYYY-MM-DD day. */
export function dayBefore(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`) - 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

/** A colour between a and b (0xRRGGBB), t from 0 to 1. */
export function lerpColour(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ch = (sh: number): number => Math.round(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
/** Colours of the distance marks, from the style sheet's ramps. */
export const MARK = {
  ink: 0x1b192e,
  wood: 0x854032,
  woodLight: 0xb87240,
  red: 0xeb493b,
  redLight: 0xffa273,
  stone: 0x7a7d99,
  stoneLight: 0xafb7c7,
  gold: 0xfac832,
  goldLight: 0xfff58c,
  goldDark: 0xd97d21,
};
/** Zone gate banner colours, one per zone. */
/** Zone gate banner colours by biomeIndex: the later biomes keep the colour they had by wrap-around; the Ember Foothills' is lava orange, the Crystal Canyon's crystal teal, the Banquet's tomato red, the Temple's jungle green. */
export const GATE_COLOURS = [0xeb493b, 0xd97d21, 0xb2243c, 0x2e735c, 0x323ba6, 0x804394, 0x5584e0, 0x411f59, 0x261a66, 0xeb493b, 0xd97d21, 0xb2243c, 0xfa5119, 0x1b9c9e, 0xff624e, 0xc88a3a, 0xb2243c, 0x2e735c];
/** Seconds the press flash lasts: the same-frame answer to every tap. */
export const PRESS_FLASH = 0.15;
/** Seconds of path the trail shows. */
export const TRAIL_SECONDS = 0.6;
/** Each flier's cape colour, for the trail. */
export const CAPE_COLOUR: Record<FlierId, number> = {
  balanced: 0x5584e0,
  heavy: 0xeb493b,
  light: 0xcc76cc,
  knight: 0x5584e0,
  dragon: 0xeb493b,
  monk: 0xb87240,
  pig: 0xeb493b,
  priest: 0xfac832,
  king: 0xcc76cc,
  jester: 0xfac832,
  wizard: 0x99d4ff,
};
/** Seconds the camera holds a blast in frame before it eases back to the knight. */
export const BLAST_HOLD = 0.35;
/** A return to the catapult longer than this (m) fades through the sky colour instead of gliding. */
export const RETURN_FADE_FROM = 90;
/** Sim ticks before a rocket's burst when it starts to sputter: about half a second of warning to jump off. */
export const ROCKET_COUGH_TICKS = 72;
/** A hanging spring's body sits this many art pixels above its sprite's base (the coil at rest). */
export const SPRING_COIL = 5;
/** Art pixels from a spring sprite's bottom edge to its body's top when fully compressed (art/gba/bombs.ts boing frame 0). */
export const SPRING_TOP_SQUASHED = 14;
/** Art pixels from the squashed knight's body centre down to his feet. */
export const SQUISH_FEET = 6;
/** A flap charge: a little wing, typed by hand: k ink, w feather, g gold edge. */
export const WING = ['....kk', '..kkwk', '.kwwwk', 'kwwwgk', 'kwwgk.', '.kkk..'];
/** Words at combo milestones: a short fixed list. */
export const COMBO_WORDS: Record<number, string> = {
  3: 'NICE!',
  4: 'FEVER!',
  5: 'ON FIRE!',
  6: 'BLAZING!',
  7: 'SUPER!',
  8: 'WILD!',
  9: 'INSANE!',
  10: 'UNREAL!',
  11: 'MYTHIC!',
  12: 'LEGEND!',
};
/** The big rungs of the ladder: their words are drawn half again as large. */
export const COMBO_BIG = [5, 8, 12];
/** The ladder's heat, one colour per step: pale, gold, orange, red, pink, violet, then white-hot blue from x12. */
const COMBO_HEAT = [0xfff1b0, 0xfff1b0, 0xfff1b0, 0xffd75a, 0xffb726, 0xff8a1a, 0xff6a1a, 0xfa5119, 0xff3b5c, 0xe8399a, 0xb44cff, 0x8a6bff, 0x5ad1ff];
export function comboHeat(combo: number): number {
  return COMBO_HEAT[Math.max(0, Math.min(COMBO_HEAT.length - 1, combo))] ?? 0xfff1b0;
}
/** The counter's size by step: x2 1.0, x5 1.39, x8 1.78, x12 2.3 (capped at 2.4). */
export function comboScale(combo: number): number {
  // Capped at x12 and kept inside the aura ring (review 7, R7-4: x16 stood larger than the knight).
  return Math.min(1.8, 1 + 0.08 * Math.max(0, combo - 2));
}
/** The word's height in HUD texels by step, with the big rungs half again as large. */
export function comboWordSize(combo: number): number {
  return (12 + 1.6 * Math.max(0, combo - 3)) * (COMBO_BIG.includes(combo) ? 1.5 : 1);
}
/** The screen-edge glow by step: alpha and band width (a share of the short side). */
export function comboGlow(combo: number): { alpha: number; band: number } {
  if (combo < 2) return { alpha: 0, band: 0 };
  // The band stays under a third of the short side, so the top rungs keep the sky clear for their own effects.
  // At most 0.26 (review 7, R7-4: the top rungs washed the frame out).
  return { alpha: Math.min(0.26, 0.04 + 0.022 * (combo - 1)), band: Math.min(0.34, 0.16 + 0.015 * combo) };
}
/** The combo meter's milestones: NICE, fever, WILD, LEGEND. */
export const COMBO_RUNGS = [3, 4, 8, 12];
/** A tiny bomb for the combo meter: k ink, b body, s spark. */
export const MINI_BOMB = ['...s.', '..kk.', '.kbbk', 'kbbbk', 'kbbbk', '.kkk.'];
/** A star, typed by hand: k dark gold outline, y gold, w light. */
export const STAR = ['...k...', '..kyk..', 'kkywykk', 'kyyyyyk', '.kyyyk.', 'kyk.kyk', 'kk...kk'];
/**
 * A glide trail's star (GLIDE_STARS), 13 x 13, typed by hand: twice the hanging star, so the trail reads as a line to
 * follow on the ground. k ink, w highlight (upper left), y gold, o shade (lower right).
 */
export const GLIDE_STAR = [
  '......k......',
  '.....kwk.....',
  '.....kwyk....',
  '....kwyyk....',
  'kkkkkwyyykkkk',
  'kwwwwyyyyyook',
  '.kwyyyyyyyok.',
  '..kyyyyyyok..',
  '..kyyyyyyok..',
  '.kyyyokyyook.',
  '.kyyok.kyook.',
  'kyyk.....kook',
  'kkk.......kkk',
];
/** The altitude gauge's marker: a little helmet with a red plume (k ink, r plume, w steel, s shade). */
export const HELMET_MARK = ['..rr....', '.rrkk...', '.kwwwk..', 'kwwwwwk.', 'kwkkkwk.', 'kwwwwwk.', '.kssk...'];
/** Hints show for a player's first throws. */
export const HINT_THROWS = 2;
/** The tapping hand, typed by hand: k ink, w glove, s glove shade. */
export const HAND = [
  '..kk......',
  '.kwwk.....',
  '.kwwk.....',
  '.kwwkkk...',
  '.kwwkwwkk.',
  'kkwwkwwkwk',
  'kwwwwwwwwk',
  'kwwwwwwwsk',
  '.kwwwwwssk',
  '..kwwwssk.',
  '...kkkkk..',
];

/** A count from local storage, 0 when missing or blocked. */
export function readCount(key: string): number {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  } catch {
    return 0;
  }
}

export function storeCount(key: string, n: number): void {
  try {
    localStorage.setItem(key, String(n));
  } catch {
    // No storage: hints show again next time, which does no harm.
  }
}

/** CSS pixels between aim preview dots along the path on screen. */
export const ARC_DOT_GAP = 16;
/** Art pixels per world metre: one scale for every sprite, the backdrop, and the stage. */
export const ART_PPM = ART_PX_PER_M;
/** The launcher's arm pivot, in metres from the launch point. */
export const PIVOT_X = LAUNCH.pivotX;
/** The knight's shell centre sits this many sprite pixels above the cup centre. */
export const KNIGHT_SEAT = 2.5;
/** Metres between the castle's right wall and the commander. */
export const CASTLE_GAP = 0.6;
/** The launcher's crank and the monk's hands on it, in sprite pixels (x). */
export const LAUNCHER_CRANK_X = 11;
export const MONK_HANDS_X = 21;
/** Explosion art enlargement in the world: small, big, giant bomb (a small bomb's blast is about 13 m across). */
/** The closest and furthest camera zoom: 1 is one art texel per backdrop texel; at 0.9 the knight is about 6.7% of the height. */
export const ZOOM_MAX = 1;
export const ZOOM_MIN = 0.74;
/** Bombs within this many metres rock from a blast. */
export const ROCK_RANGE = 40;
/** Seconds the flier stays sooty after a blast. */
export const SCORCH_TIME = 0.8;

export const FX_COLORS: FxColors = {
  blast: COLORS.potLit,
  bounce: COLORS.drum,
  stop: COLORS.snail,
  dust: COLORS.dust,
  lift: COLORS.dragon,
  jackpot: COLORS.jackpot,
  tap: COLORS.flier,
};

export function angleRadians(angleInput: number): number {
  const deg =
    LAUNCH.minDeg + ((LAUNCH.maxDeg - LAUNCH.minDeg) * angleInput) / INPUT_MAX;
  return (deg * PI) / 180;
}

/** The grey-box throw: plain shapes, the full two-tap launch, the air tap, and the feel layer. */

/** Unit circle points for fillDisc, by segment count. */
const DISC = new Map<number, Float64Array>();

/**
 * A filled circle as a fan of triangles, for circles drawn every frame. Graphics.fillCircle traces 100 points
 * and triangulates them with earcut on each frame (about 5% of the frame at an x12 combo, docs/perf.md); a polygon
 * with enough sides looks the same. Uses the current fill style. `minSides` below 10 suits small dots drawn by the
 * hundred (the armed trail and aim line, docs/perf.md perf8).
 */
export function fillDisc(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, minSides = 10): void {
  // Enough sides that the polygon never strays more than a third of a pixel from the circle.
  const n = Math.max(minSides, Math.min(64, Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - 0.35 / Math.max(r, 0.35))))));
  let p = DISC.get(n);
  if (p === undefined) {
    p = new Float64Array(n * 2 + 2);
    for (let i = 0; i <= n; i++) {
      p[i * 2] = Math.cos((i / n) * Math.PI * 2);
      p[i * 2 + 1] = Math.sin((i / n) * Math.PI * 2);
    }
    DISC.set(n, p);
  }
  // A fan from the first rim point: n - 2 triangles, not n from the centre.
  const x0 = x + (p[0] ?? 0) * r;
  const y0 = y + (p[1] ?? 0) * r;
  for (let i = 1; i < n - 1; i++) g.fillTriangle(x0, y0, x + (p[i * 2] ?? 0) * r, y + (p[i * 2 + 1] ?? 0) * r, x + (p[i * 2 + 2] ?? 0) * r, y + (p[i * 2 + 3] ?? 0) * r);
}
