import { readFileSync } from 'node:fs';
import type { Canvas } from './canvas';

/**
 * Copy of the biome table and tier starts of src/shared/sim/zones.ts (the art
 * tsconfig cannot import from src). checkZoneTable() reads that file at build
 * time and fails on any difference.
 *
 * `startM`/`endM`: the span each biome's art was authored for (its place in
 * the first, fixed order). Props and landmark seats move into the day's slot
 * by their share of this span.
 */
export const ZONE_TABLE = [
  { id: 'camp', name: 'The Siege Camp', startM: 0, endM: 205 },
  { id: 'fields', name: 'The Mill Fields', startM: 205, endM: 320 },
  { id: 'village', name: 'The Village', startM: 320, endM: 440 },
  { id: 'wood', name: 'The Old Wood', startM: 440, endM: 650 },
  { id: 'fen', name: 'The Fen', startM: 650, endM: 880 },
  { id: 'moor', name: 'The Moor', startM: 880, endM: 1300 },
  { id: 'coast', name: 'The Storm Coast', startM: 1300, endM: 1800 },
  { id: 'edge', name: 'The Edge of the World', startM: 1800, endM: 2800 },
  { id: 'beyond', name: 'The Beyond', startM: 2800, endM: 4800 },
  // Appended 2026-11-16: authored for a mid-length slot of their band.
  { id: 'dunes', name: 'The Dune Sea', startM: 320, endM: 440 },
  { id: 'grove', name: 'The Mushroom Grove', startM: 880, endM: 1300 },
  { id: 'ridge', name: 'The Frost Ridge', startM: 650, endM: 880 },
  // Appended 2026-11-18.
  { id: 'ember', name: 'The Ember Foothills', startM: 880, endM: 1300 },
  // Appended 2026-11-19.
  { id: 'crystal', name: 'The Crystal Canyon', startM: 880, endM: 1300 },
  // Appended 2026-11-26 (zones5a).
  { id: 'reef', name: 'The Sunken Reef', startM: 880, endM: 1300 },
  { id: 'forge', name: 'The Clockwork Forge', startM: 880, endM: 1300 },
  // Appended 2026-11-25 (zones5b).
  { id: 'banquet', name: "The Giant's Banquet", startM: 880, endM: 1300 },
  { id: 'temple', name: 'The Vine Temple', startM: 440, endM: 650 },
] as const;

/** TIER_STARTS of the named slots and the Beyond's start (zones.ts). */
export const SLOT_STARTS = [0, 205, 320, 440, 650, 880, 1300, 1800, 2800] as const;
/** FIELD.sectionLength * FIELD.sections in src/shared/sim/tuning.ts. */
export const FIELD_LENGTH = 20000;
/**
 * The loop past the Edge (src/shared/sim/zones.ts LOOP): the strips are baked
 * for the first pass, one loop (the Beyond bridge and slots 1 to 7 again), and
 * a second bridge to BAKE_END; the game wraps the planes at LOOP_SEAM_M + k *
 * LOOP_PERIOD, inside both bridges, where the strips match.
 */
export const LOOP_START = 2800;
export const LOOP_BRIDGE = 605;
export const LOOP_PERIOD = 3200;
export const LOOP_SEAM_M = LOOP_START + LOOP_PERIOD + 300;
export const BAKE_END = LOOP_START + LOOP_PERIOD + 400;

export type ZoneId = (typeof ZONE_TABLE)[number]['id'];

type Band = { biomes: readonly ZoneId[]; steps: readonly number[] };

/** zones.ts BANDS_NEXT12: the walk of the days before ZONES6_SINCE. checkZoneTable() compares both with that file. */
export const BANDS_NEXT12: readonly Band[] = [
  { biomes: ['fields', 'village', 'wood', 'dunes'], steps: [1, 3] },
  { biomes: ['fen', 'moor', 'coast', 'grove', 'ridge', 'ember', 'crystal'], steps: [1, 2] },
];

/** The drama bands of zones.ts BANDS (the days from ZONES6_SINCE), with their cyclic steps. */
export const BANDS: readonly Band[] = [
  { biomes: ['fields', 'village', 'wood', 'dunes', 'temple'], steps: [1, 2] },
  { biomes: ['fen', 'moor', 'coast', 'grove', 'ridge', 'ember', 'crystal', 'reef', 'forge', 'banquet'], steps: [1, 3] },
];

/** zones.ts allOrders for one pair of bands: band A's order i mod |A| with band B's order (i + 3 floor(i / lcm)) mod |B|. */
function walk(bands: readonly Band[]): ZoneId[][] {
  const orders = (band: Band): ZoneId[][] =>
    band.steps.flatMap((r) => band.biomes.map((_, j) => [0, 1, 2].map((k): ZoneId => band.biomes[(j + k * r) % band.biomes.length] ?? 'fields')));
  const [a = [], b = []] = bands.map(orders);
  const gcd = (x: number, y: number): number => (y === 0 ? x : gcd(y, x % y));
  const lcm = (a.length * b.length) / gcd(a.length, b.length);
  return Array.from({ length: a.length * b.length }, (_, i): ZoneId[] => ['camp', ...(a[i % a.length] ?? []), ...(b[(i + 3 * Math.floor(i / lcm)) % b.length] ?? []), 'edge', 'beyond']);
}

/**
 * zones.ts bakedOrders: every order a day can have, each once. The zones6 walk's 200 first (so the review renders keep
 * its first order), then the next12 walk's orders it lacks (102 of 112), for the days before ZONES6_SINCE.
 */
export function allOrders(): ZoneId[][] {
  const seen = new Set<string>();
  return [...walk(BANDS), ...walk(BANDS_NEXT12)].filter((o) => !seen.has(orderKey(o)) && seen.add(orderKey(o)) !== undefined);
}

/** zones.ts orderKey: the shuffled middle biomes joined by commas. */
export function orderKey(order: readonly ZoneId[]): string {
  return order.slice(1, 7).join(',');
}

export function checkZoneTable(root: string): void {
  const src = readFileSync(`${root}/src/shared/sim/zones.ts`, 'utf8');
  const rows = [...src.matchAll(/\{ id: '(\w+)', name: (?:'([^']+)'|"([^"]+)") \}/g)].map((m) => ({ id: m[1], name: m[2] ?? m[3] }));
  const tiers = /TIER_STARTS: readonly number\[\] = \[([^\]]+)\]/.exec(src)?.[1]?.split(',').map((v) => Number(v.trim())) ?? [];
  const tuning = readFileSync(`${root}/src/shared/sim/tuning.ts`, 'utf8');
  const sections = Number(/sectionLength: (\d+),[\s\S]*?sections: (\d+),/.exec(tuning)?.[2] ?? 0);
  const bands = [...src.matchAll(/\{ biomes: \[([^\]]+)\], steps: \[([^\]]+)\] \}/g)].map((m) => `${m[1]}|${m[2]}`);
  const ok =
    bands.join('/') === [...BANDS_NEXT12, ...BANDS].map((b) => `${b.biomes.map((id) => `'${id}'`).join(', ')}|${b.steps.join(', ')}`).join('/') &&
    rows.length === ZONE_TABLE.length &&
    rows.every((r, i) => r.id === ZONE_TABLE[i]?.id && r.name === ZONE_TABLE[i]?.name) &&
    SLOT_STARTS.every((m, i) => tiers[i] === m) &&
    sections * 100 === FIELD_LENGTH;
  if (!ok) throw new Error(`art/zones/types.ts ZONE_TABLE, BANDS, SLOT_STARTS, or FIELD_LENGTH differs from src/shared/sim: ${JSON.stringify({ rows, bands, tiers, sections })}`);
}

export interface CloudArt {
  name: string;
  cv: Canvas;
  count: number;
  parallax: number;
  speed: number;
}

export interface LayerArt {
  name: string;
  cv: Canvas;
  parallax: number;
  /** Rows from the image bottom to the horizon or ground contact line. */
  baseline: number;
}

export interface PropArt {
  name: string;
  /** Frames side by side in the baked file. */
  frames: Canvas[];
  /** World positions in metres; one zones.json entry per position. */
  at: number[];
  parallax: number;
  baseline: number;
}

export interface ZoneArt {
  id: ZoneId;
  drama: number;
  sky: Canvas;
  /** Suggested palette colour for the high-sky bands above the sky picture. */
  skyHigh?: number;
  clouds: CloudArt[];
  layers: LayerArt[];
  ground: { cv: Canvas; topEdge: number };
  props: PropArt[];
  /** Tone for the preview character's ground shadow. */
  shadow: number;
}
