/**
 * "Say thanks", the client's pure side: which other player's placed bomb
 * launched the knight in one throw, for the thanks row on the end card. No
 * DOM, no clock: tests run it. The server rules are in
 * src/server/core/placements.ts (thankPlacement).
 */
import type { PublicPlacement } from '../shared/api';
import { ANON_NAME, isCrewName, LAUNCH_EVENTS } from '../shared/placements';
import type { Field, SimEvent } from '../shared/sim/types';
import { groupInt } from '../shared/format';

/** The row: the bomb that gave the biggest kick, its owner, and how many other players' bombs launched him too. */
export type ThanksPick = { id: string; name: string; avatarUrl?: string; more: number };

/** Events after which a kick is over: the next launch, a ground hit, or the stop. */
const KICK_ENDS = new Set<string>([...LAUNCH_EVENTS, 'groundHit', 'rest', 'cannonIn', 'padBounce', 'clusterPop', 'formStart']);

/**
 * For each placed object that launched the knight, its biggest kick: the
 * metres he travelled forward from that launch to the end of the kick (the
 * next launch, ground hit, or stop; else the last event). The sim events carry
 * no kick strength, so the forward travel stands for it: a slam goes further.
 */
export function placedKicks(field: Field, events: readonly SimEvent[]): Map<string, number> {
  const out = new Map<string, number>();
  const lastX = events.length > 0 ? (events[events.length - 1]?.x ?? 0) : 0;
  events.forEach((e, i) => {
    if (!LAUNCH_EVENTS.includes(e.type) || !('object' in e)) return;
    const id = field.objects[e.object]?.owner;
    if (id === null || id === undefined) return;
    let endX = lastX;
    for (let j = i + 1; j < events.length; j++) {
      const n = events[j];
      if (n !== undefined && KICK_ENDS.has(n.type)) {
        endX = n.x;
        break;
      }
    }
    const kick = Math.max(0, endX - e.x);
    out.set(id, Math.max(out.get(id) ?? 0, kick));
  });
  return out;
}

/**
 * The thanks row for one throw, or null when no other player's named bomb
 * launched him. The player's own bomb (tag name `self`) and bombs whose name
 * is hidden ("a builder") are left out: nobody to thank. The catapult crew's bombs too: the game's own. Ties go to the first
 * launch.
 */
export function thanksPick(field: Field, events: readonly SimEvent[], placements: readonly PublicPlacement[], self: string | undefined): ThanksPick | null {
  const kicks = placedKicks(field, events);
  let best: { p: PublicPlacement; kick: number } | null = null;
  let count = 0;
  for (const [id, kick] of kicks) {
    const p = placements.find((q) => q.id === id);
    if (p === undefined || p.name === ANON_NAME || isCrewName(p.name) || (self !== undefined && p.name === self)) continue;
    count++;
    if (best === null || kick > best.kick) best = { p, kick };
  }
  if (best === null) return null;
  const { p } = best;
  return p.avatarUrl !== undefined ? { id: p.id, name: p.name, avatarUrl: p.avatarUrl, more: count - 1 } : { id: p.id, name: p.name, more: count - 1 };
}

/** "· 12 thanks" after the launch counter; empty with none. */
export function thanksSuffix(n: number | null | undefined): string {
  if (n === null || n === undefined || n <= 0) return '';
  return ` · ${groupInt(n)} ${n === 1 ? 'thank-you' : 'thanks'}`;
}
