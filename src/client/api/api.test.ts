import { THROWS_PER_DAY } from '../../shared/api';
import { describe, expect, it } from 'vitest';
import type { FlierId, ThrowRecord } from '../../shared/sim/types';
import { generateField } from '../../shared/sim/field';
import { ANON_NAME, fieldForDay, launchedPlacements, nearestPermittedX } from '../../shared/placements';
import { simulate } from '../../shared/sim/sim';
import { FLIERS, MAX_TICKS } from '../../shared/sim/tuning';
import { perfectAngleBand } from '../../shared/missions';
import { perfectAngleBand as clientBand } from '../scene/arc';
import { parseSplash } from '../splash/api';
import { ApiError, createApiClient } from './client';
import { createLocalApi, LOCAL_KEY, SAMPLE_PLACEMENTS } from './local';
import type { KeyValueStore } from './local';

const DAY = '2026-11-14';
const rec = (over: Partial<ThrowRecord> = {}): ThrowRecord => ({ day: DAY, flier: 'balanced', power: 900, angle: 450, inputs: [], ...over });

function store(): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('parseSplash', () => {
  it("keeps yesterday's winner and drops a picture on another host", () => {
    const out = parseSplash({ day: DAY, dayNumber: 3, dateLabel: 'Sat 14 Nov', players: 0, yesterday: { name: 'u/alice', distance: 812.4, avatarUrl: 'https://evil.example/a.png' } });
    expect(out?.yesterday).toEqual({ name: 'u/alice', distance: 812.4 });
    expect(parseSplash({ day: DAY, dayNumber: 3, dateLabel: 'Sat 14 Nov', yesterday: { name: 'u/alice' } })?.yesterday).toBeUndefined();
  });
});

describe('createApiClient', () => {
  it('sends the throw record and returns the answer', async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const api = createApiClient({
      fetch: async (url, init) => {
        seen.push({ url: String(url), ...(init ? { init } : {}) });
        return json(200, { ok: 1 });
      },
    });
    await api.submitThrow(rec());
    expect(seen[0]?.url).toBe('/api/throw');
    expect(seen[0]?.init?.method).toBe('POST');
    expect(JSON.parse(String(seen[0]?.init?.body))).toEqual({ record: rec() });
    await api.leaderboard('2026-11-13');
    expect(seen[1]?.url).toBe('/api/leaderboard?day=2026-11-13');
  });

  it('turns an error answer into an ApiError with the server code', async () => {
    const api = createApiClient({ fetch: async () => json(409, { error: { code: 'no_throws_left', message: 'done' } }) });
    const e = await api.submitThrow(rec()).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ kind: 'http', status: 409, code: 'no_throws_left', retryable: false });
  });

  it('retries a GET once after a network failure, never a POST', async () => {
    let calls = 0;
    const flaky = async (): Promise<Response> => {
      calls++;
      if (calls === 1) throw new TypeError('offline');
      return json(200, { day: DAY });
    };
    const api = createApiClient({ fetch: flaky, retryDelayMs: 0 });
    await expect(api.init()).resolves.toEqual({ day: DAY });
    expect(calls).toBe(2);
    calls = 0;
    await expect(api.submitThrow(rec())).rejects.toMatchObject({ kind: 'network', retryable: true });
    expect(calls).toBe(1);
  });

  it('times out a hanging call', async () => {
    const hang = (_u: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
      new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    const api = createApiClient({ fetch: hang, timeoutMs: 10, retryDelayMs: 0 });
    await expect(api.splash()).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('reports a non-JSON answer as a parse error', async () => {
    const api = createApiClient({ fetch: async () => new Response('<html>', { status: 200 }) });
    await expect(api.replay()).rejects.toMatchObject({ kind: 'parse' });
  });
});

describe('createLocalApi', () => {
  const at = (iso: string) => () => new Date(iso);

  it('scores throws with the shared replay and keeps them in storage', async () => {
    const s = store();
    const api = createLocalApi({ storage: s, now: at(`${DAY}T10:00:00Z`) });
    // The local field holds the sample player objects: fieldForDay with the day's frozen list.
    const want = simulate(rec(), fieldForDay(DAY, (await api.init()).placements)).distance;
    const r = await api.submitThrow(rec());
    expect(r).toMatchObject({ result: { distance: want }, throwsLeft: THROWS_PER_DAY - 1, best: want, rank: 1, players: 1, isNewBest: true, streak: 1 });
    expect(s.map.has(LOCAL_KEY)).toBe(true);
    const again = createLocalApi({ storage: s, now: at(`${DAY}T11:00:00Z`) });
    const init = await again.init();
    expect(init.throws).toEqual([{ record: rec(), result: r.result }]);
    expect(init.missions.missions).toHaveLength(3);
    expect(await again.splash()).toMatchObject({ day: DAY, best: want, players: 1, streak: 1 });
    expect(parseSplash(await again.splash())).not.toBeNull();
    expect(again.throwsOf(DAY)).toEqual([rec()]);
  });

  it('follows the server rules: the day\'s throws, valid inputs only, same record is a retry', async () => {
    const api = createLocalApi({ storage: store(), now: at(`${DAY}T10:00:00Z`) });
    await expect(api.submitThrow(rec({ inputs: [{ tick: MAX_TICKS - 1, kind: 'flap' }] }))).rejects.toMatchObject({ code: 'invalid_throw' });
    for (let i = 0; i < THROWS_PER_DAY; i++) await api.submitThrow(rec({ power: 700 + i * 50 }));
    await expect(api.submitThrow(rec({ power: 1000 }))).rejects.toMatchObject({ code: 'no_throws_left' });
    expect((await api.submitThrow(rec({ power: 700 }))).throwsLeft).toBe(0);
    await expect(api.submitThrow(rec({ day: '2026-11-15' }))).rejects.toMatchObject({ code: 'wrong_day' });
    await expect(api.comment()).rejects.toMatchObject({ code: 'logged_out' });
  });

  it('counts a local streak over days', async () => {
    const s = store();
    for (const d of ['2026-11-12', '2026-11-13']) {
      const api = createLocalApi({ storage: s, now: at(`${d}T10:00:00Z`) });
      await api.submitThrow(rec({ day: d }));
    }
    const api = createLocalApi({ storage: s, now: at(`${DAY}T10:00:00Z`) });
    expect((await api.init()).streak).toBe(2);
    expect((await api.submitThrow(rec())).streak).toBe(3);
  });
});

describe('PERFECT parity with the client', () => {
  it('finds the same gold angle band', () => {
    for (const day of ['2026-11-14', '2026-12-01']) {
      const field = generateField(day);
      for (const flier of Object.keys(FLIERS) as FlierId[]) {
        expect(perfectAngleBand(field, flier)).toEqual(clientBand(field, flier));
      }
    }
  });
});

describe('placements in the client', () => {
  it('calls the placement endpoints with the right methods and bodies', async () => {
    const seen: { url: string; method: string; body?: unknown }[] = [];
    const api = createApiClient({
      fetch: async (url, init) => {
        seen.push({ url: String(url), method: init?.method ?? 'GET', ...(init?.body !== undefined ? { body: JSON.parse(String(init.body)) } : {}) });
        return json(200, {});
      },
    });
    await api.placement();
    await api.place({ kind: 'bomb', x: 300 });
    await api.removePlacement();
    await api.removePlacement('2026-11-13');
    await api.report('2026-11-13', 'p3');
    await api.builders('2026-11-13');
    expect(seen).toEqual([
      { url: '/api/placement', method: 'GET' },
      { url: '/api/placement', method: 'POST', body: { kind: 'bomb', x: 300 } },
      { url: '/api/placement', method: 'DELETE' },
      { url: '/api/placement?day=2026-11-13', method: 'DELETE' },
      { url: '/api/placement/report', method: 'POST', body: { day: '2026-11-13', objectId: 'p3' } },
      { url: '/api/builders?day=2026-11-13', method: 'GET' },
    ]);
  });
});

describe('placements in the local fake', () => {
  const at = (iso: string) => () => new Date(iso);

  it('freezes each day from the sample objects, so local play shows name tags', async () => {
    const api = createLocalApi({ storage: store(), now: at(`${DAY}T10:00:00Z`) });
    const init = await api.init();
    expect(init.placements.length).toBeGreaterThan(0);
    expect(init.placements.every((p) => SAMPLE_PLACEMENTS.some((s) => s.name === p.name))).toBe(true);
    const other = createLocalApi({ storage: store(), now: at(`${DAY}T18:00:00Z`) });
    expect((await other.init()).placements).toEqual(init.placements);
    expect(fieldForDay(DAY, init.placements).objects.filter((o) => o.owner !== null)).toHaveLength(init.placements.length);
  });

  it('places after a scored throw, with the shared rules, and puts the object on the next day', async () => {
    const s = store();
    const api = createLocalApi({ storage: s, now: at(`${DAY}T10:00:00Z`) });
    const view = await api.placement();
    expect(view).toMatchObject({ day: '2026-11-15', open: false, mine: null });
    await expect(api.place({ kind: 'bomb', x: 300 })).rejects.toMatchObject({ code: 'not_played' });
    await api.submitThrow(rec());
    const base = fieldForDay('2026-11-15', []);
    const x = nearestPermittedX({ kind: 'bomb', x: 1400 }, base) ?? 0;
    await expect(api.place({ kind: 'bomb', x: 50 })).rejects.toMatchObject({ code: 'invalid_placement' });
    await expect(api.place({ kind: 'kitten', x })).rejects.toMatchObject({ code: 'invalid_placement' });
    expect((await api.place({ kind: 'bomb', x })).mine).toEqual({ kind: 'bomb', x });
    expect((await api.removePlacement()).mine).toBeNull();
    await api.place({ kind: 'bomb', x });
    const tomorrow = createLocalApi({ storage: s, now: at('2026-11-15T09:00:00Z') });
    const init = await tomorrow.init();
    const mine = init.placements.find((p) => p.name === 'you');
    expect(mine).toMatchObject({ kind: 'bomb', x });
    expect(init.builder).toEqual({ today: { id: mine?.id, launches: 0 }, yesterday: null, total: 0 });
    // Reports: other objects only, once each.
    const sample = init.placements.find((p) => p.name !== 'you');
    expect(await tomorrow.report('2026-11-15', sample?.id ?? '')).toEqual({ reported: true });
    expect(await tomorrow.report('2026-11-15', sample?.id ?? '')).toEqual({ reported: false });
    await expect(tomorrow.report('2026-11-15', mine?.id ?? '')).rejects.toMatchObject({ code: 'not_found' });
    // Removing the name from a frozen object keeps the object.
    await tomorrow.removePlacement('2026-11-15');
    const after = await tomorrow.init();
    expect(after.placements.find((p) => p.id === mine?.id)).toMatchObject({ x, name: ANON_NAME });
  });

  it('counts launches by sample objects on scored throws', async () => {
    const api = createLocalApi({ storage: store(), now: at(`${DAY}T10:00:00Z`) });
    const field = fieldForDay(DAY, (await api.init()).placements);
    let hit: ThrowRecord | undefined;
    for (let power = 300; power <= 1000 && hit === undefined; power += 25) {
      for (let angle = 200; angle <= 800 && hit === undefined; angle += 25) {
        const r = rec({ power, angle });
        if (launchedPlacements(field, simulate(r, field).events).length === 1) hit = r;
      }
    }
    expect(hit).toBeDefined();
    if (hit === undefined) return;
    await api.submitThrow(hit);
    await api.submitThrow(hit);
    const board = await api.builders(DAY);
    expect(board.rows).toHaveLength(1);
    expect(board.rows[0]).toMatchObject({ rank: 1, launches: 1 });
  });
});
