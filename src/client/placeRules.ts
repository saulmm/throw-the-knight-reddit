/**
 * Players shape tomorrow, the client's pure side: checks a spot against the
 * server's PlacementView (the same rules as checkPlacement in
 * src/shared/placements.ts, read from the view's spans so the client never
 * guesses), snaps a drag to the nearest permitted metre, lists the lit
 * bands, and words the launch counter. No DOM, no clock: tests run it.
 */
import type { PlacementView } from '../shared/api';
import { PLACE_RULES } from '../shared/placements';
import { FIELD } from '../shared/sim/tuning';
import { thanksSuffix } from './thanks';
import { groupInt } from '../shared/format';

/** Null when a ground object of `kind` may go at x on this view, else the reason. */
export function viewCheck(view: PlacementView, kind: string, x: number): string | null {
  const spec = view.kinds.find((k) => k.id === kind);
  if (spec === undefined) return `kind not on offer: ${kind}`;
  if (spec.hang !== null) return 'hanging kinds need a height';
  if (!Number.isInteger(x)) return 'x must be a whole number of metres';
  if (x < view.rules.minX || x > view.rules.maxX) return 'outside the field';
  for (const s of view.blocked) if (x > s.from && x < s.to) return s.why === 'object' ? 'too close to another object' : 'blocked';
  return null;
}

/** The permitted whole metre nearest to x (ties go forward), or null when none is within `range`. */
export function snapX(view: PlacementView, kind: string, x: number, range = 400): number | null {
  const x0 = Math.round(x);
  for (let d = 0; d <= range; d++) {
    if (viewCheck(view, kind, x0 + d) === null) return x0 + d;
    if (d > 0 && viewCheck(view, kind, x0 - d) === null) return x0 - d;
  }
  return null;
}

/** The permitted ranges [from, to] in whole metres (both ends allowed), sorted. The strip lights these. */
export function openBands(view: PlacementView): [number, number][] {
  const out: [number, number][] = [];
  let start: number | null = null;
  // Walk whole metres once: the field is a few thousand metres, so this is cheap and exactly agrees with viewCheck.
  const kind = view.kinds[0]?.id;
  if (kind === undefined) return out;
  for (let x = view.rules.minX; x <= view.rules.maxX + 1; x++) {
    const ok = x <= view.rules.maxX && viewCheck(view, kind, x) === null;
    if (ok && start === null) start = x;
    if (!ok && start !== null) {
      out.push([start, x - 1]);
      start = null;
    }
  }
  return out;
}

/** The 100 m sections that players can use, with the cap of placed objects in each. */
export function placeSections(view: PlacementView): { from: number; to: number; cap: number }[] {
  const L = FIELD.sectionLength;
  const out: { from: number; to: number; cap: number }[] = [];
  for (let s = Math.floor(view.rules.minX / L); s * L <= view.rules.maxX; s++) out.push({ from: s * L, to: (s + 1) * L, cap: PLACE_RULES.perSection });
  return out;
}

/** The time left until the field freezes, in words: "5h 12m", "12m", "under 1m". Null when closed. */
export function closesIn(closesAt: string, nowMs: number): string | null {
  const ms = Date.parse(closesAt) - nowMs;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'under 1m';
  const h = Math.floor(min / 60);
  return h > 0 ? `${h}h ${min % 60}m` : `${min}m`;
}

/**
 * "Your bomb launched 312 knights": the counter line; with 0 launches, the object is simply on the field.
 * `thanks` adds " · 12 thanks" (the players who said thanks for it).
 */
export function launchLine(n: number, when: 'today' | 'yesterday' | 'all' = 'today', thanks = 0): string {
  const t = thanksSuffix(thanks);
  if (when === 'all') return n === 0 ? 'Your bomb is on the field' : `Your bombs launched ${groupInt(n)} knight${n === 1 ? '' : 's'}${t}`;
  if (n === 0) return when === 'today' ? "Your bomb is on today's field" : 'No knight hit your bomb yesterday';
  return `Your bomb launched ${groupInt(n)} knight${n === 1 ? '' : 's'} ${when}${t}`;
}

/** The start spot of the cursor: the player's own placement, else just past today's best (where knights land), snapped. */
export function startX(view: PlacementView, kind: string, best: number): number | null {
  if (view.mine !== null) return view.mine.x;
  const want = Math.max(view.rules.minX, Math.min(view.rules.maxX, Math.round(best > 0 ? best * 0.9 : 400)));
  return snapX(view, kind, want);
}
