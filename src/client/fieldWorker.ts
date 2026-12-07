/**
 * Builds a day's field off the main thread (fieldEarly.ts): generateField runs a few hundred sample throws, about
 * 800 ms of the load at 4x CPU when it ran before the first frame (perf5). The field is plain data, so it crosses
 * to the page by structured clone, numbers exact.
 *
 * Then the gold angle band of the day's first flier on that field (load3): the same search the scene ran in idle time
 * after the first frame, a 300 to 700 ms task at 4x while the start screen waited for a tap. A second message, so the
 * field never waits for it.
 */
import { fieldForDay } from '../shared/placements';
import { perfectAngleBand } from '../shared/sim/aim';
import { throwField } from '../shared/sim/vary';
import { dailyCast } from '../shared/sim/fliers';
import type { PublicPlacement } from '../shared/api';

self.onmessage = (e: MessageEvent<{ key: string; day: string; placements: PublicPlacement[]; index?: number }>): void => {
  const { key, day, placements } = e.data;
  const field = fieldForDay(day, placements);
  self.postMessage({ key, field });
  // The coming throw's own field (perf12: vary.ts throwField; from EARLY_SINCE the first throw's is traded too) and
  // its flier (the day's fliers take turns, GameScene.startThrow).
  const index = Math.max(0, Math.floor(e.data.index ?? 0));
  const cast = dailyCast(day);
  const flier = cast[index % Math.max(1, cast.length)] ?? 'knight';
  const band = perfectAngleBand(throwField(field, index), flier);
  self.postMessage({ key, flier, index, band: band === null ? null : { lo: band.lo, hi: band.hi } });
};
