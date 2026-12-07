import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiErrorBody, BuildersResponse, InitResponse, PlacementView, ReportResponse, SplashData, ThanksResponse, ThrowResponse } from '../../shared/api';
import { ANON_NAME, PLACE_RULES, checkPlacement, fieldForDay, launchedPlacements } from '../../shared/placements';
import type { FrozenPlacement } from '../../shared/placements';
import { simulate } from '../../shared/sim/sim';
import type { ThrowRecord } from '../../shared/sim/types';
import { keys } from '../core/keys';
import { readFrozen } from '../core/placements';
import { deleteUser } from '../core/users';
import { logOut, makeHarness, playAs } from './harness';
import type { Harness } from './harness';

const D1 = '2026-11-14';
const D2 = '2026-11-15';
const D3 = '2026-11-16';
const base2 = fieldForDay(D2, []);
const base3 = fieldForDay(D3, []);
const rec = (over: Partial<ThrowRecord> = {}, day = D1): ThrowRecord => ({ day, flier: 'balanced', power: 900, angle: 450, inputs: [], ...over });
const code = (b: unknown): string => (b as ApiErrorBody).error.code;

/** A spot on D2 and a D2 throw that blasts a bomb placed there (and lands elsewhere without it). */
function hitSetup(): { x: number; record: ThrowRecord } {
  for (let power = 0; power <= 1000; power += 50) {
    for (let angle = 100; angle <= 900; angle += 50) {
      const record = rec({ power, angle }, D2);
      // Any landing of the plain throw: a bomb placed there is in his path.
      for (const land of simulate(record, base2).events.filter((e) => e.type === 'groundHit')) {
        const x = Math.round(land.x);
        if (checkPlacement({ kind: 'bomb', x }, base2) !== null) continue;
        const field = fieldForDay(D2, [{ id: 'p1', kind: 'bomb', x }]);
        // ...and the launch changes the distance, so the frozen field is told apart from the plain one.
        const hit = simulate(record, field);
        if (launchedPlacements(field, hit.events).includes('p1') && hit.distance !== simulate(record, base2).distance) return { x, record };
      }
    }
  }
  throw new Error('no throw hits a placed bomb on D2');
}
const HIT = hitSetup();

/** A permitted spot on `base` (D2 by default) far from `avoid`. */
function freeSpot(avoid: number[] = [], from: number = PLACE_RULES.minX, base = base2): number {
  for (let x = from; x <= PLACE_RULES.maxX; x++) {
    if (checkPlacement({ kind: 'bomb', x }, base) === null && avoid.every((a) => Math.abs(a - x) >= PLACE_RULES.minGap)) return x;
  }
  throw new Error('no free spot');
}

let h: Harness;

beforeEach(() => {
  h = makeHarness(`${D1}T12:00:00Z`);
});

const at = (iso: string): void => {
  h.clock.now = Date.parse(iso);
};

async function throwOk(record: ThrowRecord): Promise<ThrowResponse> {
  const r = await h.request('POST', '/api/throw', { record });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body as ThrowResponse;
}

/** On D1: a scored throw, then a placement for D2. */
async function placeOnD1(uid: string, name: string, x: number): Promise<PlacementView> {
  at(`${D1}T12:00:00Z`);
  playAs(h, uid, name, D1);
  await throwOk(rec({ power: 700 }));
  const r = await h.request('POST', '/api/placement', { kind: 'bomb', x });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body as PlacementView;
}

async function initOn(day: string, uid?: string, name?: string): Promise<InitResponse> {
  if (uid === undefined) {
    logOut(h);
    h.ctx.postData = { kind: 'daily', day };
  } else playAs(h, uid, name ?? uid, day);
  return (await h.request('GET', '/api/init')).body as InitResponse;
}

describe('placing for tomorrow', () => {
  it('needs a login and stores nothing for a logged-out player', async () => {
    h.ctx.postData = { kind: 'daily', day: D1 };
    expect((await h.request('GET', '/api/placement')).status).toBe(401);
    expect((await h.request('POST', '/api/placement', { kind: 'bomb', x: 300 })).status).toBe(401);
    expect(h.redis.keys()).toEqual([]);
  });

  it('opens after a scored throw today', async () => {
    playAs(h, 't2_a', 'alice', D1);
    const before = (await h.request('GET', '/api/placement')).body as PlacementView;
    expect(before).toMatchObject({ day: D2, open: false, mine: null, closesAt: `${D2}T00:00:00.000Z` });
    expect(before.kinds.map((k) => k.id)).toEqual(['bomb']);
    expect(before.objects).toEqual(base2.objects.map((o) => ({ kind: o.kind, x: o.x, y: o.y })));
    expect(before.blocked[0]).toMatchObject({ why: 'start', to: PLACE_RULES.minX });
    const r = await h.request('POST', '/api/placement', { kind: 'bomb', x: HIT.x });
    expect(r.status).toBe(409);
    expect(code(r.body)).toBe('not_played');
  });

  it('accepts, replaces, repeats, and removes one placement per player', async () => {
    const x2 = freeSpot([HIT.x]);
    const v = await placeOnD1('t2_a', 'alice', HIT.x);
    expect(v).toMatchObject({ day: D2, open: true, mine: { kind: 'bomb', x: HIT.x } });
    const again = await h.request('POST', '/api/placement', { kind: 'bomb', x: HIT.x });
    expect(again.body).toEqual(v);
    const moved = (await h.request('POST', '/api/placement', { kind: 'bomb', x: x2 })).body as PlacementView;
    expect(moved.mine).toEqual({ kind: 'bomb', x: x2 });
    expect(Object.keys(await h.redis.hGetAll(keys.placements(D2)))).toEqual(['t2_a']);
    expect(await h.redis.hGet(keys.index('t2_a'), `p:${D2}`)).toBe('1');
    const removed = (await h.request('DELETE', '/api/placement')).body as PlacementView;
    expect(removed.mine).toBeNull();
    expect(await h.redis.hGetAll(keys.placements(D2))).toEqual({});
  });

  it('rejects bad bodies, unknown kinds, out-of-zone and crowded spots', async () => {
    await placeOnD1('t2_a', 'alice', HIT.x);
    const near = base2.objects.find((o) => o.x > PLACE_RULES.minX + 20)?.x ?? 0;
    const cases: [unknown, number, string][] = [
      [{ kind: 'bomb', x: 50 }, 422, 'invalid_placement'],
      [{ kind: 'bomb', x: PLACE_RULES.maxX + 10 }, 422, 'invalid_placement'],
      [{ kind: 'bomb', x: Math.round(near) }, 422, 'invalid_placement'],
      [{ kind: 'bomb', x: HIT.x + 0.5 }, 422, 'invalid_placement'],
      [{ kind: 'dragon', x: HIT.x }, 422, 'invalid_placement'],
      [{ kind: 'spring', x: HIT.x }, 422, 'invalid_placement'],
      [{ kind: 'bomb', x: HIT.x, y: 5 }, 422, 'invalid_placement'],
      [{ kind: 'bomb', x: HIT.x, name: 'free text' }, 400, 'bad_request'],
      ['{nope', 400, 'bad_request'],
    ];
    for (const [body, status, c] of cases) {
      const r = await h.request('POST', '/api/placement', body);
      expect(r.status, JSON.stringify(body)).toBe(status);
      expect(code(r.body)).toBe(c);
    }
    expect(((await h.request('GET', '/api/placement')).body as PlacementView).mine).toEqual({ kind: 'bomb', x: HIT.x });
  });
});

describe('freezing', () => {
  it('freezes on the first init of the day, once, and shows the name tags', async () => {
    await placeOnD1('t2_a', 'alice', HIT.x);
    at(`${D2}T00:30:00Z`);
    const anon = await initOn(D2);
    expect(anon.placements).toEqual([{ id: 'p1', kind: 'bomb', x: HIT.x, name: 'alice' }]);
    // A late write to the candidates does not change a frozen day.
    await h.redis.hSet(keys.placements(D2), { t2_z: JSON.stringify({ k: 'bomb', x: freeSpot([HIT.x]), n: 'zed', s: 1 }) });
    expect((await initOn(D2, 't2_b', 'bob')).placements).toEqual(anon.placements);
    expect(h.redis.ttl(keys.frozen(D2))).toBeGreaterThan(400 * 86_400);
  });

  it('freezes from the scheduler task', async () => {
    await placeOnD1('t2_a', 'alice', HIT.x);
    at(`${D2}T00:05:00Z`);
    expect((await h.request('POST', '/internal/scheduler/daily-post', {})).status).toBe(200);
    expect((await readFrozen(h.redis, D2))?.map((p) => p.x)).toEqual([HIT.x]);
  });

  it('never freezes a future day, and a placement after midnight goes to the next field', async () => {
    await placeOnD1('t2_a', 'alice', HIT.x);
    h.ctx.postData = { kind: 'daily', day: D2 };
    await h.request('GET', '/api/init');
    expect(await readFrozen(h.redis, D2)).toBeNull();
    at(`${D2}T08:00:00Z`);
    playAs(h, 't2_a', 'alice', D2);
    await throwOk(rec({ power: 700 }, D2));
    const v = (await h.request('POST', '/api/placement', { kind: 'bomb', x: freeSpot([], PLACE_RULES.minX, base3) })).body as PlacementView;
    expect(v.day).toBe(D3);
    expect((await readFrozen(h.redis, D2))?.map((p) => p.x)).toEqual([HIT.x]);
  });
});

describe('scoring and counting on a day with player objects', () => {
  it('verifies throws on the frozen field and counts launches once, never for the owner', async () => {
    await placeOnD1('t2_a', 'alice', HIT.x);
    at(`${D2}T10:00:00Z`);
    playAs(h, 't2_b', 'bob', D2);
    const frozen = (await h.request('GET', '/api/init')).body as InitResponse;
    const field = fieldForDay(D2, frozen.placements);
    const want = simulate(HIT.record, field).distance;
    expect(want).not.toBe(simulate(HIT.record, base2).distance);
    const t = await throwOk(HIT.record);
    expect(t.result.distance).toBe(want);
    // A retry of the same record is not a new throw: no second count.
    await throwOk(HIT.record);
    expect(await h.redis.hGet(keys.launches(D2), 'p1')).toBe('1');
    // The owner's own throw over her bomb does not count.
    playAs(h, 't2_a', 'alice', D2);
    await throwOk(HIT.record);
    expect(await h.redis.hGet(keys.launches(D2), 'p1')).toBe('1');
    expect(await h.redis.hGet(keys.profile('t2_a'), 'pl')).toBe('1');

    const today = await initOn(D2, 't2_a', 'alice');
    expect(today.builder).toEqual({ today: { id: 'p1', launches: 1, thanks: 0 }, yesterday: null, total: 1 });
    // The splash of the day with her bomb: today's launches so far.
    expect(((await h.request('GET', '/api/splash')).body as SplashData).builder).toEqual({ today: 1, yesterday: 0, total: 1 });
    const board = (await h.request('GET', `/api/builders?day=${D2}`)).body as BuildersResponse;
    expect(board).toEqual({ day: D2, rows: [{ rank: 1, id: 'p1', kind: 'bomb', x: HIT.x, name: 'alice', launches: 1 }] });

    at(`${D3}T09:00:00Z`);
    const next = await initOn(D3, 't2_a', 'alice');
    expect(next.builder).toEqual({ today: null, yesterday: { id: 'p1', launches: 1, thanks: 0 }, total: 1 });
    const splash = (await h.request('GET', '/api/splash')).body as SplashData;
    expect(splash.builder).toEqual({ yesterday: 1, total: 1 });
    playAs(h, 't2_c', 'cy', D3);
    expect(((await h.request('GET', '/api/splash')).body as SplashData).builder).toBeUndefined();
    // Leaderboard of the day carries the frozen list for replays.
    const lb = (await h.request('GET', `/api/leaderboard?day=${D2}`)).body as { placements: unknown };
    expect(lb.placements).toEqual(frozen.placements);
  });
});

describe('reports and moderation', () => {
  async function frozenD2(): Promise<void> {
    await placeOnD1('t2_a', 'alice', HIT.x);
    at(`${D2}T10:00:00Z`);
    await initOn(D2);
  }

  async function report(uid: string, body: unknown): Promise<{ status: number; body: unknown }> {
    playAs(h, uid, uid, D2);
    return h.request('POST', '/api/placement/report', body);
  }

  it('records one report per player and hides the name at the threshold', async () => {
    await frozenD2();
    expect((await report('t2_b', { day: D2, objectId: 'p1' })).body).toEqual({ reported: true });
    expect((await report('t2_b', { day: D2, objectId: 'p1' })).body).toEqual({ reported: false });
    expect((await report('t2_a', { day: D2, objectId: 'p1' })).status).toBe(400);
    expect((await report('t2_b', { day: D2, objectId: 'p9' })).status).toBe(404);
    expect((await report('t2_b', { day: D2, objectId: 'p1', text: 'x' })).status).toBe(400);
    logOut(h);
    expect((await h.request('POST', '/api/placement/report', { day: D2, objectId: 'p1' })).status).toBe(401);
    expect((await initOn(D2)).placements[0]?.name).toBe('alice');
    for (const u of ['t2_c', 't2_d']) expect(((await report(u, { day: D2, objectId: 'p1' })).body as ReportResponse).reported).toBe(true);
    expect((await initOn(D2)).placements[0]?.name).toBe(ANON_NAME);
    // The field does not change: only the tag is hidden.
    expect((await initOn(D2)).placements[0]).toMatchObject({ id: 'p1', x: HIT.x });
  });

  it('lists reports in the moderator menu with hide, dismiss, and remove', async () => {
    expect((await h.request('POST', '/internal/menu/placement-reports', {})).body).toEqual({ showToast: 'No reported player objects' });
    await frozenD2();
    // Alice also has a pending placement for D3.
    playAs(h, 't2_a', 'alice', D2);
    await throwOk(rec({ power: 700 }, D2));
    expect((await h.request('POST', '/api/placement', { kind: 'bomb', x: freeSpot([], PLACE_RULES.minX, base3) })).status).toBe(200);
    await report('t2_b', { day: D2, objectId: 'p1' });
    const menu = (await h.request('POST', '/internal/menu/placement-reports', {})).body as {
      showForm: { name: string; form: { fields: { options: { value: string }[] }[] } };
    };
    expect(menu.showForm.name).toBe('placementModForm');
    const values = menu.showForm.form.fields[0]?.options.map((o) => o.value);
    expect(values).toEqual([`hide|${D2}|p1`, `dismiss|${D2}|p1`, `remove|${D3}|t2_a`]);
    await h.request('POST', '/internal/forms/placement-mod', { values: { action: [`hide|${D2}|p1`] } });
    expect((await initOn(D2)).placements[0]?.name).toBe(ANON_NAME);
    await h.request('POST', '/internal/forms/placement-mod', { action: `dismiss|${D2}|p1` });
    expect((await initOn(D2)).placements[0]?.name).toBe('alice');
    await h.request('POST', '/internal/forms/placement-mod', { action: `remove|${D3}|t2_a` });
    expect(await h.redis.hGet(keys.placements(D3), 't2_a')).toBeUndefined();
    const frozenRemove = await h.request('POST', '/internal/forms/placement-mod', { action: `remove|${D2}|t2_a` });
    expect((frozenRemove.body as { showToast: string }).showToast).toMatch(/frozen/);
  });

  it('leaves a reported owner out of the next selection', async () => {
    await frozenD2();
    for (const u of ['t2_b', 't2_c', 't2_d']) await report(u, { day: D2, objectId: 'p1' });
    playAs(h, 't2_a', 'alice', D2);
    await throwOk(rec({ power: 700 }, D2));
    await h.request('POST', '/api/placement', { kind: 'bomb', x: freeSpot([], PLACE_RULES.minX, base3) });
    playAs(h, 't2_b', 'bob', D2);
    await throwOk(rec({ power: 700 }, D2));
    const bobX = freeSpot([], 1500, base3);
    expect((await h.request('POST', '/api/placement', { kind: 'bomb', x: bobX })).status).toBe(200);
    at(`${D3}T01:00:00Z`);
    const next = await initOn(D3);
    expect(next.placements.map((p) => p.name)).toEqual(['bob']);
  });
});

describe('thanks', () => {
  /** Alice's bomb on D2's frozen field; Bob blasted it with a scored throw. */
  async function setup(): Promise<void> {
    await placeOnD1('t2_a', 'alice', HIT.x);
    at(`${D2}T10:00:00Z`);
    playAs(h, 't2_b', 'bob', D2);
    await throwOk(HIT.record);
  }

  const thank = (body: unknown): Promise<{ status: number; body: unknown }> => h.request('POST', '/api/thanks', body);

  it('takes one thanks per player per object and shows the count to the owner', async () => {
    await setup();
    expect((await thank({ day: D2, placementId: 'p1' })).body).toEqual({ thanked: true, thanks: 1 } satisfies ThanksResponse);
    expect((await thank({ day: D2, placementId: 'p1' })).body).toEqual({ thanked: false, thanks: 1 });
    expect(await h.redis.hGet(keys.launches(D2), 't:p1')).toBe('1');
    expect(await h.redis.hGet(keys.thanked('t2_b'), `${D2}|p1`)).toBe('1');
    // Cy scored a short throw too, one that stops before the bomb: a second thanks.
    playAs(h, 't2_c', 'cy', D2);
    await throwOk(rec({ power: 0, angle: 1000 }, D2));
    expect((await thank({ day: D2, placementId: 'p1' })).body).toEqual({ thanked: true, thanks: 2 });
    // The launch counter is unchanged and the builders board ignores the thanks field.
    const board = (await h.request('GET', `/api/builders?day=${D2}`)).body as BuildersResponse;
    expect(board.rows).toEqual([{ rank: 1, id: 'p1', kind: 'bomb', x: HIT.x, name: 'alice', launches: 1 }]);
    // The owner: today on D2, yesterday on D3, in init and the splash.
    const today = await initOn(D2, 't2_a', 'alice');
    expect(today.builder?.today).toEqual({ id: 'p1', launches: 1, thanks: 2 });
    expect(((await h.request('GET', '/api/splash')).body as SplashData).builder).toEqual({ today: 1, todayThanks: 2, yesterday: 0, total: 1 });
    at(`${D3}T09:00:00Z`);
    expect((await initOn(D3, 't2_a', 'alice')).builder?.yesterday).toEqual({ id: 'p1', launches: 1, thanks: 2 });
    expect(((await h.request('GET', '/api/splash')).body as SplashData).builder).toEqual({ yesterday: 1, yesterdayThanks: 2, total: 1 });
  });

  it('refuses logged-out players, own objects, bad bodies, unknown objects, and players who did not play', async () => {
    await setup();
    logOut(h);
    h.ctx.postData = { kind: 'daily', day: D2 };
    expect((await thank({ day: D2, placementId: 'p1' })).status).toBe(401);
    expect(h.redis.keys().filter((k) => k.includes(':th'))).toEqual([]);
    playAs(h, 't2_a', 'alice', D2);
    await throwOk(rec({ power: 700 }, D2));
    const own = await thank({ day: D2, placementId: 'p1' });
    expect(own.status).toBe(400);
    expect(code(own.body)).toBe('bad_request');
    playAs(h, 't2_b', 'bob', D2);
    expect((await thank({ day: D2, placementId: 'p1', text: 'hi' })).status).toBe(400);
    expect((await thank({ day: D2 })).status).toBe(400);
    expect((await thank({ day: '2026-11-30', placementId: 'p1' })).status).toBe(400);
    expect((await thank({ day: D2, placementId: 'p9' })).status).toBe(404);
    expect((await thank({ day: D1, placementId: 'p1' })).status).toBe(404);
    playAs(h, 't2_d', 'dee', D2);
    const lurker = await thank({ day: D2, placementId: 'p1' });
    expect(lurker.status).toBe(409);
    expect(code(lurker.body)).toBe('not_played');
    expect(await h.redis.hGet(keys.launches(D2), 't:p1')).toBeUndefined();
  });

  it('refuses an object whose owner deleted their data, and deleteUser removes both sides', async () => {
    await setup();
    expect((await thank({ day: D2, placementId: 'p1' })).status).toBe(200);
    // The thanker deletes: their record goes, the anonymous count stays.
    await deleteUser(h.redis, 't2_b', h.deps.now());
    expect(h.redis.keys().filter((k) => k.includes('t2_b'))).toEqual([]);
    expect(await h.redis.hGet(keys.launches(D2), 't:p1')).toBe('1');
    // The owner deletes: the object's thanks go, and nobody can thank it any more.
    await deleteUser(h.redis, 't2_a', h.deps.now());
    expect(await h.redis.hGet(keys.launches(D2), 't:p1')).toBeUndefined();
    playAs(h, 't2_c', 'cy', D2);
    await throwOk(rec({ power: 700 }, D2));
    expect((await thank({ day: D2, placementId: 'p1' })).status).toBe(404);
  });

  it('prunes thanks records older than the keep window', async () => {
    await setup();
    await h.redis.hSet(keys.thanked('t2_b'), { '2026-09-01|p3': '1' });
    expect((await thank({ day: D2, placementId: 'p1' })).status).toBe(200);
    expect(await h.redis.hKeys(keys.thanked('t2_b'))).toEqual([`${D2}|p1`]);
  });
});

describe('deleteUser and placements', () => {
  it('removes placements, counters and reports, and leaves frozen objects as "a builder"', async () => {
    await placeOnD1('t2_a', 'alice', HIT.x);
    // Bob's bomb past Alice's, so Bob's throw meets Alice's first.
    await placeOnD1('t2_b', 'bob', freeSpot([HIT.x], HIT.x + PLACE_RULES.minGap));
    at(`${D2}T10:00:00Z`);
    playAs(h, 't2_b', 'bob', D2);
    await throwOk(HIT.record);
    const before = (await readFrozen(h.redis, D2)) as FrozenPlacement[];
    expect(before).toHaveLength(2);
    const alices = before.find((p) => p.owner === 't2_a')?.id ?? '';
    const bobs = before.find((p) => p.owner === 't2_b')?.id ?? '';
    // Alice: a pending placement for D3 and a report on Bob's object; Cy reports Alice's object.
    playAs(h, 't2_a', 'alice', D2);
    await throwOk(rec({ power: 700 }, D2));
    expect((await h.request('POST', '/api/placement', { kind: 'bomb', x: freeSpot([], PLACE_RULES.minX, base3) })).status).toBe(200);
    expect((await h.request('POST', '/api/placement/report', { day: D2, objectId: bobs })).body).toEqual({ reported: true });
    playAs(h, 't2_c', 'cy', D2);
    expect((await h.request('POST', '/api/placement/report', { day: D2, objectId: alices })).body).toEqual({ reported: true });
    expect(await h.redis.hGet(keys.profile('t2_a'), 'pl')).toBe('1');

    await deleteUser(h.redis, 't2_a', h.deps.now());

    expect(h.redis.keys().filter((k) => k.includes('t2_a'))).toEqual([]);
    expect(await h.redis.hGet(keys.placements(D3), 't2_a')).toBeUndefined();
    const after = (await readFrozen(h.redis, D2)) as FrozenPlacement[];
    expect(after.find((p) => p.id === alices)).toMatchObject({ x: HIT.x, owner: null, name: null });
    expect(after.find((p) => p.id === bobs)).toMatchObject({ owner: 't2_b', name: 'bob' });
    expect(fieldForDay(D2, after).objects).toEqual(fieldForDay(D2, before).objects);
    expect(await h.redis.hGet(keys.launches(D2), alices)).toBeUndefined();
    for (const k of [keys.placements(D2), keys.placements(D3), keys.frozen(D2), keys.reports(D2), keys.modPlacements(), keys.launches(D2)]) {
      expect(JSON.stringify(await h.redis.hGetAll(k)), k).not.toMatch(/t2_a|alice/);
    }
    // Cy's report on the anonymised object stays, without Alice's ID.
    expect(await h.redis.hGet(keys.reports(D2), `n:${alices}`)).toBe('1');
    expect((await initOn(D2)).placements.find((p) => p.id === alices)?.name).toBe(ANON_NAME);
    // Bob's scored throw still replays to the stored distance on the anonymised field.
    playAs(h, 't2_b', 'bob', D2);
    const bob = (await h.request('GET', '/api/init')).body as InitResponse;
    expect(simulate(HIT.record, fieldForDay(D2, bob.placements)).distance).toBe(bob.throws[0]?.result.distance);
  });

  it('lets a player remove the name from their own frozen object', async () => {
    await placeOnD1('t2_a', 'alice', HIT.x);
    at(`${D2}T10:00:00Z`);
    await initOn(D2);
    playAs(h, 't2_b', 'bob', D2);
    expect((await h.request('DELETE', `/api/placement?day=${D2}`)).status).toBe(404);
    playAs(h, 't2_a', 'alice', D2);
    expect((await h.request('DELETE', `/api/placement?day=${D2}`)).status).toBe(200);
    expect((await initOn(D2)).placements).toEqual([{ id: 'p1', kind: 'bomb', x: HIT.x, name: ANON_NAME }]);
  });
});

describe('the catapult crew', () => {
  it('freezes the crew bombs with the post of a day nobody placed for, and they take no thanks or reports', async () => {
    const day = '2026-11-22';
    const h = makeHarness(`${day}T00:05:00Z`);
    await h.request('POST', '/internal/scheduler/daily-post', {});
    h.clock.now = Date.parse(`${day}T12:00:00Z`);
    playAs(h, 't2_a', 'alice', day, 't3_post1');
    await h.request('GET', '/api/init');
    const frozen = (await readFrozen(h.redis, day)) ?? [];
    expect(frozen.length).toBeGreaterThan(0);
    expect(frozen.every((p) => p.owner === 'crew' && p.name === 'Catapult crew')).toBe(true);
    await h.request('POST', '/api/throw', rec({}, day));
    const id = frozen[0]?.id ?? '';
    const t = await h.request('POST', '/api/thanks', { day, placementId: id });
    expect(t.status).toBe(400);
    const r = await h.request('POST', '/api/placement/report', { day, objectId: id });
    expect(r.status).toBe(400);
  });

  it('never reaches back: a day played before its crew freeze keeps its field, and so do its throws', async () => {
    // The day's post exists and players threw on a field without crew bombs (the version before the crew).
    const h = makeHarness(`${D1}T12:00:00Z`);
    await h.redis.set(keys.post(D1), 't3_old');
    playAs(h, 't2_a', 'alice', D1, 't3_old');
    await h.request('GET', '/api/init');
    const first = (await h.request('POST', '/api/throw', rec())).body as ThrowResponse;
    expect(await readFrozen(h.redis, D1)).toBeNull();
    // Later runs of the scheduler and the moderator menu for that day, and more requests: still no crew bombs.
    await h.request('POST', '/internal/scheduler/daily-post', {});
    await h.request('POST', '/internal/menu/post-create', {});
    await h.request('GET', '/api/init');
    expect(await readFrozen(h.redis, D1)).toBeNull();
    expect(((await h.request('GET', '/api/leaderboard')).body as { placements: unknown[] }).placements).toEqual([]);
    // The throw replays to the same distance on the server's field.
    const again = await h.request('POST', '/api/throw', rec());
    expect((again.body as ThrowResponse).best).toBe(first.best);
  });

  it('a day frozen without crew bombs (players placed) stays without them', async () => {
    const day = '2026-11-22';
    const h = makeHarness(`${day}T00:05:00Z`);
    await h.redis.hSet(keys.frozen(day), { v: '[]' });
    await h.request('POST', '/internal/scheduler/daily-post', {});
    expect(await readFrozen(h.redis, day)).toEqual([]);
  });
});
