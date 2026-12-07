/**
 * What is different today (player feedback, 2026-11-16: "not sure what the difference between different days is").
 *
 * The "Today" card on the start screen: the day's theme with its rule, the day's land order as zone icons, and the
 * day's guest fliers as heads, with one line that says all of it changes each day and is the same for everyone.
 * The "Every day" section of How to play lists the daily rules. Both are DOM, built from the same day data as the
 * scene (twistArt.ts, zones.ts, fliers.ts), so they never disagree with the field.
 */
import { dailyCast, type CastId } from '../../shared/sim/fliers';
import { biomeIndex, biomeName, BEYOND_TIER, zoneOrder, type BiomeId } from '../../shared/sim/zones';
import { THROWS_PER_DAY } from '../tuning';
import { shownTwist, twistIcon, twistName, twistRule } from '../twistArt';
import type { GameScene } from './GameScene';
import { helmet } from './start';
import { uiIcon } from './uiArt';
import './todayCard.css';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls !== '') e.className = cls;
  e.append(...kids);
  return e;
}

/** A land's name without its article: "Mill Fields", "Dune Sea". */
export function landName(id: BiomeId): string {
  return biomeName(id).replace(/^The /, '');
}

/** The day's middle lands, in order: the ones that change (the Camp is always first and the Edge always last). */
export function todaysLands(day: string): BiomeId[] {
  return zoneOrder(day).slice(1, BEYOND_TIER - 1);
}

/** The day's guests: the cast without the knight, who flies every day. */
export function todaysGuests(day: string): CastId[] {
  return dailyCast(day).filter((id) => id !== 'knight');
}

/** A thin pixel arrow between two land icons. */
function arrow(): HTMLSpanElement {
  return el('span', 'td-arrow');
}

/**
 * The Today card: `k` is the start screen's art scale (2 on phones, 3 on tall phones, 4 on a large window). The
 * icons stay at 2 below 4, so the card keeps to three short rows on a small phone.
 */
export function todayCard(gs: GameScene, k: number): HTMLDivElement {
  const day = gs.field.day;
  const twist = shownTwist(gs.field.twist, day);
  const art = k >= 4 ? 3 : 2;
  const lands = todaysLands(day);
  const guests = todaysGuests(day);

  const tag = el('span', 'td-tag', 'TODAY');
  const head = el('div', 'td-head', tag);
  if (twist !== null) head.append(el('span', 'td-twist', twistIcon(twist, art, 'td-twist-icon'), el('span', 'td-twist-text', el('b', '', `${twistName(twist, day)}:`), ` ${twistRule(twist, day).charAt(0).toLowerCase()}${twistRule(twist, day).slice(1)}`)));
  else if (lands[0] !== undefined) head.append(el('span', 'td-twist td-plain', `No theme. First land: ${landName(lands[0])}`));

  const landRow = el('div', 'td-lands');
  lands.forEach((id, i) => {
    if (i > 0) landRow.append(arrow());
    const icon = uiIcon(`zone-${biomeIndex(id)}`, art, 0, 'ui-art td-land');
    icon.setAttribute('title', landName(id));
    landRow.append(icon);
  });
  landRow.setAttribute('aria-label', `Lands today: ${lands.map(landName).join(', ')}`);
  const names = el('div', 'td-names', `${lands.slice(0, 2).map(landName).join(' → ')} →…`);

  const heads = el('div', 'td-guests');
  for (const id of guests) {
    const h = helmet(id, art, 'td-head-art');
    h.setAttribute('title', id);
    heads.append(h);
  }
  heads.setAttribute('aria-label', `Guest fliers today: ${guests.join(', ')}`);
  const guestBox = el('div', 'td-guestbox', heads, el('span', 'td-small', 'guests'));
  const landBox = el('div', 'td-landbox', landRow, names);

  const row = el('div', 'td-row', landBox, guestBox);
  const line = el('div', 'td-line', 'New field, theme and guests every day. Same for everyone.');
  const card = el('div', 'td-card', head, row, line);
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', 'What is new today');
  return card;
}

/**
 * The "Every day" section of How to play: the daily rules in six short lines, and today's card under them, so a
 * player who came straight from the feed (no start screen) can still see what is new today.
 */
export function everyDaySection(gs: GameScene, k: number): HTMLElement {
  const twist = gs.field.twist ?? 'lowGravity';
  const guest = todaysGuests(gs.field.day)[0] ?? 'pig';
  const lines: [HTMLCanvasElement, string][] = [
    [uiIcon('zone-1', 2, 0, 'ui-art td-li-art'), 'A new field, the same for everyone.'],
    [uiIcon('star', 2, 0, 'ui-art td-li-art'), `${THROWS_PER_DAY} scored throws. The best one counts.`],
    [twistIcon(twist, 2, 'td-li-art'), 'Every day has a theme: Giant Bomb Day, Red Dragon Day...'],
    [helmet(guest, 2, 'td-li-art'), 'Two guest fliers join the knight.'],
    [uiIcon('bomb', 2, 0, 'ui-art td-li-art'), "Players' bombs from yesterday."],
    [uiIcon('crown', 2, 0, 'ui-art td-li-art'), 'A fresh leaderboard.'],
  ];
  const list = el('ul', 'td-every');
  for (const [art, text] of lines) list.append(el('li', '', el('span', 'td-li-icon', art), el('span', '', text)));
  return el('section', 'td-section', el('h3', 'td-h', 'Every day'), list, todayCard(gs, k));
}
