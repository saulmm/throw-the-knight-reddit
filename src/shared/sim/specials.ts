/**
 * Zone specials (user, 2026-11-18: "each zone its own special bomb and one element you ride or trigger that pushes you").
 * Per biome (SPECIALS.zones), one special bomb with one extra rule, and one element:
 *
 * | Zone        | Special bomb: rule                                   | Element: rule                                              |
 * |-------------|------------------------------------------------------|------------------------------------------------------------|
 * | Siege Camp  | firework: the blast sent up steep (about 70 deg)     | ballista: catches him, fires him at 40 deg (a cannon's way) |
 * | Mill Fields | hay bale: the blast sent out long and flat, faster   | windmill: its turning sails fling him forward              |
 * | Village     | bell: it rings again 0.4 s later (a second kick)     | bell tower: bounces him up; its ring sets off bombs in 30 m |
 * | Sunken Reef | pufferfish: puffs up into a giant bomb's blast        | (none)                                                     |
 * | Clockwork F.| cog: always sends him off at 45 deg                  | steam piston: its ram punches him forward, low and fast    |
 * | Banquet     | plum pudding: his next two landings bounce on jelly  | giant spoon: landing in its bowl flips him up high and far  |
 * | Vine Temple | coconut: the blast sent out almost flat, faster      | golden idol: its gust pushes him forward, fast and low      |
 *
 * The rules live in sim.ts applyHit (and step for the second ring); this file places them. They only help.
 */
import { dailyRng, nextFloat } from './rng';
import { profileHeight, type Terrain } from './terrain';
import { LAVA, LURE, OBJECTS, SKY, SPECIALS, VARY } from './tuning';
import { isSky } from './sky';
import { ZONES6_SINCE, dayZones, type BiomeId, type DayZone } from './zones';
import type { FieldObject, Lava, ObjectKind } from './types';

type ZoneSpecial = { bomb: ObjectKind; element?: ObjectKind };

/** The zone's specials, or undefined for a biome with none yet. */
export function specialsOf(biome: BiomeId): ZoneSpecial | undefined {
  return (SPECIALS.zones as Partial<Record<BiomeId, ZoneSpecial>>)[biome];
}

const r = (k: ObjectKind): number => {
  const o = OBJECTS[k];
  return o.shape === 'circle' ? o.r : o.hh;
};

/** How high over the ground an element's circle sits (m): the windmill's sails, the tower's bell, a ballista on the ground. */
function elementLift(kind: ObjectKind): number {
  if (kind === 'windmill') return SPECIALS.windmillHub;
  if (kind === 'bellTower') return SPECIALS.towerBell;
  if (kind === 'ballista') return SPECIALS.ballistaSeat;
  if (kind === 'piston') return SPECIALS.pistonLift;
  if (kind === 'spoon') return SPECIALS.spoonSeat;
  if (kind === 'idol') return SPECIALS.idolGust;
  return r(kind);
}

/** An axis-aligned box in metres. */
export type Box = { x0: number; x1: number; y0: number; y1: number };

/** The area two boxes share (m²). */
export const sharedArea = (a: Box, b: Box): number => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** The zone elements with a drawn size (VARY.element). */
export type ElementKind = keyof typeof VARY.element;
const isElement = (k: ObjectKind): k is ElementKind => k in VARY.element;

/** The drawn box of an element of `kind` standing at x (VARY.element): from the ground to its top. */
function elementBox(terrain: Terrain, kind: ElementKind, x: number): Box {
  const e = VARY.element[kind];
  const g = profileHeight(terrain, x);
  return { x0: x - e.hw, x1: x + e.hw, y0: g, y1: g + e.top };
}

/** The drawn box of an object: an element from the ground to its top (VARY.element), anything else its shape. */
export function objectBox(terrain: Terrain, o: FieldObject): Box {
  if (isElement(o.kind)) return elementBox(terrain, o.kind, o.x);
  const s = OBJECTS[o.kind];
  const hw = s.shape === 'circle' ? s.r : s.hw;
  const hh = s.shape === 'circle' ? s.r : s.hh;
  return { x0: o.x - hw, x1: o.x + hw, y0: o.y - hh, y1: o.y + hh };
}

/**
 * Places the zone specials on lifted objects (y already on the terrain). In each zone with specials: a seeded share of
 * its plain bombs past `from` (the first drop's end) become its special bomb, with at least one in the zone's first half;
 * its element stands in the first half (elementFrom..elementTo), at a sample throw's landing when one falls there, clear
 * of lava; bombs within SPECIALS.clear give way. The bombs at `keep` (the first drop's) stay as they are. Its own seed.
 */
export function withZoneSpecials(day: string, objects: FieldObject[], terrain: Terrain, lavas: readonly Lava[], landings: readonly number[], from: number, length: number, keep: readonly number[] = [], netEnd = from, wet: (x: number) => boolean = () => true): FieldObject[] {
  const rng = dailyRng(day, 'zone-specials');
  let out = objects.map((o) => ({ ...o }));
  for (const z of dayZones(day, length)) {
    const sp = specialsOf(z.id);
    if (sp === undefined) continue;
    // The element first, so the bombs it clears are not the zone's special ones.
    // A zone with no element (the Sunken Reef) still draws its number, so the seed stream stays the same shape.
    const pick = nextFloat(rng);
    if (sp.element !== undefined) out = withElement(out, z, { ...sp, element: sp.element }, pick, terrain, lavas, landings, from, keep, netEnd, wet, day >= ZONES6_SINCE);
    const half = z.startM + (z.endM - z.startM) * 0.5;
    // The bombs: plain hanging or ground bombs of this zone past the first drop.
    // Never the first drop's bombs (`keep`: the PERFECT aim is one of them).
    // A special bomb is bigger than a plain one: never one that would reach a sky bomb's clearance (sky.ts).
    const skyNear = (o: FieldObject): boolean => out.some((q) => isSky(q) && Math.abs(q.x - o.x) < SKY.clearX && Math.abs(q.y - (o.y + r(sp.bomb) - r(o.kind))) < SKY.clearY + r(q.kind) + r(sp.bomb));
    const plain = out.filter((o) => (o.kind === 'pot' || o.kind === 'keg') && o.owner === null && o.x >= Math.max(z.startM, from) && o.x < z.endM && !keep.includes(o.x) && !skyNear(o) && wet(o.x));
    let firstHalf = false;
    for (const o of plain) {
      if (nextFloat(rng) >= SPECIALS.bombShare) continue;
      o.y += r(sp.bomb) - r(o.kind);
      o.kind = sp.bomb;
      if (o.x < half) firstHalf = true;
    }
    // At least one, in the first half when it can be (the Camp is short and mostly the first drop's).
    const early = plain.find((o) => o.x < half && o.kind !== sp.bomb) ?? (plain.some((o) => o.kind === sp.bomb) ? undefined : plain.find((o) => o.kind !== sp.bomb));
    if (!firstHalf && early !== undefined) {
      early.y += r(sp.bomb) - r(early.kind);
      early.kind = sp.bomb;
    }
  }
  return out;
}

/**
 * The zone's element: in its first half (elementFrom..elementTo), at a sample landing there if any (casual throws meet
 * it, `pick` chooses), clear of lava and of the `keep` bombs. Past `netEnd` the bombs within SPECIALS.clear give way; in
 * the opening none does, and it stands in a gap at least SPECIALS.netClear from each bomb. With no place, none.
 */
function withElement(out: FieldObject[], z: DayZone, sp: ZoneSpecial & { element: ObjectKind }, pick: number, terrain: Terrain, lavas: readonly Lava[], landings: readonly number[], from: number, keep: readonly number[], netEnd: number, wet: (x: number) => boolean, fresh: boolean): FieldObject[] {
  const lo = Math.max(z.startM + (z.endM - z.startM) * SPECIALS.elementFrom, from);
  const hi = z.startM + (z.endM - z.startM) * SPECIALS.elementTo;
  if (hi <= lo) return out;
  const lands = landings.filter((x) => x >= lo && x <= hi).sort((a, b) => a - b);
  const want = lands.length > 0 ? (lands[Math.floor(pick * lands.length)] ?? lo) : lo + pick * (hi - lo);
  const gap = Math.max(SPECIALS.clear, LAVA.clear);
  const isBomb = (o: FieldObject): boolean => o.kind === 'pot' || o.kind === 'keg' || o.kind === 'giantKeg' || o.kind === sp.bomb;
  const kind = sp.element as ElementKind;
  // Sky bombs near the tall elements give way (they keep clear of every other object: sky.ts SKY.clearX, clearY), and
  // past `netEnd` the generated bombs within SPECIALS.clear.
  const givesWay = (o: FieldObject, at: number): boolean => {
    const top = profileHeight(terrain, at) + elementLift(sp.element) + r(sp.element);
    if (isSky(o)) return Math.abs(o.x - at) < SKY.clearX && o.y - top < SKY.clearY + r(o.kind);
    return o.owner === null && o.x >= netEnd && Math.abs(o.x - at) < SPECIALS.clear && isBomb(o);
  };
  // Never in a dry stretch (THIN: nothing that launches stands there), and never touching an object that stays (a
  // golden bomb, a ride, a bubble): its drawn box (VARY.element) is clear of each.
  const ok = (at: number): boolean => {
    if (!wet(at) || lavas.some((l) => at > l.x0 - gap && at < l.x1 + gap) || keep.some((k) => Math.abs(k - at) < SPECIALS.clear)) return false;
    if (at < netEnd && out.some((o) => isBomb(o) && Math.abs(o.x - at) < SPECIALS.netClear)) return false;
    const box = elementBox(terrain, kind, at);
    return out.every((o) => givesWay(o, at) || sharedArea(box, objectBox(terrain, o)) <= 0);
  };
  // Forward from the pick; in a sparse zone (band B: long dry stretches, THIN) on to the zone's last wet place.
  // Days before ZONES6_SINCE keep the next12 search (30 steps of 3 m, then none), so their fields stay as they were.
  let x = want;
  if (!fresh) for (let k = 0; k < 30 && !ok(x); k++) x += 3;
  else for (let k = 0; k < 30 + SPECIALS.farTries && !ok(x) && x < z.endM; k++) x += k < 30 ? 3 : SPECIALS.farStep;
  if (!fresh && (!ok(x) || x > z.endM)) return out;
  let dry: readonly [number, number] | null = null;
  if (!ok(x) || x > z.endM) {
    // A zone with no wet place for it (band B runs dry for long stretches, THIN): the element takes the place of the
    // first dry stretch's lure (LURE) in the zone, so a long glide meets it, and the stretch still holds one thing.
    let a = Math.max(lo, z.startM);
    while (a < z.endM && wet(a)) a += 2;
    if (a >= z.endM) return out;
    // The whole stretch: it may have started before the zone.
    while (a > z.startM - 4000 && !wet(a - 2)) a -= 2;
    let b = a;
    while (b < a + 8000 && !wet(b)) b += 2;
    const lure = out.find((o) => o.owner === null && (o.kind === 'pot' || o.kind === 'keg') && o.x >= a && o.x <= b);
    // At the lure's place, kept inside the zone's part of the stretch.
    x = Math.min(Math.max(lo, lure?.x ?? a + Math.min(Math.max(LURE.from, (b - a) * LURE.fromShare), LURE.to)), z.endM - SPECIALS.clear, b);
    if (x < lo || lavas.some((l) => x > l.x0 - gap && x < l.x1 + gap)) return out;
    dry = [a, b];
  }
  const y = profileHeight(terrain, x) + elementLift(sp.element);
  const inDry = (o: FieldObject): boolean => dry !== null && o.owner === null && o.kind !== 'jackpot' && o.x >= dry[0] && o.x <= dry[1];
  const kept = out.filter((o) => !givesWay(o, x) && !inDry(o));
  kept.push({ kind: sp.element, x, y, owner: null, ...(sp.element === 'ballista' ? { angle: SPECIALS.ballistaDeg } : {}) });
  return kept;
}
