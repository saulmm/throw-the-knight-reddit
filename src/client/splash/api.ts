/**
 * GET /api/splash: the numbers the inline splash shows. The contract is in
 * docs/splash/README.md. The splash never waits for this call: it paints the
 * full picture first and fills the badges when the answer comes, or keeps the
 * fallbacks after the timeout.
 */

import { avatarSrcOk } from '../avatar';

export type SplashData = {
  /** UTC day of the post, YYYY-MM-DD. */
  day: string;
  /** 1 for the first daily post. */
  dayNumber: number;
  /** Short label, for example "Sat 14 Nov". */
  dateLabel: string;
  /** Absent for a logged-out viewer. */
  username?: string;
  /** This player's best distance today in metres. Absent before the first scored throw. */
  best?: number;
  /** Consecutive days played, including today if played. */
  streak?: number;
  /** Today's best throw among all players; `avatarUrl` is the leader's snoovatar on a Reddit image host, when known. */
  top?: { name: string; distance: number; avatarUrl?: string };
  /** Yesterday's winner, only while nobody threw today (no `top`). */
  yesterday?: { name: string; distance: number; avatarUrl?: string };
  /** Number of players with a scored throw today. */
  players?: number;
  /** Logged in only: launches by the player's object on yesterday's field, and all-time. */
  builder?: { yesterday: number; total: number; today?: number; yesterdayThanks?: number; todayThanks?: number };
};

export const SPLASH_TIMEOUT_MS = 1500;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

/** Keeps only well-formed fields; returns null when the required ones are missing. */
export function parseSplash(raw: unknown): SplashData | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  if (!isStr(o['day']) || !isNum(o['dayNumber']) || !isStr(o['dateLabel'])) return null;
  const out: SplashData = { day: o['day'], dayNumber: o['dayNumber'], dateLabel: o['dateLabel'] };
  if (isStr(o['username'])) out.username = o['username'];
  if (isNum(o['best']) && o['best'] >= 0) out.best = o['best'];
  if (isNum(o['streak']) && o['streak'] >= 0) out.streak = Math.floor(o['streak']);
  if (isNum(o['players']) && o['players'] >= 0) out.players = Math.floor(o['players']);
  const person = (v: unknown): { name: string; distance: number; avatarUrl?: string } | undefined => {
    if (typeof v !== 'object' || v === null) return undefined;
    const t = v as Record<string, unknown>;
    if (!isStr(t['name']) || !isNum(t['distance'])) return undefined;
    const p: { name: string; distance: number; avatarUrl?: string } = { name: t['name'], distance: t['distance'] };
    if (avatarSrcOk(t['avatarUrl'])) p.avatarUrl = t['avatarUrl'];
    return p;
  };
  const top = person(o['top']);
  if (top !== undefined) out.top = top;
  const yesterday = person(o['yesterday']);
  if (yesterday !== undefined) out.yesterday = yesterday;
  const builder = o['builder'];
  if (typeof builder === 'object' && builder !== null) {
    const b = builder as Record<string, unknown>;
    if (isNum(b['yesterday']) && b['yesterday'] >= 0 && isNum(b['total']) && b['total'] >= 0) {
      out.builder = { yesterday: Math.floor(b['yesterday']), total: Math.floor(b['total']) };
      if (isNum(b['today']) && b['today'] >= 0) out.builder.today = Math.floor(b['today']);
      if (isNum(b['yesterdayThanks']) && b['yesterdayThanks'] > 0) out.builder.yesterdayThanks = Math.floor(b['yesterdayThanks']);
      if (isNum(b['todayThanks']) && b['todayThanks'] > 0) out.builder.todayThanks = Math.floor(b['todayThanks']);
    }
  }
  return out;
}

/** Fetches the splash data with a timeout. Resolves null on any failure; never throws. */
export async function fetchSplash(query = '', timeoutMs = SPLASH_TIMEOUT_MS): Promise<SplashData | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`/api/splash${query}`, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    return parseSplash(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
