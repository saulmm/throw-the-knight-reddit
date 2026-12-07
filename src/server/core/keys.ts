/**
 * The Redis key schema. Every key that holds player data has the user ID in
 * it or is listed in the user's index (users.ts), so deleteUser can find it.
 * docs/server.md has the table with sizes.
 */

/** Per-day keys expire this long after their last write. */
export const DAY_TTL_S = 30 * 86_400;
/** Long-lived per-user keys (profile, index, streak years) expire after this much inactivity. */
export const USER_TTL_S = 800 * 86_400;
/** The throw lock lives at most this long, so a crashed request cannot block a player. */
export const LOCK_TTL_S = 10;

export const keys = {
  /** Hash: firstDay. */
  app: () => 'app',
  /** String: the post ID of the day's post. */
  post: (day: string) => `post:${day}`,
  /** Counter: claims the creation of the day's post. */
  postClaim: (day: string) => `post:${day}:claim`,
  /** Sorted set: member userId, score distance in decimetres. */
  board: (day: string) => `day:${day}:lb`,
  /** Hash: userId to JSON { n: name, d: distance, f: flier, r: encoded record } of the best throw. */
  best: (day: string) => `day:${day}:best`,
  /** Hash: topName, topDist, players: the splash numbers. */
  summary: (day: string) => `day:${day}:sum`,
  /** Hash: the player's day: t (throws JSON), best, crown, cm (comment), sh (share), j (journey), je (journey ended). */
  userDay: (userId: string, day: string) => `u:${userId}:d:${day}`,
  /** Hash: name, pb (personal best), stars (total), flair (highest streak milestone given). */
  profile: (userId: string) => `u:${userId}:p`,
  /** Bitfield: one bit per day of the year, 0 is 1 January. */
  streak: (userId: string, year: number) => `u:${userId}:s:${year}`,
  /** Hash: the index of the user's keys: d:<day> and y:<year> fields. */
  index: (userId: string) => `u:${userId}:idx`,
  /** Hash: v (JSON WardrobeState: cosmetics progress, wallet, bought, chest days, loadout), pr (last practice records counted). */
  wardrobe: (userId: string) => `u:${userId}:w`,
  /** Counter: the per-user throw lock. */
  lock: (userId: string) => `u:${userId}:lock`,
  /** Hash: userId to JSON { k, x, y?, n: name, s: streak } of the player's placement for that day's field. */
  placements: (day: string) => `day:${day}:pl`,
  /** Hash: v (JSON list of the frozen placements), h:<objectId> (name tag hidden). */
  frozen: (day: string) => `day:${day}:fz`,
  /** Hash: objectId to launches on that day; t:<objectId> to the thanks it got. */
  launches: (day: string) => `day:${day}:pc`,
  /** Hash: <day>|<objectId> to '1': the placed objects this user thanked (one thanks per object). */
  thanked: (userId: string) => `u:${userId}:th`,
  /** Hash: n:<objectId> (report count) and u:<objectId>:<userId> (one report per reporter). */
  reports: (day: string) => `day:${day}:rp`,
  /** Hash: <day>|<objectId> to JSON { d, i, u, n, r }: reported objects for the moderator menu. */
  modPlacements: () => 'mod:pl',
  /** Hash: lower-case username to JSON { u: snoovatar URL or '', t: fetch time in ms }: the snoovatar cache (24 h per entry). */
  avatars: () => 'av',
  /** Hash: throws (count of new scored throws), combo (longest), cu (its user ID), zone (furthest): the day's facts for the recap. */
  dayStats: (day: string) => `day:${day}:st`,
  /** Hash: pin (the app's pinned how-to comment ID), recap (the recap comment ID): the app's own comments on the day's post. */
  dayApp: (day: string) => `day:${day}:app`,
} as const;
