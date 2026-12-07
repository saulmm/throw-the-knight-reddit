import { createState, step } from '../../shared/sim/sim';
import { perfectAngleBand as simPerfectAngleBand } from '../../shared/sim/aim';
import type { Field, FlierId } from '../../shared/sim/types';
import { DT } from '../../shared/sim/tuning';
import { AIM } from '../tuning';

/** A dot of the arc and its time after launch in seconds. */
export type ArcPoint = { x: number; y: number; t: number };

/**
 * The aim arc: the true flight for this power and angle, from the shared
 * simulation on the day's wind with no objects, from the bucket up over the
 * apex and down to the first ground contact. It is the same code that scores
 * the throw, so the arc never lies. One point every AIM.arcDotTicks ticks:
 * even steps in time. `land` is the first ground contact.
 */
export function aimArc(field: Field, flier: FlierId, power: number, angle: number): { pts: ArcPoint[]; land: ArcPoint } {
  const empty: Field = { ...field, objects: [] };
  const s = createState({ day: field.day, flier, power, angle, inputs: [] }, empty);
  const out: ArcPoint[] = [{ x: s.x, y: s.y, t: 0 }];
  let t = 0;
  while (t < AIM.arcMaxTicks) {
    t++;
    const falling = s.vy < 0;
    step(s, { input: null });
    // The first ground contact ends the preview: a bounce is not part of it.
    // On the terrain a contact is a stick or a bounce: falling before, and now on the ground or rising.
    if (s.atRest || s.grounded || (falling && s.vy > 0)) break;
    if (t % AIM.arcDotTicks === 0) out.push({ x: s.x, y: s.y, t: t * DT });
  }
  return { pts: out, land: { x: s.x, y: s.y, t: t * DT } };
}

/**
 * The gold angle band: the angle inputs at which a gold-power throw blasts
 * the day's aim bomb (shared/sim/aim.ts, the same search the server uses for
 * the PERFECT mission). Null when none can.
 */
export function perfectAngleBand(field: Field, flier: FlierId): { lo: number; hi: number } | null {
  // The workers' answers (the early field's, a throw's field's) are kept in band.ts (perf12).
  return simPerfectAngleBand(field, flier);
}
