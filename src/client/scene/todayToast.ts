/**
 * Today for feed players (player feedback, 2026-11-16: "what is the difference between days?"). A player who taps
 * THROW on the feed splash goes straight to the aim and never sees the start screen's Today card. On the first aim of
 * each day on this device, unless the start screen showed it this session, a compact toast sits at the top left under
 * the throw heads until the angle lock (at most TOAST_MS): the twist chip with its rule, the day's lands as small icons,
 * the guest fliers' heads, and "New field every day". It fades on the angle lock (the tap still locks as usual). It stays left of the
 * launch point, where the aim arc never goes (the arc leans right at every angle), and hides the twist chip meanwhile.
 *
 * Dev: `?today=show` shows it on every aim; `window.__today.state()`.
 */
import { LAUNCH } from '../../shared/sim/tuning';
import { biomeIndex } from '../../shared/sim/zones';
import { twistChip } from '../twistArt';
import type { GameScene } from './GameScene';
import { helmet } from './start';
import { signBoxes } from './signs';
import { landName, todaysGuests, todaysLands } from './todayCard';
import { uiIcon } from './uiArt';
import './todayCard.css';
import './todayToast.css';

/** The toast holds until the angle lock (the first tap), at most this long (advisor, 2026-11-19: it fades on the tap). */
const TOAST_MS = 8000;
/** Lands shown in the toast's one row; the rest are a "+N". */
const TOAST_LANDS = 3;
const FADE_MS = 260;
const KEY = 'moe:todayToast';

let el: HTMLDivElement | null = null;
let shownAt = -1;
let gone = false;
/** The day this page already showed the Today card for (the start screen or this toast). */
let seenDay = '';

function div(cls: string, ...kids: (Node | string)[]): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  d.append(...kids);
  return d;
}

function stored(day: string): boolean {
  try {
    return localStorage.getItem(KEY) === day;
  } catch {
    return false;
  }
}

function store(day: string): void {
  try {
    localStorage.setItem(KEY, day);
  } catch {
    // No storage: it may show again on a later visit, which does no harm.
  }
}

function build(gs: GameScene): HTMLDivElement {
  const day = gs.field.day;
  const twist = gs.field.twist ?? null;
  const head = twist !== null ? twistChip(twist, 2, 'twist-chip tt-chip', true) : div('tt-plain', 'No theme today');
  // One row: the first TOAST_LANDS lands with arrows between them, then "+N" for the rest (no wrap, no loose arrow).
  const lands = div('tt-lands');
  const all = todaysLands(day);
  all.slice(0, TOAST_LANDS).forEach((id, i) => {
    if (i > 0) lands.append(div('td-arrow'));
    const icon = uiIcon(`zone-${biomeIndex(id)}`, 2, 0, 'ui-art tt-land');
    icon.setAttribute('title', landName(id));
    lands.append(icon);
  });
  // The "+N" is always there (hidden at 0): fit() may drop lands on a narrow screen and count them into it.
  const more = div('tt-more', `+${all.length - TOAST_LANDS}`);
  more.hidden = all.length <= TOAST_LANDS;
  more.dataset['total'] = String(all.length);
  lands.append(more);
  // The day's guest fliers as small heads (judge audit: the start screen's Today card is skipped inside Reddit).
  const guests = todaysGuests(day);
  const heads = div('tt-guests');
  for (const id of guests) heads.append(helmet(id, 1, 'tt-head'));
  heads.append(div('tt-small', 'guests'));
  const t = div('tt', div('tt-tag', 'TODAY'), head, lands, ...(guests.length > 0 ? [heads] : []), div('tt-line', 'New field every day'));
  t.setAttribute('role', 'status');
  t.setAttribute('aria-label', `Today: ${twist !== null ? `${twist}. ` : ''}lands ${todaysLands(day).map(landName).join(', ')}. Guests: ${guests.join(', ')}. New field every day.`);
  return t;
}

function hide(gs: GameScene, now: boolean): void {
  if (el === null) return;
  const t = el;
  el = null;
  gone = true;
  document.getElementById('hud')?.classList.remove('today-on');
  if (now || gs.fx.reducedMotion) t.remove();
  else {
    t.classList.add('tt-out');
    setTimeout(() => t.remove(), FADE_MS);
  }
}

/** Each frame (GameScene): shows the toast on the day's first aim, keeps it left of the launch point, fades it. */
export function updateTodayToast(gs: GameScene): void {
  const day = gs.field.day;
  const dev = import.meta.env.DEV && new URLSearchParams(window.location.search).get('today') === 'show';
  // The start screen shows the full Today card: then this day needs no toast on this page.
  if (gs.held) {
    seenDay = day;
    store(day);
  }
  const p = gs.phase.kind;
  if (el !== null) {
    const age = performance.now() - shownAt;
    if (p !== 'angle' || age > TOAST_MS) hide(gs, false);
    else fit(gs, el);
    return;
  }
  if (gone && !dev) return;
  if (p !== 'angle' || gs.held || gs.demo !== null || gs.watch !== null || gs.time.now < gs.aimReadyAt) return;
  // The very first throw ever has the tutorial's labels on the aim: the toast waits for the next aim.
  if (gs.throwsSeen === 0 && !dev) return;
  if (!dev && (seenDay === day || stored(day))) return;
  const hud = document.getElementById('hud');
  if (hud === null) return;
  seenDay = day;
  store(day);
  el = build(gs);
  hud.append(el);
  hud.classList.add('today-on');
  if (gs.fx.reducedMotion) el.classList.add('tt-still');
  shownAt = performance.now();
  gone = false;
  fit(gs, el);
}

/** Never on the aim arc: the toast's right edge stays 14 CSS px left of the launch point on screen. */
function fit(gs: GameScene, t: HTMLDivElement): void {
  const cv = gs.canvasRect();
  const k = cv.width / Math.max(1, gs.scale.width);
  const room = Math.floor(gs.camera.sx(LAUNCH.x) * k - 14 - 10);
  const want = `${Math.max(120, room)}px`;
  if (t.style.maxWidth !== want) {
    t.style.maxWidth = want;
    fitLands(t);
  }
  // A name sign under the toast shows through it (JUDGE-2 follow-up: the toast hid a crew sign at the aim).
  const r = t.getBoundingClientRect();
  const over = signBoxes.some((b) => cv.left + b.l * k < r.right && cv.left + b.r * k > r.left && cv.top + b.t * k < r.bottom && cv.top + b.b * k > r.top);
  t.classList.toggle('tt-see', over);
}

/**
 * On a narrow screen (320 px: the room left of the launch point is about 120 px) three lands and the "+N" overflow the
 * toast's border: drop lands from the end, with their arrows, until the row fits, and count them into the "+N".
 */
function fitLands(t: HTMLDivElement): void {
  const row = t.querySelector<HTMLElement>('.tt-lands');
  const more = row?.querySelector<HTMLElement>('.tt-more');
  if (row === null || row === undefined || more === null || more === undefined) return;
  const icons = [...row.querySelectorAll<HTMLElement>('.tt-land')];
  const arrows = [...row.querySelectorAll<HTMLElement>('.td-arrow')];
  for (const e of [...icons, ...arrows]) e.hidden = false;
  const total = Number(more.dataset['total']);
  let shown = icons.length;
  const fits = (): boolean => row.getBoundingClientRect().right <= t.getBoundingClientRect().right - 8;
  const label = (): void => {
    more.hidden = total <= shown;
    more.textContent = `+${total - shown}`;
  };
  label();
  while (shown > 1 && !fits()) {
    shown--;
    icons[shown]!.hidden = true;
    arrows[shown - 1]!.hidden = true;
    label();
  }
}

if (import.meta.env.DEV) {
  (window as unknown as { __today: unknown }).__today = {
    state: () => {
      const r = el?.getBoundingClientRect();
      return { shown: el !== null, box: r === undefined ? null : [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] };
    },
  };
}
