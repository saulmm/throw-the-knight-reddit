/**
 * Per-throw variety (REVIEW-9, REVIEW-11: "every throw of a day is the same"). The day's field is the same for every
 * player, but the opening's set pieces trade places from one scored throw of the day to the next: on throw k (0 for
 * the first) each opening slot holds the piece k places further along its group, so the first throw meets the
 * generated field and each later one a new set piece where casual aims come down.
 *
 * Groups (each in the opening, before VARY.until; generated objects only, never a player's):
 * - the zone elements (ballista, windmill, bell tower): they stand on the ground at their own lift;
 * - the special bombs and boosters that stand on the ground;
 * - the special bombs and boosters that hang;
 * - the zone creatures (their kinds trade; each stands where the slot's creature stood).
 * Slots keep their x, so the objects stay sorted and keep their index: events, owners and sprites still match.
 * A moved piece never touches another object, and never covers more of a creature, a hero thing, a vent, a mirror,
 * lava or a zone gate than its slot's own piece did: a group's rotation that would is skipped for the next one, and
 * with none clear the group stays as generated (a wide windmill in a ballista's slot can reach a bomb). The distance
 * posts' boards keep clear of objects themselves (flags.ts).
 *
 * Replay-safe: the server knows a throw's index (its place in the player's scored records of the day, verify.ts), and
 * a practice throw comes after all of them (index = the scored count). Pure, + - * / only.
 */
import { heroShape } from './sim';
import { objectBox as drawnBox, sharedArea as shared, type Box } from './specials';
import { isSky } from './sky';
import { type Band, profileHeight } from './terrain';
import { CREATURES, GLIDE_STARS, MIRROR, OBJECTS, SPECIALS, VARY, VENT } from './tuning';
import type { Creature, CreatureKind, Field, FieldObject, ObjectKind } from './types';
import { EARLY_SINCE, dayZones } from './zones';
import { dryStretches } from './field';
import { hasIceLures, withIceLures } from './iceLure';

const ELEMENTS: ReadonlySet<ObjectKind> = new Set(['ballista', 'windmill', 'bellTower', 'piston', 'spoon', 'idol']);
const PIECES: ReadonlySet<ObjectKind> = new Set(['firework', 'hay', 'bell', 'puffer', 'cog', 'pudding', 'coconut', 'cannon', 'pad', 'cluster', 'rocket', 'spring']);

function radius(kind: ObjectKind): number {
  const o = OBJECTS[kind];
  return o.shape === 'circle' ? o.r : o.hh;
}

/** How high over the ground an element's circle sits (as specials.ts places it). */
function lift(kind: ObjectKind): number {
  if (kind === 'windmill') return SPECIALS.windmillHub;
  if (kind === 'bellTower') return SPECIALS.towerBell;
  if (kind === 'ballista') return SPECIALS.ballistaSeat;
  if (kind === 'piston') return SPECIALS.pistonLift;
  if (kind === 'spoon') return SPECIALS.spoonSeat;
  if (kind === 'idol') return SPECIALS.idolGust;
  return radius(kind);
}

/** Slot i takes the item `shift` places further along (wrapping). */
function rotate<T>(items: readonly T[], shift: number): T[] {
  const n = items.length;
  return items.map((_, i) => items[(i + shift) % n] as T);
}

/** The drawn box of a creature of `kind` standing at x. */
function creatureBox(field: Field, kind: CreatureKind, x: number): Box {
  const t = CREATURES.kinds[kind];
  const g = profileHeight(field.terrain, x);
  return { x0: x + t.ox - t.hw, x1: x + t.ox + t.hw, y0: g, y1: g + 2 * t.hh };
}

/** The fixed things of the opening: hero things, vents, mirrors, lava, zone gates. */
function sceneryBoxes(field: Field): Box[] {
  const out: Box[] = [];
  const hs = heroShape(field.twist);
  if (hs !== null)
    for (const h of field.heroes ?? []) out.push(hs.shape === 'circle' ? { x0: h.x - hs.r, x1: h.x + hs.r, y0: h.y - hs.r, y1: h.y + hs.r } : { x0: h.x - hs.hw, x1: h.x + hs.hw, y0: h.y, y1: h.y + hs.top });
  const column = (x: number, hw: number, top: number): Box => {
    const g = profileHeight(field.terrain, x);
    return { x0: x - hw, x1: x + hw, y0: g, y1: g + top };
  };
  for (const v of field.vents ?? []) out.push(column(v.x, VENT.hw, VENT.height));
  for (const m of field.mirrors ?? []) out.push(column(m.x, MIRROR.hw, MIRROR.height));
  for (const l of field.lavas ?? []) {
    const g = profileHeight(field.terrain, (l.x0 + l.x1) / 2);
    out.push({ x0: l.x0, x1: l.x1, y0: g - 1, y1: g + 1 });
  }
  // The zone gates (at LAUNCH.x + their distance; LAUNCH.x is 0). Not the distance posts: their boards step round
  // objects or give way (flags.ts), as they do on the generated field.
  for (const z of dayZones(field.day, field.length)) if (z.startM > 0) out.push(column(z.startM, VARY.gateHw, VARY.gateTop));
  return out;
}

/** Whether `next` covers more of a box of `others` than `was` (the slot's own, in the same place) did. */
function coversMore(next: Box, was: Box, others: readonly Box[]): boolean {
  return others.some((b) => shared(next, b) > shared(was, b) + 0.01);
}

/**
 * The rotation of `slots` for throw k: k mod n, or when its pieces would touch something new the next ones (never 0),
 * or 0 (as generated) when none is clear. `place(slot, src)` is the box of piece `src` in `slot`; `fixed` the boxes
 * outside the group it may cover no more of than the slot's own did; `solid` the boxes it must not touch at all (the
 * other objects: no element stands on one, generated (specials.ts) or moved), as the group's other moved
 * pieces.
 */
function clearShift(slots: readonly number[], k: number, place: (slot: number, src: number) => Box, fixed: readonly Box[], solid: readonly Box[]): number {
  const n = slots.length;
  if (k % n === 0) return 0;
  for (let t = 0; t < n - 1; t++) {
    const s = 1 + ((k % n) - 1 + t) % (n - 1);
    const from = rotate(slots, s);
    const moved = slots.map((slot, i) => place(slot, from[i] as number));
    const ok = slots.every((slot, i) => {
      const rest = moved.filter((_, j) => j !== i);
      const next = moved[i] as Box;
      return !coversMore(next, place(slot, slot), fixed) && ![...solid, ...rest].some((b) => shared(next, b) > 0.01);
    });
    if (ok) return s;
  }
  return 0;
}

/** The field for the player's throw `index` of the day (0 = the first). The same field for index 0. */
export function throwField(field: Field, index: number): Field {
  // From EARLY_SINCE the first throw meets a traded field too (REVIEW-14 #2: the generated field is where the sample
  // throws placed the creatures, specials and stars, and the first throw of the day, the tutorial's too, went further
  // than the later ones): throw i flies trade i + 1.
  const k = Math.max(0, Math.floor(index)) + (field.day >= EARLY_SINCE ? 1 : 0);
  if (k === 0) return field;
  const objects = field.objects.slice();
  const scenery = sceneryBoxes(field);
  const creatureBoxes = (list: readonly Creature[]): Box[] => list.map((c) => creatureBox(field, c.kind, c.x));
  const ground = (o: FieldObject): boolean => Math.abs(o.y - radius(o.kind) - profileHeight(field.terrain, o.x)) < 0.05;
  const groupOf = (o: FieldObject): number => {
    if (o.owner !== null || o.x >= VARY.until) return -1;
    if (ELEMENTS.has(o.kind)) return 0;
    if (!PIECES.has(o.kind)) return -1;
    return ground(o) ? 1 : 2;
  };
  /** Piece `src` (an index in the generated field) moved into the place of `slot`. */
  const moved = (g: number, slot: number, src: number): FieldObject => {
    const was = field.objects[slot] as FieldObject;
    const from = field.objects[src] as FieldObject;
    const y = g === 0 ? profileHeight(field.terrain, was.x) + lift(from.kind) : was.y - radius(was.kind) + radius(from.kind);
    const o: FieldObject = { kind: from.kind, x: was.x, y, owner: null };
    if (from.angle !== undefined) o.angle = from.angle;
    if (from.phase !== undefined) o.phase = from.phase;
    if (from.grand !== undefined) o.grand = from.grand;
    return o;
  };
  const groups = [0, 1, 2].map((g) => objects.map((o, i) => (groupOf(o) === g ? i : -1)).filter((i) => i >= 0));
  for (const g of [0, 1, 2]) {
    const slots = groups[g] as number[];
    if (slots.length < 2) continue;
    // Clear of every object outside this group as it stands now (earlier groups already moved); no deeper into the
    // creatures (as generated) and the scenery than the slot's own piece.
    const solid = objects.filter((_, i) => !slots.includes(i)).map((o) => drawnBox(field.terrain, o));
    const fixed = [...creatureBoxes(field.creatures ?? []), ...scenery];
    const shift = clearShift(slots, k, (slot, src) => drawnBox(field.terrain, moved(g, slot, src)), fixed, solid);
    if (shift === 0) continue;
    const from = rotate(slots, shift);
    slots.forEach((slot, n) => (objects[slot] = moved(g, slot, from[n] as number)));
  }
  let creatures = field.creatures;
  if (creatures !== undefined) {
    const src = creatures;
    const slots = src.map((c, i) => (c.x < VARY.until ? i : -1)).filter((i) => i >= 0);
    if (slots.length >= 2) {
      const fixed = [...objects.map((o) => drawnBox(field.terrain, o)), ...creatureBoxes(src.filter((_, i) => !slots.includes(i))), ...scenery];
      const box = (slot: number, from: number): Box => creatureBox(field, (src[from] as Creature).kind, (src[slot] as Creature).x);
      const shift = clearShift(slots, k, box, fixed, []);
      if (shift !== 0) {
        const from = rotate(slots, shift);
        creatures = src.map((c, i): Creature => {
          const n = slots.indexOf(i);
          // The place keeps its leap (EARLY: a leaper's spot is where casual throws come low).
          return n < 0 ? c : { kind: (src[from[n] as number] as Creature).kind, x: c.x, ...(c.leap === undefined ? {} : { leap: c.leap }) };
        });
      }
    }
  }
  const opened: Field = { ...field, objects, ...(creatures !== undefined ? { creatures } : {}) };
  const turnedField = turnBands(opened, k, scenery);
  // Ice Day's slide lures (iceLure.ts) on this throw's own gaps: the turn moved the stretches where slides end.
  return hasIceLures(turnedField) ? { ...turnedField, objects: withIceLures(turnedField) } : turnedField;
}

/**
 * The spans that turn (turnBands): each zone's part from VARY.until on. From EARLY_SINCE (REVIEW-14 follow-up: throw 2's
 * field ran long, Balloon Day pace p99 47 s, zone 8 50%), each such part without the day's dry stretches (field.ts
 * dryStretches): a turn moved a zone's bombs into its dry stretch and split one long empty stretch into two short
 * ones, so chains ran on. The dry stretches now stay where and as they were generated; the bombs turn within the wet
 * ground between them.
 */
function turnSpans(field: Field): [number, number][] {
  const out: [number, number][] = [];
  const dry = field.day >= EARLY_SINCE ? dryStretches(field.day, field.length) : [];
  for (const z of dayZones(field.day, field.length)) {
    let parts: [number, number][] = [[Math.max(z.startM, VARY.until), z.endM]];
    for (const [a, b] of dry) parts = parts.flatMap(([p, q]): [number, number][] => (b <= p || a >= q ? [[p, q]] : ([[p, a], [b, q]] as [number, number][]).filter(([u, v]) => v - u > 0)));
    out.push(...parts.filter(([p, q]) => q > p));
  }
  return out;
}

/** The x of a thing at x in the band [x0, x0 + span) turned round by `turn` m. */
const turned = (x: number, x0: number, span: number, turn: number): number => x0 + ((x - x0 + turn) % span);

/**
 * Past the opening (REVIEW-12 #7): each zone's span from VARY.until on turns its generated things round (objects,
 * creatures, stars by whole lines, gems) by a share of its length for throw k, wrapping at its end, so the stretches
 * where slides end move from throw to throw. Placed objects (an owner) stay. Things that moved together keep their
 * spacing; a thing whose neighbours changed (an outside object, or one across the wrap) keeps VARY.gap m clear of
 * them in x and covers no more of the scenery than it did. Objects, creatures, stars and gems stay sorted by x.
 */
function turnBands(field: Field, k: number, scenery: readonly Box[]): Field {
  let objects = field.objects.slice();
  let creatures = field.creatures?.slice();
  let stars = field.stars.slice();
  let gems = field.gems.slice();
  const bands: Band[] = [];
  const lift = (x: number, y: number, nx: number): number => y - profileHeight(field.terrain, x) + profileHeight(field.terrain, nx);
  const wide = (b: Box): Box => ({ x0: b.x0 - VARY.gap, x1: b.x1 + VARY.gap, y0: b.y0, y1: b.y1 });
  for (const [x0, endM] of turnSpans(field)) {
    const span = endM - x0;
    if (span <= 0) continue;
    const inBand = (x: number): boolean => x >= x0 && x < endM;
    const slots = objects.map((o, i) => (o.owner === null && inBand(o.x) ? i : -1)).filter((i) => i >= 0);
    const crit = (creatures ?? []).map((c, i) => (inBand(c.x) ? i : -1)).filter((i) => i >= 0);
    if (slots.length + crit.length === 0) continue;
    const others = objects.filter((_, i) => !slots.includes(i)).map((o) => drawnBox(field.terrain, o));
    const critOthers = (creatures ?? []).filter((_, i) => !crit.includes(i)).map((c) => creatureBox(field, c.kind, c.x));
    let chosen = -1;
    let movedObjects: FieldObject[] = [];
    let movedCrit: Creature[] = [];
    for (let t = 0; t <= VARY.retries && chosen < 0; t++) {
      const f = k * VARY.bandStep + t * VARY.retryStep;
      const turn = span * (f - Math.floor(f));
      if (turn < 1 || span - turn < 1) continue;
      const wraps = (x: number): boolean => x - x0 + turn >= span;
      const mo = slots.map((i): FieldObject => {
        const o = objects[i] as FieldObject;
        const nx = turned(o.x, x0, span, turn);
        return { ...o, x: nx, y: lift(o.x, o.y, nx) };
      });
      const mc = crit.map((i): Creature => {
        const c = (creatures ?? [])[i] as Creature;
        return { kind: c.kind, x: turned(c.x, x0, span, turn) };
      });
      const oBox = mo.map((o) => drawnBox(field.terrain, o));
      const cBox = mc.map((c) => creatureBox(field, c.kind, c.x));
      const oWrap = slots.map((i) => wraps((objects[i] as FieldObject).x));
      const cWrap = crit.map((i) => wraps(((creatures ?? [])[i] as Creature).x));
      const touches = (a: Box, b: Box): boolean => shared(wide(a), b) > 0.01;
      const okObject = oBox.every((b, n) => {
        const was = drawnBox(field.terrain, objects[slots[n] as number] as FieldObject);
        if (coversMore(b, was, scenery)) return false;
        if (others.some((q) => touches(b, q))) return false;
        return oBox.every((q, m) => m === n || oWrap[m] === oWrap[n] || !touches(b, q));
      });
      const okCreature =
        okObject &&
        cBox.every((b, n) => {
          const c = (creatures ?? [])[crit[n] as number] as Creature;
          const was = creatureBox(field, c.kind, c.x);
          if (coversMore(b, was, [...scenery, ...critOthers, ...others])) return false;
          // A creature and an object that moved apart (one across the wrap) keep clear.
          return oBox.every((q, m) => oWrap[m] === cWrap[n] || !touches(b, q)) && cBox.every((q, m) => m === n || cWrap[m] === cWrap[n] || !touches(b, q));
        });
      if (!okCreature) continue;
      chosen = turn;
      movedObjects = mo;
      movedCrit = mc;
    }
    if (chosen < 0) continue;
    const turn = chosen;
    bands.push({ x0, span, turn });
    slots.forEach((i, n) => (objects[i] = movedObjects[n] as FieldObject));
    if (creatures !== undefined) crit.forEach((i, n) => (creatures![i] = movedCrit[n] as Creature));
    // Stars by whole lines (a line wraps by its first star), gems each.
    const lineTurn = new Map<number, number>();
    for (const s of stars) if (s.index === 0 && inBand(s.x)) lineTurn.set(s.line, turned(s.x, x0, span, turn) - s.x);
    stars = stars.map((s) => {
      const d = lineTurn.get(s.line);
      return d === undefined ? s : { ...s, x: s.x + d, y: lift(s.x, s.y, s.x + d) };
    });
    gems = gems.map((g) => (inBand(g.x) ? { x: turned(g.x, x0, span, turn), y: lift(g.x, g.y, turned(g.x, x0, span, turn)) } : g));
  }
  // The glide trails (field.ts glideStars) stay on their posts' beats: a trail star a moved object now stands on goes,
  // as the generator leaves none within GLIDE_STARS.clear m of one. A trail star never completes a line (sim.ts).
  if (bands.length > 0) {
    const low = objects.filter((o) => !isSky(o) && bands.some((b) => o.x >= b.x0 && o.x < b.x0 + b.span)).map((o) => o.x);
    stars = stars.filter((s) => s.ground !== true || !low.some((x) => Math.abs(x - s.x) < GLIDE_STARS.clear));
  }
  objects = objects.slice().sort((a, b) => a.x - b.x);
  if (creatures !== undefined) creatures = creatures.sort((a, b) => a.x - b.x);
  stars = stars.sort((a, b) => a.x - b.x);
  gems = gems.sort((a, b) => a.x - b.x);
  return { ...field, objects, stars, gems, ...(creatures !== undefined ? { creatures } : {}), ...(bands.length > 0 ? { bands } : {}) };
}
