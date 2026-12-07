/**
 * Which handheld sheets load when, by name only: no Phaser and no import.meta.glob, so the build config can read it
 * too (vite.config.ts preloads the first view's sheets from the page itself; docs/perf.md perf5).
 */

/** Sheets kept for the art tools but not used by the game (the old scaled blasts, replaced by `blast-*`). */
export const UNUSED: ReadonlySet<string> = new Set(['boom-fire', 'boom-gold', 'boom-ground']);

/** The flier whose sheets are always loaded: a sheet of another flier not loaded yet draws as this one meanwhile. */
export const FALLBACK_FLIER = 'knight';

/** The flier of a flier sheet (knight-<id>, gags-<id>), or null. */
export const flierOf = (name: string): string | null => /^(?:knight|gags)-(.+)$/.exec(name)?.[1] ?? null;

/**
 * Sheets the first aim never shows (load to the aim, 2026-11-17: about 60 requests and 1 MB of images came before
 * it): blasts, lava, the dragon, rides, forms, creatures, craters, sky bombs, and the far bombs. They are requested
 * on the first frame (GbaArt.loadDeferred), seconds before the first launch can need them.
 */
const DEFER = /^(?:blast-|lava$|vent$|mirror$|dragon-|rocket-ride$|ride-|form-|creature-|crater$|sky-|bomb-golden$|bomb-giant$)/;
export function deferred(name: string): boolean {
  return DEFER.test(name) || zoneOfSheet(name) !== null;
}

/**
 * Sheets that only one zone uses (its creature, ride, landmark, and special bomb): they load on a day whose zone
 * order holds that zone, and on other days only if something draws them (ember2, 2026-11-19: the texture peak was
 * 368 MB of 400 and more zones are coming). Each new zone adds its sheets here.
 */
const ZONE_SHEETS: readonly (readonly [RegExp, string])[] = [
  [/^(?:bomb-magma|blast-magma-.+|ride-salamander|creature-salamander|vent)$/, 'ember'],
  [/^(?:bomb-prism|blast-prism-.+|ride-mole|creature-mole|mirror)$/, 'crystal'],
  // zones5a.
  [/^(?:bomb-puffer|ride-turtle|creature-turtle)$/, 'reef'],
  [/^(?:bomb-cog|special-piston|ride-beetle|creature-beetle)$/, 'forge'],
  [/^(?:bomb-pudding|special-spoon|ride-cat|creature-cat)$/, 'banquet'],
  [/^(?:bomb-coconut|special-idol|ride-monkey|creature-monkey)$/, 'temple'],
  // The zone specials (specials.ts) past the Camp: about 13 MB each at 3x density.
  [/^(?:bomb-hay|special-windmill)$/, 'fields'],
  [/^(?:bomb-bell|special-belltower)$/, 'village'],
];
export function zoneOfSheet(name: string): string | null {
  for (const [re, zone] of ZONE_SHEETS) if (re.test(name)) return zone;
  return null;
}

/** Whether a sheet loads before the first frame on every day: not unused, not deferred, and no flier but the fallback. */
export function firstViewSheet(name: string): boolean {
  const f = flierOf(name);
  return !UNUSED.has(name) && !deferred(name) && (f === null || f === FALLBACK_FLIER);
}
