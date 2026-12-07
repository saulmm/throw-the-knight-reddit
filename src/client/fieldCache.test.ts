import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Field } from '../shared/sim/index';
import type { EarlyField } from './fieldEarly';
import { fieldKey } from './fieldKey';

/** The early field (fieldEarly.ts) waits for a slow worker, but a dead worker never costs the wait (2026-12-07). */
describe('primeEarlyField', () => {
  const g = globalThis as unknown as { window?: unknown };
  afterEach(() => {
    delete g.window;
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.resetModules();
  });
  const day = '2026-12-10';
  const fake = { day } as unknown as Field;

  it('keeps a field the worker sends after 3 s: no main-thread build', async () => {
    vi.useFakeTimers();
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const field = new Promise<EarlyField>((r) => setTimeout(() => r({ key: fieldKey(day, []), field: fake }), 3000));
    g.window = { __moeEarly: { init: null, field, band: Promise.resolve(null) } };
    const { primeEarlyField, cachedFieldForDay } = await import('./fieldCache');
    let done = false;
    void primeEarlyField().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(3100);
    expect(done).toBe(true);
    expect(info).not.toHaveBeenCalled();
    expect(cachedFieldForDay(day, [])).toBe(fake);
  });

  it('falls back at once when the worker fails (the field resolves null)', async () => {
    vi.useFakeTimers();
    g.window = { __moeEarly: { init: null, field: Promise.resolve(null), band: Promise.resolve(null) } };
    const { primeEarlyField } = await import('./fieldCache');
    let done = false;
    void primeEarlyField().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(10);
    expect(done).toBe(true);
  });

  it('gives up after 4 s on a worker that never answers', async () => {
    vi.useFakeTimers();
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    g.window = { __moeEarly: { init: null, field: new Promise<EarlyField>(() => undefined), band: Promise.resolve(null) } };
    const { primeEarlyField } = await import('./fieldCache');
    let done = false;
    void primeEarlyField().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(3900);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(true);
    expect(info).toHaveBeenCalledOnce();
  });
});
