/**
 * An in-browser stand-in for the server, with the same GameApi interface,
 * for the local dev build and for logged-out players. It stores throws in
 * localStorage and runs the same shared code as the server: checkThrow
 * (replay with the day's craters), the missions, and the streak counter.
 * There are no other players: the leaderboard holds only "you".
 *
 * Placements: each day's field freezes from a few built-in sample objects
 * (SAMPLE_PLACEMENTS) plus the player's own placement for that day, with the
 * shared selection, so local play shows name tags and counts launches.
 */
import { THROWS_PER_DAY, checkPractice, checkThrow, decodeRecord, earlierThan, encodeRecord, sameRecord } from '../../shared/api';
import { applyThrow, buyItem, equip, factsOf, openChest, parseWardrobe, viewOf, WARDROBE_ON, type WardrobeState } from '../../shared/wardrobe';
import type {
  ApiErrorCode,
  BuilderRow,
  BuilderStats,
  BuildersResponse,
  GameApi,
  InitResponse,
  LeaderRowWithRecord,
  LeaderboardResponse,
  PlacementInput,
  PlacementView,
  PublicPlacement,
  ReplayResponse,
  ReportResponse,
  ThanksResponse,
  ScoredThrow,
  SplashData,
  ThrowResponse,
  ThrowSummary, ChestResponse, PracticeResponse, WardrobeResponse } from '../../shared/api';
import { addDays, countStreak, dateLabel, dayNumber, utcDay } from '../../shared/days';
import { dailyMissions, evaluateMissions } from '../../shared/missions';
import {
  PLACE_RULES,
  blockedSpans,
  checkPlacement,
  countableLaunches,
  nearestPermittedX,
  parsePlacementInput,
  placeableKinds,
  publicPlacements,
  selectPlacements,
  crewPlacements,
} from '../../shared/placements';
import type { Candidate, FrozenPlacement } from '../../shared/placements';
import { isValidDay } from '../../shared/sim/rng';
import type { Field, ThrowRecord } from '../../shared/sim/types';
import { ApiError } from './client';
import { cachedFieldForDay, primeEarlyField } from '../fieldCache';
import { simulate } from '../../shared/sim/sim';
import { LAUNCH_EVENTS } from '../../shared/placements';
import { throwField } from '../../shared/sim/vary';
import { bandLater } from '../scene/band';

/** The part of the Storage interface this module uses. */
export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

export type LocalApiOptions = {
  storage?: KeyValueStore;
  now?: () => Date;
  /** The post's day (context.postData.day); the device's UTC day when absent. */
  day?: string;
  /** Local days are kept this long. */
  keepDays?: number;
  /**
   * The day's frozen list from elsewhere (the server's init), used instead of
   * the samples: a logged-out player inside Reddit plays on the real field.
   * Undefined for a day: the samples and the player's own placement.
   */
  placementsOf?: (day: string) => readonly PublicPlacement[] | undefined;
  /** The shared throw that replay() returns (a dev preview of watch mode); absent: 404. */
  replay?: ReplayResponse;
};

export const LOCAL_KEY = 'moe:local:v1';
/** The device's cosmetics (guests and local play): unlocks, wallet, and loadout. */
export const WARDROBE_KEY = 'moe:wardrobe:v1';
const LOCAL_NAME = 'you';
/** The local player's owner id in the frozen list. */
const LOCAL_OWNER = 'local';

/** DEV: the fixed throws tried for the `?placed=onpath` bomb (no inputs); the one used is in window.__onPath. */
export const ON_PATH: readonly { power: number; angle: number }[] = [
  { power: 500, angle: 380 },
  { power: 600, angle: 380 },
  { power: 700, angle: 380 },
  { power: 550, angle: 450 },
  { power: 800, angle: 300 },
  { power: 650, angle: 420 },
  { power: 900, angle: 420 },
];

function placedNameless(): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('placed') === 'nameless';
  } catch {
    return false;
  }
}

function placedNone(): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('placed') === 'none';
  } catch {
    return false;
  }
}

function onPathWanted(): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('placed') === 'onpath';
  } catch {
    return false;
  }
}

function devThanks(): number | null {
  if (!import.meta.env.DEV) return null;
  try {
    const v = new URLSearchParams(globalThis.location?.search ?? '').get('thanks');
    return v === null ? null : Math.max(0, Math.floor(Number(v) || 0));
  } catch {
    return null;
  }
}

/** Built-in sample objects for local play. The names are clearly samples, not real accounts. */
export const SAMPLE_PLACEMENTS: readonly Candidate[] = [
  { owner: 'sample:1', name: 'sample_ann', kind: 'bomb', x: 170, streak: 3 },
  { owner: 'sample:2', name: 'sample_bo', kind: 'bomb', x: 520, streak: 1 },
  { owner: 'sample:3', name: 'sample_cy', kind: 'bomb', x: 960, streak: 8 },
];

/**
 * t: scored throws. pl: the player's placement for this day's field.
 * pc: launches per object id. rp: ids the player reported. th: ids the player thanked. hid: the player removed their name from this day's object.
 */
type StoredDay = { t: { r: string; s: ThrowSummary }[]; pl?: PlacementInput; pc?: Record<string, number>; rp?: string[]; th?: string[]; hid?: boolean };
type Stored = { days: Record<string, StoredDay> };

function fail(code: ApiErrorCode, message: string, status = 400): ApiError {
  return new ApiError('http', message, status, code);
}

/** A storage that keeps nothing between page loads, when localStorage is blocked. */
function memoryStore(): KeyValueStore {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

function defaultStore(): KeyValueStore {
  try {
    return globalThis.localStorage ?? memoryStore();
  } catch {
    return memoryStore();
  }
}

export function createLocalApi(opts: LocalApiOptions = {}): GameApi & { throwsOf(day: string): ThrowRecord[] } {
  const storage = opts.storage ?? defaultStore();
  const now = opts.now ?? (() => new Date());
  const keepDays = opts.keepDays ?? 40;

  const today = (): string => utcDay(now());
  const postDay = (): string => (opts.day !== undefined && isValidDay(opts.day) ? opts.day : today());
  const baseField = (day: string): Field => cachedFieldForDay(day);

  /**
   * DEV `?placed=onpath` (the thanks row's check): a sample bomb owned by "sample_path", in place of the other samples,
   * put on the path of one of the fixed throws ON_PATH (no inputs) so that throw meets it. Found once per day by the
   * sim; window.__onPath names the throw.
   */
  const onPathCache = new Map<string, Candidate | null>();
  function onPathCandidate(day: string, base: Field, others: readonly Candidate[]): Candidate | null {
    const hit = onPathCache.get(day);
    if (hit !== undefined) return hit;
    let found: Candidate | null = null;
    for (const input of ON_PATH) {
      const record: ThrowRecord = { day, flier: 'balanced', power: input.power, angle: input.angle, inputs: [] };
      const plain = simulate(record, cachedFieldForDay(day, selectPlacements(day, [...others], base)));
      // On the final slide first (just before the stop, where he surely passes), then a few metres past each ground
      // hit; the field's placement rules may move a spot, so each is checked with the sim.
      const stop = plain.events.filter((e) => e.type === 'rest').at(-1)?.x ?? plain.distance;
      const spots = [stop - 4, stop - 8, stop - 14, stop - 22, ...plain.events.filter((e) => e.type === 'groundHit').flatMap((e) => [e.x + 5, e.x + 9, e.x + 14])];
      const tried = new Set<number>();
      for (const sx of spots) {
        const c0: Candidate = { owner: 'sample:path', name: 'sample_path', kind: 'bomb', x: Math.round(sx), streak: 2 };
        const x = nearestPermittedX(c0, base);
        if (x === null || tried.has(x)) continue;
        tried.add(x);
        const c = { ...c0, x };
        const frozen = selectPlacements(day, [...others, c], base);
        const field = cachedFieldForDay(day, frozen);
        const id = frozen.find((f) => f.owner === 'sample:path')?.id;
        if (simulate(record, field).events.some((e) => LAUNCH_EVENTS.includes(e.type) && 'object' in e && field.objects[e.object]?.owner === id)) {
          found = c;
          (globalThis as { __onPath?: unknown }).__onPath = { day, power: input.power, angle: input.angle, x };
          break;
        }
      }
      if (found !== null) break;
    }
    onPathCache.set(day, found);
    return found;
  }

  /** The day's frozen list: the samples (moved to the nearest permitted spot) and the player's own placement. */
  function frozenFor(s: Stored, day: string): FrozenPlacement[] {
    const fixed = opts.placementsOf?.(day);
    if (fixed !== undefined) return fixed.map((p) => ({ ...p, owner: `fixed:${p.id}` }));
    const base = baseField(day);
    const candidates: Candidate[] = [];
    for (const c of SAMPLE_PLACEMENTS) {
      const x = nearestPermittedX(c, base);
      if (x !== null) candidates.push({ ...c, x });
    }
    const own = s.days[day]?.pl;
    if (own !== undefined) candidates.push({ ...own, owner: LOCAL_OWNER, name: LOCAL_NAME, streak: streakOf(s) });
    // DEV ?placed=none (clean captures and videos): no sample bombs, so no sample names on screen.
    if (placedNone()) candidates.splice(0, candidates.length, ...candidates.filter((k) => k.owner === LOCAL_OWNER));
    if (onPathWanted()) {
      // Alone in place of the samples: the field's section and gap rules could drop it next to one of them.
      const c = onPathCandidate(day, base, []);
      if (c !== null) candidates.splice(0, candidates.length, ...candidates.filter((k) => k.owner === LOCAL_OWNER), c);
    }
    // Nobody placed (DEV ?placed=none): the catapult crew's bombs, as on the server.
    const frozen0 = candidates.length === 0 ? crewPlacements(day, base) : selectPlacements(day, candidates, base);
    // DEV ?placed=nameless: the sample bombs keep their places but carry no names (no tags, no thanks row).
    const frozen = placedNameless() ? frozen0.map((p) => (p.owner === LOCAL_OWNER ? p : { ...p, name: null })) : frozen0;
    return s.days[day]?.hid === true ? frozen.map((p) => (p.owner === LOCAL_OWNER ? { ...p, name: null } : p)) : frozen;
  }

  const fieldFor = (day: string, frozen: readonly FrozenPlacement[]): Field =>
    cachedFieldForDay(day, frozen);

  function builderOf(s: Stored, day: string): BuilderStats {
    const of = (d: string): { id: string; launches: number } | null => {
      const mine = frozenFor(s, d).find((p) => p.owner === LOCAL_OWNER);
      return mine === undefined ? null : { id: mine.id, launches: s.days[d]?.pc?.[mine.id] ?? 0 };
    };
    // Launches by the player's own objects come only from other players; local play has none.
    // DEV ?thanks=N (the owner's "· N thanks" line): a bomb on yesterday's field that launched 4 knights and got N thanks.
    const fake = devThanks();
    if (fake !== null) return { today: of(day), yesterday: { id: 'dev:yesterday', launches: 4, thanks: fake }, total: 4 };
    return { today: of(day), yesterday: of(addDays(day, -1)), total: 0 };
  }

  function placementView(s: Stored): PlacementView {
    const t = today();
    const target = addDays(t, 1);
    const field = baseField(target);
    return {
      day: target,
      open: (s.days[t]?.t.length ?? 0) > 0,
      closesAt: `${target}T00:00:00.000Z`,
      mine: s.days[target]?.pl ?? null,
      kinds: placeableKinds().map((k) => ({ id: k.id, hang: k.hang })),
      rules: { minX: PLACE_RULES.minX, maxX: PLACE_RULES.maxX, minGap: PLACE_RULES.minGap, quantum: PLACE_RULES.quantum },
      blocked: blockedSpans(field),
      objects: field.objects.map((o) => ({ kind: o.kind, x: o.x, y: o.y })),
    };
  }

  const dayOf = (s: Stored, day: string): StoredDay => (s.days[day] ??= { t: [] });

  function load(): Stored {
    try {
      const raw = storage.getItem(LOCAL_KEY);
      const s = raw === null ? null : (JSON.parse(raw) as Stored);
      return s !== null && typeof s.days === 'object' && s.days !== null ? s : { days: {} };
    } catch {
      return { days: {} };
    }
  }

  function save(s: Stored): void {
    const oldest = addDays(today(), -keepDays);
    for (const d of Object.keys(s.days)) if (d < oldest) delete s.days[d];
    try {
      storage.setItem(LOCAL_KEY, JSON.stringify(s));
    } catch {
      // Storage full or blocked: play goes on without saving.
    }
  }

  /**
   * The gold band of the coming throw's own field (vary.ts throwField), found in the band worker before the stand-in's
   * replay (perf12): checkThrow's own search was a 300 to 400 ms long task at 4x after each throw (the guest path on
   * Reddit too). `index` reads the throw's index from the stored day.
   */
  async function bandFirst(
    day: string,
    flier: ThrowRecord['flier'],
    index: (s: Stored) => number
  ): Promise<{ field: Field; index: number; band: { lo: number; hi: number } | null }> {
    const s = load();
    const field = fieldFor(day, frozenFor(s, day));
    const n = index(s);
    return { field, index: n, band: await bandLater(throwField(field, n), flier) };
  }

  function throwsOn(s: Stored, day: string): ScoredThrow[] {
    const out: ScoredThrow[] = [];
    for (const t of s.days[day]?.t ?? []) {
      const record = decodeRecord(t.r);
      if (record !== null) out.push({ record, result: t.s });
    }
    return out;
  }

  const bestOf = (throws: readonly ScoredThrow[]): ScoredThrow | undefined =>
    throws.reduce<ScoredThrow | undefined>((b, t) => (b === undefined || t.result.distance > b.result.distance ? t : b), undefined);

  const streakOf = (s: Stored): number => countStreak(today(), (d) => (s.days[d]?.t.length ?? 0) > 0);

  /** The player's row, with the throws before the best one (BoardRow.earlier), as the server's board sends it. */
  function ownRow(throws: readonly ScoredThrow[]): (LeaderRowWithRecord & { earlier: ThrowRecord[] }) | undefined {
    const b = bestOf(throws);
    if (b === undefined) return undefined;
    const earlier =
      earlierThan(
        throws.map((t) => t.record),
        b.record
      ) ?? [];
    return { rank: 1, name: LOCAL_NAME, distance: b.result.distance, flier: b.record.flier, record: b.record, earlier };
  }

  const loadWardrobe = (): WardrobeState => parseWardrobe(storage.getItem(WARDROBE_KEY));
  const saveWardrobe = (w: WardrobeState): void => {
    try {
      storage.setItem(WARDROBE_KEY, JSON.stringify(w));
    } catch {
      // Storage full or blocked: the wardrobe lives for this page only.
    }
  };

  return {
    throwsOf: (day) => throwsOn(load(), day).map((t) => t.record),

    async init(): Promise<InitResponse> {
      // The page may be building today's field in a worker (fieldEarly.ts): wait for it rather than build it here.
      await primeEarlyField();
      const s = load();
      const day = postDay();
      const throws = throwsOn(s, day);
      const best = bestOf(throws);
      const row = ownRow(throws);
      const yBest = bestOf(throwsOn(s, addDays(day, -1)));
      let pb: number | undefined;
      for (const d of Object.keys(s.days)) {
        const b = bestOf(throwsOn(s, d));
        if (b !== undefined && (pb === undefined || b.result.distance > pb)) pb = b.result.distance;
      }
      const out: InitResponse = {
        placements: publicPlacements(frozenFor(s, day)),
        builder: builderOf(s, day),
        day,
        dayNumber: dayNumber(day),
        dateLabel: dateLabel(day),
        postKind: opts.replay !== undefined ? 'replay' : 'daily',
        user: { loggedIn: false },
        throws,
        throwsLeft: Math.max(0, THROWS_PER_DAY - throws.length),
        best: best?.result.distance ?? null,
        streak: streakOf(s),
        players: row === undefined ? 0 : 1,
        top: row === undefined ? [] : [{ rank: 1, name: row.name, distance: row.distance, flier: row.flier }],
        missions: evaluateMissions(
          dailyMissions(day),
          throws.map((t) => t.result)
        ),
        commented: false,
        shared: false,
        serverTime: now().toISOString(),
      };
      if (row !== undefined) out.rank = 1;
      out.wardrobe = viewOf(loadWardrobe());
      if (yBest !== undefined) out.yesterdayBest = yBest.result.distance;
      if (pb !== undefined) out.personalBest = pb;
      return out;
    },

    async submitThrow(record: ThrowRecord): Promise<ThrowResponse> {
      // The local stand-in replays the throw like the server does: in idle time, as a network answer would come, not in
      // the stop frame (20 ms of a long task at 6x; perf5).
      await new Promise<void>((done) => {
        if (typeof requestIdleCallback === 'function') requestIdleCallback(() => done(), { timeout: 1000 });
        else setTimeout(done, 0);
      });
      const day = postDay();
      if (record.day !== day) throw fail('wrong_day', `this post is for ${day}`);
      const early = await bandFirst(day, record.flier, (s) => throwsOn(s, day).length);
      const s = load();
      const throws = throwsOn(s, day);
      const prior = throws.find((t) => sameRecord(t.record, record));
      let result: ThrowSummary;
      let isNewBest = false;
      let all = throws;
      let unlocked: string[] = [];
      if (prior !== undefined) {
        result = prior.result;
      } else {
        const frozen = frozenFor(s, day);
        const field = fieldFor(day, frozen);
        const check = checkThrow(
          throws.map((t) => t.record),
          record,
          field,
          early.index === throws.length && early.field === field ? early.band : undefined
        );
        if (!check.ok) throw fail(check.code, check.reason, check.code === 'no_throws_left' ? 409 : check.code === 'wrong_day' ? 400 : 422);
        result = check.summary;
        const oldBest = bestOf(throws);
        isNewBest = oldBest === undefined || result.distance > oldBest.result.distance;
        all = [...throws, { record, result }];
        const sd = dayOf(s, day);
        sd.t = all.map((t) => ({ r: encodeRecord(t.record), s: t.result }));
        const pc = (sd.pc ??= {});
        for (const id of countableLaunches(field, check.result.events, frozen, LOCAL_OWNER)) pc[id] = (pc[id] ?? 0) + 1;
        save(s);
        if (WARDROBE_ON) {
          const w = applyThrow(loadWardrobe(), factsOf(result), day, streakOf(s));
          saveWardrobe(w.state);
          unlocked = w.unlocked;
        }
      }
      const row = ownRow(all);
      const best = row?.distance ?? result.distance;
      return {
        result,
        throwsLeft: Math.max(0, THROWS_PER_DAY - all.length),
        best,
        rank: 1,
        players: 1,
        top: row === undefined ? [] : [{ rank: 1, name: row.name, distance: row.distance, flier: row.flier }],
        streak: streakOf(s),
        missions: evaluateMissions(
          dailyMissions(day),
          all.map((t) => t.result)
        ),
        isNewBest,
        wardrobe: viewOf(loadWardrobe()),
        unlocked,
      };
    },

    async leaderboard(day?: string): Promise<LeaderboardResponse> {
      const d = day ?? postDay();
      if (!isValidDay(d)) throw fail('bad_request', 'day must be YYYY-MM-DD');
      const s = load();
      const row = ownRow(throwsOn(s, d));
      const out: LeaderboardResponse = { day: d, players: row === undefined ? 0 : 1, rows: row === undefined ? [] : [row], placements: publicPlacements(frozenFor(s, d)) };
      if (row !== undefined) out.me = row;
      return out;
    },

    async splash(): Promise<SplashData> {
      const day = postDay();
      const s = load();
      const best = bestOf(throwsOn(s, day));
      const out: SplashData = { day, dayNumber: dayNumber(day), dateLabel: dateLabel(day), players: best === undefined ? 0 : 1, streak: streakOf(s) };
      if (best !== undefined) out.best = best.result.distance;
      const builder = builderOf(s, day);
      if (builder.yesterday !== null) out.builder = { yesterday: builder.yesterday.launches, total: builder.total };
      return out;
    },

    comment: () => Promise.reject(fail('logged_out', 'log in to comment', 401)),
    share: () => Promise.reject(fail('logged_out', 'log in to share', 401)),
    subscribe: () => Promise.reject(fail('logged_out', 'log in to join', 401)),
    setFlair: () => Promise.reject(fail('logged_out', 'log in to set flair', 401)),
    replay: () => (opts.replay !== undefined ? Promise.resolve(opts.replay) : Promise.reject(fail('not_found', 'no replay post in local play', 404))),

    async placement(): Promise<PlacementView> {
      return placementView(load());
    },

    async place(input: PlacementInput): Promise<PlacementView> {
      const parsed = parsePlacementInput(input);
      if (!parsed.ok) throw fail('bad_request', parsed.reason);
      const s = load();
      const t = today();
      if ((s.days[t]?.t.length ?? 0) === 0) throw fail('not_played', 'score a throw today first', 409);
      const target = addDays(t, 1);
      const reason = checkPlacement(parsed.input, baseField(target));
      if (reason !== null) throw fail('invalid_placement', reason, 422);
      dayOf(s, target).pl = parsed.input;
      save(s);
      return placementView(s);
    },

    async removePlacement(day?: string): Promise<PlacementView> {
      const s = load();
      if (day === undefined) {
        const sd = s.days[addDays(today(), 1)];
        if (sd !== undefined) delete sd.pl;
      } else {
        if (!isValidDay(day) || s.days[day]?.pl === undefined) throw fail('not_found', 'you have no object on that day', 404);
        dayOf(s, day).hid = true;
      }
      save(s);
      return placementView(s);
    },

    async report(day: string, objectId: string): Promise<ReportResponse> {
      const s = load();
      if (!isValidDay(day) || !frozenFor(s, day).some((p) => p.id === objectId && p.owner !== LOCAL_OWNER)) throw fail('not_found', 'no such object', 404);
      const sd = dayOf(s, day);
      const rp = (sd.rp ??= []);
      if (rp.includes(objectId)) return { reported: false };
      rp.push(objectId);
      save(s);
      return { reported: true };
    },

    async thank(day: string, placementId: string): Promise<ThanksResponse> {
      const s = load();
      const obj = isValidDay(day) ? frozenFor(s, day).find((p) => p.id === placementId) : undefined;
      if (obj === undefined || obj.owner === null) throw fail('not_found', 'no such object', 404);
      if (obj.owner === LOCAL_OWNER) throw fail('bad_request', 'that is your own object');
      const sd = dayOf(s, day);
      const th = (sd.th ??= []);
      if (th.includes(placementId)) return { thanked: false, thanks: 1 };
      th.push(placementId);
      save(s);
      // No other players here: the sample owner's count is this player's one thanks.
      return { thanked: true, thanks: 1 };
    },

    async builders(day?: string): Promise<BuildersResponse> {
      const d = day ?? postDay();
      if (!isValidDay(d)) throw fail('bad_request', 'day must be YYYY-MM-DD');
      const s = load();
      const counts = s.days[d]?.pc ?? {};
      const rows: BuilderRow[] = [];
      publicPlacements(frozenFor(s, d))
        .map((p) => ({ p, launches: counts[p.id] ?? 0 }))
        .filter((r) => r.launches > 0)
        .sort((a, b) => b.launches - a.launches || a.p.x - b.p.x)
        .slice(0, 10)
        .forEach((r, i) => {
          const prev = rows[i - 1];
          rows.push({ rank: prev !== undefined && prev.launches === r.launches ? prev.rank : i + 1, id: r.p.id, kind: r.p.kind, x: r.p.x, name: r.p.name, launches: r.launches });
        });
      return { day: d, rows };
    },

    async practice(record: ThrowRecord): Promise<PracticeResponse> {
      const day = postDay();
      if (record.day !== day) throw fail('wrong_day', `this post is for ${day}`);
      const early = await bandFirst(day, record.flier, (s) => throwsOn(s, day).length);
      const s = load();
      const scored = throwsOn(s, day).map((t) => t.record);
      const field = fieldFor(day, frozenFor(s, day));
      const check = checkPractice(scored, record, field, early.index === scored.length && early.field === field ? early.band : undefined);
      if (!check.ok) throw fail(check.code, check.reason, 422);
      const w = applyThrow(loadWardrobe(), factsOf(check.summary), null);
      saveWardrobe(w.state);
      return { wardrobe: viewOf(w.state), unlocked: w.unlocked };
    },

    async buyItem(id: string): Promise<WardrobeResponse> {
      const r = buyItem(loadWardrobe(), id);
      if (!r.ok) throw fail('bad_request', r.reason, 409);
      saveWardrobe(r.state);
      return { wardrobe: viewOf(r.state) };
    },

    async equip(loadout: Partial<Record<string, string>>): Promise<WardrobeResponse> {
      const next = equip(loadWardrobe(), loadout);
      saveWardrobe(next);
      return { wardrobe: viewOf(next) };
    },

    async openChest(): Promise<ChestResponse> {
      const day = postDay();
      const s = load();
      const crown = evaluateMissions(
        dailyMissions(day),
        throwsOn(s, day).map((t) => t.result)
      ).crown;
      if (!crown) throw fail('bad_request', 'the chest opens after all three missions', 409);
      const r = openChest(loadWardrobe(), LOCAL_OWNER, day, streakOf(s));
      if (!r.ok) throw fail('bad_request', r.reason, 409);
      saveWardrobe(r.state);
      return { wardrobe: viewOf(r.state), item: r.item, stars: r.stars };
    }
  };
}
