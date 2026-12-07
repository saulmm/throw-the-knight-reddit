/**
 * Seeded random numbers. sfc32 and the string hash use only 32-bit integer
 * operations, so every JS engine gives the same sequence.
 */

export type RngState = { a: number; b: number; c: number; d: number };

/** FNV-1a over UTF-16 code units. The multiply by the FNV prime is done as shifts to stay exact. */
export function hashString(s: string, salt: number): number {
  let h = (0x811c9dc5 ^ salt) | 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) | 0;
  }
  return h >>> 0;
}

export function createRng(key: string): RngState {
  const state: RngState = {
    a: hashString(key, 0x9e3779b9),
    b: hashString(key, 0x85ebca6b),
    c: hashString(key, 0xc2b2ae35),
    d: hashString(key, 0x27d4eb2f),
  };
  // Mix the seed so that similar keys do not give similar first values.
  for (let i = 0; i < 16; i++) nextU32(state);
  return state;
}

export function nextU32(s: RngState): number {
  const t = (((s.a + s.b) | 0) + s.d) | 0;
  s.d = (s.d + 1) | 0;
  s.a = s.b ^ (s.b >>> 9);
  s.b = (s.c + (s.c << 3)) | 0;
  s.c = (s.c << 21) | (s.c >>> 11);
  s.c = (s.c + t) | 0;
  return t >>> 0;
}

/** Uniform in [0, 1). */
export function nextFloat(s: RngState): number {
  return nextU32(s) / 4294967296;
}

/** Uniform in [lo, hi). */
export function nextRange(s: RngState, lo: number, hi: number): number {
  return lo + (hi - lo) * nextFloat(s);
}

/** Uniform integer in [lo, hi], both inclusive. */
export function nextInt(s: RngState, lo: number, hi: number): number {
  return lo + Math.floor(nextFloat(s) * (hi - lo + 1));
}

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date in the form YYYY-MM-DD. */
export function isValidDay(day: string): boolean {
  const m = DAY_PATTERN.exec(day);
  if (m === null) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const date = Number(m[3]);
  if (month < 1 || month > 12 || date < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const max = days[month - 1];
  return max !== undefined && date <= max;
}

/** The PRNG for one UTC day. The purpose string separates independent streams for the same day. */
export function dailyRng(day: string, purpose: string): RngState {
  if (!isValidDay(day)) throw new Error(`invalid day: ${JSON.stringify(day)}`);
  return createRng(`${day}/${purpose}`);
}
