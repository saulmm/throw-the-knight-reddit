/**
 * Finds the gold angle band of a throw's own field off the main thread (perf12). Every throw of a day flies its own
 * traded field (vary.ts throwField; from EARLY_SINCE the first one too), so each throw needs a new search: a few hundred
 * short throws, 200 to 300 ms at 4x CPU, which ran in one idle callback (or on the Throw again tap, when the day's next
 * flier took over) as one long task. The field crosses by structured clone, numbers exact: the same answer.
 */
import { perfectAngleBand } from '../shared/sim/aim';
import type { Field, FlierId } from '../shared/sim/types';

self.onmessage = (e: MessageEvent<{ id: number; field: Field; flier: FlierId }>): void => {
  const { id, field, flier } = e.data;
  const band = perfectAngleBand(field, flier);
  self.postMessage({ id, band: band === null ? null : { lo: band.lo, hi: band.hi } });
};
