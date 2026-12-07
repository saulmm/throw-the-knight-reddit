/**
 * Sky bombs (tuning SKY): things worth hitting when the knight flies high.
 * A gull carrying a bomb, a spiky sky mine, and a storm cloud, each in its
 * own altitude band over the terrain profile. They are field objects like
 * the bombs (sorted by x, acting once per throw, in the replay); this file
 * places them and gives their slow bob. Pure: seeded by the day only.
 */
import { dailyRng, nextFloat, nextRange } from './rng';
import { profileHeight, type Terrain } from './terrain';
import { ALT_BANDS, DT, FIELD, HIGH_SKY, OBJECTS, RARE, RIDES, SKY } from './tuning';
import { rareGrade, rareKeep } from './forms';
import type { FieldObject, SkyKind, Stream } from './types';
import { tierAt } from './zones';

export const SKY_KINDS: readonly SkyKind[] = ['gull', 'mine', 'cloud', 'puff', 'geese', 'meteor'];

/** Placement order: highest band first. */
const PLACE_ORDER: readonly ('gull' | 'mine' | 'cloud')[] = ['cloud', 'mine', 'gull'];

/** The higher bands' things (HIGH_SKY), highest first. */
const HIGH_ORDER: readonly ('puff' | 'geese' | 'meteor')[] = ['meteor', 'geese', 'puff'];

export function isSkyKind(kind: string): kind is SkyKind {
  return kind === 'gull' || kind === 'mine' || kind === 'cloud' || kind === 'puff' || kind === 'geese' || kind === 'meteor';
}

/** The altitude bands (ALT_BANDS), low to high. */
export type AltBand = 'ground' | 'low' | 'clouds' | 'thin' | 'space';
export const ALT_BAND_ORDER: readonly AltBand[] = ['ground', 'low', 'clouds', 'thin', 'space'];

/** The band at a height over the terrain profile (m). */
export function altBandAt(alt: number): AltBand {
  return alt >= ALT_BANDS.space ? 'space' : alt >= ALT_BANDS.thin ? 'thin' : alt >= ALT_BANDS.clouds ? 'clouds' : alt >= ALT_BANDS.low ? 'low' : 'ground';
}

/** A sky kind's bob (SKY.bob or HIGH_SKY.bob). */
function bobOf(kind: SkyKind): { amp: number; period: number } {
  return kind === 'puff' || kind === 'geese' || kind === 'meteor' ? HIGH_SKY.bob[kind] : SKY.bob[kind];
}

export function isSky(o: FieldObject): boolean {
  return isSkyKind(o.kind);
}

/** The largest bob of any sky kind (m): the sim's object query reaches this much further. */
export const MAX_BOB = Math.max(...SKY_KINDS.map((k) => bobOf(k).amp));

/**
 * A smooth wave from -1 to 1 with period 1 in u, made of + and * only (the
 * server must reproduce it bit for bit): a triangle wave eased by smoothstep.
 */
export function smoothWave(u: number): number {
  const f = u - Math.floor(u);
  const tri = f < 0.5 ? 2 * f : 2 - 2 * f;
  return 2 * tri * tri * (3 - 2 * tri) - 1;
}

/** A sky bomb's height offset (m) from its rest position at a sim time in ticks (fractional ticks for drawing). 0 for other objects. */
export function skyOffset(o: FieldObject, tick: number): number {
  if (!isSkyKind(o.kind)) return 0;
  const b = bobOf(o.kind);
  return b.amp * smoothWave((tick * DT) / b.period + (o.phase ?? 0));
}

function halfHeight(kind: SkyKind): number {
  const o = OBJECTS[kind];
  return o.shape === 'circle' ? o.r : o.hh;
}

/**
 * The day's sky bombs. In each section from max(SKY.from, bandEnd +
 * RIDES.bandGap) to the last full section, each kind gets one with its
 * band's share (growing in the far zones), at a seeded x in the section
 * and a seeded height in its band. A sky bomb keeps SKY.gap along x from
 * every other sky bomb within SKY.gapY in height, and
 * SKY.clearX along x or SKY.clearY in height from every other object, so
 * there are no clusters and no blast reaches a second bomb. Heights are
 * over the terrain profile; the caller must not lift them again.
 */
export function generateSky(day: string, objects: readonly FieldObject[], terrain: Terrain, bandEnd: number, fieldLength: number): FieldObject[] {
  const rng = dailyRng(day, 'sky');
  const out: FieldObject[] = [];
  const from = Math.max(SKY.from, bandEnd + RIDES.bandGap);
  for (let s = 0; s * FIELD.sectionLength < fieldLength - FIELD.sectionLength; s++) {
    const start = s * FIELD.sectionLength;
    // The highest band first: it wins any clash on the gap, so there are more sky bombs higher up.
    for (const kind of PLACE_ORDER) {
      const band = SKY.bands[kind];
      // Every draw happens for every section and kind, so one section's outcome never shifts the next one's seeds.
      const roll = nextFloat(rng);
      const phase = nextFloat(rng);
      const tries: { x: number; h: number }[] = [];
      for (let t = 0; t < SKY.tries; t++) tries.push({ x: start + nextRange(rng, 4, FIELD.sectionLength - 4), h: nextRange(rng, band.minH, band.maxH) });
      const grow = 1 + SKY.growPerTier * Math.max(0, tierAt(start + FIELD.sectionLength / 2) - SKY.growFromTier);
      // Rare far items (RARE): sky bombs thin out far away too (part of the specials' thinning), and grow gold there.
      const mid = start + FIELD.sectionLength / 2;
      const keep = 1 - RARE.skyKeepWeight * (1 - rareKeep(tierAt(mid)));
      if (roll >= band.share * grow * keep) continue;
      for (const { x, h } of tries) {
        if (x < from) continue;
        const y = profileHeight(terrain, x) + h;
        if (out.some((o) => Math.abs(o.x - x) < SKY.gap && Math.abs(o.y - y) < SKY.gapY)) continue;
        if (objects.some((o) => Math.abs(o.x - x) < SKY.clearX && Math.abs(o.y - y) < SKY.clearY + halfHeight(kind))) continue;
        // Sky bombs are many far out: only past RARE.legendFrom do they turn gold, so gold stays special.
        const g = rareGrade(tierAt(x), x) >= 2 ? 1 : 0;
        out.push({ kind, x, y, owner: null, phase: Math.round(phase * 1000) / 1000, ...(g > 0 ? { grand: g } : {}) });
        break;
      }
    }
  }
  return out;
}

/**
 * The higher bands' things (HIGH_SKY): in each section from the sky bombs'
 * start, each kind gets one with its share, at a seeded x and a seeded
 * height in its band, with the same gaps as the sky bombs (SKY.gap, gapY,
 * clearX, clearY). Its own seed, so the older sky bombs keep their places.
 * Heights are over the terrain profile.
 */
export function generateHighSky(day: string, objects: readonly FieldObject[], terrain: Terrain, bandEnd: number, fieldLength: number): FieldObject[] {
  const rng = dailyRng(day, 'sky-high');
  const out: FieldObject[] = [];
  // The gap holds against the older sky bombs too.
  const older = objects.filter(isSky);
  const from = Math.max(SKY.from, bandEnd + RIDES.bandGap);
  for (let s = 0; s * FIELD.sectionLength < fieldLength - FIELD.sectionLength; s++) {
    const start = s * FIELD.sectionLength;
    for (const kind of HIGH_ORDER) {
      const band = HIGH_SKY[kind];
      // Every draw happens for every section and kind, so one outcome never shifts the next seeds.
      const roll = nextFloat(rng);
      const phase = nextFloat(rng);
      const tries: { x: number; h: number }[] = [];
      for (let t = 0; t < SKY.tries; t++) tries.push({ x: start + nextRange(rng, 4, FIELD.sectionLength - 4), h: nextRange(rng, band.minH, band.maxH) });
      if (roll >= band.share) continue;
      for (const { x, h } of tries) {
        if (x < from) continue;
        const y = profileHeight(terrain, x) + h;
        if (out.some((o) => Math.abs(o.x - x) < SKY.gap && Math.abs(o.y - y) < SKY.gapY)) continue;
        if (older.some((o) => Math.abs(o.x - x) < SKY.gap && Math.abs(o.y - y) < SKY.gapY)) continue;
        if (objects.some((o) => Math.abs(o.x - x) < SKY.clearX && Math.abs(o.y - y) < SKY.clearY + halfHeight(kind))) continue;
        out.push({ kind, x, y, owner: null, phase: Math.round(phase * 1000) / 1000 });
        break;
      }
    }
  }
  return out;
}

/**
 * The day's tail-wind streams in thin air (HIGH_SKY.streams): per section
 * from the sky bombs' start, one with its share, a seeded length and height
 * in its band. Streams never overlap along x. Sorted by x0.
 */
export function generateStreams(day: string, terrain: Terrain, bandEnd: number, fieldLength: number): Stream[] {
  const rng = dailyRng(day, 'sky-streams');
  const st = HIGH_SKY.streams;
  const out: Stream[] = [];
  const from = Math.max(SKY.from, bandEnd + RIDES.bandGap);
  let free = from;
  for (let s = 0; s * FIELD.sectionLength < fieldLength - FIELD.sectionLength; s++) {
    const start = s * FIELD.sectionLength;
    const roll = nextFloat(rng);
    const u = nextFloat(rng);
    const len = nextRange(rng, st.minLen, st.maxLen);
    const h = nextRange(rng, st.minH, st.maxH);
    if (roll >= st.share) continue;
    const x0 = Math.max(free, start + u * FIELD.sectionLength * 0.5);
    if (x0 < from) continue;
    const x1 = x0 + len;
    out.push({ x0, x1, y: profileHeight(terrain, (x0 + x1) / 2) + h });
    free = x1 + FIELD.sectionLength * 0.3;
  }
  return out;
}

/** The stream holding a point, or null: streams sorted by x0, a binary search. */
export function streamAt(streams: readonly Stream[] | undefined, x: number, y: number): Stream | null {
  if (streams === undefined || streams.length === 0) return null;
  let lo = 0;
  let hi = streams.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((streams[mid]?.x0 ?? 0) <= x) lo = mid;
    else hi = mid - 1;
  }
  const s = streams[lo];
  if (s === undefined || x < s.x0 || x > s.x1) return null;
  const d = y - s.y;
  return d <= HIGH_SKY.streams.half && d >= -HIGH_SKY.streams.half ? s : null;
}
