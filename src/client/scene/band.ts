/**
 * The gold angle band of a throw's field (perf12): kept per field object and flier, found in a worker (bandWorker.ts)
 * so the search never runs as a long task on the main thread. `bandNow` still answers at once when a caller cannot wait
 * (the release, a replayed scored throw), with the same search here.
 */
import type { Field, FlierId } from '../../shared/sim/types';
import { perfectAngleBand } from './arc';

export type Band = { lo: number; hi: number } | null;

const known = new WeakMap<Field, Map<FlierId, Band>>();
const asked = new WeakMap<Field, Map<FlierId, Promise<Band>>>();

/** A worker's answer is not waited for longer than this: the search then runs here in idle time. */
const WORKER_TIMEOUT_MS = 5000;

/** Keeps a band found elsewhere (the early field worker's) for this field object and flier. */
export function keep(field: Field, flier: FlierId, band: Band): Band {
  let m = known.get(field);
  if (m === undefined) known.set(field, (m = new Map()));
  m.set(flier, band);
  return band;
}

/** The band when it is already found, else undefined. */
export function knownBand(field: Field, flier: FlierId): Band | undefined {
  const m = known.get(field);
  return m !== undefined && m.has(flier) ? m.get(flier) : undefined;
}

function idle(cb: () => void, timeout: number): void {
  if (typeof globalThis.requestIdleCallback === 'function') globalThis.requestIdleCallback(() => cb(), { timeout });
  else setTimeout(cb, 200);
}

/** The band now: found here when no one has it yet. */
export function bandNow(field: Field, flier: FlierId): Band {
  const k = knownBand(field, flier);
  return k !== undefined ? k : keep(field, flier, perfectAngleBand(field, flier));
}

let worker: Worker | null = null;
let broken = false;
let nextId = 1;
const pending = new Map<number, (band: Band | undefined) => void>();

function failAll(why: string): void {
  if (!broken) console.info(`[moe] band worker fallback (${why}): the gold band is found on the main thread`);
  broken = true;
  worker?.terminate();
  worker = null;
  for (const done of pending.values()) done(undefined);
  pending.clear();
}

function ensureWorker(): Worker | null {
  if (broken || typeof Worker !== 'function') return null;
  if (worker !== null) return worker;
  try {
    const w = new Worker(new URL('../bandWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ id: number; band: Band }>) => {
      const done = pending.get(e.data.id);
      pending.delete(e.data.id);
      done?.(e.data.band);
    };
    w.onerror = (e) => {
      e.preventDefault();
      failAll(e.message || 'worker failed to load');
    };
    w.onmessageerror = () => failAll('message error');
    worker = w;
    return w;
  } catch (e) {
    failAll(e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** The band, found in the worker (or, without one, here in idle time). One search per field and flier. */
export function bandLater(field: Field, flier: FlierId): Promise<Band> {
  const k = knownBand(field, flier);
  if (k !== undefined) return Promise.resolve(k);
  let m = asked.get(field);
  if (m === undefined) asked.set(field, (m = new Map()));
  const was = m.get(flier);
  if (was !== undefined) return was;
  // No workers at all (tests, an old webview): found at once, as before perf12. A failed worker: in idle time.
  if (typeof Worker !== 'function') return Promise.resolve(bandNow(field, flier));
  const here = (): Promise<Band> => new Promise((r) => idle(() => r(bandNow(field, flier)), 1000));
  const w = ensureWorker();
  const p: Promise<Band> =
    w === null
      ? here()
      : new Promise<Band | undefined>((r) => {
          const id = nextId++;
          const t0 = performance.now();
          const timer = setTimeout(() => {
            pending.delete(id);
            r(undefined);
          }, WORKER_TIMEOUT_MS);
          pending.set(id, (b) => {
            clearTimeout(timer);
            // A throw's band from the worker, from the ask to the answer (perf12; scripts/perf.ts "band worker ms").
            if (b !== undefined) performance.measure('moe:band', { start: t0, end: performance.now() });
            r(b);
          });
          try {
            w.postMessage({ id, field, flier });
          } catch (e) {
            failAll(e instanceof Error ? e.message : String(e));
          }
        }).then((b) => (b === undefined ? here() : keep(field, flier, b)));
  m.set(flier, p);
  return p;
}
