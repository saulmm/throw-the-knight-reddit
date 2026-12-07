/**
 * Players shape tomorrow: the shared rules for player-placed objects. Pure:
 * no clock, no storage. The server, the local fake, and the game scene use
 * these same functions, so a frozen list of placements gives the same field
 * everywhere. Docs: docs/placements.md.
 *
 * The flow: after a scored throw today, a player places one object on
 * tomorrow's field (checkPlacement against tomorrow's generated field). When
 * tomorrow begins, the server freezes the day: selectPlacements picks a fair,
 * capped, seeded subset of the candidates, and that frozen list is part of the
 * day's field forever (fieldForDay).
 */
import { FIELD_LENGTH, generateField, sectionOf, validatePlacement } from './sim/field';
import { dailyRng, nextFloat } from './sim/rng';
import { FIELD } from './sim/tuning';
import type { Field, ObjectKind, PlaceableKind, PlacedObject, SimEvent, SimEventType } from './sim/types';

// ---------------------------------------------------------------------------
// What can be placed

/**
 * One entry of the catalogue. `id` is the name the client and the stored data
 * use; `sim` is the simulation's object kind. `hang` is the permitted height
 * range (metres of the object's bottom over the ground) for a hanging object,
 * or null for an object that sits on the ground.
 */
export type KindSpec = { id: string; sim: ObjectKind; hang: { min: number; max: number } | null };

/**
 * Every kind a player may ever place. Add new kinds by name at the end. Never
 * remove or rename an entry: frozen fields refer to these ids forever.
 * A kind is offered only while the simulation accepts it (see kindEnabled).
 */
export const PLACEMENT_CATALOGUE: readonly KindSpec[] = [
  /** The black bomb on the ground. */
  { id: 'bomb', sim: 'pot', hang: null },
  /** The blue spring bomb. The simulation does not accept a placed spring yet (field.ts PLACEABLE). */
  { id: 'spring', sim: 'spring', hang: null },
];

/**
 * True when the simulation accepts this kind as a player object. The probe
 * asks the sim's own validatePlacement, so a kind turns on by itself when the
 * sim adds it. A hanging kind also needs a height in the sim's PlacedObject,
 * which it does not have yet: the sim puts every placed object on the ground.
 */
export function kindEnabled(spec: KindSpec): boolean {
  if (spec.hang !== null) return false;
  const probe: PlacedObject = { kind: spec.sim as PlaceableKind, x: FIELD.sectionLength * 2, owner: 'probe' };
  return validatePlacement(probe) === null;
}

/** The kinds a player can place now. */
export function placeableKinds(catalogue: readonly KindSpec[] = PLACEMENT_CATALOGUE): KindSpec[] {
  return catalogue.filter(kindEnabled);
}

export function kindSpec(id: string, catalogue: readonly KindSpec[] = PLACEMENT_CATALOGUE): KindSpec | undefined {
  return catalogue.find((k) => k.id === id);
}

// ---------------------------------------------------------------------------
// Where

export const PLACE_RULES = {
  /** Nothing placed before this x: the opening view and the first-drop band (FIRST_DROP.maxX, further on a low-gravity day) stay the game's own. */
  minX: 280,
  /** Nothing placed after this x (the old field end, before the zones looped on): the placing map stays readable. */
  maxX: Math.min(FIELD_LENGTH, 4800) - 50,
  /** Minimum horizontal gap to any other object (generated or placed). A blast reaches 7 m. */
  minGap: 12,
  /** Positions are whole metres: the payload stays tiny and the field stays exact. */
  quantum: 1,
  /** Placed objects kept per 100 m section: the field's own cap. */
  perSection: FIELD.placedPerSection,
  /** Placed objects kept on one day's field. */
  total: 40,
  /** Selection weight: 1, plus this much per streak day after the first, at most streakBonusMax. */
  streakBonusPerDay: 0.05,
  streakBonusMax: 0.5,
  /** Distinct reports that hide an object's name tag and keep its owner out of the next selections. */
  reportThreshold: 3,
} as const;

/** A request from a player. x and y are whole metres. */
export type PlacementInput = { kind: string; x: number; y?: number };

export type SpanReason = 'start' | 'end' | 'object' | 'reserved';

/** An open range of x where nothing may be placed: x is blocked when from < x < to. */
export type Span = { from: number; to: number; why: SpanReason };

/**
 * Spans that a landmark keeps for itself. None exist yet; when landmarks
 * arrive (fun roadmap part 2), return their spans here from the field.
 */
export function reservedSpans(field: Field): Span[] {
  void field;
  return [];
}

/** Every span where placing is blocked on this field, sorted by `from`. */
export function blockedSpans(field: Field): Span[] {
  const out: Span[] = [
    { from: -1, to: PLACE_RULES.minX, why: 'start' },
    { from: PLACE_RULES.maxX, to: FIELD_LENGTH + 1, why: 'end' },
    ...reservedSpans(field),
  ];
  for (const o of field.objects) out.push({ from: o.x - PLACE_RULES.minGap, to: o.x + PLACE_RULES.minGap, why: 'object' });
  return out.sort((a, b) => a.from - b.from || a.to - b.to);
}

/** Strict parse of an untrusted body: exactly kind, x, and an optional y. */
export function parsePlacementInput(raw: unknown): { ok: true; input: PlacementInput } | { ok: false; reason: string } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, reason: 'body must be { kind, x, y? }' };
  const o = raw as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== 'kind' && k !== 'x' && k !== 'y')) return { ok: false, reason: 'body must be { kind, x, y? }' };
  const { kind, x, y } = o;
  if (typeof kind !== 'string' || kind.length === 0 || kind.length > 24) return { ok: false, reason: 'kind must be a name from the list' };
  if (typeof x !== 'number') return { ok: false, reason: 'x must be a number' };
  if (y !== undefined && typeof y !== 'number') return { ok: false, reason: 'y must be a number' };
  return { ok: true, input: y === undefined ? { kind, x } : { kind, x, y } };
}

/**
 * Null when this placement is permitted on `field` (tomorrow's generated
 * field, without other players' objects), else the reason. Spacing to other
 * players' objects is checked at selection time. `kinds` is the list of kinds
 * on offer; tests pass their own.
 */
export function checkPlacement(p: PlacementInput, field: Field, kinds: readonly KindSpec[] = placeableKinds()): string | null {
  const spec = kindSpec(p.kind, kinds);
  if (spec === undefined) {
    return kindSpec(p.kind) === undefined ? `unknown kind: ${p.kind}` : `kind not placeable yet: ${p.kind}`;
  }
  if (!Number.isInteger(p.x)) return 'x must be a whole number of metres';
  if (p.x < PLACE_RULES.minX) return `x must be at least ${PLACE_RULES.minX} m`;
  if (p.x > PLACE_RULES.maxX) return `x must be at most ${PLACE_RULES.maxX} m`;
  if (spec.hang === null) {
    if (p.y !== undefined) return `${p.kind} sits on the ground: no y`;
  } else {
    if (p.y === undefined || !Number.isInteger(p.y)) return 'y must be a whole number of metres';
    if (p.y < spec.hang.min || p.y > spec.hang.max) return `y must be ${spec.hang.min} to ${spec.hang.max} m`;
  }
  for (const s of reservedSpans(field)) if (p.x > s.from && p.x < s.to) return 'x is inside a reserved span';
  for (const o of field.objects) {
    if (Math.abs(o.x - p.x) < PLACE_RULES.minGap) return `too close to another object (at least ${PLACE_RULES.minGap} m)`;
  }
  return null;
}

/**
 * The permitted whole-metre x nearest to `x` (ties go forward), or null when
 * none is within `range` metres. For snapping a drag, and for sample objects.
 */
export function nearestPermittedX(p: PlacementInput, field: Field, range = 200): number | null {
  const x0 = Math.round(p.x);
  for (let d = 0; d <= range; d++) {
    for (const x of d === 0 ? [x0] : [x0 + d, x0 - d]) {
      if (checkPlacement({ ...p, x }, field) === null) return x;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Selection (the freeze)

/** A stored placement for one day: one per player, the last one counts. */
export type Candidate = PlacementInput & {
  /** The owner's user ID. */
  owner: string;
  /** The owner's Reddit username at placement time. */
  name: string;
  /** The owner's streak at placement time. */
  streak: number;
};

/**
 * One object on a frozen field. `owner` and `name` are null after the owner
 * deleted their data: the object stays so that scored throws stay valid.
 * `hidden` hides the name tag (reports or a moderator); the object stays.
 */
export type FrozenPlacement = PlacementInput & { id: string; owner: string | null; name: string | null; hidden?: boolean };

/** What every player sees of a frozen object: no user ID. `avatarUrl`: the owner's snoovatar on a Reddit image host, when known (init only). */
export type PublicPlacement = PlacementInput & { id: string; name: string; avatarUrl?: string };

/** The name tag of an object whose owner is gone or whose tag is hidden. */
export const ANON_NAME = 'a builder';

export function placementWeight(streak: number): number {
  const days = Number.isFinite(streak) ? Math.max(0, Math.floor(streak) - 1) : 0;
  return 1 + Math.min(PLACE_RULES.streakBonusMax, PLACE_RULES.streakBonusPerDay * days);
}

/**
 * Freezes a day: picks which candidates enter `day`'s field. Fair and
 * deterministic: candidates are put in user-ID order (so the order of
 * submission does not matter), each draws a key from the day's seed weighted
 * by placementWeight (weighted sampling without replacement, Efraimidis and
 * Spirakis), and the candidates are taken in key order. A candidate is skipped
 * when it is no longer valid, its section is full, the total is full, or it
 * is too close to one already taken. Ids are p1, p2, ... in taken order.
 *
 * `base` is the day's generated field without player objects.
 */
export function selectPlacements(day: string, candidates: readonly Candidate[], base: Field): FrozenPlacement[] {
  const byOwner = new Map<string, Candidate>();
  for (const c of candidates) byOwner.set(c.owner, c);
  const ordered = [...byOwner.values()].sort((a, b) => (a.owner < b.owner ? -1 : a.owner > b.owner ? 1 : 0));
  const rng = dailyRng(day, 'placements/select');
  const keyed = ordered.map((c, i) => {
    const u = 1 - nextFloat(rng); // in (0, 1]
    return { c, i, key: -Math.log(u) / placementWeight(c.streak) };
  });
  keyed.sort((a, b) => a.key - b.key || a.i - b.i);

  const taken: FrozenPlacement[] = [];
  const perSection = new Map<number, number>();
  for (const { c } of keyed) {
    if (taken.length >= PLACE_RULES.total) break;
    const input: PlacementInput = c.y === undefined ? { kind: c.kind, x: c.x } : { kind: c.kind, x: c.x, y: c.y };
    if (checkPlacement(input, base) !== null) continue;
    const s = sectionOf(c.x);
    if ((perSection.get(s) ?? 0) >= PLACE_RULES.perSection) continue;
    if (taken.some((t) => Math.abs(t.x - c.x) < PLACE_RULES.minGap)) continue;
    perSection.set(s, (perSection.get(s) ?? 0) + 1);
    taken.push({ ...input, id: `p${taken.length + 1}`, owner: c.owner, name: c.name });
  }
  return taken;
}

// ---------------------------------------------------------------------------
// The field of a day

/** The sim's placed objects for a frozen list. The sim's owner tag is the object id. */
export function toPlacedObjects(frozen: readonly (PlacementInput & { id: string })[]): PlacedObject[] {
  return frozen.map((p) => {
    const spec = kindSpec(p.kind);
    if (spec === undefined) throw new Error(`frozen placement of unknown kind: ${p.kind}`);
    return { kind: spec.sim as PlaceableKind, x: p.x, owner: p.id };
  });
}

/**
 * THE field of a day: the generated field plus the day's frozen placements.
 * The client and the server both build the field with this, from the same
 * frozen list. Names do not enter the field, so anonymising a name or hiding
 * a tag never changes a replay.
 */
export function fieldForDay(day: string, frozen: readonly (PlacementInput & { id: string })[] = []): Field {
  return generateField(day, toPlacedObjects(frozen));
}

export function publicPlacements(frozen: readonly FrozenPlacement[]): PublicPlacement[] {
  return frozen.map((p) => {
    const name = p.owner === null || p.name === null || p.hidden === true ? ANON_NAME : p.name;
    return p.y === undefined ? { id: p.id, kind: p.kind, x: p.x, name } : { id: p.id, kind: p.kind, x: p.x, y: p.y, name };
  });
}

/** The frozen list with one owner's ID and name removed; the objects stay. */
export function anonymiseOwner(frozen: readonly FrozenPlacement[], owner: string): FrozenPlacement[] {
  return frozen.map((p) => (p.owner === owner ? { ...p, owner: null, name: null } : p));
}

// ---------------------------------------------------------------------------
// Counting launches

/** Events where an object launched the knight: a blast, a bounce, a pick-up (lift), or a ride or spring. */
export const LAUNCH_EVENTS: readonly SimEventType[] = ['blast', 'bounce', 'lift', 'spring', 'rocketStart', 'jackpot'];

/** The ids of the placed objects that launched the knight in one throw, each once, in first-launch order. */
export function launchedPlacements(field: Field, events: readonly SimEvent[]): string[] {
  const out: string[] = [];
  for (const e of events) {
    if (!LAUNCH_EVENTS.includes(e.type) || !('object' in e)) continue;
    const id = field.objects[e.object]?.owner;
    if (id !== null && id !== undefined && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Ids launched by a throw of `thrower` that count: never the thrower's own objects, never the crew's. */
export function countableLaunches(field: Field, events: readonly SimEvent[], frozen: readonly FrozenPlacement[], thrower: string): string[] {
  return launchedPlacements(field, events).filter((id) => {
    const p = frozen.find((f) => f.id === id);
    return p !== undefined && p.owner !== thrower && p.owner !== CREW_OWNER;
  });
}

// ---------------------------------------------------------------------------
// The catapult crew's bombs

/** The owner tag of the crew's bombs: not a user ID (Reddit IDs start with t2_), so it never meets a user's data. */
export const CREW_OWNER = 'crew';
/** The crew's bombs carry this name tag: the game's own, never a username (a Reddit name has no space). */
export const CREW_NAME = 'Catapult crew';
/** Where the crew aims its bombs: early on the field, where a first throw lands, each range once. */
const CREW_RANGES: readonly [number, number][] = [
  [300, 440],
  [520, 720],
];

export const isCrewName = (name: string | null | undefined): boolean => name === CREW_NAME;

/**
 * Up to two crew bombs for a day nobody placed for (judge audit: day 1 had no placed bombs at all). Same rules as a
 * player's bomb (checkPlacement and the freeze's selection), seeded by the day. The server stores them in the day's
 * frozen list only when it creates the day's post (server/core/placements.ts freezeForNewPost), never later.
 */
export function crewPlacements(day: string, base: Field): FrozenPlacement[] {
  const rng = dailyRng(day, 'placements/crew');
  const candidates: Candidate[] = [];
  CREW_RANGES.forEach(([lo, hi], i) => {
    const want: PlacementInput = { kind: 'bomb', x: Math.round(lo + nextFloat(rng) * (hi - lo)) };
    const x = nearestPermittedX(want, base, 60);
    if (x !== null && x >= lo - 60 && x <= hi + 60) candidates.push({ kind: 'bomb', x, owner: `${CREW_OWNER}:${i + 1}`, name: CREW_NAME, streak: 0 });
  });
  // One owner per bomb for the selection, then the one crew owner on the frozen list.
  return selectPlacements(day, candidates, base).map((p) => ({ ...p, owner: CREW_OWNER }));
}
