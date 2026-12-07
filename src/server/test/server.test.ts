import { beforeEach, describe, expect, it } from 'vitest';
import { encodeRecord, scoreOf, THROWS_PER_DAY } from '../../shared/api';
import type {
  ApiErrorBody,
  CommentResponse,
  InitResponse,
  LeaderboardResponse,
  ReplayResponse,
  SplashData,
  ThrowResponse,
} from '../../shared/api';
import { dailyMissions, evaluateMissions, perfectAngleBand, summarizeThrow } from '../../shared/missions';
import { generateField } from '../../shared/sim/field';
import { simulate } from '../../shared/sim/sim';
import { throwField } from '../../shared/sim/vary';
import { MAX_TICKS } from '../../shared/sim/tuning';
import type { ThrowRecord } from '../../shared/sim/types';
import { DAY_TTL_S, keys } from '../core/keys';
import { dailyTitle } from '../core/posts';
import { deleteUser } from '../core/users';
import { WARDROBE_ON } from '../../shared/wardrobe';
import { logOut, makeHarness, playAs } from './harness';
import type { Harness } from './harness';

const DAY = '2026-11-14';
const field = generateField(DAY);
const rec = (over: Partial<ThrowRecord> = {}, day = DAY): ThrowRecord => ({ day, flier: 'balanced', power: 900, angle: 450, inputs: [], ...over });
const errorCode = (b: unknown): string => (b as ApiErrorBody).error.code;

/** A first throw that digs craters, and a second throw whose replay changes because of them. */
function craterPair(): { first: ThrowRecord; second: ThrowRecord; alone: number; chained: number } {
  for (let p1 = 1000; p1 >= 600; p1 -= 50) {
    for (let a1 = 200; a1 <= 700; a1 += 50) {
      const first = rec({ power: p1, angle: a1 });
      const r1 = simulate(first, field);
      if (r1.craters.length === 0) continue;
      for (let p2 = 600; p2 <= 1000; p2 += 25) {
        for (let a2 = 200; a2 <= 700; a2 += 25) {
          const second = rec({ power: p2, angle: a2 });
          const alone = simulate(second, field).distance;
          // A second throw of the day flies on its own field (vary.ts) as well as on the first one's craters.
          const chained = simulate(second, throwField(field, 1), r1.craters).distance;
          if (alone !== chained) return { first, second, alone, chained };
        }
      }
    }
  }
  throw new Error('no crater pair found on this field');
}

let h: Harness;

beforeEach(() => {
  h = makeHarness(`${DAY}T12:00:00Z`);
});

async function throwOk(record: ThrowRecord): Promise<ThrowResponse> {
  const r = await h.request('POST', '/api/throw', { record });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body as ThrowResponse;
}

describe('init', () => {
  it('serves a logged-out player and stores nothing', async () => {
    h.ctx.postData = { kind: 'daily', day: DAY };
    const r = await h.request('GET', '/api/init');
    expect(r.status).toBe(200);
    const b = r.body as InitResponse;
    expect(b).toMatchObject({ day: DAY, dayNumber: 1, dateLabel: 'Sat 14 Nov', postKind: 'daily', user: { loggedIn: false }, throws: [], throwsLeft: THROWS_PER_DAY, best: null, streak: 0, players: 0, top: [] });
    expect(b.missions.missions).toHaveLength(3);
    expect(b.serverTime).toBe(`${DAY}T12:00:00.000Z`);
    expect(h.redis.keys()).toEqual([]);
  });

  it('takes the day from the server clock when the post has no day', async () => {
    h.clock.now = Date.parse('2026-11-20T03:00:00Z');
    const b = (await h.request('GET', '/api/init')).body as InitResponse;
    expect(b.day).toBe('2026-11-20');
  });

  it('does not start a journey', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    await h.request('GET', '/api/init');
    expect(h.telemetry.events).toEqual([]);
  });
});

describe('POST /api/throw', () => {
  it('rejects a logged-out player and stores nothing', async () => {
    h.ctx.postData = { kind: 'daily', day: DAY };
    const r = await h.request('POST', '/api/throw', { record: rec() });
    expect(r.status).toBe(401);
    expect(errorCode(r.body)).toBe('logged_out');
    expect(h.redis.keys()).toEqual([]);
  });

  it('accepts a throw, scores it by replay, and stores it', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    const record = rec();
    const want = simulate(record, field);
    const b = await throwOk(record);
    expect(b.result.distance).toBe(want.distance);
    expect(b).toMatchObject({ throwsLeft: THROWS_PER_DAY - 1, best: want.distance, rank: 1, players: 1, isNewBest: true, streak: 1, journeyId: 'j1' });
    expect(b.top).toEqual([{ rank: 1, name: 'alice', distance: want.distance, flier: 'balanced' }]);
    expect(await h.redis.zScore(keys.board(DAY), 't2_a')).toBe(scoreOf(want.distance));
    expect(h.redis.ttl(keys.userDay('t2_a', DAY))).toBe(DAY_TTL_S);
    expect(h.redis.ttl(keys.board(DAY))).toBe(DAY_TTL_S);

    const init = (await h.request('GET', '/api/init')).body as InitResponse;
    expect(init.throws).toEqual([{ record, result: b.result }]);
    expect(init).toMatchObject({ best: want.distance, throwsLeft: THROWS_PER_DAY - 1, rank: 1, players: 1, streak: 1, personalBest: want.distance, user: { id: 't2_a', name: 'alice', loggedIn: true } });
  });

  it('rejects a forged or altered record with a reason', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    const forged = await h.request('POST', '/api/throw', { record: { ...rec(), distance: 2500 } });
    expect(forged.status).toBe(400);
    expect(errorCode(forged.body)).toBe('invalid_throw');

    const dead = await h.request('POST', '/api/throw', { record: rec({ inputs: [{ tick: MAX_TICKS - 1, kind: 'flap' }] }) });
    expect(dead.status).toBe(422);
    expect((dead.body as ApiErrorBody).error.message).toMatch(/did not act/);

    const extra = await h.request('POST', '/api/throw', { record: rec(), distance: 2500 });
    expect(extra.status).toBe(400);
    const junk = await h.request('POST', '/api/throw', '{not json');
    expect(junk.status).toBe(400);

    expect(await h.redis.hGetAll(keys.userDay('t2_a', DAY))).toEqual({});
  });

  it('rejects a record for another day, a replay post, and a future or closed day', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    const other = await h.request('POST', '/api/throw', { record: rec({}, '2026-11-13') });
    expect(errorCode(other.body)).toBe('wrong_day');

    h.ctx.postData = { kind: 'replay', day: DAY, rec: 'x', name: 'bob', distance: 1 };
    expect(errorCode((await h.request('POST', '/api/throw', { record: rec() })).body)).toBe('replay_post');

    h.ctx.postData = { kind: 'daily', day: '2026-11-15' };
    expect(errorCode((await h.request('POST', '/api/throw', { record: rec({}, '2026-11-15') })).body)).toBe('wrong_day');

    h.ctx.postData = { kind: 'daily', day: '2026-10-01' };
    expect(errorCode((await h.request('POST', '/api/throw', { record: rec({}, '2026-10-01') })).body)).toBe('day_closed');
  });

  it('rejects a throw past the limit but answers a retried throw with its stored result', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    const a = await throwOk(rec({ power: 700 }));
    let c = a;
    for (let i = 1; i < THROWS_PER_DAY; i++) c = await throwOk(rec({ power: 700 + i * 50 }));
    expect(c.throwsLeft).toBe(0);
    const fourth = await h.request('POST', '/api/throw', { record: rec({ power: 1000 }) });
    expect(fourth.status).toBe(409);
    expect(errorCode(fourth.body)).toBe('no_throws_left');
    const retry = await throwOk(rec({ power: 700 }));
    expect(retry.result).toEqual(a.result);
    expect(retry.isNewBest).toBe(false);
    const init = (await h.request('GET', '/api/init')).body as InitResponse;
    expect(init.throws).toHaveLength(THROWS_PER_DAY);
  });

  it('stores exactly the day\'s throws when two last throws arrive together', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    for (let i = 0; i < THROWS_PER_DAY - 1; i++) await throwOk(rec({ power: 700 + i * 40 }));
    const [x, y] = await Promise.all([
      h.request('POST', '/api/throw', { record: rec({ power: 990 }) }),
      h.request('POST', '/api/throw', { record: rec({ power: 1000 }) }),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const init = (await h.request('GET', '/api/init')).body as InitResponse;
    expect(init.throws).toHaveLength(THROWS_PER_DAY);
    // Once the first is done, the other one is a fourth throw.
    const late = await h.request('POST', '/api/throw', { record: rec({ power: 950 }) });
    expect(errorCode(late.body)).toBe('no_throws_left');
  });

  it('verifies throw 2 on the ground that throw 1 left', async () => {
    const pair = craterPair();
    playAs(h, 't2_a', 'alice', DAY);
    await throwOk(pair.first);
    const second = await throwOk(pair.second);
    expect(second.result.distance).toBe(pair.chained);
    // Another player throwing the same record first has untouched ground.
    playAs(h, 't2_b', 'bob', DAY);
    expect((await throwOk(pair.second)).result.distance).toBe(pair.alone);
  });

  it('reports missions from the scored throws', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    const records = [rec({ power: 1000, angle: 400 }), rec({ power: 950, angle: 500 })];
    let last: ThrowResponse | null = null;
    for (const r of records) last = await throwOk(r);
    let craters: ReturnType<typeof simulate>['craters'] = [];
    const sums = records.map((r, i) => {
      const res = simulate(r, throwField(field, i), craters);
      craters = res.craters;
      return summarizeThrow(r, res, perfectAngleBand(throwField(field, i), r.flier));
    });
    expect(last?.missions).toEqual(evaluateMissions(dailyMissions(DAY), sums));
  });

  it('sends Journeys: start on the first throw, progress each throw, end with the score on the last', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    let c: ThrowResponse | null = null;
    for (let i = 0; i < THROWS_PER_DAY; i++) c = await throwOk(rec({ power: 700 + i * 50 }));
    expect(h.telemetry.events).toEqual([
      'start:j1',
      ...Array.from({ length: THROWS_PER_DAY }, (_, i) => `progress:j1:${((i + 1) / THROWS_PER_DAY).toFixed(2)}:scored_throw`),
      `end:j1:${scoreOf(c?.best ?? 0)}`,
    ]);
  });

  it('ends the journey early on Done for today with the server best, once', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    await throwOk(rec({ power: 700 }));
    const b = await throwOk(rec({ power: 1000 }));
    // The body is ignored: the score comes from the server's records.
    expect((await h.request('POST', '/api/telemetry/journey/end', { game: { win: true, score: 999999 } })).status).toBe(200);
    expect((await h.request('POST', '/api/telemetry/journey/end')).status).toBe(200);
    const ends = () => h.telemetry.events.filter((e) => e.startsWith('end:'));
    expect(ends()).toEqual([`end:j1:${scoreOf(b.best)}`]);
    // Throwing on to the last scored throw does not end the journey a second time.
    for (let i = 2; i < THROWS_PER_DAY; i++) await throwOk(rec({ power: 700 + i * 50 }));
    expect(h.telemetry.events).toContain(`progress:j1:${(1).toFixed(2)}:scored_throw`);
    expect(ends()).toEqual([`end:j1:${scoreOf(b.best)}`]);
  });

  it('does not end a journey early when logged out or before a scored throw', async () => {
    h.ctx.postData = { kind: 'daily', day: DAY };
    expect((await h.request('POST', '/api/telemetry/journey/end')).status).toBe(200);
    expect(h.redis.keys()).toEqual([]);
    playAs(h, 't2_a', 'alice', DAY);
    await h.request('POST', '/api/telemetry/journey/start');
    await h.request('POST', '/api/telemetry/journey/end');
    expect(h.telemetry.events).toEqual(['start:j1']);
  });

  it('continues the journey that the client started on its first tap; logged out starts none', async () => {
    h.ctx.postData = { kind: 'daily', day: DAY };
    expect((await h.request('POST', '/api/telemetry/journey/start')).body).toMatchObject({ journeyId: '' });
    expect(h.redis.keys()).toEqual([]);
    expect((await h.request('POST', '/api/telemetry/journey/app-ready')).status).toBe(200);
    playAs(h, 't2_a', 'alice', DAY);
    expect((await h.request('POST', '/api/telemetry/journey/start')).body).toMatchObject({ journeyId: 'j1' });
    expect((await h.request('POST', '/api/telemetry/journey/start')).body).toMatchObject({ journeyId: 'j1' });
    const a = await throwOk(rec({ power: 700 }));
    expect(a.journeyId).toBe('j1');
    expect(h.telemetry.events).toEqual(['appReady', 'start:j1', `progress:j1:${(1 / THROWS_PER_DAY).toFixed(2)}:scored_throw`]);
  });
});

describe('leaderboard', () => {
  it('orders by distance with shared ranks for ties, and returns records to replay', async () => {
    const low = rec({ power: 40, angle: 120 });
    const high = rec({ power: 1000, angle: 450 });
    const dLow = simulate(low, field).distance;
    const dHigh = simulate(high, field).distance;
    expect(dHigh).toBeGreaterThan(dLow);
    playAs(h, 't2_c', 'carol', DAY);
    await throwOk(low);
    playAs(h, 't2_a', 'alice', DAY);
    await throwOk(high);
    playAs(h, 't2_b', 'bob', DAY);
    const b = await throwOk(high);
    expect(b.rank).toBe(1);

    playAs(h, 't2_c', 'carol', DAY);
    const r = await h.request('GET', `/api/leaderboard?day=${DAY}`);
    const lb = r.body as LeaderboardResponse;
    expect(lb.players).toBe(3);
    expect(lb.rows.map((x) => [x.rank, x.distance])).toEqual([
      [1, dHigh],
      [1, dHigh],
      [3, dLow],
    ]);
    expect(lb.rows[2]?.name).toBe('carol');
    expect(lb.rows[0]?.record).toEqual(high);
    expect(lb.me).toMatchObject({ rank: 3, name: 'carol', distance: dLow, record: low });

    const init = (await h.request('GET', '/api/init')).body as InitResponse;
    expect(init.rank).toBe(3);
  });

  it('sends the throws before the best one, so a watch replays it as scored', async () => {
    const throws = [rec({ power: 300, angle: 300 }), rec({ power: 500, angle: 400 }), rec({ power: 1000, angle: 450 })];
    playAs(h, 't2_a', 'alice', DAY);
    const got: number[] = [];
    for (const t of throws) got.push((await throwOk(t)).result.distance);
    expect(got[2]).toBeGreaterThan(Math.max(got[0] ?? 0, got[1] ?? 0));
    // Bob's first throw is his best: nothing before it.
    playAs(h, 't2_b', 'bob', DAY);
    const bobs = [rec({ power: 1000, angle: 450 }), rec({ power: 40, angle: 120 })];
    const bob = [(await throwOk(bobs[0] ?? rec())).result.distance, (await throwOk(bobs[1] ?? rec())).result.distance];
    expect(bob[0]).toBeGreaterThan(bob[1] ?? 0);

    const lb = (await h.request('GET', `/api/leaderboard?day=${DAY}`)).body as LeaderboardResponse;
    const alice = lb.rows.find((x) => x.name === 'alice');
    expect(alice?.distance).toBe(got[2]);
    expect(alice?.record).toEqual(throws[2]);
    expect(alice?.earlier).toEqual([throws[0], throws[1]]);
    // The replay the client makes from the row ends at the board's distance.
    const c1 = simulate(throws[0] ?? rec(), throwField(field, 0)).craters;
    const c2 = simulate(throws[1] ?? rec(), throwField(field, 1), c1).craters;
    expect(simulate(throws[2] ?? rec(), throwField(field, 2), c2).distance).toBe(alice?.distance);
    expect(lb.rows.find((x) => x.name === 'bob')?.earlier).toEqual([]);
    expect(lb.me).toMatchObject({ name: 'bob', record: bobs[0], earlier: [] });
  });

  it('sends a row without its record when the player’s throws of the day are gone', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    await throwOk(rec({ power: 500, angle: 400 }));
    const best = await throwOk(rec({ power: 1000, angle: 450 }));
    playAs(h, 't2_b', 'bob', DAY);
    await throwOk(rec({ power: 700 }));
    await h.redis.del(keys.userDay('t2_a', DAY));

    const lb = (await h.request('GET', `/api/leaderboard?day=${DAY}`)).body as LeaderboardResponse;
    const alice = lb.rows.find((x) => x.name === 'alice');
    expect(alice).toMatchObject({ name: 'alice', distance: best.best });
    expect(alice).not.toHaveProperty('record');
    expect(alice).not.toHaveProperty('earlier');
    expect(lb.rows.find((x) => x.name === 'bob')).toHaveProperty('record');

    // The stored throws no longer hold the board's record: the same.
    await h.redis.hSet(keys.userDay('t2_a', DAY), { t: JSON.stringify([{ r: encodeRecord(rec({ power: 500, angle: 400 })), s: {} }]) });
    const again = (await h.request('GET', `/api/leaderboard?day=${DAY}`)).body as LeaderboardResponse;
    expect(again.rows.find((x) => x.name === 'alice')).not.toHaveProperty('record');
  });

  it('rejects a malformed or future day', async () => {
    expect((await h.request('GET', '/api/leaderboard?day=yesterday')).status).toBe(400);
    expect((await h.request('GET', '/api/leaderboard?day=2026-12-01')).status).toBe(400);
  });
});

describe('day rollover and streaks', () => {
  it('keeps days apart and counts a streak over days and the year boundary', async () => {
    h.clock.now = Date.parse('2026-12-30T10:00:00Z');
    playAs(h, 't2_a', 'alice', '2026-12-30');
    await throwOk(rec({}, '2026-12-30'));
    h.clock.now = Date.parse('2026-12-31T10:00:00Z');
    playAs(h, 't2_a', 'alice', '2026-12-31');
    let init = (await h.request('GET', '/api/init')).body as InitResponse;
    expect(init).toMatchObject({ day: '2026-12-31', throws: [], throwsLeft: THROWS_PER_DAY, streak: 1, best: null });
    expect(init.yesterdayBest).toBeGreaterThan(0);
    expect((await throwOk(rec({}, '2026-12-31'))).streak).toBe(2);
    h.clock.now = Date.parse('2027-01-01T10:00:00Z');
    playAs(h, 't2_a', 'alice', '2027-01-01');
    init = (await h.request('GET', '/api/init')).body as InitResponse;
    expect(init.streak).toBe(2);
    expect((await throwOk(rec({}, '2027-01-01'))).streak).toBe(3);
    // Two days with no play: the streak is gone.
    h.clock.now = Date.parse('2027-01-03T10:00:00Z');
    playAs(h, 't2_a', 'alice', '2027-01-03');
    init = (await h.request('GET', '/api/init')).body as InitResponse;
    expect(init.streak).toBe(0);
  });

  it('does not change today’s streak for a throw on an old post', async () => {
    h.clock.now = Date.parse('2026-11-16T10:00:00Z');
    playAs(h, 't2_a', 'alice', DAY);
    const old = await throwOk(rec());
    expect(old.streak).toBe(0);
    playAs(h, 't2_a', 'alice', '2026-11-16');
    expect(((await h.request('GET', '/api/init')).body as InitResponse).streak).toBe(0);
  });

  it('credits yesterday’s post in the first hour of the new day only', async () => {
    h.clock.now = Date.parse('2026-11-15T00:30:00Z');
    playAs(h, 't2_a', 'alice', DAY);
    expect((await throwOk(rec())).streak).toBe(1);
    h.clock.now = Date.parse('2026-11-15T01:30:00Z');
    playAs(h, 't2_b', 'bob', DAY);
    expect((await throwOk(rec())).streak).toBe(0);
  });

  it('sets flair at a streak milestone once, and a flair failure never fails the throw', async () => {
    for (const [i, day] of ['2026-11-12', '2026-11-13', '2026-11-14'].entries()) {
      h.clock.now = Date.parse(`${day}T10:00:00Z`);
      playAs(h, 't2_a', 'alice', day);
      if (i === 2) h.reddit.failNext = 'setUserFlair';
      const r = await throwOk(rec({}, day));
      expect(r.streak).toBe(i + 1);
    }
    expect(h.reddit.calls.filter((c) => c.fn === 'setUserFlair')).toHaveLength(1);
    // The failed flair is tried again on the next throw.
    await throwOk(rec({ power: 800 }, DAY));
    const flair = h.reddit.calls.filter((c) => c.fn === 'setUserFlair');
    expect(flair).toHaveLength(2);
    expect(flair[1]?.args).toEqual({ subredditName: 'testsub', username: 'alice', text: '🔥 3-day streak' });
    await throwOk(rec({ power: 700 }, DAY));
    expect(h.reddit.calls.filter((c) => c.fn === 'setUserFlair')).toHaveLength(2);
  });
});

describe('daily post', () => {
  it('creates one post per day from the scheduler, the trigger, and the menu', async () => {
    await h.request('POST', '/internal/scheduler/daily-post', { name: 'daily-post', data: {} });
    await h.request('POST', '/internal/scheduler/daily-post', { name: 'daily-post', data: {} });
    await Promise.all([h.request('POST', '/internal/triggers/on-app-install', {}), h.request('POST', '/internal/menu/post-create', {})]);
    const posts = h.reddit.calls.filter((c) => c.fn === 'submitDailyPost');
    expect(posts).toHaveLength(1);
    expect(posts[0]?.args).toMatchObject({ subredditName: 'testsub', title: 'Throw the Knight · Day 1 · Sat 14 Nov · Catapult a knight off bombs. How far can he fly?', postData: { kind: 'daily', day: DAY } });
    const menu = await h.request('POST', '/internal/menu/post-create', {});
    expect(menu.body).toEqual({ navigateTo: 'https://www.reddit.com/r/testsub/comments/post1/' });

    // The next day gets its own post with the next day number.
    h.clock.now = Date.parse('2026-11-15T00:05:00Z');
    await h.request('POST', '/internal/scheduler/daily-post', { name: 'daily-post', data: {} });
    const all = h.reddit.calls.filter((c) => c.fn === 'submitDailyPost');
    expect(all).toHaveLength(2);
    expect(all[1]?.args).toMatchObject({ title: 'Throw the Knight · Day 2 · Sun 15 Nov · Catapult a knight off bombs. How far can he fly?' });
    expect(dailyTitle('2026-11-21', DAY)).toBe('Throw the Knight · Day 8 · Giant Bomb Day');
    expect(dailyTitle('2026-11-23', DAY)).toBe('Throw the Knight · Day 10 · Stampede Day');
    expect(dailyTitle('2026-12-10', DAY)).toBe("Throw the Knight · Day 27 · King's Day");
    h.ctx.postData = { kind: 'daily', day: '2026-11-15' };
    expect(((await h.request('GET', '/api/init')).body as InitResponse).dayNumber).toBe(2);
  });

  it('gives the claim back when Reddit fails, so the next run creates the post', async () => {
    h.reddit.failNext = 'submitDailyPost';
    expect((await h.request('POST', '/internal/scheduler/daily-post', { name: 'daily-post', data: {} })).status).toBe(500);
    expect((await h.request('POST', '/internal/scheduler/daily-post', { name: 'daily-post', data: {} })).status).toBe(200);
    expect(await h.redis.get(keys.post(DAY))).toBe('t3_post1');
  });
});

describe('GET /api/splash', () => {
  it('matches the splash contract for a player and for a logged-out viewer', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    const t = await throwOk(rec());
    let s = (await h.request('GET', '/api/splash')).body as SplashData;
    expect(s).toEqual({ day: DAY, dayNumber: 1, dateLabel: 'Sat 14 Nov', players: 1, top: { name: 'u/alice', distance: t.best }, username: 'alice', best: t.best, streak: 1 });
    logOut(h);
    s = (await h.request('GET', '/api/splash')).body as SplashData;
    expect(s).toEqual({ day: DAY, dayNumber: 1, dateLabel: 'Sat 14 Nov', players: 1, top: { name: 'u/alice', distance: t.best } });
  });

  it('says players: 0 on a new day', async () => {
    h.ctx.postData = { kind: 'daily', day: DAY };
    expect((await h.request('GET', '/api/splash')).body).toEqual({ day: DAY, dayNumber: 1, dateLabel: 'Sat 14 Nov', players: 0 });
  });

  it("names yesterday's winner while nobody threw today, and drops it after the first throw", async () => {
    playAs(h, 't2_a', 'alice', DAY);
    const t = await throwOk(rec());
    h.clock.now = Date.parse('2026-11-15T10:00:00Z');
    logOut(h);
    h.ctx.postData = { kind: 'daily', day: '2026-11-15' };
    let s = (await h.request('GET', '/api/splash')).body as SplashData;
    expect(s).toMatchObject({ day: '2026-11-15', players: 0, yesterday: { name: 'u/alice', distance: t.best } });
    expect(s.top).toBeUndefined();
    playAs(h, 't2_b', 'bob', '2026-11-15');
    await throwOk(rec({}, '2026-11-15'));
    s = (await h.request('GET', '/api/splash')).body as SplashData;
    expect(s.top?.name).toBe('u/bob');
    expect(s.yesterday).toBeUndefined();
  });
});

describe('comment and share', () => {
  it('posts one fixed-format comment per player per day', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    expect(errorCode((await h.request('POST', '/api/comment')).body)).toBe('not_played');
    const t = await throwOk(rec());
    h.reddit.failNext = 'submitUserComment';
    expect((await h.request('POST', '/api/comment')).status).toBe(502);
    const r = await h.request('POST', '/api/comment', { text: 'ignored free text' });
    expect(r.status).toBe(200);
    const body = r.body as CommentResponse;
    expect(body.text).toContain(`Throw the Knight, day 1: I threw him ${t.best.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m!`);
    expect(body.text).toContain('Can you beat it?');
    expect(body.text).not.toContain('ignored');
    expect(h.reddit.calls.at(-1)).toEqual({ fn: 'submitUserComment', args: { postId: 't3_daily', text: body.text } });
    expect(errorCode((await h.request('POST', '/api/comment')).body)).toBe('already_done');
    expect(((await h.request('GET', '/api/init')).body as InitResponse).commented).toBe(true);
  });

  it('never creates a replay post (the subreddit holds only daily posts), and still opens an old one', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    const record = rec({ inputs: [] });
    const t = await throwOk(record);
    const r = await h.request('POST', '/api/share', { throwIndex: 0 });
    expect(r.status).toBe(403);
    expect(errorCode(r.body)).toBe('replay_post');
    expect(h.reddit.calls.some((c) => c.fn === 'submitReplayPost')).toBe(false);
    const args = { postData: { kind: 'replay', day: DAY, rec: encodeRecord(record), name: 'alice', distance: t.best } as Record<string, unknown> };

    // On the replay post, /api/replay hands the record back.
    h.ctx.postData = args.postData;
    const rp = (await h.request('GET', '/api/replay')).body as ReplayResponse;
    expect(rp).toEqual({ day: DAY, record, name: 'alice', distance: t.best, placements: [] });
    // With today's daily post known, the answer links to it for "Throw today's".
    await h.redis.set(`post:${DAY}`, 't3_daily9');
    expect(((await h.request('GET', '/api/replay')).body as ReplayResponse).today).toEqual({ postId: 't3_daily9', url: 'https://www.reddit.com/r/testsub/comments/daily9/' });
    h.ctx.postData = { kind: 'daily', day: DAY };
    expect((await h.request('GET', '/api/replay')).status).toBe(404);
  });

  it('removes the old replay posts on app upgrade', async () => {
    const r = await h.request('POST', '/internal/triggers/on-app-upgrade', {});
    expect(r.status).toBe(200);
    expect(h.reddit.calls.filter((c) => c.fn === 'removeReplayPosts').map((c) => c.args)).toEqual(['testsub']);
  });

  it('refuses logged-out comment and share', async () => {
    h.ctx.postData = { kind: 'daily', day: DAY };
    h.ctx.postId = 't3_daily';
    expect((await h.request('POST', '/api/comment')).status).toBe(401);
    expect((await h.request('POST', '/api/share')).status).toBe(403);
    expect(h.redis.keys()).toEqual([]);
  });
});

describe('deleteUser', () => {
  it('removes every key and every shared member of one user', async () => {
    for (const day of ['2026-11-13', DAY]) {
      h.clock.now = Date.parse(`${day}T10:00:00Z`);
      playAs(h, 't2_a', 'alice', day);
      await throwOk(rec({}, day));
      await h.request('POST', '/api/comment');
      playAs(h, 't2_b', 'bob', day);
      await throwOk(rec({ power: 700 }, day));
    }
    const before = h.redis.keys();
    expect(before.some((k) => k.includes('t2_a'))).toBe(true);
    const days = await deleteUser(h.redis, 't2_a', h.deps.now());
    expect(days).toBe(2);
    expect(h.redis.keys().filter((k) => k.includes('t2_a'))).toEqual([]);
    for (const day of ['2026-11-13', DAY]) {
      expect(await h.redis.zScore(keys.board(day), 't2_a')).toBeUndefined();
      expect(await h.redis.hGet(keys.best(day), 't2_a')).toBeUndefined();
      const sum = await h.redis.hGetAll(keys.summary(day));
      expect(sum['topName']).toBe('bob');
      expect(sum['players']).toBe('1');
    }
    // Bob's data is untouched.
    playAs(h, 't2_b', 'bob', DAY);
    expect(((await h.request('GET', '/api/init')).body as InitResponse).throws).toHaveLength(1);
  });

  it('runs from the player menu and from the moderator form', async () => {
    playAs(h, 't2_alice', 'alice', DAY);
    await throwOk(rec());
    await h.request('POST', '/internal/menu/delete-me', {});
    expect(h.redis.keys().filter((k) => k.includes('t2_alice'))).toEqual([]);
    await throwOk(rec());
    const form = await h.request('POST', '/internal/menu/delete-user', {});
    expect((form.body as { showForm: { name: string } }).showForm.name).toBe('deleteUserForm');
    await h.request('POST', '/internal/forms/delete-user', { username: 'u/alice' });
    expect(h.redis.keys().filter((k) => k.includes('t2_alice'))).toEqual([]);
  });
});

describe.skipIf(!WARDROBE_ON)('wardrobe', () => {
  it('counts scored and practice throws on the server, once each, and keeps the state across inits', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    const t = await throwOk(rec());
    expect(t.wardrobe?.progress.throws).toBe(1);
    expect(t.wardrobe?.progress.daysPlayed).toBe(1);
    expect(t.wardrobe?.wallet.stars).toBe(t.result.stars);
    const practice = rec({ power: 800, angle: 500 });
    const p1 = await h.request('POST', '/api/practice', { record: practice });
    expect(p1.status, JSON.stringify(p1.body)).toBe(200);
    const p2 = await h.request('POST', '/api/practice', { record: practice });
    expect((p2.body as { wardrobe: { progress: { throws: number } } }).wardrobe.progress.throws).toBe(2);
    const init = (await h.request('GET', '/api/init')).body as InitResponse;
    expect(init.wardrobe?.progress.throws).toBe(2);
    expect(init.wardrobe?.owned).toContain('helmet-tin');
  });

  it('refuses a buy without stars, wears only owned items, and opens no chest before the crown', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    const buy = await h.request('POST', '/api/wardrobe/buy', { id: 'catapult-spoon' });
    expect(buy.status).toBe(409);
    const wear = await h.request('POST', '/api/wardrobe/equip', { loadout: { helmet: 'helmet-crown' } });
    expect((wear.body as { wardrobe: { loadout: { helmet: string } } }).wardrobe.loadout.helmet).toBe('helmet-tin');
    const chest = await h.request('POST', '/api/wardrobe/chest');
    expect(chest.status).toBe(409);
    logOut(h);
    expect((await h.request('POST', '/api/practice', { record: rec() })).status).toBe(401);
  });
});
