/**
 * Ice Day's slide lures (ICE_LURE; from EARLY_SINCE; REVIEW-14 #1: an 11 s slide on the ice with nothing in it). On
 * the ice his slides end 250 to 600 m past the last thing that kicked him, in the field's long empty gaps. In every gap
 * between the things on or near the ground (generated objects that are not sky things, creatures) longer than
 * ICE_LURE.minGap, from ICE_LURE.from m past its start, ICE_LURE.count plain bombs hang ICE_LURE.every m apart, just
 * over a sliding knight's head: he slides under one unless he hops (BOOST on the ground) up into it. Something in reach
 * at the end of a long slide, and no kick he did not ask for. Each carries `lure`, so a throw's traded field (vary.ts)
 * takes them out and places them again on its own gaps. Pure: + - * only.
 */
import { profileHeight } from './terrain';
import { isSky } from './sky';
import { ICE_LURE, LURE } from './tuning';
import { EARLY_SINCE } from './zones';
import type { Field, FieldObject } from './types';

/** Whether a field gets slide lures: Ice Day (the 'slippery' theme), from EARLY_SINCE. */
export function hasIceLures(field: Pick<Field, 'day' | 'twist'>): boolean {
  return ICE_LURE.on && field.twist === 'slippery' && field.day >= EARLY_SINCE;
}

/** The field's objects without lures, then with the lures of its gaps; sorted by x (then kind, owner, y). */
export function withIceLures(field: Field): FieldObject[] {
  const base = field.objects.filter((o) => o.lure !== true);
  if (!hasIceLures(field)) return base;
  const things = [...base.filter((o) => !isSky(o) && o.owner === null).map((o) => o.x), ...(field.creatures ?? []).map((c) => c.x)].sort((a, b) => a - b);
  const out = base.slice();
  for (let i = 0; i + 1 < things.length; i++) {
    const a = things[i] ?? 0;
    const b = things[i + 1] ?? 0;
    if (a < ICE_LURE.after || b - a < ICE_LURE.minGap) continue;
    for (let n = 0; n < ICE_LURE.count; n++) {
      const x = Math.round((a + ICE_LURE.from + n * ICE_LURE.every) * 10) / 10;
      if (x >= b - LURE.endClear || x >= field.length - 20) break;
      out.push({ kind: 'pot', x, y: profileHeight(field.terrain, x) + ICE_LURE.hang, owner: null, lure: true });
    }
  }
  return out.sort((p, q) => (p.x !== q.x ? p.x - q.x : p.kind !== q.kind ? (p.kind < q.kind ? -1 : 1) : (p.owner ?? '') !== (q.owner ?? '') ? ((p.owner ?? '') < (q.owner ?? '') ? -1 : 1) : p.y - q.y));
}
