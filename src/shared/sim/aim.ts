import { createState, step } from './sim';
import { DRIVE, INPUT_MAX, TICKS_PER_SECOND } from './tuning';
import type { Field, FlierId } from './types';

/** The gold angle band: the angle inputs whose throw at gold power blasts the day's aim bomb. */
export type AngleBand = { lo: number; hi: number };

const ANGLE_STEP = 5;
/**
 * Angle inputs where a good launch flies (about 24 to 55 degrees). A band
 * whose middle is in DRIVE.goodAngle wins, then one in this range, over a
 * steep lob or a flat skim that happens to hit the bomb.
 */
const SANE_ANGLE = { lo: 200, hi: 650 } as const;

/**
 * The gold angle band for a flier: the angle inputs at which a gold-power
 * throw blasts the field's aim bomb (field.aim, placed by the generator where
 * good launches come down) before it first touches the ground. Every gold
 * power launches at the same speed (LAUNCH.goldBonus), so the band holds for
 * the whole gold zone of the gauge, and it has no margin: each angle in it
 * hits (gameplay review 1). Of the runs of neighbouring hit angles, one in
 * DRIVE.goodAngle wins, then one in SANE_ANGLE, then the longest.
 * Without an aim bomb (hand-made fields) the field's first pot is the target.
 * Null when no gold launch hits it. The client (aim screen) and the server
 * (the PERFECT mission) both call this, so they always agree.
 */
export function perfectAngleBand(field: Field, flier: FlierId): AngleBand | null {
  // A pure function of an unchanging field: the answer is kept per field object (the client asked again at each
  // scored landing for the PERFECT mission, a few hundred short simulations each time).
  let byField = BANDS.get(field);
  if (byField === undefined) {
    byField = new Map();
    BANDS.set(field, byField);
  }
  const have = byField.get(flier);
  if (have !== undefined) return have;
  const band = searchBand(field, flier);
  byField.set(flier, band);
  return band;
}

const BANDS = new WeakMap<Field, Map<string, AngleBand | null>>();

function searchBand(field: Field, flier: FlierId): AngleBand | null {
  const target = field.aim !== undefined && field.aim >= 0 ? field.objects.findIndex((o) => (o.kind === 'pot' || o.kind === 'keg') && o.x === field.aim) : field.objects.findIndex((o) => o.kind === 'pot');
  const pot = field.objects[target];
  if (pot === undefined) return null;
  // Hits in the air, before the first ground contact: a skid into the bomb is not an aimed hit.
  const hits: number[] = [];
  for (let angle = 0; angle <= INPUT_MAX; angle += ANGLE_STEP) {
    const s = createState({ day: field.day, flier, power: INPUT_MAX, angle, inputs: [] }, field);
    while (!s.atRest && !s.grounded && s.x < pot.x + 4 && s.tick < 8 * TICKS_PER_SECOND) {
      const n0 = s.events.length;
      step(s, { input: null });
      if (s.events.slice(n0).some((e) => e.type === 'groundHit' || e.type === 'bounce')) break;
      if (s.events.slice(n0).some((e) => e.type === 'blast' && e.object === target)) {
        hits.push(angle);
        break;
      }
    }
  }
  // Runs of neighbouring hit angles: the band is one of them, never a span over misses.
  const [goodLo, goodHi] = DRIVE.goodAngle;
  const rank = (b: AngleBand): number => {
    const mid = (b.lo + b.hi) / 2;
    const tier = mid >= goodLo && mid <= goodHi ? 2 : mid >= SANE_ANGLE.lo && mid <= SANE_ANGLE.hi ? 1 : 0;
    return tier * 10 * INPUT_MAX + (b.hi - b.lo);
  };
  let best: AngleBand | null = null;
  for (let i = 0; i < hits.length; ) {
    let j = i;
    while (j + 1 < hits.length && (hits[j + 1] ?? 0) - (hits[j] ?? 0) === ANGLE_STEP) j++;
    const run = { lo: hits[i] ?? 0, hi: hits[j] ?? 0 };
    if (best === null || rank(run) > rank(best)) best = run;
    i = j + 1;
  }
  return best;
}
