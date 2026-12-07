/**
 * Transformations (tuning FORMS): bubbles in the air that turn the knight
 * into a cannonball, a rubber ball, a bird, or a rocket knight for a few
 * seconds. This file places the bubbles and names the forms; sim.ts applies
 * their rules. Pure: seeded by the day only.
 */
import { dailyRng, nextFloat, nextInt, nextRange } from './rng';
import { profileHeight, type Terrain } from './terrain';
import { FORMS, RARE, RIDES } from './tuning';
import { TIER_STARTS, tierAt } from './zones';
import type { FieldObject, FormKind, FormPickup } from './types';

export const FORM_PICKUPS: readonly FormPickup[] = ['formBall', 'formBouncy', 'formBird', 'formRocket'];

const FORM_OF: Record<FormPickup, FormKind> = { formBall: 'ball', formBouncy: 'bouncy', formBird: 'bird', formRocket: 'rocket' };

export function isFormPickupKind(kind: string): kind is FormPickup {
  return kind === 'formBall' || kind === 'formBouncy' || kind === 'formBird' || kind === 'formRocket';
}

export function isFormPickup(o: FieldObject): boolean {
  return isFormPickupKind(o.kind);
}

/** The form a pickup gives. */
export function formOf(kind: FormPickup): FormKind {
  return FORM_OF[kind];
}

/** How long a form lasts, in ticks. */
export function formTicks(form: FormKind, grand = 0): number {
  if (grand >= 3) return Math.round(FORMS[form].ticks * RARE.cometTicks);
  return Math.round(FORMS[form].ticks * (1 + RARE.ticksPerGrade * grand));
}

/** The share of special items and bubbles kept at a tier (RARE.keep, then RARE.loopKeep). */
export function rareKeep(tier: number): number {
  return RARE.keep[tier] ?? RARE.loopKeep;
}

/** The grade of a special item or a bubble at a tier (RARE): 0 plain, 1 gold, 2 legendary. */
export function rareGrade(tier: number, x = 0): number {
  return x >= RARE.legendFrom ? 2 : tier >= RARE.goldFromTier ? 1 : 0;
}

/** A grand object's speed share (RARE.speedPerGrade). */
export function grandSpeed(o: { grand?: number }): number {
  const g = o.grand ?? 0;
  return g >= 3 ? RARE.cometSpeed : 1 + RARE.speedPerGrade * g;
}

/**
 * The comet (RARE, grand 3): on RARE.cometShare of days one golden rocket bubble hangs far out, past
 * RARE.cometFrom, RARE.cometHang m over the profile. Its own seed, so it never shifts the other items.
 */
export function generateComet(day: string, objects: readonly FieldObject[], terrain: Terrain): FieldObject[] {
  const rng = dailyRng(day, 'comet');
  const roll = nextFloat(rng);
  const u = nextFloat(rng);
  if (roll >= RARE.cometShare) return [];
  let x = RARE.cometFrom + u * (RARE.cometTo - RARE.cometFrom);
  // Room from every other object along x, so it never sits in a cluster.
  for (let i = 0; i < 20 && objects.some((o) => Math.abs(o.x - x) < FORMS.clear); i++) x += FORMS.clear;
  return [{ kind: 'formRocket', x, y: profileHeight(terrain, x) + RARE.cometHang, owner: null, grand: 3 }];
}

/**
 * The day's bubbles: one per tier from FORMS.fromTier (with FORMS.share), then
 * one per FORMS.loopEvery metres past the tier table, at a seeded place in the
 * middle of its span, never inside the first-drop band, of a seeded form,
 * hanging FORMS.hangMin..hangMax over the profile. A bubble with another
 * object within FORMS.clear along x (and within that height) is skipped, so
 * none sits in a cluster. Heights are over the profile: not lifted again.
 * Far out fewer bubbles stay (RARE), and each is gold or legendary.
 */
export function generateForms(day: string, objects: readonly FieldObject[], terrain: Terrain, bandEnd: number, fieldLength: number): FieldObject[] {
  const rng = dailyRng(day, 'forms');
  const rareRng = dailyRng(day, 'forms-rare');
  const spans: [number, number][] = [];
  for (let t = FORMS.fromTier; t + 1 < TIER_STARTS.length; t++) spans.push([TIER_STARTS[t] ?? 0, TIER_STARTS[t + 1] ?? 0]);
  for (let a = TIER_STARTS[TIER_STARTS.length - 1] ?? 0; a + FORMS.loopEvery <= fieldLength - 100; a += FORMS.loopEvery) spans.push([a, a + FORMS.loopEvery]);
  const out: FieldObject[] = [];
  for (const [start, end] of spans) {
    // Every draw happens for every span, so one span's outcome never shifts the next one's seeds.
    const roll = nextFloat(rng);
    const kind = FORM_PICKUPS[nextInt(rng, 0, FORM_PICKUPS.length - 1)] ?? 'formBall';
    const u = nextFloat(rng);
    const hang = nextRange(rng, FORMS.hangMin, FORMS.hangMax);
    // The rarity roll has its own seed, so the near field's bubbles keep their places (RARE).
    const rare = nextFloat(rareRng);
    if (roll >= FORMS.share) continue;
    // Rare far items (RARE): fewer bubbles further out, and gold or legendary ones there.
    const tier = tierAt(start);
    if (rare >= rareKeep(tier)) continue;
    const lo = Math.max(start + FORMS.placeMin * (end - start), bandEnd + RIDES.bandGap);
    const hi = start + FORMS.placeMax * (end - start);
    if (hi <= lo) continue;
    const x = lo + u * (hi - lo);
    const y = profileHeight(terrain, x) + hang;
    if (objects.some((o) => Math.abs(o.x - x) < FORMS.clear && Math.abs(o.y - y) < FORMS.clear)) continue;
    const grand = rareGrade(tier, x);
    out.push({ kind, x, y, owner: null, ...(grand > 0 ? { grand } : {}) });
  }
  return out;
}
