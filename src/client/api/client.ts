/**
 * The typed HTTP client for the game's endpoints (contract: src/shared/api.ts,
 * docs: docs/server.md). Each call has a timeout; GETs try once more after a
 * network failure or a timeout. Failures throw ApiError.
 */
import type {
  ApiErrorBody,
  ApiErrorCode,
  BuildersResponse,
  CommentResponse,
  FlairResponse,
  GameApi,
  InitResponse,
  LeaderboardResponse,
  PlacementInput,
  PlacementView,
  ReplayResponse,
  ReportResponse,
  ThanksResponse,
  ShareResponse,
  SplashData,
  SubscribeResponse,
  ThrowResponse, ChestResponse, PracticeResponse, WardrobeResponse } from '../../shared/api';
import type { ThrowRecord } from '../../shared/sim/types';
import { takeEarlyInit } from '../fieldCache';

/**
 * kind: 'network' (no answer), 'timeout', 'http' (the server answered with an
 * error; see code), 'parse' (the answer was not the expected JSON).
 */
export class ApiError extends Error {
  constructor(
    readonly kind: 'network' | 'timeout' | 'http' | 'parse',
    message: string,
    readonly status?: number,
    readonly code?: ApiErrorCode
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** True when trying again later can help. */
  get retryable(): boolean {
    return this.kind === 'network' || this.kind === 'timeout' || this.code === 'busy' || (this.status ?? 0) >= 500;
  }
}

export type ApiClientOptions = {
  /** Prefix of every path; '' in a Devvit post. */
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Per attempt. */
  timeoutMs?: number;
  /** Pause before the GET retry. */
  retryDelayMs?: number;
};

const DEFAULT_TIMEOUT_MS = 8000;
/** The early init request (fieldEarly.ts) is waited for this long at most, then asked again normally. */
const EARLY_INIT_MS = 3000;

function isErrorBody(v: unknown): v is ApiErrorBody {
  if (typeof v !== 'object' || v === null) return false;
  const e = (v as { error?: unknown }).error;
  return typeof e === 'object' && e !== null && typeof (e as { code?: unknown }).code === 'string';
}

export function createApiClient(opts: ApiClientOptions = {}): GameApi {
  const base = opts.baseUrl ?? '';
  const doFetch = opts.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retryDelayMs = opts.retryDelayMs ?? 400;

  async function once<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res: Response;
    try {
      const init: RequestInit = { method, signal: ctrl.signal, headers: { accept: 'application/json' } };
      if (body !== undefined) {
        init.body = JSON.stringify(body);
        init.headers = { accept: 'application/json', 'content-type': 'application/json' };
      }
      // The page asked for init before game.js arrived (fieldEarly.ts): that answer is used once.
      const early = method === 'GET' && path === '/api/init' && opts.fetch === undefined && base === '' ? takeEarlyInit() : null;
      // The early answer is a bonus, never a risk (the Devvit webview is not verified, perf5): a failed, refused or slow
      // early request (over EARLY_INIT_MS) falls back to a normal request, with one log line.
      const got = early === null ? null : await useEarly(early);
      res = got ?? (await doFetch(`${base}${path}`, init));
    } catch (e) {
      if (ctrl.signal.aborted) throw new ApiError('timeout', `${method} ${path} timed out after ${timeoutMs} ms`);
      throw new ApiError('network', `${method} ${path} failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      clearTimeout(timer);
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new ApiError('parse', `${method} ${path}: the answer is not JSON`, res.status);
    }
    if (!res.ok) {
      if (isErrorBody(json)) throw new ApiError('http', json.error.message, res.status, json.error.code);
      throw new ApiError('http', `${method} ${path}: HTTP ${res.status}`, res.status);
    }
    return json as T;
  }

  async function useEarly(early: Promise<Response>): Promise<Response | null> {
    const why = await Promise.race([
      early.then(
        (r) => (r.ok ? r : `HTTP ${r.status}`),
        (e: unknown) => `error: ${e instanceof Error ? e.message : String(e)}`
      ),
      new Promise<string>((r) => setTimeout(() => r(`timeout ${EARLY_INIT_MS} ms`), EARLY_INIT_MS)),
    ]);
    if (typeof why !== 'string') return why;
    console.info(`[moe] early init fallback (${why}): asking again`);
    return null;
  }

  async function get<T>(path: string): Promise<T> {
    try {
      return await once<T>('GET', path);
    } catch (e) {
      if (!(e instanceof ApiError) || (e.kind !== 'network' && e.kind !== 'timeout')) throw e;
      await new Promise((r) => setTimeout(r, retryDelayMs));
      return once<T>('GET', path);
    }
  }

  return {
    init: () => get<InitResponse>('/api/init'),
    // Not retried here. Sending the same record again is safe: the server answers with the stored result.
    submitThrow: (record: ThrowRecord) => once<ThrowResponse>('POST', '/api/throw', { record }),
    leaderboard: (day?: string) => get<LeaderboardResponse>(day === undefined ? '/api/leaderboard' : `/api/leaderboard?day=${encodeURIComponent(day)}`),
    splash: () => get<SplashData>('/api/splash'),
    comment: () => once<CommentResponse>('POST', '/api/comment'),
    share: (throwIndex?: number) => once<ShareResponse>('POST', '/api/share', throwIndex === undefined ? {} : { throwIndex }),
    replay: () => get<ReplayResponse>('/api/replay'),
    placement: () => get<PlacementView>('/api/placement'),
    // Placing again with the same body is safe: the last placement counts.
    place: (input: PlacementInput) => once<PlacementView>('POST', '/api/placement', input),
    removePlacement: (day?: string) => once<PlacementView>('DELETE', day === undefined ? '/api/placement' : `/api/placement?day=${encodeURIComponent(day)}`),
    report: (day: string, objectId: string) => once<ReportResponse>('POST', '/api/placement/report', { day, objectId }),
    // Sending it again is safe: a repeat answers thanked: false.
    thank: (day: string, placementId: string) => once<ThanksResponse>('POST', '/api/thanks', { day, placementId }),
    builders: (day?: string) => get<BuildersResponse>(day === undefined ? '/api/builders' : `/api/builders?day=${encodeURIComponent(day)}`),
    // Both only on the player's tap; sending either again is safe.
    subscribe: () => once<SubscribeResponse>('POST', '/api/subscribe'),
    setFlair: () => once<FlairResponse>('POST', '/api/flair'),
    // Wardrobe. A practice record sent twice counts once (the server keeps the last few it counted).
    practice: (record: ThrowRecord) => once<PracticeResponse>('POST', '/api/practice', { record }),
    buyItem: (id: string) => once<WardrobeResponse>('POST', '/api/wardrobe/buy', { id }),
    equip: (loadout: Partial<Record<string, string>>) => once<WardrobeResponse>('POST', '/api/wardrobe/equip', { loadout }),
    openChest: () => once<ChestResponse>('POST', '/api/wardrobe/chest'),
    // Only on the player's tap; sending it again is safe (the server ends a journey once).
    endJourney: () => once<unknown>('POST', '/api/telemetry/journey/end'),
  };
}
