import { dailyRng, nextFloat, nextInt, nextRange, type RngState } from './rng';
import { generateTerrain, heightAt, profileHeight } from './terrain';
import { LURE, CREATURES, DRAGON, SKY_DRAGON, DT, FIELD, FIRST_DROP, OPENING, FLIER_RADIUS, GEMS, GLIDE_STARS, LAUNCH, POST_GOAL, INPUT_MAX, JACKPOT, KEG, LAVA, LOW_BOMBS, OBJECTS, RAIN, RIDES, SLICK, SPECIAL, STARS, THIN, TIER, VENT, MIRROR, WIND, BOOST_TARGETS, EARLY, MAX_INPUTS, MAX_TICKS } from './tuning';
import { EARLY_SINCE, TIER_STARTS, ZONES6_SINCE, dayZones, loopAt, tierAt } from './zones';
import { overridesOf, twistForDay, type TwistId } from './twist';
import { canPush, createState, step } from './sim';
import { dailyCast } from './fliers';
import { generateHighSky, generateSky, generateStreams, isSky } from './sky';
import { generateDragon } from './dragonRide';
import { generateCreatures } from './creatures';
import { generateComet, generateForms, rareGrade, rareKeep } from './forms';
import { objectBox, sharedArea, withZoneSpecials } from './specials';
import { generateHeroes } from './heroes';
import { hasIceLures, withIceLures } from './iceLure';
import type {
  Field,
  FieldObject,
  FlierId,
  Gem,
  Lava,
  Vent,
  Mirror,
  Slick,
  ObjectKind,
  PlaceableKind,
  PlacedObject,
  Star,
} from './types';

/** Players may place bombs only: the field holds bombs and nothing else. */
const PLACEABLE: readonly PlaceableKind[] = ['pot'];

export const FIELD_LENGTH = FIELD.sectionLength * FIELD.sections;

export function sectionOf(x: number): number {
  return Math.floor(x / FIELD.sectionLength);
}

/** Centre height that puts a ground object's bottom on y = 0. */
function groundY(kind: ObjectKind): number {
  const o = OBJECTS[kind];
  return o.shape === 'circle' ? o.r : o.hh;
}

function isPlaceableKind(kind: string): kind is PlaceableKind {
  return PLACEABLE.some((k) => k === kind);
}

/**
 * Returns null when the server may store this object for tomorrow's field,
 * or the reason it may not. Section 0 is closed to players.
 */
export function validatePlacement(p: PlacedObject): string | null {
  if (!isPlaceableKind(p.kind)) return `kind not placeable: ${String(p.kind)}`;
  if (!Number.isFinite(p.x)) return 'x is not finite';
  const s = sectionOf(p.x);
  if (s < 1 || s >= FIELD.sections)
    return `x outside the permitted sections: ${p.x}`;
  if (typeof p.owner !== 'string' || p.owner.length === 0)
    return 'owner is empty';
  return null;
}

function compareObjects(a: FieldObject, b: FieldObject): number {
  if (a.x !== b.x) return a.x - b.x;
  if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
  const ao = a.owner ?? '';
  const bo = b.owner ?? '';
  if (ao !== bo) return ao < bo ? -1 : 1;
  return a.y - b.y;
}

/**
 * A pot on the ground, or raised on a stand so a flying knight can hit it in
 * the air. Far zones raise more pots and turn some into powder kegs.
 */
function potAt(rng: RngState, x: number): FieldObject {
  const tier = tierAt(x);
  const roll = nextFloat(rng);
  const base =
    tier >= KEG.giantFromTier && roll < KEG.giantShare
      ? 'giantKeg'
      : tier >= KEG.fromTier && roll < KEG.giantShare + KEG.share
        ? 'keg'
        : 'pot';
  // Some plain bombs are specials: blue springs from SPECIAL.springFromTier, red rockets from SPECIAL.rocketFromTier.
  const special = nextFloat(rng);
  const spring = tier >= SPECIAL.springFromTier ? SPECIAL.springShare + SPECIAL.sharePerTier * (tier - SPECIAL.springFromTier) : 0;
  const rocket = tier >= SPECIAL.rocketFromTier ? SPECIAL.rocketShare + SPECIAL.sharePerTier * (tier - SPECIAL.rocketFromTier) : 0;
  const thin = SPECIAL.thinTiers.includes(tier) ? SPECIAL.thinScale : 1;
  const kind = base !== 'pot' ? base : special < spring * thin ? 'spring' : special < (spring + rocket) * thin ? 'rocket' : 'pot';
  // Hanging bombs: more of them, and higher, in later zones, so there is always something to aim a flap at.
  const raised = nextFloat(rng) < FIELD.potRaisedShare + TIER.raisedPerTier * tier;
  const top = Math.min(FIELD.potStandMax, FIELD.potStandMin + FIELD.potStandPerTier * (tier + 1));
  const stand = raised ? nextRange(rng, FIELD.potStandMin, top) : 0;
  return { kind, x, y: groundY(kind) + stand, owner: null };
}

/** Whether a section at x holds a single bomb (FIELD.loneShare, then the loop share). Draws from rng only where there is a share. */
function isLone(rng: RngState, x: number): boolean {
  const tier = tierAt(x);
  const share = FIELD.loneShare[tier] ?? Math.min(FIELD.loopLoneMax, FIELD.loopLone + FIELD.loopLonePerLoop * loopAt(x));
  return share > 0 && nextFloat(rng) < share;
}

function generateSection(
  rng: RngState,
  s: number,
  jackpotSection: number
): FieldObject[] {
  const start = s * FIELD.sectionLength;
  const lo = Math.max(start, FIELD.firstObjectX) + 2;
  const hi = start + FIELD.sectionLength - 2;
  const out: FieldObject[] = [];
  const landing = FIELD.landingSections.some((l) => l === s);

  // Required content first. A section with no room for it is a tuning bug, not bad luck.
  const potCount =
    s < FIELD.denseFromSection && !landing
      ? FIELD.potsSparse
      : Math.max(
          // A share of the sections in some tiers (FIELD.loneShare) hold a single bomb: crossing them takes good slams.
          isLone(rng, start + FIELD.sectionLength / 2) ? 1 : FIELD.potsSparse,
          nextInt(rng, FIELD.potsPerSectionMin, FIELD.potsPerSectionMax) - Math.floor(FIELD.potsDropPerTier * tierAt(start + FIELD.sectionLength / 2))
        ) + (landing ? FIELD.landingExtraPots : 0);
  // Even slots with jitter: neighbours in a section, and across section edges, stay at least potGap apart.
  const slot = (hi - lo) / potCount;
  // Section 0 holds only first-drop bombs (firstDropBombs), so its slots are never used.
  if (s !== 0 && slot < FIELD.potGap) throw new Error(`section ${s} is too short for ${potCount} pots`);
  for (let k = 0; k < (s === 0 ? 0 : potCount); k++) {
    const x = lo + (k + 0.5) * slot + (nextFloat(rng) - 0.5) * (slot - FIELD.potGap);
    out.push(potAt(rng, x));
  }
  if (s === jackpotSection) {
    // The golden bomb hangs midway between two neighbouring bombs of the section.
    const xs = out.map((o) => o.x).sort((p, q) => p - q);
    // Midway between two neighbouring bombs; beside a lone bomb, half a gap past it (or before it, if it is late).
    let x: number;
    if (xs.length >= 2) {
      const k = nextInt(rng, 0, xs.length - 2);
      x = ((xs[k] ?? lo) + (xs[k + 1] ?? hi)) / 2;
    } else {
      const only = xs[0] ?? (lo + hi) / 2;
      x = only + FIELD.potGap / 2 <= hi ? only + FIELD.potGap / 2 : only - FIELD.potGap / 2;
    }
    out.push({
      kind: 'jackpot',
      x,
      y: nextRange(rng, JACKPOT.minY, JACKPOT.maxY),
      owner: null,
    });
  }
  if (out.length > FIELD.maxGenerated) {
    throw new Error(
      `required content of section ${s} exceeds FIELD.maxGenerated`
    );
  }

  return out;
}

/**
 * Keeps at most FIELD.placedPerSection player objects per section. When a
 * section has too many, a shuffle seeded by the day picks the winners, so
 * every server instance picks the same ones whatever the input order.
 */
function selectPlaced(
  day: string,
  placed: readonly PlacedObject[]
): FieldObject[] {
  const bySection = new Map<number, FieldObject[]>();
  for (const p of placed) {
    const reason = validatePlacement(p);
    if (reason !== null) throw new Error(`invalid placed object: ${reason}`);
    const obj: FieldObject = {
      kind: p.kind,
      x: p.x,
      y: p.kind === 'dragon' ? DRAGON.placedY : groundY(p.kind),
      owner: p.owner,
    };
    const s = sectionOf(p.x);
    const list = bySection.get(s);
    if (list === undefined) bySection.set(s, [obj]);
    else list.push(obj);
  }

  const out: FieldObject[] = [];
  for (const [s, list] of bySection) {
    list.sort(compareObjects);
    if (list.length > FIELD.placedPerSection) {
      const rng = dailyRng(day, `placed/${s}`);
      for (let i = list.length - 1; i > 0; i--) {
        const j = nextInt(rng, 0, i);
        const tmp = list[i];
        const other = list[j];
        if (tmp === undefined || other === undefined)
          throw new Error('shuffle index out of range');
        list[i] = other;
        list[j] = tmp;
      }
    }
    out.push(...list.slice(0, FIELD.placedPerSection));
  }
  return out;
}

/** The field for one UTC day. The same day and the same placed objects always give the same field. */
/**
 * Star lines, seeded with the day, on real flight paths: for some bombs the
 * blast is simulated from a typical entry for that zone (or, for some lines,
 * a slam: a dive from above), on today's terrain and wind, and the stars sit
 * on the arc that follows, evenly in time from STARS.delay seconds after the
 * blast. A share of lines are "challenges", shifted up off the easy path.
 */
/**
 * Push gems: one every GEMS.spacingMin..spacingMax metres at a reachable
 * height (sparser in the far zones), plus reward gems high above some
 * spring bombs. Sorted by x.
 */
/** Slick patches: at most one per section, seeded, never before SLICK.from. Sorted by x0. */
function generateSlicks(day: string): Slick[] {
  const rng = dailyRng(day, 'slicks');
  const out: Slick[] = [];
  for (let s = 0; s < FIELD.sections; s++) {
    const start = s * FIELD.sectionLength;
    const roll = nextFloat(rng);
    const len = nextRange(rng, SLICK.minLen, SLICK.maxLen);
    const at = nextRange(rng, 0, FIELD.sectionLength - len);
    if (roll >= SLICK.share || start + at < SLICK.from) continue;
    out.push({ x0: start + at, x1: start + at + len });
  }
  return out;
}

/**
 * Dry stretches stay dry (SLICK.dryKeep): a patch reaching past the first dryKeep metres of a dry stretch (THIN) goes,
 * except a zone's first patch when it would leave the zone with none (user: visible slick patches per zone).
 */
function drySlicks(day: string, slicks: readonly Slick[]): Slick[] {
  const dry = dryStretches(day, FIELD_LENGTH);
  const deep = (p: Slick): boolean => dry.some(([a, b]) => p.x1 > a + SLICK.dryKeep && p.x0 < b);
  const out: Slick[] = [];
  for (const z of dayZones(day, FIELD_LENGTH)) {
    const inZone = slicks.filter((p) => p.x0 >= z.startM && p.x0 < z.endM);
    const kept = inZone.filter((p) => !deep(p));
    const first = inZone[0];
    out.push(...(kept.length === 0 && first !== undefined ? [first] : kept));
  }
  return out.sort((a, b) => a.x0 - b.x0);
}

/**
 * Lava lakes (LAVA): for each zone of the day past LAVA.from, a seeded roll
 * (tinted by the zone's biome) gives one pool of LAVA.minW..maxW metres in the
 * zone's middle. It moves forward LAVA.tryStep metres at a time until it is
 * LAVA.clear from every object that is not a sky bomb and from every slick
 * patch, on level ground (LAVA.maxRise); with no clear place the zone has none. Sorted by x0.
 */
function generateLavas(day: string, objects: readonly FieldObject[], slicks: readonly Slick[], terrain: Field['terrain'], all = false): Lava[] {
  const rng = dailyRng(day, 'lava');
  const more = dailyRng(day, 'lava-extra');
  const near = objects.filter((o) => !isSky(o)).map((o) => o.x);
  const out: Lava[] = [];
  /** A clear place for a pool of width w from x0 on (moving forward), before `end`; or undefined. */
  const place = (x: number, w: number, end: number): number | undefined => {
    // Level ground only: the pool is drawn flat, so it never tilts against a slope.
    const level = (x0: number): boolean => {
      const hs = [x0 - 1, x0, x0 + w / 2, x0 + w, x0 + w + 1].map((v) => profileHeight(terrain, v));
      return Math.max(...hs) - Math.min(...hs) <= LAVA.maxRise;
    };
    // Lava Day keeps less room (LAVA.dayClear): the Camp is busy, and every zone must have a pool.
    const room = all ? LAVA.dayClear : LAVA.clear;
    const clear = (x0: number): boolean =>
      level(x0) &&
      near.every((v) => v < x0 - room || v > x0 + w + room) &&
      slicks.every((p) => p.x1 < x0 - room || p.x0 > x0 + w + room) &&
      out.every((p) => p.x1 < x0 - room || p.x0 > x0 + w + room);
    let x0 = x;
    let k = 0;
    while (!clear(x0) && k < LAVA.tries) {
      x0 += LAVA.tryStep;
      k++;
    }
    return !clear(x0) || x0 > end - w ? undefined : x0;
  };
  for (const z of dayZones(day, FIELD_LENGTH)) {
    const look = LAVA.biomes[z.id] ?? { share: 1, scale: 1 };
    // Every roll is drawn for every zone, so one zone's result never moves another's.
    const roll = nextFloat(rng);
    const u = nextFloat(rng);
    const w = nextRange(rng, LAVA.minW, LAVA.maxW) * look.scale;
    const span = z.endM - z.startM;
    const lo = Math.max(z.startM + LAVA.placeMin * span, LAVA.from);
    const hi = z.startM + LAVA.placeMax * span - w;
    if ((all || roll < LAVA.share * look.share) && hi > lo && hi <= FIELD_LENGTH - FIELD.sectionLength) {
      // Lava Day (lavaAll): every zone has one; with no clear place in the middle, the first clear one from its start.
      let pw = w;
      let x0 = place(lo + u * (hi - lo), w, z.endM);
      // A small pool fits where a wide one finds no level ground (the dunes).
      for (const fw of all && x0 === undefined ? [w, LAVA.dayMinW] : []) {
        x0 = lavaDayPlace(z.startM, z.endM, fw, place);
        pw = fw;
        if (x0 !== undefined) break;
      }
      if (x0 !== undefined) out.push({ x0, x1: x0 + pw });
    }
    // More pools in a hot biome: one in each equal stretch of the zone's middle, from their own seed.
    const extra = look.extra ?? 0;
    for (let n = 0; n < extra; n++) {
      const eu = nextFloat(more);
      const ew = nextRange(more, LAVA.minW, LAVA.maxW) * look.scale;
      const a = Math.max(z.startM + (LAVA.placeMin + ((LAVA.placeMax - LAVA.placeMin) * n) / extra) * span, LAVA.from);
      const b = z.startM + (LAVA.placeMin + ((LAVA.placeMax - LAVA.placeMin) * (n + 1)) / extra) * span - ew;
      if (b <= a || b > FIELD_LENGTH - FIELD.sectionLength) continue;
      const x0 = place(a + eu * (b - a), ew, z.endM);
      if (x0 !== undefined) out.push({ x0, x1: x0 + ew });
    }
  }
  return out.sort((a, b) => a.x0 - b.x0);
}

/** Lava Day: the first clear place for a pool of width w in a zone, from its start (LAVA.from at the earliest), or undefined. */
function lavaDayPlace(start: number, end: number, w: number, place: (x: number, w: number, end: number) => number | undefined): number | undefined {
  for (let x = Math.max(start + 4, LAVA.from); x < end - w - 4; x += 3) {
    const at = place(x, w, end);
    if (at !== undefined) return at;
  }
  return undefined;
}

/**
 * Lava vents (VENT): VENT.biomes[biome] per zone of that biome past VENT.from,
 * each at a seeded place in its own stretch of the zone's middle, moved
 * forward VENT.tryStep metres at a time until it stands on near-level ground
 * (VENT.maxRise within VENT.footing m), VENT.clear from every object that is
 * not a sky bomb, VENT.lavaClear from lava, and clear of the other vents.
 * With no clear place it is left out. Its own seed. Sorted by x.
 */
export function generateVents(day: string, objects: readonly FieldObject[], lavas: readonly Lava[], terrain: Field['terrain']): Vent[] {
  const rng = dailyRng(day, 'vents');
  const near = objects.filter((o) => !isSky(o)).map((o) => o.x);
  const out: Vent[] = [];
  for (const z of dayZones(day, FIELD_LENGTH)) {
    const count = VENT.biomes[z.id] ?? 0;
    const span = z.endM - z.startM;
    for (let n = 0; n < count; n++) {
      const u = nextFloat(rng);
      const lo = Math.max(VENT.from, z.startM + (VENT.placeMin + ((VENT.placeMax - VENT.placeMin) * n) / count) * span);
      const hi = z.startM + (VENT.placeMin + ((VENT.placeMax - VENT.placeMin) * (n + 1)) / count) * span;
      if (hi <= lo || hi > FIELD_LENGTH - FIELD.sectionLength) continue;
      const fits = (at: number): boolean => {
        if (at > z.endM - VENT.clear) return false;
        const hs = [-VENT.footing, 0, VENT.footing].map((d) => profileHeight(terrain, at + d));
        if (Math.max(...hs) - Math.min(...hs) > VENT.maxRise) return false;
        if (near.some((g) => Math.abs(g - at) < VENT.clear)) return false;
        if (lavas.some((l) => at > l.x0 - VENT.lavaClear && at < l.x1 + VENT.lavaClear)) return false;
        return out.every((v) => Math.abs(v.x - at) >= VENT.clear * 2);
      };
      let x = lo + u * (hi - lo);
      let k = 0;
      while (!fits(x) && k < VENT.tries) {
        x += VENT.tryStep;
        k++;
      }
      if (fits(x)) out.push({ x });
    }
  }
  return out.sort((a, b) => a.x - b.x);
}

/**
 * Mirror crystals (MIRROR): MIRROR.biomes[biome] per zone of that biome past
 * MIRROR.from, each at a seeded place in its own stretch of the zone's middle,
 * moved forward MIRROR.tryStep metres at a time until it stands on near-level
 * ground, MIRROR.clear from every object that is not a sky bomb, from the
 * vents and the other mirrors, and MIRROR.lavaClear from lava. With no clear
 * place, or only in a dry stretch (`wet` false), it is left out. Its own seed. Sorted by x.
 */
export function generateMirrors(day: string, objects: readonly FieldObject[], lavas: readonly Lava[], vents: readonly Vent[], terrain: Field['terrain'], wet: (x: number) => boolean = () => true): Mirror[] {
  const rng = dailyRng(day, 'mirrors');
  const near = [...objects.filter((o) => !isSky(o)).map((o) => o.x), ...vents.map((v) => v.x)];
  const out: Mirror[] = [];
  for (const z of dayZones(day, FIELD_LENGTH)) {
    const count = MIRROR.biomes[z.id] ?? 0;
    const span = z.endM - z.startM;
    for (let n = 0; n < count; n++) {
      const u = nextFloat(rng);
      const lo = Math.max(MIRROR.from, z.startM + (MIRROR.placeMin + ((MIRROR.placeMax - MIRROR.placeMin) * n) / count) * span);
      const hi = z.startM + (MIRROR.placeMin + ((MIRROR.placeMax - MIRROR.placeMin) * (n + 1)) / count) * span;
      if (hi <= lo || hi > FIELD_LENGTH - FIELD.sectionLength) continue;
      const fits = (at: number): boolean => {
        if (at > z.endM - MIRROR.clear || !wet(at)) return false;
        const hs = [-MIRROR.footing, 0, MIRROR.footing].map((d) => profileHeight(terrain, at + d));
        if (Math.max(...hs) - Math.min(...hs) > MIRROR.maxRise) return false;
        if (near.some((g) => Math.abs(g - at) < MIRROR.clear)) return false;
        if (lavas.some((l) => at > l.x0 - MIRROR.lavaClear && at < l.x1 + MIRROR.lavaClear)) return false;
        return out.every((v) => Math.abs(v.x - at) >= MIRROR.clear * 2);
      };
      let x = lo + u * (hi - lo);
      let k = 0;
      while (!fits(x) && k < MIRROR.tries) {
        x += MIRROR.tryStep;
        k++;
      }
      if (fits(x)) out.push({ x });
    }
  }
  return out.sort((a, b) => a.x - b.x);
}

function generateGems(day: string, objects: readonly FieldObject[], terrain: Field['terrain']): Gem[] {
  const rng = dailyRng(day, 'gems');
  const out: Gem[] = [];
  let x = GEMS.from + nextRange(rng, 0, GEMS.spacingMin * 0.5);
  while (x < FIELD_LENGTH - 100) {
    out.push({ x, y: profileHeight(terrain, x) + nextRange(rng, GEMS.heightMin, GEMS.heightMax) });
    const far = tierAt(x) >= GEMS.farFromTier ? GEMS.farScale : 1;
    x += nextRange(rng, GEMS.spacingMin, GEMS.spacingMax) * far;
  }
  for (const o of objects) {
    if (o.kind !== 'spring' || nextFloat(rng) >= GEMS.springShare) continue;
    out.push({ x: o.x + 2, y: profileHeight(terrain, o.x) + GEMS.springHeight });
  }
  return out.sort((a, b) => a.x - b.x);
}

/**
 * The real paths after each object: skilled launches (STARS.sample grid, every
 * flier) flown passively on the finished field; for each object a sample
 * meets (a blast, a pad bounce, a cannon shot), the path that follows it, at
 * STARS.delay + k * STARS.spacing s after the hit, until the next object or
 * the ground. The first sample to give a full path wins. Keyed by object index.
 */
function samplePaths(field: Field, landings: number[]): Map<number, { x: number; y: number }[]> {
  const out = new Map<number, { x: number; y: number }[]>();
  const most = STARS.maxPerLine;
  const least = STARS.minPerLine;
  for (const flier of FLIER_IDS)
    for (const angle of STARS.sampleAngles)
      for (const power of STARS.samplePowers) {
        const s = createState({ day: field.day, flier, power, angle, inputs: [] }, field);
        let from = -1;
        let tick0 = 0;
        let path: { x: number; y: number }[] = [];
        const close = (): void => {
          if (from >= 0 && path.length >= least && !out.has(from)) out.set(from, path);
          from = -1;
          path = [];
        };
        while (!s.atRest) {
          const n0 = s.events.length;
          step(s, { input: null });
          for (const e of s.events.slice(n0)) {
            const hit = e.type === 'blast' || e.type === 'padBounce' || e.type === 'cannonFire' ? e.object : -1;
            if (hit >= 0) {
              close();
              from = hit;
              tick0 = s.tick;
            } else if (e.type === 'groundHit') {
              close();
              landings.push(e.x);
            }
          }
          if (from >= 0 && !out.has(from)) {
            const since = (s.tick - tick0) * DT;
            if (since >= STARS.delay + path.length * STARS.spacing) path.push({ x: s.x, y: s.y });
            if (path.length >= most) close();
          } else if (from >= 0) from = -1;
        }
        close();
      }
  return out;
}

function generateStars(day: string, wind: number, objects: readonly FieldObject[], terrain: Field['terrain'], slicks: Field['slicks'], lavas: Lava[], twist: TwistId | undefined, landings: number[]): Star[] {
  const rng = dailyRng(day, 'stars');
  const field: Field = { day, wind, length: FIELD_LENGTH, objects: [...objects], terrain, stars: [], gems: [], slicks, lavas, ...(twist === undefined ? {} : { twist }) };
  const real = samplePaths(field, landings);
  const stars: Star[] = [];
  let line = 0;
  objects.forEach((bomb, index) => {
    const isBombKind = bomb.kind === 'pot' || bomb.kind === 'keg' || bomb.kind === 'giantKeg';
    const path = real.get(index);
    if (!isBombKind && path === undefined) return;
    if (nextFloat(rng) >= STARS.lineShare) return;
    const slam = nextFloat(rng) < STARS.slamShare;
    const challenge = nextFloat(rng) < STARS.challengeShare;
    const n = nextInt(rng, STARS.minPerLine, STARS.maxPerLine);
    // Along the path real throws take after this object when there is one; else after a typical entry.
    const arc = path !== undefined ? path.slice(0, n) : blastArc(day, wind, bomb, terrain, slam, n, twist);
    if (arc === null) return;
    const lift = challenge && path === undefined ? nextRange(rng, STARS.challengeLift * 0.6, STARS.challengeLift) : 0;
    arc.forEach((p, k) => stars.push({ x: p.x, y: p.y + lift, line, index: k, lineSize: arc.length }));
    line++;
  });
  // The climb line (review 7, R7-5: the first climb was empty sky): along the rise of a good launch.
  const climb = climbArc(field);
  climb.forEach((p, k) => stars.push({ x: p.x, y: p.y, line, index: k, lineSize: climb.length, climb: true }));
  return stars.sort((p, q) => p.x - q.x);
}

/**
 * The rise of a good launch (STARS.climb*: climbPower at climbAngle, the middle of the usual gold band): points from
 * climbFrom s, climbSpacing s apart, until the apex, the first thing it meets, or climbCount points; none when fewer
 * than STARS.minPerLine fit.
 */
function climbArc(field: Field): { x: number; y: number }[] {
  const s = createState({ day: field.day, flier: 'balanced', power: STARS.climbPower, angle: STARS.climbAngle, inputs: [] }, field);
  s.drive = 1;
  const out: { x: number; y: number }[] = [];
  for (let t = 0; t < 600 && !s.atRest && out.length < STARS.climbCount; t++) {
    const n0 = s.events.length;
    step(s, { input: null });
    if (s.events.length > n0 && s.events.slice(n0).some((e) => e.type !== 'launch')) break;
    if (s.vy <= 0) break;
    const since = s.tick * DT;
    if (since >= STARS.climbFrom + out.length * STARS.climbSpacing) out.push({ x: s.x, y: s.y });
  }
  return out.length >= STARS.minPerLine ? out : [];
}

/** The flier's path after a blast at `bomb` from a typical entry: n points from STARS.delay s, STARS.spacing s apart. */
function blastArc(day: string, wind: number, bomb: FieldObject, terrain: Field['terrain'], slam: boolean, n: number, twist: TwistId | undefined): { x: number; y: number }[] | null {
  const field: Field = { day, wind, length: FIELD_LENGTH, objects: [bomb], terrain, stars: [], gems: [], slicks: [], ...(twist === undefined ? {} : { twist }) };
  const s = createState({ day, flier: 'balanced', power: 0, angle: 0, inputs: [] }, field);
  // A placed arrival, not a launch: full drive (tuning DRIVE), as a good throw has.
  s.drive = 1;
  const tier = tierAt(bomb.x);
  // A mid-speed arrival at a mid angle, from up and behind; a slam comes steeper and faster from higher.
  const speed = slam ? STARS.slamEntrySpeed : STARS.entrySpeed + STARS.entryPerTier * tier;
  const dirX = slam ? 0.45 : 0.85;
  const dirY = slam ? -0.89 : -0.53;
  s.x = bomb.x - dirX * 6;
  s.y = bomb.y - dirY * 6;
  s.vx = speed * dirX;
  s.vy = speed * dirY;
  s.diving = slam;
  let blastTick = -1;
  const out: { x: number; y: number }[] = [];
  for (let t = 0; t < 600 && !s.atRest; t++) {
    step(s, { input: null });
    if (blastTick < 0 && s.events.some((e) => e.type === 'blast')) blastTick = s.tick;
    if (blastTick < 0) continue;
    const since = (s.tick - blastTick) * DT;
    const k = out.length;
    if (since >= STARS.delay + k * STARS.spacing) out.push({ x: s.x, y: s.y });
    if (out.length === n) return out;
    if (s.grounded) break;
  }
  return out.length >= STARS.minPerLine ? out : null;
}

const FLIER_IDS: readonly FlierId[] = ['balanced', 'heavy', 'light'];

/** One sampled first descent: the flier's height and path slope at each whole metre from x0, and its weight. */
type DropPath = { x0: number; ys: number[]; ms: number[]; pre: number; w: number };

/**
 * Flies one launch on the day's empty terrain: its path from the launch to
 * FIRST_DROP.afterSeconds after the first ground contact, sampled at each
 * whole metre. `pre` counts the samples before the contact.
 */
function samplePath(day: string, field: Field, flier: FlierId, power: number, angle: number, w: number, maxX: number): DropPath {
  const s = createState({ day, flier, power, angle, inputs: [] }, field);
  // The layout follows the launches at full drive (tuning DRIVE): a weak launch's lower bounces never move the bombs.
  s.drive = 1;
  const x0 = Math.ceil(s.x);
  const ys: number[] = [];
  const ms: number[] = [];
  let pre = -1;
  let contact = -1;
  const afterTicks = Math.round(FIRST_DROP.afterSeconds / DT);
  while (!s.atRest && s.x < maxX + 2) {
    const px = s.x;
    const py = s.y;
    const wasAir = !s.grounded;
    step(s, { input: null });
    // A path that stops going forward ends the sample: heights by x need x to grow.
    if (s.x <= px) break;
    const m = (s.y - py) / (s.x - px);
    for (let xi = x0 + ys.length; xi <= s.x; xi++) {
      ys.push(py + m * (xi - px));
      ms.push(m);
    }
    if (contact < 0 && wasAir && s.y <= heightAt(field.terrain, s.craters, s.x) + FLIER_RADIUS + 1e-9) {
      contact = s.tick;
      pre = ys.length;
    }
    if (contact >= 0 && s.tick - contact > afterTicks) break;
  }
  return { x0, ys, ms, pre: pre < 0 ? ys.length : pre, w };
}

const dropCache = new Map<string, { bombs: FieldObject[]; aim: number }>();

/**
 * Bombs where the day's first descents come down (see FIRST_DROP). Plain
 * pots, at least FIELD.potGap apart, sorted by x, with heights above flat
 * ground: the caller lifts them onto the terrain. The first one sits on the
 * ground in the opening window. Pure: the same day always gives the same
 * bombs, so the result is cached by day.
 */
export function firstDropBombs(day: string, wind: number, terrain: Field['terrain'], slicks: Field['slicks'], twist?: TwistId): FieldObject[] {
  const key = `${day}/${wind}/${twist ?? ''}`;
  const hit = dropCache.get(key);
  if (hit !== undefined) return hit.bombs.map((o) => ({ ...o }));
  const field: Field = { day, wind, length: FIELD_LENGTH, objects: [], terrain, stars: [], gems: [], slicks, ...(twist === undefined ? {} : { twist }) };
  // A twist that carries throws further (lower gravity, a tailwind) moves the landing band out with them.
  const tw = overridesOf(twist, day);
  const maxX = Math.round(FIRST_DROP.maxX / tw.gravityScale + FIRST_DROP.windReach * tw.windAdd);
  const paths: DropPath[] = [];
  const grid = (lo: number, hi: number, n: number, k: number): number => Math.round(lo + ((hi - lo) * k) / Math.max(1, n - 1));
  const full = FIRST_DROP.angles * FIRST_DROP.powers;
  const good = FLIER_IDS.length * FIRST_DROP.goodAngles * FIRST_DROP.goodPowers;
  // One flier per cell of the full grid, in turn: the three fliers cover it between them at a third of the cost.
  // The small grid of good aims flies every flier.
  const flier = (a: number, p: number): FlierId => FLIER_IDS[(a + p) % FLIER_IDS.length] ?? 'balanced';
  for (let a = 0; a < FIRST_DROP.angles; a++)
    for (let p = 0; p < FIRST_DROP.powers; p++)
      paths.push(samplePath(day, field, flier(a, p), grid(0, INPUT_MAX, FIRST_DROP.powers, p), grid(0, INPUT_MAX, FIRST_DROP.angles, a), 1 / full, maxX));
  for (const f of FLIER_IDS)
    for (let a = 0; a < FIRST_DROP.goodAngles; a++)
      for (let p = 0; p < FIRST_DROP.goodPowers; p++)
        paths.push(samplePath(day, field, f, grid(FIRST_DROP.goodPower[0], FIRST_DROP.goodPower[1], FIRST_DROP.goodPowers, p), grid(FIRST_DROP.goodAngle[0], FIRST_DROP.goodAngle[1], FIRST_DROP.goodAngles, a), FIRST_DROP.goodWeight / good, maxX));

  // Candidates: each metre, on the ground or on a low stand.
  const stands = [0];
  for (let h = FIRST_DROP.standMin; h <= FIRST_DROP.standMax; h++) stands.push(h);
  const rng = dailyRng(day, 'first-drop');
  const cands: { x: number; stand: number; y: number; noise: number }[] = [];
  for (let x = FIRST_DROP.firstMin; x <= maxX; x++)
    for (const stand of stands)
      cands.push({ x, stand, y: profileHeight(terrain, x) + groundY('pot') + stand, noise: 1 + FIRST_DROP.jitter * (2 * nextFloat(rng) - 1) });

  // Which paths each candidate meets, and with what weight: full while falling before the first contact
  // (a bomb met on the way up is not the first drop), afterWeight on the ground after it.
  const metBy: { path: number; w: number }[][] = cands.map(() => []);
  const x0 = FIRST_DROP.firstMin;
  paths.forEach((path, k) => {
    for (let i = Math.max(0, x0 - path.x0); i < path.ys.length; i++) {
      const x = path.x0 + i;
      if (x > maxX) break;
      const py = path.ys[i] ?? 0;
      const m = path.ms[i] ?? 0;
      const w = i >= path.pre ? path.w * FIRST_DROP.afterWeight : m <= 0 ? path.w : 0;
      if (w === 0) continue;
      const norm = Math.sqrt(1 + m * m);
      for (let j = 0; j < stands.length; j++) {
        const c = (x - x0) * stands.length + j;
        const cand = cands[c];
        if (cand !== undefined && Math.abs(py - cand.y) / norm < FIRST_DROP.reach) metBy[c]?.push({ path: k, w });
      }
    }
  });

  const met = paths.map(() => 0);
  const shiftRng = dailyRng(day, 'first-drop-shift');
  const gainOf = (c: number): number => {
    let gain = 0;
    for (const e of metBy[c] ?? []) gain += Math.max(0, e.w - (met[e.path] ?? 0));
    return gain;
  };
  /** The candidate at the pick's x plus a seeded shift (kept in the band and clear of the others), on its best stand. */
  const shifted = (c: number): number => {
    const from = cands[c];
    const dx = nextInt(shiftRng, -FIRST_DROP.shift, FIRST_DROP.shift);
    if (from === undefined) return c;
    const x = from.x + dx;
    if (x < FIRST_DROP.firstMin || x > maxX || out.some((o) => Math.abs(o.x - x) < FIELD.potGap)) return c;
    let best = c;
    let bestGain = -1;
    for (let j = 0; j < stands.length; j++) {
      const k = (x - FIRST_DROP.firstMin) * stands.length + j;
      const g = gainOf(k);
      if (g > bestGain) {
        bestGain = g;
        best = k;
      }
    }
    return best;
  };
  const out: FieldObject[] = [];
  const total = 1 + FIRST_DROP.goodWeight;
  // Good aims meet the aim bomb in the air before they first touch the ground (full-weight meetings of the good grid).
  // Per flier, only the longest run of neighbouring good angles counts: the gold band is one unbroken stretch of the sweep.
  const perFlier = FIRST_DROP.goodAngles * FIRST_DROP.goodPowers;
  const aimGain = (c: number): number => {
    const hit = new Set<number>();
    for (const e of metBy[c] ?? []) if (e.path >= full && e.w === paths[e.path]?.w) hit.add(e.path - full);
    let gain = 0;
    for (let f = 0; f < FLIER_IDS.length; f++) {
      let run = 0;
      let best = 0;
      for (let a = 0; a < FIRST_DROP.goodAngles; a++) {
        let any = false;
        for (let p = 0; p < FIRST_DROP.goodPowers; p++) any ||= hit.has(f * perFlier + a * FIRST_DROP.goodPowers + p);
        run = any ? run + 1 : 0;
        best = Math.max(best, run);
      }
      gain += best;
    }
    return (gain * FIRST_DROP.goodWeight) / good;
  };
  let aim = -1;
  // The first bomb sits on the ground in the opening window; the second is the aim bomb, where good aims come down.
  for (let b = 0; b < FIRST_DROP.bombs; b++) {
    let best = -1;
    let bestScore = 0;
    let bestGain = 0;
    for (let c = 0; c < cands.length; c++) {
      const cand = cands[c];
      if (cand === undefined || (b === 0 && (cand.x > FIRST_DROP.firstMax || cand.stand !== 0)) || out.some((o) => Math.abs(o.x - cand.x) < FIELD.potGap)) continue;
      const gain = b === 1 ? aimGain(c) : gainOf(c);
      if (gain * cand.noise > bestScore) {
        bestScore = gain * cand.noise;
        bestGain = gain;
        best = c;
      }
    }
    if (cands[best] === undefined || (b > 1 && bestGain < FIRST_DROP.minGain * total)) break;
    // Daily variety: a later bomb moves by up to FIRST_DROP.shift metres, seeded, to the best stand there.
    // The aim bomb stays where the good aims meet it.
    if (b > 1) best = shifted(best);
    const pick = cands[best];
    if (pick === undefined) break;
    for (const e of metBy[best] ?? []) met[e.path] = Math.max(met[e.path] ?? 0, e.w);
    out.push({ kind: 'pot', x: pick.x, y: groundY('pot') + pick.stand, owner: null });
    if (b === 1) aim = pick.x;
  }
  out.sort((p, q) => p.x - q.x);
  if (dropCache.size > 64) dropCache.clear();
  dropCache.set(key, { bombs: out.map((o) => ({ ...o })), aim });
  return out;
}

/**
 * The x of the day's aim bomb: the first-drop bomb that good launches meet
 * in the air. The gold angle band of the aim (aim.ts perfectAngleBand)
 * aims at it. -1 when the band has none.
 */
export function firstDropAim(day: string, wind: number, terrain: Field['terrain'], slicks: Field['slicks'], twist?: TwistId): number {
  firstDropBombs(day, wind, terrain, slicks, twist);
  return dropCache.get(`${day}/${wind}/${twist ?? ''}`)?.aim ?? -1;
}

/**
 * The opening's low net (OPENING): ground bombs every gapMin..gapMax metres
 * through the first landing band, clear of the first-drop bombs. Heights
 * above flat ground; the caller lifts them.
 */
function openingNet(day: string, drop: readonly FieldObject[]): FieldObject[] {
  const rng = dailyRng(day, 'opening');
  const out: FieldObject[] = [];
  let x = OPENING.groundFrom + nextRange(rng, 0, OPENING.gapMax - OPENING.gapMin);
  for (; x <= OPENING.groundTo; x += nextRange(rng, OPENING.gapMin, OPENING.gapMax)) {
    let at = Math.round(x);
    // Too close to a first-drop bomb: the net steps on to just past it (that bomb takes this step's place).
    const d = drop.find((b) => Math.abs(b.x - at) < OPENING.clear);
    if (d !== undefined) {
      x = d.x + OPENING.clear;
      at = Math.round(x);
      if (at > OPENING.groundTo || drop.some((b) => Math.abs(b.x - at) < OPENING.clear)) continue;
    }
    if (out.some((o) => at - o.x < OPENING.gapMin)) continue;
    out.push({ kind: 'pot', x: at, y: groundY('pot'), owner: null });
  }
  return out;
}

const climbCache = new Map<string, FieldObject | null>();

/**
 * The opening's high net (OPENING): one gull where the climbs of steep
 * launches pass most often, x in climbX and climbH metres over the profile.
 * A grid of steep angles and all powers, every flier, with no objects in
 * the way; a candidate scores each climb that passes within 2 m of it.
 */
function climbGull(day: string, empty: Field): FieldObject | null {
  const key = `${day}/${empty.wind}/${empty.twist ?? ''}`;
  const have = climbCache.get(key);
  if (have !== undefined) return have === null ? null : { ...have };
  const [x0, x1] = OPENING.climbX;
  const [h0, h1] = OPENING.climbH;
  const score: number[] = [];
  for (let x = x0; x <= x1; x++) for (let h = h0; h <= h1; h++) score.push(0);
  for (const flier of FLIER_IDS)
    for (let angle = OPENING.steepAngles[0]; angle <= OPENING.steepAngles[1]; angle += 50)
      for (let power = 300; power <= INPUT_MAX; power += 100) {
        const s = createState({ day, flier, power, angle, inputs: [] }, empty);
        let lastX = Math.floor(s.x);
        while (s.x <= x1 + 1 && s.vy > 0 && !s.atRest) {
          step(s, { input: null });
          const xi = Math.floor(s.x);
          if (xi === lastX || xi < x0 || xi > x1) continue;
          lastX = xi;
          const up = s.y - profileHeight(empty.terrain, xi);
          for (let h = Math.max(h0, Math.ceil(up - 2)); h <= Math.min(h1, Math.floor(up + 2)); h++) score[(xi - x0) * (h1 - h0 + 1) + (h - h0)]! += 1;
        }
      }
  const rng = dailyRng(day, 'opening-climb');
  let best = -1;
  let bestScore = 0;
  for (let i = 0; i < score.length; i++) {
    const v = (score[i] ?? 0) * (1 + 0.05 * nextFloat(rng));
    if (v > bestScore) {
      bestScore = v;
      best = i;
    }
  }
  let out: FieldObject | null = null;
  if (best >= 0) {
    const x = x0 + Math.floor(best / (h1 - h0 + 1));
    const h = h0 + (best % (h1 - h0 + 1));
    out = { kind: 'gull', x, y: profileHeight(empty.terrain, x) + h, owner: null, phase: nextFloat(rng) };
  }
  if (climbCache.size > 64) climbCache.clear();
  climbCache.set(key, out);
  return out === null ? null : { ...out };
}

/**
 * The glide trails (GLIDE_STARS): in each dry stretch, from GLIDE_STARS.from m in to its end, perPost stars evenly
 * spaced between each two distance posts, just over the ground; none within GLIDE_STARS.clear m of an object that is
 * not a sky bomb. One line per stretch, numbered from firstLine; a trail star never completes a line (sim.ts).
 */
function glideStars(dry: readonly [number, number][], objects: readonly FieldObject[], terrain: Field['terrain'], firstLine: number): Star[] {
  const out: Star[] = [];
  const beat = POST_GOAL.every / (GLIDE_STARS.perPost + 1);
  const low = objects.filter((o) => !isSky(o)).map((o) => o.x).sort((p, q) => p - q);
  // The first object at or after x - clear (low is sorted): a star is clear when that one is clear of it too.
  const clearOf = (x: number): boolean => {
    let lo = 0;
    let hi = low.length;
    while (lo < hi) {
      const m = (lo + hi) >>> 1;
      if ((low[m] ?? 0) < x - GLIDE_STARS.clear) lo = m + 1;
      else hi = m;
    }
    const ox = low[lo];
    return ox === undefined || ox - x >= GLIDE_STARS.clear;
  };
  let line = firstLine;
  for (const [a, b] of dry) {
    const xs: number[] = [];
    for (let k = Math.ceil((a + GLIDE_STARS.from - LAUNCH.x) / beat); LAUNCH.x + k * beat <= b; k++) {
      // Every (perPost + 1)th beat is a post: the run of stars ends there.
      if (k % (GLIDE_STARS.perPost + 1) === 0) continue;
      const x = LAUNCH.x + k * beat;
      if (clearOf(x)) xs.push(x);
    }
    xs.forEach((x, index) => out.push({ x, y: profileHeight(terrain, x) + GLIDE_STARS.lift, line, index, lineSize: xs.length, ground: true }));
    line++;
  }
  return out;
}

/** The dry stretches of a day (THIN), as [x0, x1] pairs in metres, sorted. Their own seed: nothing else moves. */
export function dryStretches(day: string, length: number): [number, number][] {
  const rng = dailyRng(day, 'dry');
  const out: [number, number][] = [];
  let x = THIN.from;
  for (;;) {
    x += nextRange(rng, THIN.everyMin, THIN.everyMax);
    if (x >= length) return out;
    const gap = (THIN.gapBase + (THIN.gapPerKm * (x - THIN.from)) / 1000) * (1 + THIN.loopGrow * loopAt(x));
    out.push([x, Math.min(length, x + gap)]);
    x += gap;
  }
}

/**
 * Whether a dry stretch clears this object: the generated ground bombs and sky bombs. Players' bombs, the rides (one
 * per zone), gold and pickups stay.
 */
function drySweeps(o: FieldObject): boolean {
  // Every generated launcher, not only bombs (2026-11-19: with the long soft glide, a ride, spring or rocket in a dry
  // stretch always caught the slide and the throw skipped on for minutes). Players' bombs and the golden bomb stay.
  return o.owner === null && o.kind !== 'jackpot';
}

/**
 * Bombs on the landings of early boosts (BOOST_TARGETS): the reference good launches flown with one push at each of
 * BOOST_TARGETS.at seconds; where such a path first touches the ground with no bomb within clear m, a plain bomb stands
 * there (on the ground), so a boost from a good aim leads somewhere. Their own rule; the day's field stays seeded.
 */
function boostTargets(day: string, wind: number, objects: readonly FieldObject[], terrain: Field['terrain'], slicks: Field['slicks'], twist: TwistId | undefined, kind: 'pot' | 'keg' | 'giantKeg'): FieldObject[] {
  const field: Field = { day, wind, length: FIELD_LENGTH, objects: [...objects], terrain, stars: [], gems: [], slicks, ...(twist === undefined ? {} : { twist }) };
  const out: FieldObject[] = [];
  for (const at of BOOST_TARGETS.at)
    for (const angle of BOOST_TARGETS.angles) {
      const flap = Math.round(at / DT);
      const s = createState({ day, flier: 'balanced', power: BOOST_TARGETS.power, angle, inputs: [] }, field);
      s.drive = 1;
      let pushed = false;
      let hit = false;
      while (!s.atRest && s.tick < flap + 600) {
        const n = s.events.length;
        step(s, { input: s.tick + 1 === flap ? 'flap' : null });
        const ev = s.events.slice(n);
        if (ev.some((e) => e.type === 'tap')) pushed = true;
        if (pushed && ev.some((e) => e.type === 'blast' || e.type === 'jackpot')) {
          hit = true;
          break;
        }
        if (pushed && ev.some((e) => e.type === 'groundHit')) break;
      }
      if (!pushed || hit || s.atRest) continue;
      const x = s.x + BOOST_TARGETS.ahead;
      // The field's own rules: no bomb within potGap (no blast reaches another), no ride within RIDES.clear.
      const ride = (o: FieldObject): boolean => o.kind === 'cannon' || o.kind === 'pad' || o.kind === 'cluster';
      const near = [...objects, ...out].some((o) => Math.abs(o.x - x) < (ride(o) ? RIDES.clear : isBomb(o) || isSky(o) ? FIELD.potGap : FIELD.minGap));
      if (near || x < FIRST_DROP.firstMin) continue;
      out.push({ kind, x, y: profileHeight(terrain, x) + groundY(kind), owner: null });
    }
  return out;
}

/** Bombs that the gap rule covers: no two closer than FIELD.potGap. */
function isBomb(o: FieldObject): boolean {
  return o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg' || o.kind === 'rocket' || o.kind === 'spring';
}

/**
 * The day's field. `twist` is the day's own twist; sim-report and the tests
 * pass another (or null) to compare the same day with and without it.
 */
export function generateField(
  day: string,
  placed: readonly PlacedObject[] = [],
  twistId: TwistId | null = twistForDay(day)?.id ?? null
): Field {
  const rng = dailyRng(day, 'field');
  const windSteps = Math.floor((2 * WIND.max) / WIND.step);
  // The twist has its own seed stream: a day without one keeps the same field.
  const twist = twistId ?? undefined;
  const tw = overridesOf(twist, day);
  const wind = -WIND.max + nextInt(rng, 0, windSteps) * WIND.step + tw.windAdd;
  const jackpotSection = nextInt(rng, JACKPOT.minSection, JACKPOT.maxSection);

  const terrain = generateTerrain(day);
  const slicks = tw.slickAll ? [{ x0: 0, x1: FIELD_LENGTH }] : drySlicks(day, generateSlicks(day));
  const drop = firstDropBombs(day, wind, terrain, slicks, twist);
  const opening = [...drop, ...openingNet(day, drop)].sort((p, q) => p.x - q.x);
  let objects: FieldObject[] = [...opening];
  for (let s = 0; s < FIELD.sections; s++) {
    // Generated bombs give way to the opening bombs: the gap rule holds across both.
    const near = (o: FieldObject): boolean => isBomb(o) && opening.some((d) => Math.abs(d.x - o.x) < FIELD.potGap);
    objects.push(...generateSection(rng, s, jackpotSection).filter((o) => !near(o)));
  }
  if (tw.giantOnly) objects = giantDay(day, objects, drop, tw.bombShare, tw.theme ? firstDropAim(day, wind, terrain, slicks, twist) : null);
  else if (tw.bombShare < 1) objects = thinFar(day, objects, tw.bombShare);
  const rain = tw.rainPerSection > 0 ? bombRain(day, objects, tw.rainPerSection, tw.rainY ?? [RAIN.minY, RAIN.maxY]) : [];
  objects.push(...rain);
  // Bomb Rain's bombs stay in the dry stretches up to RAIN.dryKeepTo: the twist is clearly more bombs on every day.
  const rainXs = new Set(rain.filter((o) => o.x <= RAIN.dryKeepTo).map((o) => o.x));
  objects = withRides(day, objects, firstDropEnd(twist, day));
  // Giant Bomb Day's plain bombs are giants; a giant day before the themes had big ones (LEGACY_TWISTS).
  const plainKind = tw.giantOnly ? (tw.theme ? 'giantKeg' : 'keg') : 'pot';
  objects = lowBombs(day, objects, plainKind);
  objects.push(...selectPlaced(day, placed));
  objects.sort(compareObjects);
  // Objects were placed on flat ground; the terrain lifts each one onto the surface under it.
  for (const o of objects) o.y += profileHeight(terrain, o.x);
  // Targets for early boosts (REVIEW-8, R8-2): where a good aim boosted at BOOST_TARGETS.at seconds first lands.
  objects.push(...boostTargets(day, wind, objects, terrain, slicks, twist, plainKind));
  objects.sort(compareObjects);
  // Sky bombs hang in altitude bands over the profile (already lifted), clear of every other object.
  objects.push(...generateSky(day, objects, terrain, firstDropEnd(twist, day), FIELD_LENGTH));
  // The opening's high net: one gull on the climb of steep launches.
  // Moon Day's arcs climb over the gull's band (OPENING.climbH): its gull hangs where a plain day's climbs pass.
  const climb = climbGull(day, { day, wind, length: FIELD_LENGTH, objects: [], terrain, stars: [], gems: [], slicks, ...(twist === undefined || (tw.theme && tw.gravityScale !== 1) ? {} : { twist }) });
  if (climb !== null) objects.push(climb);
  // The field runs dry with distance (THIN): long chains end in the empty stretches, not on a clock.
  const dry = dryStretches(day, FIELD_LENGTH);
  objects = objects.filter((o) => !drySweeps(o) || (o.kind === 'pot' && rainXs.has(o.x)) || !dry.some(([a, b]) => o.x >= a && o.x <= b));
  // Each dry stretch keeps one ground bomb a little way in (LURE): a slow glide that just reaches it is a SAVE!, one that
  // stops short meets the laughing bomb. The glide's other goal is the next distance post (sim.ts post passes).
  const lureRng = dailyRng(day, 'lure');
  const iceLures = hasIceLures({ day, ...(twist === undefined ? {} : { twist }) });
  for (const [a, b] of dry) {
    // Deep enough that a passive glide falls short and a well-timed BOOST reaches it (the boost pays across a stretch).
    const lx = a + Math.max(LURE.from, (b - a) * nextRange(lureRng, LURE.fromShare, LURE.toShare));
    // Out of every other bomb's blast reach (FIELD.potGap), like any generated bomb.
    const clear = objects.every((o) => !isBomb(o) || Math.abs(o.x - lx) >= FIELD.potGap);
    const lk = plainKind;
    // Ice Day (from EARLY_SINCE) has its hanging slide lures instead (iceLure.ts): his slides on the ice end 250 to 600 m in.
    if (iceLures) continue;
    if (lx < b - LURE.endClear && clear) objects.push({ kind: lk, x: lx, y: groundY(lk) + profileHeight(terrain, lx), owner: null });
  }
  // Transformation bubbles: at most one per zone, clear of everything else.
  const wet = (x: number): boolean => !dry.some(([a, b]) => x >= a && x <= b);
  objects.push(...generateForms(day, objects, terrain, firstDropEnd(twist, day), FIELD_LENGTH).filter((o) => wet(o.x)));
  objects.push(...generateComet(day, objects, terrain).filter((o) => wet(o.x)));
  const streams = generateStreams(day, terrain, firstDropEnd(twist, day), FIELD_LENGTH).filter((w) => !dry.some(([a, b]) => w.x0 >= a && w.x0 <= b));
  objects.sort(compareObjects);
  // Lava lakes: uncommon, one at most per zone, clear of every object and slick patch.
  const lavas = generateLavas(day, objects, tw.slickAll ? [] : slicks, terrain, tw.lavaAll).filter((l) => tw.lavaAll || (wet(l.x0) && wet(l.x1)));
  // Lava vents (the Ember Foothills' landmark): their own seed, clear of every object and pool.
  // A landmark in a dry stretch (a vent; later the mirrors and the specials' elements) steps out past the nearer edge,
  // in its own zone and clear of objects and pools, like the creatures (advisor, 2026-11-19); else it goes.
  const landZones = dayZones(day, FIELD_LENGTH);
  const stepOut = (x: number, clearAt: (at: number) => boolean): number | null => {
    const st = dry.find(([a, b]) => x >= a && x <= b);
    if (st === undefined) return x;
    const z = landZones.find((q) => x >= q.startM && x < q.endM);
    if (z === undefined) return null;
    const steps = [0, 10, 20, 30, 45, 60, 80, 100, 125];
    const spots = [...steps.map((d) => st[1] + LURE.creatureStep + d), ...steps.map((d) => st[0] - LURE.creatureStep - d)]
      .filter((at) => at >= z.startM && at < z.endM && wet(at) && clearAt(at))
      .sort((p, q) => Math.abs(p - x) - Math.abs(q - x));
    return spots[0] ?? null;
  };
  const vents = generateVents(day, objects, lavas, terrain).flatMap((v) => {
    const at = stepOut(v.x, (x) => objects.every((o) => isSky(o) || Math.abs(o.x - x) >= VENT.clear) && lavas.every((l) => x <= l.x0 - VENT.lavaClear || x >= l.x1 + VENT.lavaClear));
    return at === null ? [] : [{ ...v, x: at }];
  });
  // Mirror crystals (the Crystal Canyon's landmark): their own seed, clear of every object, pool, and vent.
  // One in a dry stretch steps out as a vent does: level footing, MIRROR.clear from objects, vents and the other mirrors.
  const mirrorFits = (x: number, others: readonly { x: number }[]): boolean => {
    const hs = [-MIRROR.footing, 0, MIRROR.footing].map((d) => profileHeight(terrain, x + d));
    return Math.max(...hs) - Math.min(...hs) <= MIRROR.maxRise && objects.every((o) => isSky(o) || Math.abs(o.x - x) >= MIRROR.clear) && vents.every((q) => Math.abs(q.x - x) >= MIRROR.clear) && lavas.every((l) => x <= l.x0 - MIRROR.lavaClear || x >= l.x1 + MIRROR.lavaClear) && others.every((q) => Math.abs(q.x - x) >= MIRROR.clear * 2);
  };
  const mirrors: Mirror[] = [];
  for (const m of generateMirrors(day, objects, lavas, vents, terrain)) {
    const at = stepOut(m.x, (x) => mirrorFits(x, mirrors));
    if (at !== null) mirrors.push({ ...m, x: at });
  }
  mirrors.sort((a, b) => a.x - b.x);
  // The sample throws' ground hits (generateStars runs them anyway): the creatures stand where throws really land.
  const landings: number[] = [];
  const stars = generateStars(day, wind, objects, terrain, slicks, lavas, twist, landings);
  // The zone specials (specials.ts): each zone's special bombs and its element, at sample landings.
  // The PERFECT aim bomb stays plain; the Camp's specials stand in the opening's net and first drop.
  objects = withZoneSpecials(day, objects, terrain, lavas, landings, OPENING.groundFrom, FIELD_LENGTH, [firstDropAim(day, wind, terrain, slicks, twist)], Math.max(firstDropEnd(twist, day), OPENING.groundTo + OPENING.gapMax), wet);
  // Rocket, Cannon and Bell Day (themes, batch 2): the day's thing in every zone.
  if (tw.everyZone !== null) objects = inEveryZone(day, objects, tw.everyZone, drop.map((b) => b.x), terrain, day >= EARLY_SINCE ? dry : []);
  objects.sort(compareObjects);
  const gems = generateGems(day, objects, terrain).filter((g) => wet(g.x));


  const aim = firstDropAim(day, wind, terrain, slicks, twist);
  // The rare big dragon in the cloud band (dragonRide.ts): its own seed, so it never moves anything else.
  const dragon = generateDragon(day, objects, terrain);
  // The zone creatures (creatures.ts): their own seed, clear of every bomb and pool.
  // Vents count as pools for their clearance (VENT.hw each side).
  const keepOff = [...lavas, ...vents.map((v) => ({ x0: v.x - VENT.hw, x1: v.x + VENT.hw })), ...mirrors.map((v) => ({ x0: v.x - MIRROR.hw, x1: v.x + MIRROR.hw }))];
  // A creature in a dry stretch steps out to its nearer edge, in its own zone (rides stay easy to meet); else it goes.
  const zonesOfDay = dayZones(day, FIELD_LENGTH);
  // From EARLY_SINCE: where casual throws come down low in band A's zones (EARLY), on the field as it stands now.
  const early = day >= EARLY_SINCE && twistId !== 'slippery' ? lowCover({ day, wind, length: FIELD_LENGTH, objects: [...objects].sort(compareObjects), terrain, stars: [], gems, slicks, lavas, aim, ...(vents.length > 0 ? { vents } : {}), ...(mirrors.length > 0 ? { mirrors } : {}), ...(twist === undefined ? {} : { twist }) }, zonesOfDay[EARLY.slots[1] ?? 3]?.endM ?? 0) : undefined;
  const born = generateCreatures(day, objects, keepOff, terrain, FIELD_LENGTH, landings, early);
  const placedC: number[] = [];
  const creatures = born.flatMap((c) => {
    const st = dry.find(([a, b]) => c.x >= a && c.x <= b);
    if (st === undefined) {
      placedC.push(c.x);
      return [c];
    }
    const z = zonesOfDay.find((q) => c.x >= q.startM && c.x < q.endM);
    const after = st[1] + LURE.creatureStep;
    const before = st[0] - LURE.creatureStep;
    // Clear of every object that is not a sky bomb and of the pools, as generateCreatures places them.
    const clearAt = (x: number): boolean => objects.every((o) => isSky(o) || Math.abs(o.x - x) >= CREATURES.clear) && keepOff.every((l) => x < l.x0 - CREATURES.lavaClear || x > l.x1 + CREATURES.lavaClear) && born.every((o) => o === c || Math.abs(o.x - x) >= CREATURES.apart) && placedC.every((px) => Math.abs(px - x) >= CREATURES.apart);
    const steps = [0, 10, 20, 30, 45, 60, 80, 100, 125];
    const options = [...steps.map((d) => after + d), ...steps.map((d) => before - d)].filter((x) => z !== undefined && x >= z.startM && x < z.endM && wet(x) && clearAt(x)).sort((p, q) => Math.abs(p - c.x) - Math.abs(q - c.x));
    // A zone with no wet ground near it (late zones lie inside the long dry stretches): the creature stays in the dry
    // stretch, at the first clear place from its near end (or CREATURES.dryFrom m into its zone), so the zone keeps its
    // creature (user, 2026-11-18: "creatures ... easy to meet"; they only help) and the rest of the stretch stays dry
    // ahead of him. 2026-11-26: the forge, ember and edge had lost theirs.
    const near = Math.max(st[0] + LURE.creatureStep, (z?.startM ?? 0) + CREATURES.dryFrom);
    // Not before ZONES6_SINCE: those days keep their next12 fields. Not on Ice Day (zones6): its long slides carry him
    // through the dry stretches into these creatures, and the theme's casual zone 8 reach rose from 30% to 36%.
    const inDry = options.length > 0 || day < ZONES6_SINCE || twistId === 'slippery' ? [] : Array.from({ length: 26 }, (_, k) => Math.round((near + k * 6) * 10) / 10).filter((x) => z !== undefined && x >= z.startM && x < z.endM && clearAt(x));
    const at = options[0] ?? inDry[0];
    if (at === undefined) return [];
    placedC.push(at);
    return [{ ...c, x: at }];
  }).sort((p, q) => p.x - q.x);
  // The higher bands' things (HIGH_SKY) come last, with their own seed: every other part of the field (stars, lava,
  // the dragon, creatures) stays as it was without them. Clear of every object, and none in a dry stretch.
  // They keep the dragon's room (SKY_DRAGON.clear along x), as every high object does.
  objects.push(
    ...generateHighSky(day, objects, terrain, firstDropEnd(twist, day), FIELD_LENGTH).filter((o) => !dry.some(([a, b]) => o.x >= a && o.x <= b) && (dragon === undefined || Math.abs(o.x - dragon.x) >= SKY_DRAGON.clear))
  );
  objects.sort(compareObjects);
  // The glide trails (GLIDE_STARS) come next: they read the final objects and move nothing.
  const trails = glideStars(dry, objects, terrain, stars.reduce((m, st) => Math.max(m, st.line), -1) + 1);
  if (trails.length > 0) stars.push(...trails);
  stars.sort((p, q) => p.x - q.x);
  // Golden Day: its five golden bombs are the hero things, so the day's one jackpot goes (the chip says five).
  if (tw.noJackpot) objects = objects.filter((o) => o.kind !== 'jackpot');
  // Ice Day's slide lures (iceLure.ts) on the finished field's gaps, before the theme's hero things.
  if (iceLures) objects = withIceLures({ day, wind, length: FIELD_LENGTH, objects, terrain, stars, gems, slicks, lavas, creatures, twist: 'slippery' });
  const field: Field = { day, wind, length: FIELD_LENGTH, objects, terrain, stars, gems, slicks, lavas, aim, creatures, streams, ...(vents.length > 0 ? { vents } : {}), ...(mirrors.length > 0 ? { mirrors } : {}), ...(twist === undefined ? {} : { twist }), ...(dragon === undefined ? {} : { dragon }) };
  // The theme's hero things (heroes.ts) come last: probe throws over the finished field place them.
  const heroes = generateHeroes(field);
  return heroes.length > 0 ? { ...field, heroes } : field;
}

/**
 * The casual sample throws (EARLY): the day's cast at each of EARLY.angles and EARLY.powers, with the casual player's
 * taps, until `until` m. Per sample, per metre, his lowest height over the ground there (Infinity where he never was).
 */
export function lowCover(field: Field, until: number): number[][] {
  const n = Math.max(0, Math.ceil(until));
  const out: number[][] = [];
  const gap = Math.round(EARLY.gap / DT);
  for (const flier of dailyCast(field.day))
    for (const angle of EARLY.angles)
      for (const power of EARLY.powers) {
        const low: number[] = Array.from({ length: n }, () => Infinity);
        const s = createState({ day: field.day, flier, power, angle, inputs: [] }, field);
        let last = -1e9;
        let taps = 0;
        while (!s.atRest && s.x < n) {
          const t = s.tick * DT;
          let input: 'flap' | null = null;
          if (taps < MAX_INPUTS && s.tick + 1 < MAX_TICKS && s.tick - last >= gap && canPush(s)) {
            if (t >= EARLY.tapFrom && t < EARLY.tapUntil && !s.grounded) input = 'flap';
            else if (t >= EARLY.tapUntil && s.grounded && s.vx * s.vx + s.vy * s.vy < EARLY.saveSpeed * EARLY.saveSpeed) input = 'flap';
          }
          const before = s.events.length;
          step(s, { input });
          if (input !== null && s.events.slice(before).some((e) => e.type === 'tap')) {
            last = s.tick;
            taps++;
          }
          const m = Math.floor(s.x);
          if (m >= 0 && m < n) {
            const h = s.y - heightAt(field.terrain, s.craters, s.x);
            if (h < (low[m] ?? Infinity)) low[m] = h;
          }
        }
        out.push(low);
      }
  return out;
}

/** The end of the first-drop band (m): FIRST_DROP.maxX, further on a twist that carries throws further. */
function firstDropEnd(twist: TwistId | undefined, day: string): number {
  const tw = overridesOf(twist, day);
  return Math.round(FIRST_DROP.maxX / tw.gravityScale + FIRST_DROP.windReach * tw.windAdd);
}

const RIDE_KINDS = ['cannon', 'pad', 'cluster'] as const;

/**
 * Low bombs (LOW_BOMBS): from LOW_BOMBS.fromTier's start to the field's end,
 * a gap of more than gapMax metres with no low bomb gets one. Where the bomb
 * gap rule, the object gap, and a special item's room allow it, a plain bomb
 * (a keg on a giant day) hangs low gapMin..gapMax past the last low one
 * (seeded), or up to FIELD.potGap further where that place is taken.
 * Where bombs stand too close for a new one, the last hanging
 * bomb within gapMax comes down into the low band instead. Returns the
 * objects with the low bombs added and lowered.
 */
function lowBombs(day: string, objects: readonly FieldObject[], kind: 'pot' | 'keg' | 'giantKeg'): FieldObject[] {
  const rng = dailyRng(day, 'low-bombs');
  const start = TIER_STARTS[LOW_BOMBS.fromTier] ?? 0;
  const all = objects.map((o) => ({ ...o })).sort((a, b) => a.x - b.x);
  // A special item (cannon, pad, cluster) is something to hit low too: the chain counts it, so a gap after one
  // (rarer far out, RARE) still gets its low bomb.
  const isLow = (o: FieldObject): boolean => (RIDE_KINDS as readonly string[]).includes(o.kind) || (isBomb(o) && o.y - groundY(o.kind) <= LOW_BOMBS.lowMax);
  const rides = all.filter((o) => (RIDE_KINDS as readonly string[]).includes(o.kind)).map((o) => o.x);
  // `all` stays sorted by x (sorted after each push; lowering changes only y), so only the objects within reach
  // of x are tested: a binary search for the first one past x - reach (a full scan per metre was most of the cost).
  const reach = Math.max(FIELD.potGap, FIELD.minGap);
  const near = (x: number): boolean => {
    let lo = 0;
    let hi = all.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((all[mid]?.x ?? 0) > x - reach) hi = mid;
      else lo = mid + 1;
    }
    for (let i = lo; i < all.length; i++) {
      const o = all[i];
      if (o === undefined || o.x >= x + reach) break;
      if ((isBomb(o) && Math.abs(o.x - x) < FIELD.potGap) || Math.abs(o.x - x) < FIELD.minGap) return true;
    }
    return rides.some((r) => Math.abs(r - x) < RIDES.clear);
  };
  const end = FIELD_LENGTH - FIELD.sectionLength;
  let last = start;
  while (last < end) {
    const next = all.find((o) => o.x > last && isLow(o));
    if (next !== undefined && next.x - last <= LOW_BOMBS.gapMax) {
      last = next.x;
      continue;
    }
    const want = last + nextRange(rng, LOW_BOMBS.gapMin, LOW_BOMBS.gapMax);
    const hang = nextRange(rng, LOW_BOMBS.hangMin, LOW_BOMBS.hangMax);
    if (want >= end) break;
    // The first free place from the wanted one, a metre at a time, up to a bomb gap further.
    let x = want;
    while (near(x) && x < want + FIELD.potGap) x += 1;
    if (!near(x)) {
      all.push({ kind, x, y: groundY(kind) + hang, owner: null });
      all.sort((a, b) => a.x - b.x);
      last = x;
      continue;
    }
    // No room: the last hanging bomb within reach comes down; with none, the gap runs on to the next bomb.
    // A special item within reach blocks the place and is itself low: the chain goes on from it.
    const ride = all.find((o) => (RIDE_KINDS as readonly string[]).includes(o.kind) && o.x > last && o.x <= want + FIELD.potGap + RIDES.clear);
    if (ride !== undefined) {
      last = ride.x;
      continue;
    }
    const reach = all.filter((o) => isBomb(o) && o.x > last && o.x <= last + LOW_BOMBS.gapMax);
    const lower = reach[reach.length - 1] ?? all.find((o) => isBomb(o) && o.x > last);
    if (lower === undefined) break;
    if (!isLow(lower)) lower.y = groundY(lower.kind) + hang;
    last = lower.x;
  }
  return all;
}


/**
 * The special items (RIDES): one per zone from RIDES.fromTier, at a seeded
 * place in the zone and never inside the first-drop band (bandEnd plus
 * RIDES.bandGap, past its skids), of a seeded kind. Bombs within RIDES.clear of one give way.
 * Hanging items hang RIDES.hangMin..hangMax over flat ground; the pad sits
 * on it. A cannon gets a seeded firing angle. Far out fewer stay (RARE),
 * and each is gold or legendary.
 */
function withRides(day: string, objects: FieldObject[], bandEnd: number): FieldObject[] {
  const rng = dailyRng(day, 'rides');
  const rareRng = dailyRng(day, 'rides-rare');
  const rides: FieldObject[] = [];
  // One per tier, then one per RIDES.loopEvery metres past the tier table (the loops), to the field's end.
  const spans: [number, number][] = [];
  for (let t = RIDES.fromTier; t + 1 < TIER_STARTS.length; t++) spans.push([TIER_STARTS[t] ?? 0, TIER_STARTS[t + 1] ?? 0]);
  for (let a = TIER_STARTS[TIER_STARTS.length - 1] ?? 0; a + RIDES.loopEvery <= FIELD_LENGTH; a += RIDES.loopEvery) spans.push([a, a + RIDES.loopEvery]);
  for (const [start, spanEnd] of spans) {
    const end = Math.min(FIELD_LENGTH - RIDES.clear, spanEnd);
    const lo = Math.max(start + RIDES.placeMin * (end - start), bandEnd + RIDES.bandGap);
    const hi = start + RIDES.placeMax * (end - start);
    const kind = RIDE_KINDS[nextInt(rng, 0, RIDE_KINDS.length - 1)] ?? 'pad';
    const u = nextFloat(rng);
    const hang = nextRange(rng, RIDES.hangMin, RIDES.hangMax);
    const angle = nextInt(rng, RIDES.cannonMinDeg, RIDES.cannonMaxDeg);
    // The rarity roll has its own seed, so the near field's items keep their places (RARE).
    const rare = nextFloat(rareRng);
    if (hi <= lo) continue;
    // Rare far items (RARE): fewer specials further out, and gold or legendary ones there.
    const tier = tierAt(start);
    if (rare >= rareKeep(tier)) continue;
    const g = rareGrade(tier, lo + u * (hi - lo));
    const grand = g > 0 ? { grand: g } : {};
    const x = lo + u * (hi - lo);
    if (kind === 'pad') rides.push({ kind, x, y: groundY('pad'), owner: null, ...grand });
    else if (kind === 'cannon') rides.push({ kind, x, y: groundY('cannon') + hang, owner: null, angle, ...grand });
    else rides.push({ kind, x, y: groundY('cluster') + hang, owner: null, ...grand });
  }
  const clear = (o: FieldObject): boolean => !isBomb(o) || rides.every((r) => Math.abs(r.x - o.x) >= RIDES.clear);
  return [...objects.filter(clear), ...rides];
}

/**
 * A theme that carries throws further (Ice Day) keeps only `share` of the plain bombs and kegs from THIN_DAY_FROM on
 * (seeded): the far field holds its pace with fewer bombs, never with more grip (user, 2026-11-19).
 */
const THIN_DAY_FROM = 440;
function thinFar(day: string, objects: FieldObject[], share: number): FieldObject[] {
  const rng = dailyRng(day, 'thin-day');
  return objects.filter((o) => (o.kind !== 'pot' && o.kind !== 'keg') || o.x < THIN_DAY_FROM || nextFloat(rng) < share);
}

/**
 * A giant day: plain bombs and kegs become giant kegs (the aim bomb a keg), and only
 * `share` of the bombs from GIANT_DAY_THIN_FROM on stay (seeded). The bombs
 * before it all stay, as kegs, so the first throw is never worse.
 */
const GIANT_DAY_THIN_FROM = 320;
function giantDay(day: string, objects: FieldObject[], drop: readonly FieldObject[], share: number, aim: number | null): FieldObject[] {
  const rng = dailyRng(day, 'giant-day');
  const out: FieldObject[] = [];
  for (const o of objects) {
    const first = drop.includes(o);
    if (o.kind !== 'pot' && o.kind !== 'keg') {
      out.push(o);
      continue;
    }
    // The first two tiers keep all their bombs: the first drop and its skids are never worse on a giant day.
    if (!first && o.x >= GIANT_DAY_THIN_FROM && nextFloat(rng) >= share) continue;
    // Giant Bomb Day (themes, 2026-11-20): every plain and big bomb is a giant keg, so the chip's words are true. The
    // PERFECT aim bomb keeps the big bomb's body (AIM_BOMB), as on every day, so the gold band still meets it.
    // aim null: a giant day before the themes (LEGACY_TWISTS), frozen: plain bombs became kegs, kegs giant kegs.
    const kind = aim === null ? (o.kind === 'pot' ? 'keg' : 'giantKeg') : o.x === aim ? 'keg' : 'giantKeg';
    // Keep the bottom where it was: a bigger bomb sits higher by the difference in size.
    out.push({ ...o, kind, y: o.y - groundY(o.kind) + groundY(kind) });
  }
  return out;
}

/**
 * Bomb rain: extra bombs hanging high across the sky, `perSection` in each
 * section past the first. They keep RAIN.gap from other bombs along x and
 * hang RAIN.minY..maxY over flat ground, so no blast reaches a second bomb.
 */
function bombRain(day: string, objects: readonly FieldObject[], perSection: number, [minY, maxY]: readonly [number, number]): FieldObject[] {
  const rng = dailyRng(day, 'bomb-rain');
  const out: FieldObject[] = [];
  const taken = objects.filter(isBomb).map((o) => o.x);
  for (let s = 1; s < FIELD.sections; s++) {
    for (let k = 0; k < perSection; k++) {
      for (let tries = 0; tries < FIELD.placementTries; tries++) {
        const x = s * FIELD.sectionLength + nextRange(rng, 4, FIELD.sectionLength - 4);
        if (taken.some((t) => Math.abs(t - x) < RAIN.gap)) continue;
        taken.push(x);
        out.push({ kind: 'pot', x, y: groundY('pot') + nextRange(rng, minY, maxY), owner: null });
        break;
      }
    }
  }
  return out;
}

/** Where in a zone the day's thing goes: the plain bomb nearest this share of the zone (EVERY_ZONE), else a new one there. */
const EVERY_ZONE = { at: 0.4, clear: 6, rocketHang: 10 } as const;

/**
 * Rocket, Cannon, Bell Day, Firework Night and Spring Day: each of the day's zones without one gets the day's thing. A
 * cannon, a bell, a firework or a spring: the plain
 * bomb nearest EVERY_ZONE.at of the zone becomes it (its bottom kept), never a first-drop bomb (`keep`: the PERFECT aim is one); a zone with no plain
 * bomb gets a new one near there on the ground, clear of every ground object. A rocket is always a new one, hanging
 * rocketHang m up near there (a plain bomb that became one left a hole in the casual path: shorter throws). A cannon
 * fires at the middle of its angles.
 */
function inEveryZone(day: string, objects: FieldObject[], kind: 'rocket' | 'cannon' | 'bell' | 'firework' | 'spring', keep: readonly number[], terrain: Field['terrain'], dry: readonly [number, number][] = []): FieldObject[] {
  const out = objects.map((o) => ({ ...o }));
  const angle = Math.round((RIDES.cannonMinDeg + RIDES.cannonMaxDeg) / 2);
  for (const z of dayZones(day, FIELD_LENGTH)) {
    if (out.some((o) => o.kind === kind && o.x >= z.startM && o.x < z.endM)) continue;
    const at = z.startM + (z.endM - z.startM) * EVERY_ZONE.at;
    const extra = kind === 'cannon' ? { angle } : {};
    // The day's thing never touches another object (a zone element is wider than a bomb): its drawn box is clear of each.
    const fits = (o: FieldObject, self?: FieldObject): boolean => out.every((q) => q === self || sharedArea(objectBox(terrain, o), objectBox(terrain, q)) <= 0);
    const swapped = (o: FieldObject): FieldObject => ({ ...o, ...extra, kind, y: o.y - groundY(o.kind) + groundY(kind) });
    const plain = out
      .filter((o) => (o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg') && o.owner === null && o.x >= z.startM && o.x < z.endM && !keep.includes(o.x) && fits(swapped(o), o))
      .sort((p, q) => Math.abs(p.x - at) - Math.abs(q.x - at))[0];
    // A firework is always a new one too: it kicks steeply up, so one in a plain bomb's place cut casual throws short.
    if (kind !== 'rocket' && kind !== 'firework' && plain !== undefined) {
      const i = out.indexOf(plain);
      out[i] = swapped(plain);
    } else {
      // The first clear place stepping out from `at` both ways, inside the zone.
      const made = (q: number): FieldObject => ({ kind, x: q, y: (kind === 'rocket' ? EVERY_ZONE.rocketHang : groundY(kind)) + profileHeight(terrain, q), owner: null, ...extra });
      const clearAt = (q: number): boolean => q > z.startM + EVERY_ZONE.clear && q < z.endM - EVERY_ZONE.clear && fits(made(q)) && out.every((o) => (kind === 'rocket' ? Math.hypot(o.x - q, o.y - profileHeight(terrain, q) - EVERY_ZONE.rocketHang) : isSky(o) ? Infinity : Math.abs(o.x - q)) >= EVERY_ZONE.clear);
      // From EARLY_SINCE (dry given): wet ground first. A thing in the middle of a dry stretch split one long empty
      // stretch into two and chains ran on (Bell Day zone 8 34 to 37%, Firework Night pace p99 46 s); with no wet ground
      // in the zone, the first clear place from the stretch's near end (where a glide out of the wet ground meets it).
      const inDry = (q: number): [number, number] | undefined => dry.find(([a, b]) => q >= a && q <= b);
      let placed = false;
      // Not the rockets: they hang over the ground, and on wet ground they chained on (Rocket Day zone 8 rose to 33%).
      if (dry.length > 0 && kind !== 'rocket') {
        for (let d = 0; d < (z.endM - z.startM) * 0.5 && !placed; d += 5) {
          const x = [at + d, at - d].find((q) => inDry(q) === undefined && clearAt(q));
          if (x !== undefined) {
            out.push(made(x));
            placed = true;
          }
        }
        const st = inDry(at);
        for (let q = Math.max(st?.[0] ?? z.startM, z.startM) + EVERY_ZONE.clear; !placed && q < z.endM - EVERY_ZONE.clear; q += 5) {
          if (clearAt(q)) {
            out.push(made(q));
            placed = true;
          }
        }
      }
      for (let d = 0; d < (z.endM - z.startM) * 0.5 && !placed; d += 5) {
        const x = [at + d, at - d].find(clearAt);
        if (x === undefined) continue;
        out.push(made(x));
        placed = true;
      }
    }
  }
  return out;
}
