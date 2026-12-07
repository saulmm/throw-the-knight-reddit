import { fieldForDay } from '../shared/placements';
import type { Field } from '../shared/sim/index';
import type { Early } from './fieldEarly';
import { fieldKey } from './fieldKey';

type Placements = NonNullable<Parameters<typeof fieldForDay>[1]>;

/**
 * The day's field with its placed objects, generated once per page: the local api (init, throws, placements) and
 * the scene asked for the same fields, and each generateField cost about 40 ms at full CPU speed (four times that
 * on a slow phone), two or three of them before the first frame (docs/perf.md). Fields are never changed after
 * generation, so one instance is shared. The last few are kept.
 */
const memo = new Map<string, Field>();
const KEEP = 6;

export function cachedFieldForDay(day: string, placements: Placements = []): Field {
  const key = fieldKey(day, placements);
  let f = memo.get(key);
  if (f === undefined) {
    f = fieldForDay(day, placements);
    if (memo.size >= KEEP) memo.delete(memo.keys().next().value ?? '');
  } else memo.delete(key);
  memo.set(key, f);
  return f;
}

const early = (): Early | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { __moeEarly?: Early }).__moeEarly);

let primed: Promise<void> | null = null;

/**
 * Waits for the field the page started in a worker (fieldEarly.ts), at most `ms`, and keeps it: the next
 * cachedFieldForDay of that day and those placed objects needs no generation on the main thread. The wait is long
 * (4 s, 2026-12-07): on a slow phone the worker can take about 3 s on a theme day, and giving up early built the
 * field on the main thread anyway, delaying the aim. A worker that fails or cannot start resolves the field as null at
 * once (fieldEarly.ts), so a dead worker never costs the wait.
 */
export function primeEarlyField(ms = 4000): Promise<void> {
  const e = early();
  if (e === undefined) return Promise.resolve();
  primed ??= Promise.race([e.field, new Promise<'late'>((r) => setTimeout(() => r('late'), ms))]).then((got) => {
    // A worker failure logs in fieldEarly.ts; this logs only a field that is still on its way (e.g. a slow init).
    if (got === 'late') console.info(`[moe] early field not ready after ${ms} ms: the field is built on the main thread`);
    if (got !== null && got !== 'late' && !memo.has(got.key)) memo.set(got.key, got.field);
  });
  return primed;
}

type Band = { lo: number; hi: number } | null;
/** The early field's gold band (fieldWorker.ts), once it came: for that field object, throw index and flier only. */
let workerBand: { field: Field; flier: string; index: number; band: Band } | null = null;
let bandWait: Promise<void> | null = null;

/**
 * Waits for the gold band the field worker finds after the field (at most `ms`), and keeps it for the early field
 * object: earlyBandOf then answers for that field and flier without the search on the main thread (load3).
 */
export function primeEarlyBand(ms = 4000): Promise<void> {
  const e = early();
  if (e === undefined || e.band === undefined) return Promise.resolve();
  bandWait ??= Promise.race([e.band, new Promise<null>((r) => setTimeout(() => r(null), ms))]).then((got) => {
    const field = got === null ? undefined : memo.get(got.key);
    if (got !== null && field !== undefined) workerBand = { field, flier: got.flier, index: got.index, band: got.band };
  });
  return bandWait;
}

/**
 * The worker's gold band for throw `index` of the day on this (day's base) field object, with this flier: the band of
 * throwField(field, index) (perf12). Undefined when it has none for them.
 */
export function earlyBandOf(field: Field, flier: string, index: number): Band | undefined {
  return workerBand !== null && workerBand.field === field && workerBand.flier === flier && workerBand.index === index ? workerBand.band : undefined;
}

/** The init request the page started early (fieldEarly.ts), once; null after that or without one. */
export function takeEarlyInit(): Promise<Response> | null {
  const e = early();
  if (e === undefined || e.init === null) return null;
  const r = e.init;
  e.init = null;
  return r;
}
