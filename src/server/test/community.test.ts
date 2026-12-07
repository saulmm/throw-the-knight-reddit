import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiErrorBody, FlairResponse, InitResponse, LeaderboardResponse, SplashData, ThrowResponse } from '../../shared/api';
import { isRedditImageUrl } from '../../shared/api';
import { simulate } from '../../shared/sim/sim';
import { generateField } from '../../shared/sim/field';
import type { ThrowRecord } from '../../shared/sim/types';
import { zoneName } from '../../shared/sim/zones';
import { AVATAR_TTL_MS, deadpanLine, HOW_TO_TEXT, postRecap, recapText, scoreFlairText } from '../core/community';
import { keys } from '../core/keys';
import { deleteUser } from '../core/users';
import { logOut, makeHarness, playAs } from './harness';
import type { Harness } from './harness';

const DAY = '2026-11-14';
const field = generateField(DAY);
const rec = (over: Partial<ThrowRecord> = {}, day = DAY): ThrowRecord => ({ day, flier: 'balanced', power: 900, angle: 450, inputs: [], ...over });
const errorCode = (b: unknown): string => (b as ApiErrorBody).error.code;
const AV = (name: string): string => `https://i.redd.it/snoovatar/avatars/${name}.png`;

let h: Harness;

beforeEach(() => {
  h = makeHarness(`${DAY}T12:00:00Z`);
});

async function throwOk(record: ThrowRecord): Promise<ThrowResponse> {
  const r = await h.request('POST', '/api/throw', { record });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body as ThrowResponse;
}

const calls = (fn: string): unknown[] => h.reddit.calls.filter((c) => c.fn === fn).map((c) => c.args);

describe('isRedditImageUrl', () => {
  it('keeps https URLs on Reddit image hosts only', () => {
    expect(isRedditImageUrl('https://i.redd.it/snoovatar/avatars/x.png')).toBe(true);
    expect(isRedditImageUrl('https://preview.redd.it/snoovatar/avatars/x-headshot.png?width=64')).toBe(true);
    expect(isRedditImageUrl('https://styles.redditmedia.com/t5_1/x.png')).toBe(true);
    expect(isRedditImageUrl('https://www.redditstatic.com/avatars/x.png')).toBe(true);
    expect(isRedditImageUrl('http://i.redd.it/x.png')).toBe(false);
    expect(isRedditImageUrl('https://evilredd.it/x.png')).toBe(false);
    expect(isRedditImageUrl('https://i.redd.it.example.com/x.png')).toBe(false);
    expect(isRedditImageUrl('/snoo.png')).toBe(false);
    expect(isRedditImageUrl(undefined)).toBe(false);
  });
});

describe('snoovatars', () => {
  it('adds avatarUrl to init.top, the leaderboard, and splash.top, from a 24 h cache', async () => {
    h.reddit.avatars.set('alice', AV('alice'));
    playAs(h, 't2_a', 'alice', DAY);
    await throwOk(rec());
    playAs(h, 't2_b', 'bob', DAY);
    await throwOk(rec({ power: 40, angle: 120 }));

    const init = (await h.request('GET', '/api/init')).body as InitResponse;
    expect(simulate(rec(), field).distance).toBeGreaterThan(simulate(rec({ power: 40, angle: 120 }), field).distance);
    expect(init.top.map((r) => [r.name, r.avatarUrl])).toEqual([
      ['alice', AV('alice')],
      ['bob', undefined],
    ]);
    // A player without a snoovatar has no avatarUrl field at all.
    expect('avatarUrl' in (init.top[1] ?? {})).toBe(false);
    const lookups = calls('snoovatarUrl').length;
    expect(lookups).toBe(2);

    const lb = (await h.request('GET', '/api/leaderboard')).body as LeaderboardResponse;
    expect(lb.rows[0]?.avatarUrl).toBe(AV('alice'));
    expect(lb.me).toMatchObject({ name: 'bob' });
    const s = (await h.request('GET', '/api/splash')).body as SplashData;
    expect(s.top).toEqual({ name: 'u/alice', distance: init.top[0]?.distance, avatarUrl: AV('alice') });
    // All from the cache: no new lookups.
    expect(calls('snoovatarUrl')).toHaveLength(lookups);

    // After 24 h the entry is fetched again, and a new snoovatar shows.
    h.clock.now += AVATAR_TTL_MS + 1000;
    h.reddit.avatars.set('alice', AV('alice2'));
    h.ctx.postData = { kind: 'daily', day: DAY };
    const s2 = (await h.request('GET', '/api/splash')).body as SplashData;
    expect(s2.top?.avatarUrl).toBe(AV('alice2'));
  });

  it('drops a URL on another host, and a failed lookup never fails the request', async () => {
    h.reddit.avatars.set('alice', 'https://cdn.example.com/a.png');
    playAs(h, 't2_a', 'alice', DAY);
    await throwOk(rec());
    let s = (await h.request('GET', '/api/splash')).body as SplashData;
    expect(s.top?.avatarUrl).toBeUndefined();

    const h2 = makeHarness(`${DAY}T12:00:00Z`);
    playAs(h2, 't2_a', 'alice', DAY);
    await h2.request('POST', '/api/throw', { record: rec() });
    h2.reddit.failNext = 'snoovatarUrl';
    const r = await h2.request('GET', '/api/splash');
    expect(r.status).toBe(200);
    s = r.body as SplashData;
    expect(s.top).toMatchObject({ name: 'u/alice' });
    expect(s.top?.avatarUrl).toBeUndefined();
  });

  it('a logged-out visit to an empty day stores nothing', async () => {
    h.ctx.postData = { kind: 'daily', day: DAY };
    await h.request('GET', '/api/init');
    await h.request('GET', '/api/splash');
    await h.request('GET', '/api/leaderboard');
    expect(h.redis.keys()).toEqual([]);
  });
});

describe('Join (POST /api/subscribe)', () => {
  it('refuses a logged-out player and stores nothing', async () => {
    h.ctx.postData = { kind: 'daily', day: DAY };
    const r = await h.request('POST', '/api/subscribe');
    expect(r.status).toBe(401);
    expect(calls('subscribeUser')).toHaveLength(0);
    expect(h.redis.keys()).toEqual([]);
  });

  it('subscribes on the tap, remembers it for init, and asks Reddit once', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    expect(((await h.request('GET', '/api/init')).body as InitResponse).subscribed).toBe(false);
    h.reddit.failNext = 'subscribeUser';
    const failed = await h.request('POST', '/api/subscribe');
    expect(failed.status).toBe(502);
    expect(((await h.request('GET', '/api/init')).body as InitResponse).subscribed).toBe(false);
    const r = await h.request('POST', '/api/subscribe');
    expect(r).toEqual({ status: 200, body: { subscribed: true } });
    expect(((await h.request('GET', '/api/init')).body as InitResponse).subscribed).toBe(true);
    await h.request('POST', '/api/subscribe');
    expect(calls('subscribeUser')).toHaveLength(2);
  });

  it('never subscribes as a side effect of play, comment, or share', async () => {
    playAs(h, 't2_a', 'alice', DAY);
    await throwOk(rec());
    await h.request('POST', '/api/comment');
    await h.request('POST', '/api/share', {});
    await h.request('POST', '/api/flair');
    expect(calls('subscribeUser')).toHaveLength(0);
  });
});

describe('score flair (POST /api/flair)', () => {
  it('sets the best distance and streak on the tap; the text is the server’s', async () => {
    h.ctx.postData = { kind: 'daily', day: DAY };
    expect((await h.request('POST', '/api/flair')).status).toBe(401);
    playAs(h, 't2_a', 'alice', DAY);
    expect(errorCode((await h.request('POST', '/api/flair')).body)).toBe('not_played');
    const t = await throwOk(rec());
    h.reddit.failNext = 'setUserFlair';
    expect((await h.request('POST', '/api/flair')).status).toBe(502);
    expect(((await h.request('GET', '/api/init')).body as InitResponse).flairSet).toBe(false);
    const r = await h.request('POST', '/api/flair', { text: 'free text is ignored' });
    expect(r.status).toBe(200);
    const text = (r.body as FlairResponse).text;
    expect(text).toBe(scoreFlairText(t.best, 1));
    expect(calls('setUserFlair').at(-1)).toEqual({ subredditName: 'testsub', username: 'alice', text });
    expect(((await h.request('GET', '/api/init')).body as InitResponse).flairSet).toBe(true);
  });

  it('formats the text and keeps the distance in streak milestone flair after the player opted in', async () => {
    expect(scoreFlairText(1205.4, 1)).toBe('Threw a knight 1,205.4 m');
    expect(scoreFlairText(98, 6)).toBe('Threw a knight 98.0 m · 6-day streak');
    expect(scoreFlairText(2999.9, 3650).length).toBeLessThanOrEqual(64);

    for (const [i, day] of ['2026-11-12', '2026-11-13', '2026-11-14'].entries()) {
      h.clock.now = Date.parse(`${day}T10:00:00Z`);
      playAs(h, 't2_a', 'alice', day);
      const t = await throwOk(rec({}, day));
      if (i === 0) {
        expect((await h.request('POST', '/api/flair')).status).toBe(200);
        expect(t.streak).toBe(1);
      }
    }
    const last = calls('setUserFlair').at(-1) as { text: string };
    expect(last.text).toMatch(/^Threw a knight [\d,.]+ m · 3-day streak$/);
  });
});

describe('the app’s pinned how-to comment', () => {
  it('pins once when the daily post exists, from the scheduler, the trigger, and the menu', async () => {
    await h.request('POST', '/internal/scheduler/daily-post', { name: 'daily-post', data: {} });
    await h.request('POST', '/internal/scheduler/daily-post', { name: 'daily-post', data: {} });
    await h.request('POST', '/internal/triggers/on-app-install', {});
    await h.request('POST', '/internal/menu/post-create', {});
    expect(calls('submitAppComment')).toEqual([{ postId: 't3_post1', text: HOW_TO_TEXT, sticky: true }]);
    expect(HOW_TO_TEXT).toContain('Post your throw below.');
    expect(HOW_TO_TEXT.split('\n\n')).toHaveLength(2);
    // DIVE left the game on 2026-11-17: the pinned how-to names only what the player can do.
    expect(HOW_TO_TEXT).not.toMatch(/dive/i);
  });

  it('gives the claim back when Reddit fails, so the next run pins it', async () => {
    h.reddit.failNext = 'submitAppComment';
    // The pin failure never fails the post.
    expect((await h.request('POST', '/internal/scheduler/daily-post', { name: 'daily-post', data: {} })).status).toBe(200);
    expect(await h.redis.hGet(keys.dayApp(DAY), 'pin')).toBeUndefined();
    await h.request('POST', '/internal/scheduler/daily-post', { name: 'daily-post', data: {} });
    expect(await h.redis.hGet(keys.dayApp(DAY), 'pin')).toMatch(/^t1_/);
  });

  it('makes score comments replies to the pinned comment', async () => {
    await h.request('POST', '/internal/scheduler/daily-post', { name: 'daily-post', data: {} });
    const pin = await h.redis.hGet(keys.dayApp(DAY), 'pin');
    playAs(h, 't2_a', 'alice', DAY, 't3_post1');
    await throwOk(rec());
    expect((await h.request('POST', '/api/comment')).status).toBe(200);
    expect(calls('submitUserComment').at(-1)).toMatchObject({ postId: 't3_post1', replyTo: pin });
  });
});

describe('daily recap', () => {
  const recap = (): Promise<{ status: number }> => h.request('POST', '/internal/scheduler/daily-recap', { name: 'daily-recap', data: {} });

  it('is skipped with no post, and with a post but no players', async () => {
    h.clock.now = Date.parse(`${DAY}T23:50:00Z`);
    expect(await postRecap(h.deps, DAY)).toBe('no_post');
    await h.redis.set(keys.post(DAY), 't3_daily');
    expect((await recap()).status).toBe(200);
    expect(await postRecap(h.deps, DAY)).toBe('no_players');
    expect(calls('submitAppComment')).toHaveLength(0);
  });

  it('posts the top three, the counts, the longest combo, the furthest zone, once per day', async () => {
    await h.request('POST', '/internal/scheduler/daily-post', { name: 'daily-post', data: {} });
    const players: [string, string, ThrowRecord][] = [
      ['t2_a', 'alice', rec({ power: 1000 })],
      ['t2_b', 'bob', rec({ power: 800 })],
      ['t2_c', 'carol', rec({ power: 600 })],
      ['t2_d', 'dave', rec({ power: 400 })],
    ];
    const results: ThrowResponse[] = [];
    for (const [uid, name, r] of players) {
      playAs(h, uid, name, DAY, 't3_post1');
      results.push(await throwOk(r));
    }
    // Bob throws twice: five throws by four knights.
    playAs(h, 't2_b', 'bob', DAY, 't3_post1');
    const last = await throwOk(rec({ power: 750 }));
    const st = await h.redis.hGetAll(keys.dayStats(DAY));
    expect(st['throws']).toBe('5');

    h.clock.now = Date.parse(`${DAY}T23:50:00Z`);
    h.reddit.failNext = 'submitAppComment';
    expect((await recap()).status).toBe(500);
    expect((await recap()).status).toBe(200);
    expect((await recap()).status).toBe(200);
    const comments = calls('submitAppComment').filter((c) => (c as { sticky: boolean }).sticky === false) as { postId: string; text: string }[];
    // One failed try, one posted recap; the third run sees it exists.
    expect(comments).toHaveLength(2);
    const text = comments[1]?.text ?? '';
    expect(comments[1]?.postId).toBe('t3_post1');
    // The server's board (craters and Bob's second throw included) sets the order.
    expect(text).toContain(`1. u/${last.top[0]?.name}:`);
    expect(text).toContain(`3. u/${last.top[2]?.name}:`);
    expect(text).not.toContain('4. u/');
    expect(text).toContain('5 throws by 4 knights.');
    expect(text).toContain('Furthest anyone got: The ');
    expect(text).toContain(deadpanLine(DAY));
    // The scheduler made the first daily post today, so today is day 1.
    expect(text.startsWith('Day 1 is about to close.')).toBe(true);
    expect(await h.redis.hGet(keys.dayApp(DAY), 'recap')).toMatch(/^t1_/);
  });

  it('writes human text: no em dash, no emoji, plurals right', () => {
    const one = recapText({ day: DAY, dayNo: 3, top: [{ name: 'solo', distance: 1205.44 }], players: 1, throws: 1, combo: 1, comboBy: null, zone: 2 });
    expect(one).toContain('1. u/solo: 1,205.4 m');
    expect(one).toContain('1 throw by 1 knight.');
    expect(one).not.toContain('Longest combo');
    // Zone names follow the day's order (zones.ts); slot 3 holds a band A biome.
    expect(one).toContain(`Furthest anyone got: ${zoneName(DAY, 2)}.`);
    const many = recapText({ day: DAY, dayNo: 3, top: [], players: 1200, throws: 3400, combo: 7, comboBy: 'bob', zone: 7 });
    expect(many).toContain('3,400 throws by 1,200 knights. Longest combo: x7, by u/bob. Furthest anyone got: The Edge of the World.');
    // Every tier past the Edge is the Beyond.
    expect(recapText({ day: DAY, dayNo: 3, top: [], players: 2, throws: 2, combo: 0, comboBy: null, zone: 11 })).toContain('Furthest anyone got: The Beyond.');
    for (let d = 1; d <= 40; d++) {
      const day = `2026-12-${String((d % 28) + 1).padStart(2, '0')}`;
      const t = recapText({ day, dayNo: d, top: [{ name: 'a', distance: 1 }], players: 2, throws: 3, combo: 2, comboBy: 'a', zone: 0 }) + HOW_TO_TEXT;
      expect(t).not.toMatch(/[—–]/);
      expect(t).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});

describe('deleteUser and community data', () => {
  it('removes the cached snoovatar and the user ID in the day facts', async () => {
    h.reddit.avatars.set('alice', AV('alice'));
    playAs(h, 't2_a', 'alice', DAY);
    await throwOk(rec());
    await h.request('GET', '/api/init');
    expect(await h.redis.hGet(keys.avatars(), 'alice')).toBeDefined();
    await h.redis.hSet(keys.dayStats(DAY), { cu: 't2_a', combo: '3' });
    await deleteUser(h.redis, 't2_a', h.deps.now());
    expect(await h.redis.hGet(keys.avatars(), 'alice')).toBeUndefined();
    const st = await h.redis.hGetAll(keys.dayStats(DAY));
    expect(st['cu']).toBeUndefined();
    expect(st['throws']).toBe('1');
    logOut(h);
  });
});
