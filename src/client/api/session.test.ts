import { describe, expect, it } from 'vitest';
import { THROWS_PER_DAY } from '../../shared/api';
import type {
  InitResponse,
  LeaderRowWithRecord,
  PublicPlacement,
  ThrowResponse,
} from '../../shared/api';
import { dailyMissions, evaluateMissions } from '../../shared/missions';
import { fieldForDay } from '../../shared/placements';
import { simulate } from '../../shared/sim/sim';
import type { ThrowRecord } from '../../shared/sim/types';
import { chooseApi, postDayOf } from './choose';
import { createLocalApi, type KeyValueStore } from './local';
import { snapX } from '../placeRules';
import {
  GameSession,
  rejectNote,
  samePlacements,
  sceneStart,
  serverTruth,
  shapedBy,
  type SessionPlatform,
} from './session';

const DAY = '2026-11-14';
const rec = (over: Partial<ThrowRecord> = {}): ThrowRecord => ({
  day: DAY,
  flier: 'balanced',
  power: 900,
  angle: 450,
  inputs: [],
  ...over,
});
const PLACED: PublicPlacement[] = [
  { id: 'p1', kind: 'bomb', x: 400, name: 'carla' },
];
const at = (iso: string) => () => new Date(iso);

function store(): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
  };
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
const err = (status: number, code: string): Response =>
  json(status, { error: { code, message: code } });

function initBody(over: Partial<InitResponse> = {}): InitResponse {
  return {
    day: DAY,
    dayNumber: 2,
    dateLabel: 'Sat 14 Nov',
    postKind: 'daily',
    user: { id: 't2_a', name: 'alice', loggedIn: true },
    throws: [],
    throwsLeft: THROWS_PER_DAY,
    best: null,
    streak: 4,
    players: 12,
    top: [],
    missions: evaluateMissions(dailyMissions(DAY), []),
    commented: false,
    shared: false,
    serverTime: `${DAY}T12:00:00.000Z`,
    placements: PLACED,
    ...over,
  };
}

function throwBody(
  record: ThrowRecord,
  over: Partial<ThrowResponse> = {}
): ThrowResponse {
  const distance = simulate(record, fieldForDay(DAY, PLACED)).distance;
  return {
    result: {
      distance,
      zone: 1,
      stars: 0,
      bestCombo: 0,
      slams: 0,
      rockets: 0,
      golden: false,
      perfect: false,
    },
    throwsLeft: 2,
    best: distance,
    rank: 3,
    players: 13,
    top: [],
    streak: 5,
    missions: evaluateMissions(dailyMissions(DAY), []),
    isNewBest: true,
    ...over,
  };
}

type Route = (method: string, body: unknown) => Response | Promise<Response>;

/** A fetch that answers by path; it records every call. */
function fakeFetch(
  routes: Record<string, Route>
): typeof fetch & { calls: { method: string; path: string; body: unknown }[] } {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const f = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const path = String(input).split('?')[0] ?? '';
    const method = init?.method ?? 'GET';
    const body =
      init?.body === undefined ? undefined : JSON.parse(String(init.body));
    calls.push({ method, path, body });
    const r = routes[`${method} ${path}`];
    if (r === undefined) return err(404, 'not_found');
    return r(method, body);
  };
  return Object.assign(f as typeof fetch, { calls });
}

const IN_REDDIT = {
  postId: 't3_daily',
  userId: 't2_a',
  username: 'alice',
  postData: { kind: 'daily', day: DAY },
};
const LOGGED_OUT = {
  postId: 't3_daily',
  postData: { kind: 'daily', day: DAY },
};
const FAST = { retryMs: [0, 0, 0, 0], busyMs: 0 };

describe('chooseApi', () => {
  it('picks the local fake outside Reddit, the server when logged in, and the guest API when logged out', () => {
    expect(chooseApi(undefined)).toMatchObject({
      mode: 'local',
      inReddit: false,
      loggedIn: false,
    });
    // The local dev stub has a context without a postId.
    expect(chooseApi({ postData: { day: DAY } })).toMatchObject({
      mode: 'local',
      postDay: DAY,
    });
    expect(chooseApi(IN_REDDIT)).toMatchObject({
      mode: 'server',
      inReddit: true,
      loggedIn: true,
      postDay: DAY,
    });
    expect(chooseApi(LOGGED_OUT)).toMatchObject({
      mode: 'guest',
      inReddit: true,
      loggedIn: false,
    });
  });

  it('gives the Share card the daily post link, never a replay post or a local one', () => {
    expect(chooseApi(IN_REDDIT).postLink).toBe('https://redd.it/daily');
    expect(chooseApi({ ...LOGGED_OUT, postData: { kind: 'replay', day: DAY } }).postLink).toBeUndefined();
    expect(chooseApi(undefined).postLink).toBeUndefined();
  });

  it('reads the day from post data only when it is a day', () => {
    expect(postDayOf({ kind: 'daily', day: DAY })).toBe(DAY);
    expect(postDayOf({ day: 'tomorrow' })).toBeUndefined();
    expect(postDayOf(undefined)).toBeUndefined();
  });
});

describe('sceneStart', () => {
  it('maps init to the scene: field objects, name tags, throws in order, and the numbers', () => {
    const a = rec({ power: 700 });
    const b = rec({ power: 800 });
    const init = initBody({
      throws: [{ record: a, result: throwBody(a).result }],
      best: 120,
      rank: 3,
      yesterdayBest: 300,
      personalBest: 900,
      builder: { today: null, yesterday: { id: 'p2', launches: 4 }, total: 9 },
    });
    // The device has a throw the server lacks (a lost answer), and the server's one again.
    const s = sceneStart('server', init, [a, b, rec({ day: '2026-11-13' })]);
    expect(s.day).toBe(DAY);
    expect(s.placements).toEqual(PLACED);
    expect(s.nameTags.get('p1')).toBe('carla');
    expect(s.scored).toEqual([a, b]);
    expect(s.pending).toEqual([b]);
    expect(s).toMatchObject({
      best: 120,
      streak: 4,
      rank: 3,
      players: 12,
      yesterdayBest: 300,
      personalBest: 900,
      builder: { yesterday: 4, today: null, total: 9 },
    });
  });

  it("never makes more than the day's scored throws, and has no builder line without an object", () => {
    const s = sceneStart(
      'local',
      initBody({ user: { loggedIn: false } }),
      Array.from({ length: THROWS_PER_DAY + 1 }, (_, i) =>
        rec({ power: 600 + i * 50 })
      )
    );
    expect(s.scored).toHaveLength(THROWS_PER_DAY);
    expect(s).toMatchObject({
      rank: null,
      yesterdayBest: 0,
      personalBest: 0,
      builder: null,
    });
  });

  it('compares frozen lists by object, not by name', () => {
    expect(samePlacements(PLACED, [{ ...PLACED[0]!, name: 'a builder' }])).toBe(
      true
    );
    expect(samePlacements(PLACED, [])).toBe(false);
  });
});

describe('GameSession start', () => {
  it('starts from the server init when it answers in time', async () => {
    const fetch = fakeFetch({ 'GET /api/init': () => json(200, initBody()) });
    const s = new GameSession(
      chooseApi(IN_REDDIT, { fetch, storage: store() }),
      FAST
    );
    const start = await s.start();
    expect(start.source).toBe('server');
    expect(start.placements).toEqual(PLACED);
    expect(s.scoresOnServer).toBe(true);
  });

  it('starts locally on the post day after 1.5 s, with no sample objects, and goes online when init answers later', async () => {
    let calls = 0;
    const fetch = fakeFetch({
      'GET /api/init': async () => {
        calls++;
        if (calls === 1) await new Promise((r) => setTimeout(r, 60));
        return json(200, initBody({ placements: [] }));
      },
    });
    const s = new GameSession(
      chooseApi(IN_REDDIT, {
        fetch,
        storage: store(),
        now: at('2026-11-15T01:00:00Z'),
      }),
      { ...FAST, initTimeoutMs: 10, storage: store() }
    );
    const online = new Promise((r) => (s.onOnline = r));
    const start = await s.start();
    expect(start).toMatchObject({
      source: 'offline',
      day: DAY,
      placements: [],
    });
    expect(s.scoresOnServer).toBe(false);
    await online;
    expect(s.scoresOnServer).toBe(true);
  });

  it('stays local for the session when the late init has another field', async () => {
    const warned: string[] = [];
    const fetch = fakeFetch({
      'GET /api/init': () =>
        new Promise((r) => setTimeout(() => r(json(200, initBody())), 40)),
    });
    const s = new GameSession(
      chooseApi(IN_REDDIT, { fetch, storage: store() }),
      {
        ...FAST,
        initTimeoutMs: 5,
        storage: store(),
        warn: (m) => warned.push(m),
      }
    );
    let went = false;
    s.onOnline = () => (went = true);
    await s.start();
    await new Promise((r) => setTimeout(r, 80));
    expect(went).toBe(false);
    expect(warned).toHaveLength(1);
  });

  it('opens a replay post in watch mode with the shared record', async () => {
    const shared = rec({ power: 950 });
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody({ postKind: 'replay' })),
      'GET /api/replay': () =>
        json(200, {
          day: DAY,
          record: shared,
          name: 'bob',
          distance: 512.3,
          placements: PLACED,
        }),
    });
    const start = await new GameSession(
      chooseApi(IN_REDDIT, { fetch, storage: store() }),
      FAST
    ).start();
    expect(start.replay).toMatchObject({ record: shared, name: 'bob' });
  });
});

describe('GameSession submit', () => {
  it('returns the server answer as the truth and passes the journey id on', async () => {
    const r = rec();
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody()),
      'POST /api/throw': () => json(200, throwBody(r, { journeyId: 'j9' })),
    });
    const journeys: string[] = [];
    const platform: SessionPlatform = {
      telemetry: {
        appReady: async () => 0,
        startJourney: async () => 0,
        setJourneyId: (id) => journeys.push(id),
      },
    };
    const s = new GameSession(
      chooseApi(IN_REDDIT, { fetch, storage: store() }),
      { ...FAST, platform }
    );
    await s.start();
    const out = await s.submit(r);
    expect(out).toMatchObject({
      kind: 'ok',
      server: true,
      response: { rank: 3, players: 13, streak: 5, isNewBest: true },
    });
    expect(fetch.calls.at(-1)).toEqual({
      method: 'POST',
      path: '/api/throw',
      body: { record: r },
    });
    expect(journeys).toEqual(['j9']);
    // The same shared sim: the server's distance equals the local replay.
    if (out.kind !== 'ok') return;
    const local = simulate(r, fieldForDay(DAY, PLACED)).distance;
    expect(serverTruth(local, out.response)).toEqual({
      distance: local,
      mismatch: false,
    });
    expect(serverTruth(local + 1, out.response).mismatch).toBe(true);
  });

  it('sends the same record again after busy and after a lost answer', async () => {
    const r = rec();
    const answers: (Response | 'drop')[] = [
      err(409, 'busy'),
      'drop',
      json(200, throwBody(r)),
    ];
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody()),
      'POST /api/throw': () => {
        const a = answers.shift();
        if (a === 'drop') throw new TypeError('offline');
        return a ?? err(500, 'server');
      },
    });
    const s = new GameSession(
      chooseApi(IN_REDDIT, { fetch, storage: store() }),
      FAST
    );
    await s.start();
    expect((await s.submit(r)).kind).toBe('ok');
    expect(fetch.calls.filter((c) => c.path === '/api/throw')).toHaveLength(3);
  });

  it('keeps the throw on the device when the server never answers', async () => {
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody()),
      'POST /api/throw': () => {
        throw new TypeError('offline');
      },
    });
    const s = new GameSession(
      chooseApi(IN_REDDIT, { fetch, storage: store() }),
      FAST
    );
    await s.start();
    expect(await s.submit(rec())).toMatchObject({ kind: 'unsent' });
  });

  it('turns refusals into a quiet note; a fourth throw means practice', async () => {
    const codes = [
      err(409, 'no_throws_left'),
      err(422, 'invalid_throw'),
      err(400, 'wrong_day'),
    ];
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody()),
      'POST /api/throw': () => codes.shift() ?? err(500, 'server'),
    });
    const s = new GameSession(
      chooseApi(IN_REDDIT, { fetch, storage: store() }),
      FAST
    );
    await s.start();
    expect(await s.submit(rec())).toEqual({
      kind: 'rejected',
      code: 'no_throws_left',
      note: rejectNote('no_throws_left'),
      practice: true,
    });
    expect(await s.submit(rec())).toMatchObject({
      kind: 'rejected',
      code: 'invalid_throw',
      practice: false,
    });
    expect(await s.submit(rec())).toMatchObject({
      kind: 'rejected',
      code: 'wrong_day',
    });
  });

  it('lists the other players for flags, without the player', async () => {
    const row = (
      rank: number,
      name: string,
      distance: number
    ): LeaderRowWithRecord => ({
      rank,
      name,
      distance,
      flier: 'heavy',
      record: rec(),
    });
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody()),
      'GET /api/leaderboard': () =>
        json(200, {
          day: DAY,
          players: 3,
          rows: [
            row(1, 'carla', 900),
            row(2, 'alice', 800),
            row(3, 'dan', 700),
          ],
          me: row(2, 'alice', 800),
        }),
    });
    const s = new GameSession(
      chooseApi(IN_REDDIT, { fetch, storage: store() }),
      FAST
    );
    await s.start();
    expect((await s.flags()).map((f) => f.name)).toEqual(['carla', 'dan']);
    expect(await s.rank()).toEqual({ rank: 2, players: 3 });
  });
});

describe('Comment, Share, and Journeys', () => {
  it('comments and shares once; "already done" disables; the share link comes back', async () => {
    const answers = [
      json(200, { commentId: 't1_x', text: 't' }),
      err(409, 'already_done'),
    ];
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody()),
      'POST /api/comment': () => answers.shift() ?? err(500, 'server'),
      'POST /api/share': () =>
        json(200, {
          postId: 't3_r',
          url: 'https://www.reddit.com/r/x/comments/r/',
        }),
    });
    const s = new GameSession(
      chooseApi(IN_REDDIT, { fetch, storage: store() }),
      FAST
    );
    await s.start();
    expect(await s.comment()).toEqual({ kind: 'done' });
    expect(await s.comment()).toEqual({ kind: 'already' });
    expect(await s.share()).toEqual({
      kind: 'done',
      url: 'https://www.reddit.com/r/x/comments/r/',
    });
  });

  it('starts the journey on the first tap of a fresh day only, and sends App.Ready once', async () => {
    const events: string[] = [];
    const platform: SessionPlatform = {
      telemetry: {
        appReady: async () => events.push('ready'),
        startJourney: async () => events.push('start'),
        setJourneyId: () => undefined,
      },
    };
    const fresh = new GameSession(
      chooseApi(IN_REDDIT, {
        fetch: fakeFetch({ 'GET /api/init': () => json(200, initBody()) }),
        storage: store(),
      }),
      { ...FAST, platform }
    );
    await fresh.start();
    fresh.appReady();
    fresh.appReady();
    fresh.firstTap();
    fresh.firstTap();
    expect(events).toEqual(['ready', 'start']);
    const a = rec();
    const played = new GameSession(
      chooseApi(IN_REDDIT, {
        fetch: fakeFetch({
          'GET /api/init': () =>
            json(
              200,
              initBody({ throws: [{ record: a, result: throwBody(a).result }] })
            ),
        }),
        storage: store(),
      }),
      { ...FAST, platform }
    );
    await played.start();
    played.firstTap();
    expect(events).toEqual(['ready', 'start']);
  });

  it('asks the server to end the journey on Done for today; logged out sends nothing', async () => {
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody()),
      'POST /api/telemetry/journey/end': () => json(200, { receipt: {} }),
    });
    const s = new GameSession(chooseApi(IN_REDDIT, { fetch, storage: store() }), FAST);
    await s.start();
    s.doneForToday();
    await new Promise((r) => setTimeout(r, 0));
    expect(fetch.calls.filter((c) => c.path === '/api/telemetry/journey/end')).toHaveLength(1);
    const guestFetch = fakeFetch({ 'GET /api/init': () => json(200, initBody()) });
    const guest = new GameSession(chooseApi(LOGGED_OUT, { fetch: guestFetch, storage: store() }), FAST);
    await guest.start();
    guest.doneForToday();
    await new Promise((r) => setTimeout(r, 0));
    expect(guestFetch.calls.filter((c) => c.method === 'POST')).toEqual([]);
  });
});

describe('the logged-out path', () => {
  it('plays on the server field, keeps throws on the device, sends nothing, and opens the login prompt', async () => {
    const top = [
      { rank: 1, name: 'carla', distance: 900, flier: 'heavy' as const },
    ];
    const fetch = fakeFetch({
      'GET /api/init': () =>
        json(200, initBody({ user: { loggedIn: false }, top, players: 40 })),
      'GET /api/leaderboard': () =>
        json(200, {
          day: DAY,
          players: 40,
          rows: [{ ...top[0], record: rec() }],
          placements: PLACED,
        }),
    });
    const prompts: string[] = [];
    const storage = store();
    const s = new GameSession(
      chooseApi(LOGGED_OUT, { fetch, storage, now: at(`${DAY}T10:00:00Z`) }),
      {
        ...FAST,
        storage,
        platform: { showLoginPrompt: () => prompts.push('login') },
      }
    );
    const start = await s.start();
    expect(start).toMatchObject({
      source: 'guest',
      placements: PLACED,
      players: 40,
      rank: null,
      scored: [],
    });
    const r = rec();
    const out = await s.submit(r);
    // Scored by the local fake on the server's field: the same distance the server would give.
    expect(out).toMatchObject({
      kind: 'ok',
      server: false,
      response: {
        result: { distance: simulate(r, fieldForDay(DAY, PLACED)).distance },
      },
    });
    expect(fetch.calls.some((c) => c.method === 'POST')).toBe(false);
    expect(await s.comment()).toEqual({ kind: 'login' });
    expect(await s.share()).toEqual({ kind: 'login' });
    expect(prompts).toEqual(['login', 'login']);
    expect((await s.flags()).map((f) => f.name)).toEqual(['carla']);
    // After a login the page reloads: the device's throws of the day are pending for the server.
    const after = new GameSession(
      chooseApi(IN_REDDIT, {
        fetch: fakeFetch({ 'GET /api/init': () => json(200, initBody()) }),
        storage,
      }),
      {
        ...FAST,
        cachedThrows: (day) => createLocalApi({ storage, day }).throwsOf(day),
      }
    );
    expect((await after.start()).pending).toEqual([r]);
  });

  it('runs the local fake in local dev, with sample objects and no server calls', async () => {
    const s = new GameSession(
      chooseApi(undefined, { storage: store(), now: at(`${DAY}T10:00:00Z`) }),
      FAST
    );
    const start = await s.start();
    expect(start.source).toBe('local');
    expect(start.placements.length).toBeGreaterThan(0);
    expect(await s.flags()).toEqual([]);
    expect(await s.comment()).toEqual({ kind: 'login' });
  });
});

describe('the splash contract', () => {
  it('keeps the optional builder counter from the server answer', async () => {
    const { parseSplash } = await import('../splash/api');
    const base = { day: DAY, dayNumber: 2, dateLabel: 'Sat 14 Nov' };
    expect(
      parseSplash({ ...base, builder: { yesterday: 3, total: 11 } })?.builder
    ).toEqual({ yesterday: 3, total: 11 });
    expect(
      parseSplash({ ...base, builder: { yesterday: 'x' } })?.builder
    ).toBeUndefined();
    expect(
      parseSplash({ ...base, top: { name: 'u/carla', distance: 900 } })?.top
    ).toEqual({ name: 'u/carla', distance: 900 });
  });

  it('keeps the leader’s snoovatar only from a Reddit image host', async () => {
    const { parseSplash } = await import('../splash/api');
    const base = { day: DAY, dayNumber: 2, dateLabel: 'Sat 14 Nov' };
    const url = 'https://i.redd.it/snoovatar/avatars/carla.png';
    expect(
      parseSplash({
        ...base,
        top: { name: 'u/carla', distance: 900, avatarUrl: url },
      })?.top
    ).toEqual({ name: 'u/carla', distance: 900, avatarUrl: url });
    expect(
      parseSplash({
        ...base,
        top: {
          name: 'u/carla',
          distance: 900,
          avatarUrl: 'https://tracker.example.com/a.png',
        },
      })?.top
    ).toEqual({ name: 'u/carla', distance: 900 });
    expect(
      parseSplash({
        ...base,
        top: {
          name: 'u/carla',
          distance: 900,
          avatarUrl: 'javascript:alert(1)',
        },
      })?.top?.avatarUrl
    ).toBeUndefined();
  });
});

describe('community: Join, flair, faces, and who shaped the field', () => {
  it('names another player’s object on the field, never the player’s own or a hidden one', () => {
    const p = (id: string, name: string): PublicPlacement => ({
      id,
      kind: 'bomb',
      x: 300,
      name,
    });
    expect(shapedBy([], 'alice')).toBeNull();
    expect(shapedBy([p('p1', 'alice')], 'alice')).toBeNull();
    expect(shapedBy([p('p1', 'a builder')], 'alice')).toBeNull();
    expect(shapedBy([p('p1', 'alice'), p('p2', 'carla')], 'alice')).toEqual({
      name: 'carla',
      more: 0,
    });
    expect(
      shapedBy([p('p1', 'carla'), p('p2', 'dan'), p('p3', 'eve')], undefined)
    ).toEqual({ name: 'carla', more: 2 });
    const start = sceneStart(
      'server',
      initBody({ subscribed: true, flairSet: true })
    );
    expect(start).toMatchObject({
      shapedBy: { name: 'carla', more: 0 },
      subscribed: true,
      flairSet: true,
    });
    expect(sceneStart('server', initBody())).toMatchObject({
      subscribed: false,
      flairSet: false,
    });
  });

  it('joins and sets flair only through their own calls; logged out opens the login prompt', async () => {
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody()),
      'POST /api/subscribe': () => json(200, { subscribed: true }),
      'POST /api/flair': () => json(200, { text: 'Threw a knight 900.0 m' }),
    });
    const opened: string[] = [];
    const s = new GameSession(
      chooseApi(
        { ...IN_REDDIT, subredditName: 'ThrowTheKnight' },
        { fetch, storage: store() }
      ),
      {
        ...FAST,
        platform: {
          showLoginPrompt: () => {},
          navigateTo: (u) => opened.push(u),
        },
      }
    );
    expect(s.choice.subreddit).toBe('ThrowTheKnight');
    await s.start();
    expect(fetch.calls.some((c) => c.method === 'POST')).toBe(false);
    // Inside Reddit, Join opens the subreddit (Reddit refuses the subscribe API for unapproved apps).
    expect(await s.subscribe()).toEqual({ kind: 'done' });
    expect(opened).toEqual(['https://www.reddit.com/r/ThrowTheKnight/']);
    expect(await s.setFlair()).toEqual({ kind: 'done' });
    expect(
      fetch.calls.filter((c) => c.method === 'POST').map((c) => c.path)
    ).toEqual(['/api/flair']);

    const prompts: string[] = [];
    const guest = new GameSession(
      chooseApi(LOGGED_OUT, {
        fetch: fakeFetch({
          'GET /api/init': () =>
            json(200, initBody({ user: { loggedIn: false } })),
        }),
        storage: store(),
      }),
      {
        ...FAST,
        platform: { showLoginPrompt: () => prompts.push('login') },
      }
    );
    await guest.start();
    expect(await guest.setFlair()).toEqual({ kind: 'login' });
    expect(prompts).toEqual(['login']);
  });

  it('passes the snoovatar of each flag on', async () => {
    const url = 'https://i.redd.it/snoovatar/avatars/carla.png';
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody()),
      'GET /api/leaderboard': () =>
        json(200, {
          day: DAY,
          players: 2,
          rows: [
            {
              rank: 1,
              name: 'carla',
              distance: 900,
              flier: 'heavy',
              record: rec(),
              avatarUrl: url,
            },
            {
              rank: 2,
              name: 'dan',
              distance: 800,
              flier: 'heavy',
              record: rec(),
            },
          ],
        }),
    });
    const s = new GameSession(
      chooseApi(IN_REDDIT, { fetch, storage: store() }),
      FAST
    );
    await s.start();
    expect(await s.flags()).toEqual([
      { name: 'carla', distance: 900, flier: 'heavy', rank: 1, avatarUrl: url },
      { name: 'dan', distance: 800, flier: 'heavy', rank: 2 },
    ]);
  });
});

describe('players shape tomorrow: placement calls', () => {
  it('opens the login prompt for a logged-out player and sends nothing', async () => {
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody({ user: { loggedIn: false } })),
    });
    const prompts: string[] = [];
    const s = new GameSession(
      chooseApi(LOGGED_OUT, { fetch, storage: store() }),
      { ...FAST, platform: { showLoginPrompt: () => prompts.push('login') } }
    );
    await s.start();
    expect(s.canPlace).toBe(false);
    expect(await s.placement()).toEqual({ kind: 'login' });
    expect(await s.place({ kind: 'bomb', x: 400 })).toEqual({ kind: 'login' });
    expect(prompts).toEqual(['login', 'login']);
    expect(fetch.calls.some((c) => c.path.includes('placement'))).toBe(false);
  });

  it('places, refuses with a short note, and removes in local dev', async () => {
    const storage = store();
    const s = new GameSession(
      chooseApi(undefined, { storage, now: at(`${DAY}T10:00:00Z`) }),
      { ...FAST, storage, now: at(`${DAY}T10:00:00Z`) }
    );
    await s.start();
    expect(s.canPlace).toBe(true);
    expect(s.playerName).toBe('you');
    // No scored throw yet: refused.
    expect(await s.place({ kind: 'bomb', x: 600 })).toMatchObject({
      kind: 'failed',
      code: 'not_played',
      note: 'Score a throw first',
    });
    await s.submit(rec());
    const view = await s.placement();
    expect(view.kind).toBe('ok');
    if (view.kind !== 'ok') return;
    expect(view.view.open).toBe(true);
    const x = view.view.objects[3]?.x ?? 0;
    expect(await s.place({ kind: 'bomb', x: Math.round(x) })).toMatchObject({
      kind: 'failed',
      code: 'invalid_placement',
    });
    const spot = snapX(view.view, 'bomb', 600) ?? -1;
    const ok = await s.place({ kind: 'bomb', x: spot });
    expect(ok.kind === 'ok' && ok.view.mine).toEqual({ kind: 'bomb', x: spot });
    const gone = await s.removePlacement();
    expect(gone.kind === 'ok' && gone.view.mine).toBe(null);
  });
});

describe('say thanks', () => {
  it('opens the login prompt for a logged-out player and sends nothing', async () => {
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody({ user: { loggedIn: false } })),
    });
    const prompts: string[] = [];
    const s = new GameSession(
      chooseApi(LOGGED_OUT, { fetch, storage: store() }),
      { ...FAST, platform: { showLoginPrompt: () => prompts.push('login') } }
    );
    await s.start();
    expect(await s.thank(DAY, 'p1')).toEqual({ kind: 'login' });
    expect(prompts).toEqual(['login']);
    expect(fetch.calls.some((c) => c.path === '/api/thanks')).toBe(false);
  });

  it('sends { day, placementId } once per tap; a repeat is "already"; refusals give a short note', async () => {
    const answers = [
      json(200, { thanked: true, thanks: 3 }),
      json(200, { thanked: false, thanks: 3 }),
      err(409, 'not_played'),
      err(500, 'server'),
    ];
    const fetch = fakeFetch({
      'GET /api/init': () => json(200, initBody()),
      'POST /api/thanks': () => answers.shift() ?? err(500, 'server'),
    });
    const s = new GameSession(
      chooseApi(IN_REDDIT, { fetch, storage: store() }),
      FAST
    );
    await s.start();
    expect(await s.thank(DAY, 'p1')).toEqual({ kind: 'done' });
    expect(fetch.calls.find((c) => c.path === '/api/thanks')?.body).toEqual({ day: DAY, placementId: 'p1' });
    expect(await s.thank(DAY, 'p1')).toEqual({ kind: 'already' });
    expect(await s.thank(DAY, 'p1')).toEqual({ kind: 'failed', note: 'Score a throw first' });
    expect(await s.thank(DAY, 'p1')).toMatchObject({ kind: 'failed' });
  });

  it('thanks a sample bomb on the device in local dev, never the player’s own', async () => {
    const storage = store();
    const api = createLocalApi({ storage, now: at(`${DAY}T10:00:00Z`) });
    const init = await api.init();
    const sample = init.placements.find((p) => p.name.startsWith('sample_'));
    expect(sample).toBeDefined();
    if (sample === undefined) return;
    expect(await api.thank(DAY, sample.id)).toEqual({ thanked: true, thanks: 1 });
    expect(await api.thank(DAY, sample.id)).toEqual({ thanked: false, thanks: 1 });
    await expect(api.thank(DAY, 'p99')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('maps the thanks counts of init to the builder line', () => {
    const s = sceneStart(
      'server',
      initBody({ builder: { today: { id: 'p1', launches: 2, thanks: 1 }, yesterday: { id: 'p4', launches: 9, thanks: 5 }, total: 11 } })
    );
    expect(s.builder).toEqual({ today: 2, yesterday: 9, total: 11, todayThanks: 1, yesterdayThanks: 5 });
    // An older server without thanks: 0.
    const old = sceneStart('server', initBody({ builder: { today: null, yesterday: { id: 'p4', launches: 9 }, total: 9 } }));
    expect(old.builder).toMatchObject({ yesterdayThanks: 0, todayThanks: 0 });
  });

  it('keeps the splash thanks counts only when they are positive numbers', async () => {
    const { parseSplash } = await import('../splash/api');
    const base = { day: DAY, dayNumber: 2, dateLabel: 'Sat 14 Nov' };
    expect(parseSplash({ ...base, builder: { yesterday: 3, total: 11, yesterdayThanks: 2, todayThanks: 'x' } })?.builder).toEqual({ yesterday: 3, total: 11, yesterdayThanks: 2 });
    expect(parseSplash({ ...base, builder: { yesterday: 3, total: 11, today: 1, todayThanks: 4 } })?.builder).toEqual({ yesterday: 3, total: 11, today: 1, todayThanks: 4 });
  });
});
