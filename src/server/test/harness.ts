/** Test wiring: the real Hono app over the fake Redis, a fake Reddit, a fake telemetry and a settable clock. */
import { createApp } from '../app';
import type { Deps, RedditPort, RequestContext, TelemetryPort } from '../core/ports';
import { FakeRedis } from './fake-redis';

export type Harness = {
  redis: FakeRedis;
  deps: Deps;
  ctx: RequestContext;
  /** Milliseconds since the epoch; tests move it. */
  clock: { now: number };
  /** `avatars`: the fake snoovatar URL by username; a name not in it has none. */
  reddit: RedditPort & { calls: { fn: string; args: unknown }[]; failNext: string | null; avatars: Map<string, string> };
  telemetry: TelemetryPort & { events: string[] };
  request(method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown }>;
};

export function makeHarness(isoNow = '2026-11-14T12:00:00Z'): Harness {
  const clock = { now: Date.parse(isoNow) };
  const redis = new FakeRedis(() => clock.now);
  const ctx: RequestContext = { subredditName: 'testsub' };
  let posts = 0;
  const calls: { fn: string; args: unknown }[] = [];
  const state = { failNext: null as string | null };
  const rec = <T>(fn: string, args: unknown, make: () => T): T => {
    calls.push({ fn, args });
    if (state.failNext === fn) {
      state.failNext = null;
      throw new Error(`${fn} failed (test)`);
    }
    return make();
  };
  const newPost = (): { id: string; url: string } => {
    posts++;
    return { id: `t3_post${posts}`, url: `https://reddit.example/post${posts}` };
  };
  const reddit: Harness['reddit'] = {
    calls,
    get failNext() {
      return state.failNext;
    },
    set failNext(v: string | null) {
      state.failNext = v;
    },
    submitDailyPost: async (args) => rec('submitDailyPost', args, newPost),
    submitUserComment: async (args) => rec('submitUserComment', args, () => ({ id: `t1_c${calls.length}` })),
    submitAppComment: async (args) => rec('submitAppComment', args, () => ({ id: `t1_app${calls.length}` })),
    avatars: new Map<string, string>(),
    snoovatarUrl: async (name) => rec('snoovatarUrl', name, () => reddit.avatars.get(name)),
    subscribeUser: async () => rec('subscribeUser', undefined, () => undefined),
    submitReplayPost: async (args) => rec('submitReplayPost', args, newPost),
    setUserFlair: async (args) => rec('setUserFlair', args, () => undefined),
    removeReplayPosts: async (name) => rec('removeReplayPosts', name, () => 2),
    userIdByName: async (name) => rec('userIdByName', name, () => (name === 'alice' ? 't2_alice' : undefined)),
  };
  let journeys = 0;
  const telemetry: Harness['telemetry'] = {
    events: [],
    async startJourney() {
      journeys++;
      this.events.push(`start:j${journeys}`);
      return `j${journeys}`;
    },
    async progress(id, p, action) {
      this.events.push(`progress:${id}:${p.toFixed(2)}:${action}`);
    },
    async end(id, score) {
      this.events.push(`end:${id}:${score}`);
    },
    async appReady() {
      this.events.push('appReady');
    },
  };
  const deps: Deps = {
    redis,
    reddit,
    telemetry,
    context: () => ({ ...ctx }),
    now: () => new Date(clock.now),
    log: { info: () => {}, warn: () => {}, error: () => {} },
  };
  const app = createApp(deps);
  return {
    redis,
    deps,
    ctx,
    clock,
    reddit,
    telemetry,
    async request(method, path, body) {
      const init: RequestInit = { method };
      if (body !== undefined) {
        init.body = typeof body === 'string' ? body : JSON.stringify(body);
        init.headers = { 'content-type': 'application/json' };
      }
      const res = await app.request(path, init);
      return { status: res.status, body: (await res.json()) as unknown };
    },
  };
}

/** Logs the harness in as a player on the daily post of `day`. */
export function playAs(h: Harness, userId: string, username: string, day: string, postId = 't3_daily'): void {
  h.ctx.userId = userId;
  h.ctx.username = username;
  h.ctx.postId = postId;
  h.ctx.postData = { kind: 'daily', day };
}

export function logOut(h: Harness): void {
  delete h.ctx.userId;
  delete h.ctx.username;
}
