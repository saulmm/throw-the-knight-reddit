/**
 * Every number of the art pipeline: resolution, palette ramps, light,
 * shading thresholds, sprite sizes, frame counts, timing, check limits.
 * Sprite shape coordinates live with each sprite; everything that tunes the
 * look lives here. Technique notes: docs/pixel-art-research.md.
 */

/**
 * Internal game resolution for the reference phone (390 x 700 CSS at dpr 3,
 * so 6 device pixels per game pixel). Other phones vary the width from 180 to 213.
 */
export const INTERNAL = {
  w: 195,
  h: 350,
  devicePixelsPerPixel: 6,
  cssScale: 2,
} as const;

/** Default frames per second of a baked animation without per-frame holds. */
export const FPS = 12;

/** Ticks of a 60 Hz clock per frame, per animation kind (research section 1). */
export const TIMING = { idleTicks: 8, actionTicks: 5, effectTicks: 3 } as const;

/** Subsamples per pixel side when deciding which part covers a pixel. */
export const SUPERSAMPLE = 4;

/** Key light from the upper left at 45 degrees, towards the viewer. Screen y points down. */
export const LIGHT = { x: -0.62, y: -0.62, z: 0.9 } as const;

export const SHADING = {
  ambient: 0.18,
  diffuse: 0.95,
  /** How strongly a bevel bends the normal. Higher gives a rounder look. */
  bevelStrength: 1.6,
  /** Pixels on the shadow side next to the outline get this many tones lighter: the weak cool rim light. */
  rimLight: 1,
  /**
   * Intensity thresholds between tones for a 5-tone ramp (research section 3).
   * Other ramp lengths spread their thresholds evenly over the same range.
   */
  thresholds5: [0.15, 0.35, 0.6, 0.85],
} as const;

/**
 * Palettes: Apollo by AdamCYounis (46 colours) for the world and characters,
 * and ramps from Resurrect 64 by Kerrie Lake for fire, smoke, and ink effects.
 * Sources and licence notes are in assets/LEDGER.md. Each ramp runs darkest first.
 */
export const RAMPS = {
  ink: ['#090a14', '#10141f'],
  steel: ['#202e37', '#394a50', '#577277', '#819796', '#c7cfcc', '#ebede9'],
  stone: ['#394a50', '#577277', '#819796', '#a8b5b2', '#c7cfcc'],
  earth: ['#4d2b32', '#7a4841', '#ad7757', '#c09473', '#d7b594', '#e7d5b3'],
  skin: ['#7a4841', '#ad7757', '#c09473', '#d7b594', '#e7d5b3'],
  wood: ['#341c27', '#602c2c', '#884b2b', '#be772b', '#de9e41', '#e8c170'],
  /** Browner wood for the catapult and the mallet: Apollo earths, less orange than the wood ramp. */
  timber: ['#241527', '#4d2b32', '#7a4841', '#884b2b', '#ad7757', '#c09473'],
  shell: ['#602c2c', '#884b2b', '#be772b', '#de9e41', '#e8c170'],
  red: ['#241527', '#411d31', '#752438', '#a53030', '#cf573c', '#da863e'],
  blue: ['#172038', '#253a5e', '#3c5e8b', '#4f8fba', '#73bed3', '#a4dddb'],
  green: ['#19332d', '#25562e', '#468232', '#75a743', '#a8ca58', '#d0da91'],
  robe: ['#241527', '#341c27', '#4d2b32', '#7a4841', '#ad7757'],
  purple: ['#1e1d39', '#402751', '#7a367b', '#a23e8c', '#c65197', '#df84a5'],
  sky: ['#3c5e8b', '#4f8fba', '#73bed3', '#a4dddb', '#ebede9'],
  hills: ['#253a5e', '#3c5e8b', '#577277', '#819796'],
  fire: [
    '#6e2727',
    '#ae2334',
    '#e83b3b',
    '#fb6b1d',
    '#f9c22b',
    '#fbff86',
    '#ffffff',
  ],
  smoke: ['#2e222f', '#3e3546', '#625565', '#7f708a', '#9babb2'],
  inkfx: ['#2e222f', '#323353', '#484a77', '#4d65b4', '#8fd3ff'],
} as const satisfies Record<string, readonly string[]>;

export type MaterialName = keyof typeof RAMPS;

/** Sprite cells, in pixels (sizes from research section 2). */
export const SPRITES = {
  knight: {
    w: 32,
    h: 32,
    frames: { idle: 4, spin: 8, flap: 4, squash: 3, dizzy: 4 },
  },
  /** The close-up knight: the same rig posed 1.7x larger (shell about 26 px), for launch and rest. */
  knightBig: { w: 60, h: 64, scale: 1.7, offset: [3, 9] },
  /** The monk is 56 px: the 44 px rig posed 1.27x about its feet, with a 16 x 13 hand-typed head. */
  monk: { w: 68, h: 82, scale: 1.27, feetX: 28, frames: { idle: 6, swing: 9 } },
  /** The engine is 72 x 56; the cell is taller so the arm has room at steep angles. Ground at h - 2. */
  catapult: { w: 72, h: 84, armAngles: 8, armMinDeg: 10, armMaxDeg: 80 },
  pot: { w: 16, h: 24, frames: { idle: 2, lit: 4 } },
} as const;

/** The ink pot blast, after the recipe in research section 4, with the round 2 additions. */
export const BLAST = {
  cell: 96,
  frames: 16,
  seeds: [7, 19, 42],
  /** Size variants for chain steps, as a scale on blob radius and speed. */
  scales: [0.75, 1, 1.25],
  /** Simulation resolution factor; the result is reduced by majority vote. */
  oversample: 4,
  /** Blast centre and ground line, as fractions of the cell height. */
  centreY: 0.58,
  groundY: 0.7,
  blobs: 27,
  /** Three lobes burst up-left, up, and up-right (degrees, screen y down). */
  lobes: [-138, -90, -42],
  lobeSpread: 12,
  startSpread: 6,
  speed: [80, 150],
  drag: 4.2,
  buoyancy: 34,
  radius: [5, 12],
  growTime: 0.12,
  growAmount: 0.45,
  life: [0.45, 0.9],
  coolTime: 0.22,
  noisePeriods: [12, 5],
  noiseAmplitude: 0.35,
  noiseRise: 22,
  /** Flame tongues: polar noise at the rim, pointing outwards. */
  tongues: {
    amplitude: 2.4,
    arcPeriod: 2.6,
    radialPeriod: 6,
    speed: 70,
    fadeTime: 0.5,
  },
  /** Drawn flame tongues: how many, and their length per frame (frames 1 to 7). */
  tongueCount: 10,
  tongueLengths: [0, 5, 8, 9, 8, 6, 4, 2],
  /** The white-hot core: radius at the start, and the time it takes to shrink to nothing. */
  core: { radius: 11, life: 0.3 },
  /** Radial streaks in the first three frames. */
  streaks: { count: 13, frames: 3, length: [20, 46] },
  /** From this frame (0-based) the threshold rises each frame, so holes open. */
  holesFrom: 8,
  holeStep: 0.12,
  /** Temperature bands, hottest first, onto fire tones 6..1; below the last is smoke. */
  bands: [0.85, 0.65, 0.45, 0.3, 0.2, 0.12],
  /** Lobe seams are drawn only where the field is within this much of the surface. */
  seamDepth: 0.9,
  minCluster: 3,
  /** Ticks per frame for the 16 frames: flash, expand, cool, smoke, puffs. */
  holds: [2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5],
  /** Smoke puffs per lobe; they drift with their lobe and spin (radians per second). */
  puffsPerLobe: 5,
  smokeRise: 40,
  puffSpin: 3.5,
  droplets: 12,
  dropletGravity: 320,
  /** Pot shards: count, speed range, gravity, bounce energy kept. */
  shards: { count: 7, speed: [120, 220], gravity: 500, bounce: 0.35 },
  /** Ground mark: half width as a fraction of the cell, frames to grow. */
  scorch: { halfWidth: 0.26, from: 2, grow: 4 },
} as const;

export const BACKGROUND = {
  /** Layer widths that do not share a repeat (research section 6). */
  widths: { far: 384, mid: 448, near: 544 },
  groundY: 296,
  seed: 21,
} as const;

/**
 * Variant B: the manuscript page in pixels. The backdrop is a region of the
 * fol. 24v crop (assets/crops/page-24v.jpg, 780 x 1400), box-filtered to the
 * internal size and quantised to page tones with light ordered dither.
 */
export const PAGE = {
  source: 'assets/crops/page-24v.jpg',
  /** Region of the crop: x, y, width, height. 2:1 onto 195 x 350. */
  region: [85, 540, 390, 700],
  /** Dither strength in RGB units before the nearest-tone search. */
  dither: 14,
  /** Width of the darkened page edge, in pixels. */
  edge: 7,
  /** Stains: centre x, centre y, radius. */
  stains: [
    [38, 268, 9],
    [150, 250, 6],
    [172, 330, 11],
  ],
  /** Faint scribe ruling lines in the blank margin. */
  ruling: [250, 272],
} as const;

/** The border bar of variant B, the ground of the page (after fol. 15). */
export const BAR = {
  /** Tile width; segments and ornaments repeat on this period. */
  w: 384,
  /** Segment lengths, alternating blue and gold, top strip; the bottom strip is offset by half a segment. */
  segments: [26, 34, 22, 30, 38, 24, 28, 32],
  /** Ornaments every this many pixels: cusps on even steps, ivy on odd. */
  ornamentEvery: 48,
} as const;

/** Fonts drawn into pixels at their design size (one font pixel is one game pixel). */
export const FONTS = {
  capital: { path: 'assets/fonts/Jacquard24-Regular.ttf', size: 24 },
  label: { path: 'assets/fonts/Jacquard12-Regular.ttf', size: 12 },
} as const;

/** Variant B layout, in internal pixels. */
export const LAYOUT_B = {
  /** Feet stand on the bar's top outline at this y. */
  barTop: 292,
  rulingY: 326,
  meter: { x: 184, top: 150, level: 0.68 },
  capital: { x: 158, y: 4, w: 32, h: 28 },
} as const;

/** Pass criteria for the automatic checks (research section 9). */
export const CHECKS = { maxColours: 20, maxFlicker: 0.02 } as const;

/** Contact sheets for review. */
export const CONTACT = { scale: 8, gap: 2, grey: '#7f7f7f' } as const;
