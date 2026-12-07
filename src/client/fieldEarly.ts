/**
 * The first module the game page runs (game.html, before game.ts), so small that it starts at once: it asks the server
 * for init while game.js still downloads, and builds the day's field in a worker as soon as init answers (perf5).
 * Without an answer (offline, or the local page) the worker builds today's field with no placed objects, what the
 * local stand-in uses. The scene and the api take these (fieldCache.ts primeEarlyField, client.ts takeEarlyInit); if
 * the worker fails or the key differs, the field is built on the main thread as before.
 */
import { todayUtc } from './day';
import { fieldKey } from './fieldKey';
import type { Field } from '../shared/sim/types';
import type { PublicPlacement } from '../shared/api';

/** A field from the worker that takes longer than this is not waited for (Devvit webview not verified, perf5). */
const WORKER_TIMEOUT_MS = 4000;

/** A field's band waits at most this long after the field (the worker is then closed). */
const BAND_TIMEOUT_MS = 10000;

export type EarlyField = { key: string; field: Field } | null;
/** The gold angle band of the coming throw (its index in the day) and its flier on the early field (fieldWorker.ts), by the field's key. */
export type EarlyBand = { key: string; flier: string; index: number; band: { lo: number; hi: number } | null } | null;
export type Early = { init: Promise<Response> | null; field: Promise<EarlyField>; band: Promise<EarlyBand> };

function start(): Early {
  let bandDone: (b: EarlyBand) => void = () => {};
  const band = new Promise<EarlyBand>((r) => (bandDone = r));
  const init = fetch('/api/init', { method: 'GET', headers: { accept: 'application/json' } });
  const field = init
    .then((r) => (r.ok ? (r.clone().json() as Promise<{ day?: unknown; placements?: unknown; throws?: unknown }>) : null))
    .catch(() => null)
    .then(
      (body) =>
        new Promise<EarlyField>((done) => {
          const ok = body !== null && typeof body.day === 'string' && Array.isArray(body.placements);
          const day = ok ? (body.day as string) : todayUtc();
          const placements = ok ? (body.placements as PublicPlacement[]) : [];
          const key = fieldKey(day, placements);
          // The coming throw's index in the day: the player's scored throws so far (the band is for its own field).
          const index = ok && Array.isArray(body.throws) ? body.throws.length : 0;
          // Any failure falls back to the main thread (fieldCache.ts builds the field as before), with one log line.
          let settled = false;
          let w: Worker | null = null;
          let bandTimer: ReturnType<typeof setTimeout> | undefined;
          /** When the field was asked for: the worker's field and band times are measured from it (perf12). */
          let posted = 0;
          const close = (b: EarlyBand): void => {
            clearTimeout(bandTimer);
            bandDone(b);
            w?.terminate();
          };
          const finish = (got: EarlyField, why?: string): void => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (why !== undefined) console.info(`[moe] field worker fallback (${why}): the field is built on the main thread`);
            done(got);
            // The band comes in a second message; without a field there is none.
            if (got === null) close(null);
            else bandTimer = setTimeout(() => close(null), BAND_TIMEOUT_MS);
          };
          const timer = setTimeout(() => finish(null, `timeout ${WORKER_TIMEOUT_MS} ms`), WORKER_TIMEOUT_MS);
          try {
            w = new Worker(new URL('./fieldWorker.ts', import.meta.url), { type: 'module' });
            w.onmessage = (e: MessageEvent<{ key: string; field?: Field; flier?: string; index?: number; band?: { lo: number; hi: number } | null } | null>) => {
              const d = e.data;
              if (settled && d !== null && typeof d === 'object' && typeof d.key === 'string' && typeof d.flier === 'string' && typeof d.index === 'number' && d.band !== undefined) {
                performance.measure('moe:band-early', { start: posted, end: performance.now() });
                close({ key: d.key, flier: d.flier, index: d.index, band: d.band });
                return;
              }
              if (d === null || typeof d !== 'object' || typeof d.key !== 'string' || d.field === undefined) finish(null, 'bad message');
              else {
                performance.measure('moe:field-worker', { start: posted, end: performance.now() });
                finish({ key: d.key, field: d.field });
              }
            };
            w.onerror = (e) => {
              e.preventDefault();
              if (settled) close(null);
              finish(null, `error: ${e.message || 'worker failed to load'}`);
            };
            w.onmessageerror = () => {
              if (settled) close(null);
              finish(null, 'message error');
            };
            posted = performance.now();
            w.postMessage({ key, day, placements, index });
          } catch (e) {
            finish(null, `no worker: ${e instanceof Error ? e.message : String(e)}`);
          }
        })
    );
  // Handled here too: the local page never takes it, and an unhandled rejection would be reported as an error.
  init.catch(() => undefined);
  return { init, field, band };
}

if (typeof window !== 'undefined' && typeof Worker === 'function') (window as unknown as { __moeEarly?: Early }).__moeEarly = start();
