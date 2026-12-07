import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from './client';

/** The early init request (fieldEarly.ts) must never be a risk: a refused, failed or slow one asks again (perf5). */
describe('early init fallback', () => {
  const g = globalThis as unknown as { window?: unknown; fetch: typeof fetch };
  const realFetch = g.fetch;
  afterEach(() => {
    delete g.window;
    g.fetch = realFetch;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const body = { day: '2026-11-19', placements: [] };
  const setup = (init: Promise<Response>): ReturnType<typeof vi.fn> => {
    g.window = { __moeEarly: { init, field: Promise.resolve(null) } };
    const f = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
    g.fetch = f as unknown as typeof fetch;
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    return f;
  };

  it('uses a good early answer once, with no second request', async () => {
    const f = setup(Promise.resolve(new Response(JSON.stringify(body), { status: 200 })));
    await expect(createApiClient().init()).resolves.toMatchObject({ day: '2026-11-19' });
    expect(f).not.toHaveBeenCalled();
  });

  it('asks again after a refused early answer (no auth yet in the webview)', async () => {
    const f = setup(Promise.resolve(new Response('{"error":{"code":"auth","message":"no"}}', { status: 401 })));
    await expect(createApiClient().init()).resolves.toMatchObject({ day: '2026-11-19' });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('asks again after a failed early request', async () => {
    const f = setup(Promise.reject(new Error('blocked')));
    await expect(createApiClient().init()).resolves.toMatchObject({ day: '2026-11-19' });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('asks again when the early request hangs', async () => {
    vi.useFakeTimers();
    const f = setup(new Promise<Response>(() => undefined));
    const p = createApiClient().init();
    await vi.advanceTimersByTimeAsync(3100);
    await expect(p).resolves.toMatchObject({ day: '2026-11-19' });
    expect(f).toHaveBeenCalledTimes(1);
  });
});
