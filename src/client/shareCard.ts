/**
 * The Share text: a compact, spoiler-free daily card for the clipboard, like the daily word games. It shows what
 * happened (blasts, rides, the day's hero, the best combo, the day's five throws as bars), never where on the field,
 * then a challenge and the day's post link (REVIEW-13 #8: one emoji row, a hook). Pure: the same summary always gives
 * the same text.
 */
import type { SimEvent } from '../shared/sim/types';
import type { TwistId } from '../shared/sim/twist';
import { groupInt } from '../shared/format';

/** One emoji per theme: the card's first line and the hero's mark in the path. */
export const THEME_EMOJI: Readonly<Record<TwistId, string>> = {
  giantDay: '💣',
  lowGravity: '🌙',
  stampede: '🐂',
  bombRain: '🎈',
  goldenDay: '🪙',
  bouncy: '🏀',
  redDragon: '🐉',
  gooseDay: '🦢',
  rocketDay: '🚀',
  slippery: '🧊',
  cannonDay: '💥',
  starShower: '🌠',
  fireworkNight: '🎆',
  tailwind: '🌬️',
  springDay: '🌀',
  meteorDay: '☄️',
  bellDay: '🔔',
  boostDay: '⏫',
  lavaDay: '🌋',
  kingsDay: '👑',
};

/** The hero's mark on a day without a theme. */
const HERO = '⭐';

/** The path's event emojis: a small fixed set. Events not listed leave no mark. */
const PATH_EMOJI: Partial<Record<SimEvent['type'], string>> = {
  blast: '💣',
  rocketStart: '🚀',
  cannonFire: '💨',
  spring: '🌀',
  padBounce: '🌀',
  dragonBoard: '🐉',
  creatureRide: '🐾',
  lava: '🌋',
  formStart: '✨',
  bellRing: '🔔',
};

/** The most marks in the path after the castle: longer paths keep their start and their end. */
const PATH_MAX = 10;
/** A run of the same mark longer than this shows as one mark and a count ("💣×5"). */
const RUN_MAX = 3;
/** The bars for the day's throws, lowest to highest. */
const BARS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
/** A throw of the day not thrown yet. */
const UNTHROWN = '·';

export type ShareSummary = {
  /** The day's number since launch. */
  dayN: number;
  /** The day's theme, or null on a plain day. */
  theme: { id: TwistId; name: string } | null;
  practice: boolean;
  /** This throw's distance in metres. */
  distance: number;
  /** This throw's events, sorted by tick (SimResult.events). */
  events: readonly SimEvent[];
  /** This throw's best combo. */
  combo: number;
  /** The day's scored distances so far, in throw order. */
  dayDistances: readonly number[];
  /** Scored throws per day. */
  throwsPerDay: number;
  subreddit: string;
  /** The day's post link when the client knows it (the Devvit post id); else the card links the subreddit. */
  postLink?: string | undefined;
  /** The card is the day's best throw (the result card, end cards after the first): "My best today: 1,466 m". */
  dayBest?: boolean;
};

/** The throw's events as a short emoji path: runs grouped, the middle cut when long. */
export function sharePath(events: readonly SimEvent[], heroMark: string): string {
  const marks: string[] = [];
  for (const e of events) {
    const m = e.type === 'hero' ? heroMark : PATH_EMOJI[e.type];
    if (m !== undefined) marks.push(m);
  }
  const runs: string[] = [];
  for (let i = 0; i < marks.length; ) {
    let j = i;
    while (j < marks.length && marks[j] === marks[i]) j++;
    const n = j - i;
    const m = marks[i] ?? '';
    runs.push(...(n > RUN_MAX ? [`${m}×${n}`] : Array.from({ length: n }, () => m)));
    i = j;
  }
  if (runs.length <= PATH_MAX) return runs.join('');
  const half = Math.floor((PATH_MAX - 1) / 2);
  return [...runs.slice(0, half), '…', ...runs.slice(runs.length - (PATH_MAX - 1 - half))].join('');
}

/** The day's throws as bars scaled to the best, with a dot for each throw not thrown yet. */
export function shareBars(distances: readonly number[], throwsPerDay: number): string {
  const top = Math.max(0, ...distances);
  const bars = distances.slice(0, throwsPerDay).map((d) => {
    const i = top <= 0 ? 0 : Math.round((Math.max(0, d) / top) * (BARS.length - 1));
    return BARS[Math.max(0, Math.min(BARS.length - 1, i))] ?? BARS[0];
  });
  while (bars.length < throwsPerDay) bars.push(UNTHROWN);
  return bars.join('');
}

/** The card: five short lines (head, path, the day's bars, the challenge, the link). */
export function shareCard(s: ShareSummary): string {
  const themeMark = s.theme !== null ? THEME_EMOJI[s.theme.id] : null;
  const head = ['Throw the Knight', `Day ${s.dayN}`, ...(s.theme !== null ? [`${s.theme.name} ${themeMark ?? ''}`.trim()] : []), ...(s.practice ? ['practice'] : [])].join(' · ');
  const m = `${groupInt(Math.floor(s.distance))} m`;
  const combo = s.combo >= 5 ? `🔥x${s.combo}` : s.combo >= 2 ? `💥x${s.combo}` : '';
  const path = `🏰${sharePath(s.events, themeMark ?? HERO)} ${m}${combo !== '' ? `  ${combo}` : ''}`;
  const day = `Best of ${s.throwsPerDay}: ${shareBars(s.dayDistances, s.throwsPerDay)}`;
  const link = s.postLink !== undefined && s.postLink !== '' ? s.postLink : `r/${s.subreddit}`;
  // REVIEW-14 #8: after the first throw the card dares friends with the day's best, and says so.
  const dare = s.dayBest === true ? `My best today: ${m}. Can you beat it?` : `Can you beat ${m}?`;
  return [head, path, day, dare, link].join('\n');
}

/** The short link of a Reddit post from its id ("t3_abc" or "abc"); undefined for a missing or odd id. */
export function postLinkOf(postId: string | undefined): string | undefined {
  const id = postId?.replace(/^t3_/, '');
  return id !== undefined && /^[a-z0-9]{1,16}$/i.test(id) ? `https://redd.it/${id}` : undefined;
}
