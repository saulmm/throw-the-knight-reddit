/**
 * The game's link to its API, for the scene. The scene never calls fetch or
 * the API directly: it asks this session, which
 * - starts with init (1.5 s at most; on failure or timeout it starts on the
 *   local fake and retries init quietly),
 * - maps the init answer to what the scene needs (sceneStart),
 * - sends scored throws and turns every answer into one outcome, with the
 *   retries that docs/server.md asks for (busy, network, timeout),
 * - fetches the other players' best throws for the flags,
 * - runs Comment and Share, or the login prompt for a logged-out player,
 * - sends the client's Journeys calls.
 * Pure TypeScript: the Devvit calls come in through `SessionPlatform`
 * (platform.ts), so tests run it with the local fake and a fake fetch.
 */
import { THROWS_PER_DAY, sameRecord } from '../../shared/api';
import type {
  ApiErrorCode,
  GameApi,
  InitResponse,
  LeaderRowWithRecord,
  PlacementInput,
  PlacementView,
  PublicPlacement,
  ReplayResponse,
  ThrowResponse,
  ChestResponse,
  PracticeResponse,
  WardrobeResponse,
} from '../../shared/api';
import { ANON_NAME, isCrewName } from '../../shared/placements';
import { addDays } from '../../shared/days';
import type { FlierId, ThrowRecord } from '../../shared/sim/types';
import type { ApiChoice } from './choose';
import { ApiError } from './client';
import { createLocalApi, type KeyValueStore } from './local';

/** The Devvit calls the session needs. All optional: outside Reddit they do nothing. */
export type SessionPlatform = {
  showLoginPrompt?: () => void;
  navigateTo?: (url: string) => void;
  telemetry?: {
    appReady(): Promise<unknown>;
    startJourney(): Promise<unknown>;
    setJourneyId(id: string): void;
  };
};

export type SessionOptions = {
  platform?: SessionPlatform;
  /** Scored records of a day kept on this device (the scene's cache, the guest's store): sent after init when the server lacks them. */
  cachedThrows?: (day: string) => ThrowRecord[];
  /** init gives up after this long and the game starts locally. */
  initTimeoutMs?: number;
  /** Pauses between quiet init retries, then between throw retries. */
  retryMs?: readonly number[];
  /** Pause before sending a throw again after `busy`. */
  busyMs?: number;
  storage?: KeyValueStore;
  now?: () => Date;
  /** Dev log of a server distance that differs from the local replay. */
  warn?: (msg: string) => void;
};

/** Where the start state came from. 'offline': init failed or timed out, the local fake answered. */
export type StartSource = 'server' | 'guest' | 'local' | 'offline';

/** What the scene needs at start, from init. */
export type SceneStart = {
  source: StartSource;
  init: InitResponse;
  day: string;
  /** Build the field with fieldForDay(day, placements). */
  placements: PublicPlacement[];
  /** Name tag by placed object id (the field object's owner). */
  nameTags: Map<string, string>;
  /** The day's scored records in order: the server's, then the ones only this device has. Replay them for the craters. */
  scored: ThrowRecord[];
  /** The records in `scored` that the server does not have yet; the scene sends them with submit(). */
  pending: ThrowRecord[];
  /** Today's best scored distance, or null. */
  best: number | null;
  streak: number;
  rank: number | null;
  players: number;
  yesterdayBest: number;
  personalBest: number;
  /** "Your bomb launched N knights": yesterday's object and today's, or null without one. */
  builder: {
    yesterday: number | null;
    today: number | null;
    total: number;
    /** Thanks for yesterday's object and for today's (0 without one). */
    yesterdayThanks: number;
    todayThanks: number;
  } | null;
  /** "u/name's bomb is on today's field": one other player's object on the field and how many more there are; null with none. */
  shapedBy: { name: string; more: number } | null;
  /** The player joined the subreddit from the game (Reddit cannot be asked, so false is "not known"). */
  subscribed: boolean;
  /** The player set their score flair before. */
  flairSet: boolean;
  /** On a shared-throw post: the throw to watch. */
  replay: ReplayResponse | null;
};

export type SubmitOutcome =
  /** The API scored it. `server` false: the local fake (logged out, offline, local dev). */
  | { kind: 'ok'; response: ThrowResponse; server: boolean }
  /** Refused for good: keep the local result, show the note. `practice` true: the day's scored throws are used up. */
  | {
      kind: 'rejected';
      code: ApiErrorCode | 'unknown';
      note: string;
      practice: boolean;
    }
  /** No answer after the retries: it stays on the device and goes with the next start. */
  | { kind: 'unsent'; note: string };

export type ActionOutcome =
  | { kind: 'done'; url?: string }
  | { kind: 'already' }
  /** The player is logged out: the login prompt is open. */
  | { kind: 'login' }
  | { kind: 'failed'; note: string };

/** A placement call: the new view, the login prompt for a logged-out player, or a short reason. */
export type PlaceOutcome =
  | { kind: 'ok'; view: PlacementView }
  | { kind: 'login' }
  | { kind: 'failed'; note: string; code?: ApiErrorCode };

/** The short note for a refused placement call. */
export function placeNote(code: ApiErrorCode | undefined): string {
  switch (code) {
    case 'not_played':
      return 'Score a throw first';
    case 'invalid_placement':
      return 'Not there · try another spot';
    case 'day_closed':
      return 'Tomorrow just began · too late';
    case 'logged_out':
      return 'Log in to place';
    default:
      return 'Reddit did not answer · try again';
  }
}

/** A best throw of another player, for a flag with a name tag. `avatarUrl`: their snoovatar, when the server has one. */
export type OtherFlag = {
  name: string;
  distance: number;
  flier: FlierId;
  rank: number;
  avatarUrl?: string;
};

/**
 * The other players whose objects are on today's field, for "u/name's bomb is
 * on today's field". Hidden name tags and the player's own object do not count.
 */
export function shapedBy(
  placements: readonly PublicPlacement[],
  me: string | undefined
): { name: string; more: number } | null {
  const names = [
    ...new Set(
      placements
        .map((p) => p.name)
        .filter((n) => n !== ANON_NAME && !isCrewName(n) && n !== '' && n !== me)
    ),
  ];
  const first = names[0];
  return first === undefined ? null : { name: first, more: names.length - 1 };
}

/** The quiet note for a refused throw. */
export function rejectNote(code: ApiErrorCode | 'unknown'): string {
  switch (code) {
    case 'no_throws_left':
      return 'Five throws already today · not scored';
    case 'wrong_day':
    case 'day_closed':
      return 'This day is closed · not scored';
    case 'replay_post':
      return 'A replay post · not scored';
    case 'invalid_throw':
      return 'The server could not check this throw · not scored';
    case 'logged_out':
      return 'Log in to save your score';
    default:
      return 'Not scored';
  }
}

const wait = (ms: number): Promise<void> =>
  new Promise((r) => setTimeout(r, ms));

/** Builds the scene's start state from an init answer and the records this device has for the day. */
export function sceneStart(
  source: StartSource,
  init: InitResponse,
  cached: readonly ThrowRecord[] = [],
  replay: ReplayResponse | null = null
): SceneStart {
  const scored = init.throws.map((t) => t.record);
  const pending: ThrowRecord[] = [];
  for (const r of cached) {
    if (r.day !== init.day || scored.length + pending.length >= THROWS_PER_DAY)
      continue;
    if (
      scored.some((s) => sameRecord(s, r)) ||
      pending.some((s) => sameRecord(s, r))
    )
      continue;
    pending.push(r);
  }
  const b = init.builder;
  return {
    source,
    init,
    day: init.day,
    placements: init.placements,
    nameTags: new Map(init.placements.map((p) => [p.id, p.name])),
    scored: [...scored, ...pending],
    pending,
    best: init.best,
    streak: init.streak,
    rank: init.rank ?? null,
    players: init.players,
    yesterdayBest: init.yesterdayBest ?? 0,
    personalBest: init.personalBest ?? 0,
    builder:
      b === undefined ||
      (b.today === null && b.yesterday === null && b.total === 0)
        ? null
        : {
            yesterday: b.yesterday?.launches ?? null,
            today: b.today?.launches ?? null,
            total: b.total,
            yesterdayThanks: b.yesterday?.thanks ?? 0,
            todayThanks: b.today?.thanks ?? 0,
          },
    shapedBy: shapedBy(init.placements, init.user.name),
    subscribed: init.subscribed === true,
    flairSet: init.flairSet === true,
    replay,
  };
}

/** The distance to show for a throw: the server's, and whether it differs from the local replay. */
export function serverTruth(
  local: number,
  response: ThrowResponse
): { distance: number; mismatch: boolean } {
  const d = response.result.distance;
  return { distance: d, mismatch: Math.abs(d - local) > 0.05 };
}

/** Two frozen lists build the same field when they hold the same objects at the same places. */
export function samePlacements(
  a: readonly PublicPlacement[],
  b: readonly PublicPlacement[]
): boolean {
  const key = (l: readonly PublicPlacement[]): string =>
    l.map((p) => `${p.id}:${p.kind}:${p.x}:${p.y ?? ''}`).join(',');
  return key(a) === key(b);
}

export class GameSession {
  readonly choice: ApiChoice;
  /** The API in use: the chosen one, or the local fake while init has not answered. */
  private active: GameApi;
  private readonly fallback: GameApi;
  private readonly opts: SessionOptions;
  private readonly retryMs: readonly number[];
  private startState: SceneStart | null = null;
  private online = false;
  private readied = false;
  private tapped = false;
  /** Called once when a quiet init retry succeeds and its field matches the one in play. */
  onOnline: ((start: SceneStart) => void) | null = null;

  constructor(choice: ApiChoice, opts: SessionOptions = {}) {
    this.choice = choice;
    this.opts = opts;
    this.retryMs = opts.retryMs ?? [2000, 5000, 12000, 30000];
    // Offline inside Reddit: no sample objects, the post's day. Local dev: the chosen local fake.
    this.fallback =
      choice.mode === 'local'
        ? choice.api
        : createLocalApi({
            ...(opts.storage !== undefined ? { storage: opts.storage } : {}),
            ...(opts.now !== undefined ? { now: opts.now } : {}),
            ...(choice.postDay !== undefined ? { day: choice.postDay } : {}),
            placementsOf: () => [],
          });
    this.active = choice.api;
  }

  get mode(): ApiChoice['mode'] {
    return this.choice.mode;
  }

  /** True when scored throws reach the server. */
  get scoresOnServer(): boolean {
    return this.choice.mode === 'server' && this.online;
  }

  get loggedIn(): boolean {
    return this.choice.loggedIn;
  }

  /** init within the time limit, mapped for the scene. Never rejects: on failure the game starts on the local fake. */
  async start(): Promise<SceneStart> {
    const timeout = this.opts.initTimeoutMs ?? 1500;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<null>(
      (r) => (timer = setTimeout(() => r(null), timeout))
    );
    const first = this.loadStart(this.choice.api).catch(() => null);
    const got = await Promise.race([first, timedOut]);
    clearTimeout(timer);
    if (got !== null) {
      this.online = true;
      this.startState = got;
      return got;
    }
    this.active = this.fallback;
    const local = await this.loadStart(this.fallback, 'offline');
    this.startState = local;
    if (this.choice.mode !== 'local') void this.retryInit(first);
    return local;
  }

  private async loadStart(
    api: GameApi,
    source?: StartSource
  ): Promise<SceneStart> {
    const init = await api.init();
    let replay: ReplayResponse | null = null;
    if (init.postKind === 'replay') {
      try {
        replay = await api.replay();
      } catch {
        replay = null;
      }
    }
    const cached = this.opts.cachedThrows?.(init.day) ?? [];
    const src: StartSource =
      source ?? (this.choice.mode === 'server' ? 'server' : this.choice.mode);
    return sceneStart(src, init, cached, replay);
  }

  /** Quiet init retries after a failed start. Goes online only when the server's field is the one in play. */
  private async retryInit(first: Promise<SceneStart | null>): Promise<void> {
    let got = await first;
    for (let i = 0; got === null && i < this.retryMs.length; i++) {
      await wait(this.retryMs[i] ?? 30000);
      got = await this.loadStart(this.choice.api).catch(() => null);
    }
    const played = this.startState;
    if (got === null || played === null) return;
    if (
      got.day !== played.day ||
      !samePlacements(got.placements, played.placements)
    ) {
      this.opts.warn?.(
        `init came back late with another field (${got.day}); this session stays local`
      );
      return;
    }
    this.active = this.choice.api;
    this.online = true;
    this.onOnline?.(got);
  }

  /** Sends one scored throw. Never rejects. */
  async submit(record: ThrowRecord): Promise<SubmitOutcome> {
    const api = this.active;
    const server = api === this.choice.api && this.choice.mode === 'server';
    let busy = 0;
    let tries = 0;
    for (;;) {
      try {
        const response = await api.submitThrow(record);
        if (server && response.journeyId !== undefined)
          this.opts.platform?.telemetry?.setJourneyId(response.journeyId);
        return { kind: 'ok', response, server };
      } catch (e) {
        const err = e instanceof ApiError ? e : null;
        if (err?.code === 'busy' && busy < 4) {
          busy++;
          await wait(this.opts.busyMs ?? 500);
          continue;
        }
        if (err !== null && err.retryable && err.code !== 'busy') {
          const pause = this.retryMs[tries];
          tries++;
          if (pause !== undefined && tries <= 3) {
            await wait(pause);
            continue;
          }
          return {
            kind: 'unsent',
            note: 'No connection · saved on this device',
          };
        }
        const code = err?.code ?? 'unknown';
        return {
          kind: 'rejected',
          code,
          note: rejectNote(code),
          practice: code === 'no_throws_left',
        };
      }
    }
  }

  /** The other players' best throws of the day, best first. Empty when there are none or the call fails. */
  async flags(limit = 10): Promise<OtherFlag[]> {
    if (this.choice.mode === 'local' || !this.online) return [];
    try {
      const board = await this.active.leaderboard();
      const me = this.startState?.init.user.name;
      return board.rows
        .filter((r: LeaderRowWithRecord) => r.name !== me)
        .slice(0, limit)
        .map((r) => ({
          name: r.name,
          distance: r.distance,
          flier: r.flier,
          rank: r.rank,
          ...(r.avatarUrl !== undefined ? { avatarUrl: r.avatarUrl } : {}),
        }));
    } catch {
      return [];
    }
  }

  /** The top three of the day before `day` (real players), for faded signs on a quiet field. Empty on failure. */
  async yesterdayTop(day: string): Promise<OtherFlag[]> {
    if (this.choice.mode === 'local' || !this.online) return [];
    try {
      const board = await this.active.leaderboard(addDays(day, -1));
      return board.rows.slice(0, 3).map((r) => ({
        name: r.name,
        distance: r.distance,
        flier: r.flier,
        rank: r.rank,
        ...(r.avatarUrl !== undefined ? { avatarUrl: r.avatarUrl } : {}),
      }));
    } catch {
      return [];
    }
  }

  /** The player's own rank, from the leaderboard; null when unknown. */
  async rank(): Promise<{ rank: number; players: number } | null> {
    if (!this.scoresOnServer) return null;
    try {
      const board = await this.active.leaderboard();
      return board.me === undefined
        ? null
        : { rank: board.me.rank, players: board.players };
    } catch {
      return null;
    }
  }

  /** The Comment button. Only after an explicit tap. */
  comment(): Promise<ActionOutcome> {
    return this.action(() =>
      this.active.comment().then(() => ({ kind: 'done' as const }))
    );
  }

  /** The Share button: a replay post of one scored throw (0-based), else of the day's best. */
  share(throwIndex?: number): Promise<ActionOutcome> {
    return this.action(() =>
      this.active.share(throwIndex).then((r) => ({ kind: 'done' as const, url: r.url }))
    );
  }

  /** The Join button: subscribes the player to the subreddit. Only after an explicit tap, never automatically (Reddit's rule). */
  subscribe(): Promise<ActionOutcome> {
    // Reddit refuses the subscribe API for apps it has not approved ("Reddit did not answer" on the live post,
    // 2026-11-16), so inside Reddit the link opens the subreddit, where Reddit's own Join button works.
    if (this.choice.inReddit) {
      this.open(
        `https://www.reddit.com/r/${this.choice.subreddit ?? 'ThrowTheKnight'}/`
      );
      return Promise.resolve({ kind: 'done' as const });
    }
    return this.action(() =>
      this.active.subscribe().then(() => ({ kind: 'done' as const }))
    );
  }

  /** The "Set my flair" link: the player's best and streak as their user flair. Only after an explicit tap. */
  setFlair(): Promise<ActionOutcome> {
    return this.action(() =>
      this.active.setFlair().then(() => ({ kind: 'done' as const }))
    );
  }

  /**
   * Wardrobe calls (practice throws, buy, wear, the crown chest) on the API in use: the server's for a logged-in
   * player, the device's for a guest or offline. Null when it did not answer; the scene keeps its last state.
   */
  async wardrobe<T>(call: (api: GameApi) => Promise<T>): Promise<T | null> {
    try {
      return await call(this.active);
    } catch {
      return null;
    }
  }

  practice(record: ThrowRecord): Promise<PracticeResponse | null> {
    return this.wardrobe((a) => a.practice(record));
  }

  buyItem(id: string): Promise<WardrobeResponse | null> {
    return this.wardrobe((a) => a.buyItem(id));
  }

  equip(
    loadout: Partial<Record<string, string>>
  ): Promise<WardrobeResponse | null> {
    return this.wardrobe((a) => a.equip(loadout));
  }

  openChest(): Promise<ChestResponse | null> {
    return this.wardrobe((a) => a.openChest());
  }

  private async action(
    call: () => Promise<ActionOutcome>
  ): Promise<ActionOutcome> {
    if (!this.choice.loggedIn) {
      // Logged out: the login prompt, on the tap (CLAUDE.md: showLoginPrompt only at the result).
      this.opts.platform?.showLoginPrompt?.();
      return { kind: 'login' };
    }
    if (!this.scoresOnServer)
      return { kind: 'failed', note: 'No connection · try again later' };
    try {
      return await call();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined;
      if (code === 'already_done') return { kind: 'already' };
      if (code === 'logged_out') {
        this.opts.platform?.showLoginPrompt?.();
        return { kind: 'login' };
      }
      if (code === 'not_played')
        return { kind: 'failed', note: 'Score a throw first' };
      return { kind: 'failed', note: 'Reddit did not answer · try again' };
    }
  }

  /**
   * True when this player can place objects: logged in to Reddit, or local
   * dev (the local fake keeps the placement on the device).
   */
  get canPlace(): boolean {
    return this.choice.loggedIn || this.choice.mode === 'local';
  }

  /** The name on the player's own object's tag: the Reddit username, "you" in local dev. */
  get playerName(): string {
    return this.startState?.init.user.name ?? 'you';
  }

  /** Reads the player's placement for tomorrow. A logged-out player gets the login prompt. */
  placement(): Promise<PlaceOutcome> {
    return this.placeCall(() => this.active.placement());
  }

  /** Places or moves the player's object on tomorrow's field. Only on an explicit tap. */
  place(input: PlacementInput): Promise<PlaceOutcome> {
    return this.placeCall(() => this.active.place(input));
  }

  /**
   * The "Thanks!" button on the end card: a fixed thanks to the owner of a
   * placed object of `day`. Only on an explicit tap. A logged-out player in
   * Reddit gets the login prompt; local dev thanks on the device.
   */
  async thank(day: string, placementId: string): Promise<ActionOutcome> {
    if (!this.canPlace) {
      this.opts.platform?.showLoginPrompt?.();
      return { kind: 'login' };
    }
    if (this.choice.mode === 'server' && !this.scoresOnServer)
      return { kind: 'failed', note: 'No connection · try again later' };
    try {
      const r = await this.active.thank(day, placementId);
      return r.thanked ? { kind: 'done' } : { kind: 'already' };
    } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined;
      if (code === 'logged_out') {
        this.opts.platform?.showLoginPrompt?.();
        return { kind: 'login' };
      }
      if (code === 'not_played')
        return { kind: 'failed', note: 'Score a throw first' };
      return { kind: 'failed', note: 'Reddit did not answer · try again' };
    }
  }

  /** Removes the player's object from tomorrow's field. */
  removePlacement(): Promise<PlaceOutcome> {
    return this.placeCall(() => this.active.removePlacement());
  }

  private async placeCall(
    call: () => Promise<PlacementView>
  ): Promise<PlaceOutcome> {
    if (!this.canPlace) {
      this.opts.platform?.showLoginPrompt?.();
      return { kind: 'login' };
    }
    if (this.choice.mode === 'server' && !this.scoresOnServer)
      return { kind: 'failed', note: 'No connection · try again later' };
    try {
      return { kind: 'ok', view: await call() };
    } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined;
      if (code === 'logged_out') {
        this.opts.platform?.showLoginPrompt?.();
        return { kind: 'login' };
      }
      return code === undefined
        ? { kind: 'failed', note: placeNote(code) }
        : { kind: 'failed', note: placeNote(code), code };
    }
  }

  /** Opens a link (a replay post, today's post) through Reddit when the game runs there. */
  open(url: string): void {
    if (this.opts.platform?.navigateTo !== undefined)
      this.opts.platform.navigateTo(url);
    else window.open(url, '_blank', 'noopener');
  }

  /** Journeys: the first interactive frame. Once per session. */
  appReady(): void {
    if (this.readied) return;
    this.readied = true;
    void this.opts.platform?.telemetry?.appReady().catch(() => undefined);
  }

  /**
   * Journeys: "Done for today" ends the day's journey before the last scored
   * throw. The server takes the score from its own records. Logged out or
   * offline: nothing is sent.
   */
  doneForToday(): void {
    if (!this.scoresOnServer || !this.loggedIn) return;
    void this.active.endJourney?.().catch(() => undefined);
  }

  /**
   * Journeys: the first explicit tap of the day starts the journey, for a
   * logged-in player with no scored throw today. No action fields: nothing
   * personal goes in.
   */
  firstTap(): void {
    if (this.tapped) return;
    this.tapped = true;
    const s = this.startState;
    if (!this.scoresOnServer || s === null || s.init.throws.length > 0) return;
    void this.opts.platform?.telemetry?.startJourney().catch(() => undefined);
  }
}
