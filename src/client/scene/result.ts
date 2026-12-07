import { tutorialEndTip } from './tutorial';
import { LAUNCH } from '../../shared/sim/tuning';
import { beatsCrew, crewSigns } from '../../shared/crew';
import { ZONE_COUNT, biomeIndex, dayZones, zoneIndexAt, zoneName, zoneOrder } from '../../shared/sim/zones';
import { closeMiss, closeMissText } from './goalPick';
import { tagText } from './tags';
import { addDays, countStreak, dateLabel } from '../../shared/days';
import { dayTwist, HERO_LOOK, shownTwist, twistIcon, twistName } from '../twistArt';
import { cosmetic, type Cosmetic } from '../../shared/unlocks';
import { openWardrobe } from './wardrobeEntry';
import { composeModule } from './lazyModules';
import { placeEntry } from './place'; // place: "Place a bomb on tomorrow's field"
import { WARDROBE_ON } from '../../shared/wardrobe';

/** A treasure chest typed by hand: k ink, w wood, W light wood, g gold, y light gold. Open shows the lid up and a glow. */
const CHEST_SHUT = ['..kkkkkkkk..', '.kWWWWWWWWk.', 'kWwwwwwwwwWk', 'kggggyyggggk', 'kwwwkyykwwwk', 'kwwwwkkwwwwk', 'kWwwwwwwwwWk', 'kggggggggggk', '.kkkkkkkkkk.'];
const CHEST_OPEN = ['.y..y..y..y.', '..kkkkkkkk..', '.kWWWWWWWWk.', 'kyyyyyyyyyyk', 'kggggggggggk', 'kwwwwkkwwwwk', 'kWwwwwwwwwWk', 'kggggggggggk', '.kkkkkkkkkk.'];
const CHEST_KEY: Record<string, string> = { k: '#1b192e', w: '#a5612c', W: '#d4904a', g: '#c47a12', y: '#fff58c' };
function chestArt(open: boolean): HTMLCanvasElement {
  const rows = open ? CHEST_OPEN : CHEST_SHUT;
  const k = 3;
  const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
  const cv = document.createElement('canvas');
  cv.className = 'uc-chest-art';
  cv.width = 12 * k * dpr;
  cv.height = rows.length * k * dpr;
  cv.style.width = `${12 * k}px`;
  cv.style.height = `${rows.length * k}px`;
  const ctx = cv.getContext('2d');
  if (ctx !== null)
    rows.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        const c = CHEST_KEY[ch];
        if (c === undefined) return;
        ctx.fillStyle = c;
        ctx.fillRect(x * k * dpr, y * k * dpr, k * dpr, k * dpr);
      })
    );
  return cv;
}

/** The crown chest on the result card (off: user, 2026-11-14, "these Reddit things need to be simple"). */
const CHEST_ON = false;

/** Loads the images an item's icon needs. */
function loadAll(item: Cosmetic): Promise<typeof import('../cosmetics/compose')> {
  return composeModule.load().then((c) => Promise.all(c.iconAtlases(item).map(c.loadImage)).then(() => c));
}
import { todayUtc } from '../day';
import { END_CARD_DELAY, LANDED_CALLOUT, PRACTICE_CALLOUT, THROWS_PER_DAY } from '../tuning';
import type { GameScene } from './GameScene';
import type { Celebrate } from './celebrate';
import { missionItems, restartDay } from './day';
import { COMBO_WORDS } from './shared';
import { drawDigits, setUiIcon, uiIcon, uiUrl, zoneColours, INK } from './uiArt';
import { dayNo, gameSession, quietNote, takeWardrobe } from './net';
import type { ActionOutcome } from '../api/session';
import './ui.css';
import { replayWho } from './replayUi';
import { openLeaderboard } from './start'; // start: the leaderboard sheet
import { launchLine } from '../placeRules';
import { thanksPick, thanksSuffix, type ThanksPick } from '../thanks';
import { helmetCanvas, pixelAvatar } from '../avatar';
import { gemIcon } from './hud';
import { group1, groupInt } from '../../shared/format';
import { shareCard } from '../shareCard';
import type { SimEvent } from '../../shared/sim/types';

/**
 * The end card after each throw, the ticket after the day's last scored throw, and the day's result card: DOM over the canvas, in
 * the game's pixel style (9-slice frames from art/ui, the hand-typed digits,
 * Pixelify Sans). Both read the scene's public state and its bus.
 */

/** The ticket: a hero line (the gap to today's best), a caption, and the throw's stats. Its distance is the scene's own stop label. */
type TicketData = {
  hero: (string | { digits: string })[];
  caption: string;
  tone: 'gold' | 'plain' | 'first';
  stars: number;
  combo: number;
  top: number;
};

/** The card's beats, in seconds from its start: drop, count, marks, bars, buttons. */
const CARD = {
  count: 0.3,
  countLen: 0.6,
  marks: 0.85,
  markStep: 0.07,
  bars: 1.05,
  rest: 1.15,
  buttons: 1.3,
  end: 1.55,
} as const;

/** The UI icon and colour index of the day's slot `zone`. */
function biomeOf(day: string, zone: number): number {
  return biomeIndex(zoneOrder(day)[Math.max(0, Math.min(ZONE_COUNT - 1, zone))] ?? 'camp');
}

/** A tag with classes and children. */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls !== '') e.className = cls;
  e.append(...kids);
  return e;
}

/** A number in the hand-typed digit glyphs (Pixelify Sans makes 3, 5, and 8 look alike at small sizes). */
/** The ticket's hero numbers: bright fills, so they never read dark on the dark ink outline. */
const HERO_RAMP: Record<'first' | 'gold' | 'plain', string[]> = {
  first: ['#3b62d6', '#5ea0ff', '#99d4ff', '#e0faff'],
  gold: ['#c47a12', '#fac832', '#fff58c', '#fffbe0'],
  plain: ['#c2361e', '#f0503c', '#ff9a7a', '#ffe0d6'],
};
function digitsEl(text: string, cls = 'uc-digits', ramp: readonly string[] = INK, size: 'small' | 'large' = 'small', scale?: number): HTMLCanvasElement {
  const cv = el('canvas', cls);
  // Blue fill (light top, dark bottom) inside the ink outline: the cream glyph fill would vanish on the cream card.
  // Solid ink glyphs have no outline, so they draw a size up (3x) to read as large as the outlined ones did.
  drawDigits(cv, text, size, scale ?? (size === 'large' ? 1 : ramp.length === 1 ? 3 : 2), ramp);
  return cv;
}

/** The streak on this device: consecutive days with a scored throw in local storage. */
function localStreak(): number {
  try {
    return countStreak(todayUtc(), (d) => {
      const raw = localStorage.getItem(`moe:day:${d}`);
      if (raw === null) return false;
      const v = JSON.parse(raw) as { scored?: unknown[] };
      return Array.isArray(v.scored) && v.scored.length > 0;
    });
  } catch {
    return 0;
  }
}

/** The Share card (shareCard.ts) of one throw: the day's theme, zone squares, and scored throws from the scene. */
function throwCard(gs: GameScene, t: { distance: number; practice: boolean; events: readonly SimEvent[]; combo: number; dayBest?: boolean }): string {
  const day = gs.field.day;
  const tw = shownTwist(gs.field.twist ?? null, day);
  return shareCard({
    dayN: dayNo(gs, day),
    theme: tw !== null ? { id: tw, name: twistName(tw, day) } : null,
    practice: t.practice,
    distance: t.distance,
    events: t.events,
    combo: t.combo,
    dayDistances: gs.distances,
    throwsPerDay: THROWS_PER_DAY,
    subreddit: gameSession()?.choice.subreddit ?? DEFAULT_SUB,
    postLink: gameSession()?.choice.postLink,
    dayBest: t.dayBest === true,
  });
}

/** Copies the result line to the clipboard: the secondary action next to the replay post. */
async function shareResult(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older webviews: a hidden text area and the copy command.
    const ta = el('textarea', '');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** A pixel button with a 9-slice frame: main (gold) or alt (cream). */
function button(
  label: string,
  main: boolean,
  onTap: (b: HTMLButtonElement) => void
): HTMLButtonElement {
  const b = el('button', main ? 'uc-btn uc-main' : 'uc-btn', label);
  b.type = 'button';
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onTap(b);
  });
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  return b;
}

/** "#3 of 120 today": the number in the digit glyphs (they have no "#"). */
function setRank(e: HTMLElement, rank: number, players: number): void {
  e.replaceChildren(
    el('b', 'uc-hash', '#'),
    digitsEl(`${rank}`),
    el('small', '', players > 1 ? ` of ${players} today` : ' today')
  );
  e.classList.add('uc-has');
}

/** "Your bomb launched N knights": yesterday's object, else today's so far; null when the player has none. */
function builderLine(gs: GameScene): HTMLDivElement | null {
  const b = gs.net.builder;
  if (b === null) return null;
  const n = b.yesterday ?? b.today;
  if (n === null) return null;
  const when = b.yesterday !== null ? 'yesterday' : 'today';
  const thanks = b.yesterday !== null ? b.yesterdayThanks : b.todayThanks;
  // The thanks count is its own span that never shrinks: on a narrow card the launch text ends in "…", not the thanks.
  const row = el('div', 'uc-builder', uiIcon('bomb', 2), el('span', '', launchLine(n, when, 0)));
  if (thanks > 0) row.append(el('b', 'uc-thanks-n', thanksSuffix(thanks).trim()));
  return row;
}

/** "u/name's bomb is on today's field": other players shaped this field; null when none did. */
function shapedLine(gs: GameScene): HTMLDivElement | null {
  const s = gs.net.shapedBy;
  if (s === null) return null;
  const text =
    s.more === 0
      ? `u/${s.name}'s bomb is on today's field`
      : `u/${s.name} + ${s.more} more built today's field`;
  return el(
    'div',
    'uc-builder uc-shaped',
    uiIcon('bomb', 2),
    el('span', '', text)
  );
}

/** The subreddit for the Join button: the post's, else the game's own. */
const DEFAULT_SUB = 'ThrowTheKnight';

/** A button whose action is done for today: disabled with its done label. */
function doneButton(b: HTMLButtonElement, label: string): void {
  b.textContent = label;
  b.disabled = true;
  b.classList.add('uc-done-btn');
}

/** The thanks button after the tap: "Thanked" with the pixel tick (the font has no check mark), disabled. */
function thankedButton(b: HTMLButtonElement): void {
  doneButton(b, 'Thanked ');
  b.append(uiIcon('tick', 2));
  b.setAttribute('aria-label', 'Thanked');
}

/** Runs Comment or Share once per tap; disables the button after success, and for "already done today". */
function runAction(
  b: HTMLButtonElement,
  idle: string,
  done: string,
  call: () => Promise<ActionOutcome> | undefined,
  restore: (b: HTMLButtonElement) => void = (x) => (x.textContent = idle)
): void {
  if (b.disabled) return;
  const p = call();
  if (p === undefined) return;
  b.disabled = true;
  b.textContent = '…';
  void p.then((out) => {
    switch (out.kind) {
      case 'done':
        doneButton(b, done);
        if (out.url !== undefined) {
          // The new replay post: a small link under the buttons.
          const url = out.url;
          const link = el('button', 'uc-link', 'View post');
          link.type = 'button';
          link.addEventListener('click', (e) => {
            e.stopPropagation();
            gameSession()?.open(url);
          });
          b.closest('.uc-actions')?.append(link);
        }
        return;
      case 'already':
        doneButton(b, 'Done today');
        return;
      case 'login':
        // The login prompt is open; a login reloads the game.
        b.disabled = false;
        restore(b);
        return;
      case 'failed':
        b.textContent = out.note;
        setTimeout(() => {
          b.disabled = false;
          restore(b);
        }, 1800);
        return;
    }
  });
}

class ResultUi {
  private readonly gs: GameScene;
  private readonly cel: Celebrate;
  private readonly root: HTMLElement;
  private ticket: HTMLDivElement | null = null;
  private ticketAge = 0;
  private ticketDelay = 0;
  private card: HTMLDivElement | null = null;
  private shade: HTMLDivElement | null = null;
  private cardAge = 0;
  private cardSteps: ((t: number) => void) | null = null;
  private lastCount = -1;

  constructor(gs: GameScene, cel: Celebrate) {
    this.gs = gs;
    this.cel = cel;
    const root = document.getElementById('hud');
    if (root === null) throw new Error('missing #hud element');
    this.root = root;
    gs.bus.on(
      'throwStopped',
      (e) =>
        (this.stopped = {
          bestCombo: e.bestCombo,
          stars: e.stars,
          highest: e.highest,
          thanks: thanksPick(gs.field, e.events, gs.net.start?.placements ?? [], gameSession()?.playerName),
          events: e.events.slice(),
        })
    );
    gs.bus.on('throwEnded', (e) => this.onThrowEnded(e.distance, e.practice, e.newRecord));
    gs.bus.on('phaseChanged', (e) => {
      if (e.from === 'landed') {
        this.hideTicket();
        this.hideEnd();
      }
    });
    // The server's answer can come after the ticket or the card showed: the rank fills in where it is shown.
    gs.bus.on('netResult', (e) => {
      if (e.rank === null) return;
      for (const r of this.root.querySelectorAll<HTMLElement>(
        '[data-net="rank"]'
      ))
        setRank(r, e.rank, e.players);
    });
  }

  // ------------------------------------------------------------ ticket
  private stopped: {
    bestCombo: number;
    stars: number;
    highest: number;
    /** The other player's bomb that launched him the furthest this throw, for the thanks row; null with none. */
    thanks: ThanksPick | null;
    /** The throw's sim events, for the Share card's path. */
    events: readonly SimEvent[];
  } | null = null;

  private onThrowEnded(distance: number, practice: boolean, newRecord: boolean): void {
    const gs = this.gs;
    if (gs.demo !== null) return;
    const st = this.stopped ?? {
      bestCombo: gs.bestCombo,
      stars: gs.throwStars,
      highest: 0,
      thanks: null,
      events: [],
    };
    this.stopped = null;
    // The best before this throw: for a scored throw the distances already hold it.
    const others = practice ? gs.distances : gs.distances.slice(0, -1);
    const best = others.length > 0 ? Math.max(...others) : 0;
    const diff = distance - best;
    // Every throw holds on the end card (GameScene.holdsEndCard); its thanks row is on it, not on the result card.
    if (gs.holdsEndCard()) {
      this.lastThanks = null;
      const p = gs.phase;
      this.chargesLeft = p.kind === 'flight' || p.kind === 'landed' ? p.runner.state.charges : 0;
      this.showEnd(distance, practice, best, newRecord, st);
      return;
    }
    // The day's last scored throw has no end card: its thanks row goes on the result card.
    this.lastThanks = practice ? null : st.thanks;
    const base = { stars: st.stars, combo: st.bestCombo, top: st.highest };
    const d: TicketData =
      best <= 0
        ? {
            ...base,
            hero: ['Throw ', { digits: '1' }, ' of ', { digits: `${THROWS_PER_DAY}` }],
            caption: 'the mark to beat',
            tone: 'first',
          }
        : diff > 0.05
          ? {
              ...base,
              hero: ['+', { digits: `${group1(diff)}m` }],
              caption: practice ? 'past your score' : 'new best today',
              tone: 'gold',
            }
          : {
              ...base,
              hero: [{ digits: `${group1(Math.abs(diff))}m` }, ' short'],
              caption: practice ? 'of your score' : "of today's best",
              tone: 'plain',
            };
    this.showTicket(d);
  }

  private showTicket(d: TicketData): void {
    this.hideTicket(true);
    // Numbers in the digit glyphs, words in the font.
    const hero = el(
      'div',
      `ut-hero ut-${d.tone}`,
      ...d.hero.map((p) =>
        typeof p === 'string' ? p : digitsEl(p.digits, 'ut-digits', HERO_RAMP[d.tone], 'large')
      )
    );
    const caption = el('div', 'ut-caption', d.caption);
    const stats = el('div', 'ut-stats');
    if (d.stars > 0)
      stats.append(el('span', 'ut-stat', uiIcon('star', 2), `${d.stars}`));
    if (d.combo >= 2)
      stats.append(el('span', 'ut-stat', uiIcon('bomb', 2), `x${d.combo}`));
    if (d.top >= 1)
      stats.append(
        el('span', 'ut-stat', uiIcon('peak', 2), `${groupInt(Math.round(d.top))} m`)
      );
    // The day's rank, when the server scores the throws; it fills in when the answer arrives.
    if (
      this.gs.net.start?.source === 'server' &&
      this.gs.distances.length > 0
    ) {
      const rank = el('span', 'ut-stat ut-rank');
      rank.dataset['net'] = 'rank';
      if (this.gs.net.rank !== null)
        setRank(rank, this.gs.net.rank, this.gs.net.players);
      stats.append(rank);
    }
    const t = el('div', 'ut', hero, caption, stats);
    t.style.borderImageSource = `url(${uiUrl('ticket')})`;
    if (stats.childElementCount === 0) stats.remove();
    this.root.append(t);
    this.ticket = t;
    this.ticketAge = 0;
    // It waits for the stop callout, then holds until the landed pause ends (the phase change sends it out).
    this.ticketDelay = this.gs.practice ? PRACTICE_CALLOUT : LANDED_CALLOUT;
    t.classList.add('ut-wait');
    this.placeTicket();
  }

  /** Centred on the stop callout and 12 px above it (below it when the top HUD leaves no room); always inside the screen. */
  private placeTicket(): void {
    const t = this.ticket;
    if (t === null) return;
    const gs = this.gs;
    const rect = gs.canvasRect();
    const k = rect.width / Math.max(1, gs.scale.width);
    const w = t.offsetWidth;
    const h = t.offsetHeight;
    const W = rect.width;
    const H = rect.height;
    const c = gs.calloutRect;
    const cx = c !== null ? (c.x + c.w / 2) * k : gs.sKnight.x * k;
    const top = c !== null ? c.y * k : gs.sKnight.y * k - 0.16 * H;
    const bottom = c !== null ? (c.y + c.h) * k : gs.sKnight.y * k;
    const x0 = Math.max(16, Math.min(W - w - 16, cx - w / 2));
    const roof = H * 0.2;
    // The first slot that meets no bomb near the stop (review: it covered a hanging cannon): above the callout, below
    // it, further below, then the same rows at the right or left edge, then above under a lower roof (the readout has
    // gone at the stop); else the default.
    const meets = (xx: number, yy: number): boolean =>
      gs.landBlockers.some((b) => b.r * k > xx && b.l * k < xx + w && b.b * k > yy && b.t * k < yy + h);
    const rows = [top - 12 - h, bottom + 12, bottom + 24 + h * 0.6];
    const fits = (yy: number, r = roof): boolean => yy >= r && yy <= H - 16 - h;
    const cand: [number, number][] = [];
    for (const xx of [x0, W - w - 16, 16]) for (const yy of rows) if (fits(yy)) cand.push([xx, yy]);
    if (fits(top - 12 - h, H * 0.1)) cand.push([x0, top - 12 - h]);
    const pick = cand.find(([xx, yy]) => !meets(xx, yy)) ?? cand[0] ?? [x0, Math.min(H - 16 - h, bottom + 12)];
    const [x, y] = pick;
    t.style.left = `${Math.round(x)}px`;
    t.style.top = `${Math.round(y)}px`;
  }

  private hideTicket(now = false): void {
    const t = this.ticket;
    if (t === null) return;
    this.ticket = null;
    if (now) {
      t.remove();
      return;
    }
    t.classList.add('ut-out');
    setTimeout(() => t.remove(), 200);
  }

  // ------------------------------------------------------------ end card
  private end: HTMLDivElement | null = null;
  /** The end card's dialog layer: the dim, and the card centred in it. */
  private endDlg: HTMLDivElement | null = null;
  /** The card's "short of a bomb" line, filled on the frame after the stop. */
  private endGap: HTMLDivElement | null = null;
  private endAge = 0;
  private endDelay = 0;
  /** The end card's age (s) at which "You lead!" chimes (rivalLead), or -1 for none. */
  private endLeadAt = -1;
  /** Today's practice best on this page (the device keeps only the last few practice distances). */
  private practiceBest = 0;

  /**
   * Share on the end card: a replay post of this scored throw when Reddit allows it (logged in, scored on the
   * server, nothing shared yet today: the server keeps one shared throw per player per day). Else, and for
   * practice, the throw as a line on the clipboard.
   */
  private shareThrow(b: HTMLButtonElement, index: number | null, text: () => string): void {
    if (b.disabled) return;
    const gs = this.gs;
    const s = gameSession();
    // After a post: the same button opens it.
    const posted = b.dataset['url'];
    if (posted !== undefined) return void s?.open(posted);
    const copy = (): void => {
      void shareResult(text()).then((ok) => {
        b.textContent = ok ? 'Copied!' : 'Copy failed';
        setTimeout(() => {
          if (b.isConnected) b.textContent = shareLabel(gs, index);
        }, 1400);
      });
    };
    const canPost = REPLAY_POSTS && index !== null && s !== null && s.choice.loggedIn && gs.net.start?.source === 'server' && !gs.net.shared;
    if (!canPost) return copy();
    b.disabled = true;
    b.textContent = '…';
    void s.share(index).then((out) => {
      b.disabled = false;
      if (out.kind === 'done') {
        gs.net.shared = true;
        b.textContent = out.url !== undefined ? 'View post' : 'Shared!';
        if (out.url !== undefined) b.dataset['url'] = out.url;
        else b.disabled = true;
        return;
      }
      // Shared before today, or Reddit did not answer: the clipboard line instead.
      if (out.kind === 'already') gs.net.shared = true;
      b.textContent = 'Share';
      copy();
    });
  }

  /**
   * The end card after a throw: the distance, one line (a new best, the gap to the best, or the first mark), the
   * throw's place in the day, and two steps: Throw again (main) and Share. It holds until the player throws again;
   * it waits for the stop callout first, like the ticket did, and sits low so the landed knight stays in view.
   */
  private showEnd(
    distance: number,
    practice: boolean,
    best: number,
    newRecord: boolean,
    st: { bestCombo: number; stars: number; highest: number; thanks: ThanksPick | null; events: readonly SimEvent[] }
  ): void {
    const gs = this.gs;
    this.hideEnd(true);
    const num = el('canvas', 'ue-num');
    const text = `${group1(distance)}m`;
    // The desktop card (ui.css, min 700 x 700) is wider: bigger glyph pixels in the number, the lines, and the icons.
    const desk = window.innerWidth >= 700 && window.innerHeight >= 700;
    const sm = desk ? 3 : 2;
    // Solid ink, as large as the card allows: up to 4 px per glyph pixel on a phone, 6 on a desktop.
    const room = desk ? 440 : Math.min(296, window.innerWidth - 80);
    drawDigits(num, text, 'large', Math.max(2, Math.min(desk ? 6 : 4, Math.floor(room / (text.length * 13)))), INK);
    num.dataset.value = text;
    // The line under it: a ribbon for a new best, else the best to beat ("Best today" or "Practice best").
    const ribbon = (words: string, by: number): HTMLDivElement =>
      el('div', 'ue-line uc-gold', el('span', 'uc-ribbon', words), ' +', digitsEl(`${group1(by)}m`, 'uc-digits', INK, 'small', sm));
    const bestLine = (words: string, d: number): HTMLDivElement =>
      el('div', 'ue-line', el('span', 'ue-label', words), digitsEl(`${group1(d)}m`, 'uc-digits', INK, 'small', sm));
    // Practice best before this throw: the device keeps the last few practice distances; this card keeps the rest.
    const prevPractice = Math.max(this.practiceBest, ...gs.day.practiceDistances.slice(0, -1), 0);
    if (practice) this.practiceBest = Math.max(prevPractice, distance);
    let line: HTMLDivElement;
    if (practice) {
      if (best > 0 && distance > best + 0.05) line = ribbon('PAST YOUR SCORE', distance - best);
      else if (prevPractice > 0 && distance > prevPractice + 0.05) line = ribbon('NEW BEST!', distance - prevPractice);
      else line = prevPractice > 0 ? bestLine('Practice best', prevPractice) : bestLine('Best today', best);
    } else if (best <= 0)
      // The day's first scored throw (user, 2026-11-25): say it already counts, so stopping here feels safe.
      line = el('div', 'ue-line', el('span', 'ue-label', onBoard(gs) ? `Your ${groupInt(Math.floor(distance))} m is on today's board` : 'The mark to beat today'));
    else if (distance > best + 0.05) line = ribbon(newRecord ? 'NEW RECORD!' : 'NEW BEST!', distance - best);
    else line = bestLine('Best today', best);
    // The head: the throw's place in the day. Under the line: the zone he stopped in, then its stars and best combo.
    const scored = gs.distances.length;
    const zone = zoneIndexAt(distance);
    const head = el('div', 'ue-head', practice ? 'Practice' : `Throw ${scored} of ${THROWS_PER_DAY}`);
    const sub = el('div', 'ue-sub', el('span', 'ue-zone', zoneName(gs.field.day, zone)));
    if (st.stars > 0) sub.append(el('span', 'ut-stat', uiIcon('star', sm), `${st.stars}`));
    if (st.bestCombo >= 2) sub.append(el('span', 'ut-stat', uiIcon('bomb', sm), `x${st.bestCombo}`));
    // Stopped just short of a bomb: "2.2m short of a bomb!" (filled on the next frame: GameScene measures the gap
    // after this event). It takes over from the big gap label in the scene, which fades when the card shows.
    const gapLine = el('div', 'ue-gap');
    gapLine.hidden = true;
    this.endGap = gapLine;
    // So close (advisor, 2026-11-18): stopped within 10% short of another player's sign, the best today, or a zone
    // gate: one line says by how much, and Throw again pulses.
    const miss = closeMiss(
      distance,
      gs.net.others.map((o) => ({ name: tagText(o.name), dist: o.distance })),
      dayZones(gs.field.day, gs.field.length).filter((z) => z.startM > 0).map((z) => ({ name: z.name, dist: z.startM })),
      practice ? Math.max(best, prevPractice) : best
    );
    // Same spot (REVIEW-8, R8-1): a stop within 1 m of one of his own earlier stops today gets its own line, a small joke
    // about it, in place of the close-miss line.
    const earlier = practice ? gs.day.practiceDistances.slice(0, -1) : gs.distances.slice(0, -1);
    const same = earlier.some((d) => Math.abs(d - distance) < 1);
    // The first scored throw today past every crew sign (crew.ts): a small first win on a quiet day.
    const beatCrew = !practice && beatsCrew(crewSigns(gs.field.day, gs.net.others.length), distance, earlier);
    // The glide's goal (finale.ts): a stop just short of a post, or a post made in the last glide.
    const made = gs.finale.madeFor(distance);
    const short = gs.finale.postGapAt(LAUNCH.x + distance);
    const postLine = short !== null ? el('div', 'ue-close', `${short.gap.toFixed(1)} m short of ${groupInt(short.post)} m!`) : made !== null ? el('div', 'ue-close', `Just made ${groupInt(made)} m`) : null;
    const closeLine = same
      ? el('div', 'ue-close ue-same', 'Same spot again! He likes it here.')
      : beatCrew
        ? el('div', 'ue-close ue-crew', 'You beat the crew!')
        : miss === null
          ? postLine
          : el('div', 'ue-close', closeMissText(miss));
    // The post line also shows under another line (a crew win, the same spot): it is this throw's ending.
    // Not the same miss twice: a gate at the post ("1.9 m short of The Ember Foothills!" and "1.9 m short of 650 m!").
    const sameMiss = miss !== null && short !== null && Math.abs(miss.short - short.gap) < 0.15;
    const postExtra = postLine !== null && closeLine !== postLine && !sameMiss ? postLine : null;
    // The day's last scored throw: See results (the result card); the one before it: Last throw.
    const last = !practice && scored >= THROWS_PER_DAY;
    const again = button(
      last ? 'See results' : !practice && scored === THROWS_PER_DAY - 1 ? 'Last throw' : 'Throw again',
      true,
      (b) => {
        b.blur();
        gs.sfxMap.uiTap();
        if (gs.phase.kind === 'landed') gs.afterLanding();
      }
    );
    // SPACE on a small keycap: on a desktop pointer, or once a key was used (Space and Enter throw again).
    const key = el('span', 'keycap ue-key', 'SPACE');
    key.hidden = !(gs.keyboard || window.matchMedia('(hover: hover) and (pointer: fine)').matches);
    again.append(key);
    const share = button(shareLabel(gs, practice ? null : scored - 1), false, (b) => {
      b.blur();
      gs.sfxMap.uiTap();
      // From the second scored throw the card shares the day's best, not this throw (REVIEW-14 #8: Share on a 926 m
      // card dared friends to beat 926 m after a 1,466 m throw); when this throw is the best, it is this throw.
      const top = !practice && scored >= 2 ? gs.day.best() : null;
      this.shareThrow(b, practice ? null : scored - 1, () =>
        top !== null
          ? throwCard(gs, { distance: top.result.distance, practice, events: top.result.events, combo: top.summary.bestCombo, dayBest: true })
          : throwCard(gs, { distance, practice, events: st.events, combo: st.bestCombo })
      );
    });
    share.classList.add('uc-share');
    if (miss !== null) again.classList.add('ue-pulse');
    const actions = el('div', 'uc-actions uc-show ue-actions', el('div', 'ue-row', again, share));
    // Done for today (user, 2026-11-25): a quiet link on scored throws 1 to 4 that opens the result card now. The best
    // throw is on the board already; the card offers the throws left again.
    if (!practice && !last && scored >= 1 && gs.demo === null && gs.watch === null) {
      const done = el('button', 'uc-link ue-done', 'Done for today');
      done.type = 'button';
      done.addEventListener('pointerdown', (e) => e.stopPropagation());
      done.addEventListener('click', (e) => {
        e.stopPropagation();
        done.blur();
        if (gs.phase.kind !== 'landed') return;
        gs.sfxMap.uiTap();
        gameSession()?.doneForToday();
        gs.phase = { kind: 'result' };
        showResultCard(gs);
      });
      actions.append(done);
    }
    // One row about the other players (REVIEW-11 #9: no sense of other players): the thanks row when a placed bomb
    // launched him, else the next player above his best today, with their snoovatar. Not when the near-miss line names
    // the same player.
    const rival = st.thanks === null && !practice && (miss === null || miss.kind !== 'flag') ? this.rivalRow(Math.max(best, distance)) : null;
    const social = st.thanks !== null ? this.thanksRow(st.thanks) : rival;
    const card = el('div', 'ue', num, line, sub, ...(social !== null ? [social] : []), actions);
    card.style.borderImageSource = `url(${uiUrl('ticket')})`;
    card.classList.add('ue-wait');
    if (gs.fx.reducedMotion) card.classList.add('ue-still');
    card.prepend(head);
    sub.after(gapLine);
    if (closeLine !== null) gapLine.after(closeLine);
    if (postExtra !== null) (closeLine ?? gapLine).after(postExtra);
    // The middle lines' priority for fitEnd: a near miss or a post first, then the boosts, then the crew or same-spot joke,
    // then a tip.
    if (closeLine !== null) closeLine.dataset.pri = same || beatCrew ? '3' : '1';
    if (postExtra !== null) postExtra.dataset.pri = '1';
    // Boosts left at the stop (REVIEW-12 #2): "2 boosts unused" under the day's hero line, over the crew joke.
    const tutorialTip = tutorialEndTip(); // tutorial: the combo line on the tutorial throw's card
    const tip = tutorialTip ?? this.unusedTip();
    if (tip !== null) {
      tip.dataset.pri = tutorialTip !== null ? '4' : '2.5';
      (closeLine ?? gapLine).after(tip);
    }
    // The day's hero moment, when this throw had one ("You hit the GIANT BOMB!").
    // It outranks the boosts line (REVIEW-11 #10: the boosts line, added later, pushed it off the card on equal rank);
    // a miss ("Missed the GIANT BOMB") shows only when the card has room (under the boosts, over a tip).
    const hero = this.heroLine();
    if (hero !== null) {
      hero.dataset.pri = hero.classList.contains('ue-hero-miss') ? '3.5' : '1.5';
      (closeLine ?? gapLine).after(hero);
    }
    // What the boosts bought: the same throw with no taps, simulated in idle time after the stop.
    this.boostsLine(card, distance, sm);
    // The dialog: the card centred over a soft dim. A tap on the dim or on the card outside its buttons throws
    // again, like a tap on the scene (the buttons stop their own taps).
    const dlg = el('div', 'ue-dlg ue-wait', card);
    if (gs.fx.reducedMotion) dlg.classList.add('ue-still');
    dlg.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      continueFromEnd(gs);
    });
    this.root.append(dlg);
    this.end = card;
    this.endDlg = dlg;
    this.endAge = 0;
    this.endDelay = END_CARD_DELAY;
    this.endLeadAt = social !== null && social === rival && social.querySelector('.ue-lead') !== null ? END_CARD_DELAY + 0.28 : -1;
    fitEnd(card);
  }

  /**
   * "Your boosts +312m" on the end card (REVIEW-9, 2026-11-19: the proof that taps matter): one forecast of the same throw with the taps removed,
   * run in idle time after the stop (never on the stop frame). Shown only for a gain of BOOSTS_MIN m or more; nothing
   * when the taps lost distance or the throw had none.
   */
  private boostsLine(card: HTMLDivElement, distance: number, sm: number): void {
    const gs = this.gs;
    const p = gs.phase;
    if ((p.kind !== 'landed' && p.kind !== 'flight') || gs.demo !== null) return;
    const runner = p.runner;
    if (!runner.tapped) return;
    const untapped = runner.untapped();
    const run = (): void => {
      if (this.end !== card || !card.isConnected) return;
      const d = untapped.pump(RESIM_SLICE_MS);
      if (d === null) {
        idleSlice(run);
        return;
      }
      const gain = distance - d;
      if (gain < BOOSTS_MIN) return;
      // In the card's own ink and digits, like the best line: not a tip, a result.
      const line = el('div', 'ue-line ue-boosts', el('span', 'ue-label', 'Your boosts:'), ' +', digitsEl(`${groupInt(Math.round(gain))} m`, 'uc-digits', INK, 'small', sm));
      const actions = card.querySelector('.ue-actions');
      line.dataset.pri = '2';
      if (actions !== null) actions.before(line);
      else card.append(line);
      fitEnd(card);
      this.bestBoostLine(card, line, distance, gain, sm);
    };
    idleSlice(run);
  }

  /**
   * "· best +312 m" after "Your boosts" (REVIEW-13 #3: skill did not read): the one BOOST that gained the most,
   * measured as the throw's distance less the same throw without that one input. One simulation each, stepped a slice
   * per idle slot (RESIM_SLICE_MS), at most BEST_BOOST_MAX inputs; shown only with two boosts or more, a gain of BOOSTS_MIN m or more, and at most
   * BEST_BOOST_SHARE of the boosts' gain (else it repeats the number before it).
   */
  private bestBoostLine(card: HTMLDivElement, after: HTMLElement, distance: number, gain: number, sm: number): void {
    const p = this.gs.phase;
    if (p.kind !== 'landed' && p.kind !== 'flight') return;
    const runner = p.runner;
    const list = runner.boostIndices();
    if (list.length < 2 || list.length > BEST_BOOST_MAX) return;
    let best = 0;
    let k = 0;
    let cur = list[0] === undefined ? null : runner.without(list[0]);
    const next = (): void => {
      if (this.end !== card || !card.isConnected) return;
      if (cur !== null) {
        const d = cur.pump(RESIM_SLICE_MS);
        if (d !== null) {
          best = Math.max(best, distance - d);
          k++;
          const i = list[k];
          cur = i === undefined ? null : runner.without(i);
        }
        if (cur !== null) {
          idleSlice(next);
          return;
        }
      }
      // Not when one boost made almost all of the gain: the line would say the same number twice.
      if (best < BOOSTS_MIN || best > gain * BEST_BOOST_SHARE || !after.isConnected) return;
      // On the same line (the card holds END_LINES_MAX lines): "Your boosts: +698 m · best +312".
      after.append(el('span', 'ue-best-boost', el('span', 'ue-label', ' · best'), ' +', digitsEl(groupInt(Math.round(best)), 'uc-digits', INK, 'small', sm)));
      fitEnd(card);
    };
    idleSlice(next);
  }

  /**
   * "You hit the GIANT BOMB!" with the theme's icon when the throw met the day's hero thing (x2 for two); "Missed the
   * GIANT BOMB" (class ue-hero-miss) on a theme day when it did not; else null.
   */
  private heroLine(): HTMLDivElement | null {
    const gs = this.gs;
    const p = gs.phase;
    const tw = gs.field.twist;
    if ((p.kind !== 'landed' && p.kind !== 'flight') || tw === undefined) return null;
    const look = HERO_LOOK[tw];
    if (look === undefined || (gs.field.heroes?.length ?? 0) === 0) return null;
    const n = p.runner.state.events.filter((e) => e.type === 'hero').length;
    if (n === 0) return el('div', 'ue-line ue-hero ue-hero-miss', twistIcon(tw, 2, 'ue-hero-icon'), el('span', '', `Missed the ${look.thing}`));
    return el('div', 'ue-line ue-hero', twistIcon(tw, 2, 'ue-hero-icon'), el('span', '', `${look.card}${n > 1 ? ` x${n}` : ''}!`));
  }

  /** The charges left when the throw stopped (read before the landed phase takes over), or 0. */
  private chargesLeft = 0;

  /** "2 boosts left. Falling? Tap BOOST!" with the gems, when 2 or more were left on a throw with no tap; null otherwise. */
  private unusedTip(): HTMLDivElement | null {
    const n = this.chargesLeft;
    const gs = this.gs;
    // REVIEW-12 #2: every throw that stops with a charge left says so, quietly ("2 boosts unused"), tapped or not: a
    // lazy throw that ends 1.7 m short with two charges must show the player a tap was there.
    if (n < 1 || gs.demo !== null || (gs.phase.kind !== 'landed' && gs.phase.kind !== 'flight')) return null;
    const gems = el('span', 'ue-tip-gems');
    for (let i = 0; i < n; i++) gems.append(gemIcon(2));
    return el('div', 'ue-tip ue-unused', gems, el('span', '', `${n} boost${n === 1 ? '' : 's'} unused`));
  }

  /**
   * The rival row: the closest real player above the player's best today ("u/name is 66 m ahead"), or "You lead today!"
   * over the next one, with that player's snoovatar (the helmet while it loads or with none). Null when no other player
   * threw today: the names come from the day's leaderboard, never made up.
   */
  private rivalRow(dayBest: number): HTMLDivElement | null {
    const others = this.gs.net.others;
    if (others.length === 0) return null;
    let rival: (typeof others)[number] | undefined;
    for (const o of others) if (o.distance > dayBest && (rival === undefined || o.distance < rival.distance)) rival = o;
    const lead = rival === undefined;
    const who = rival ?? others.reduce((a, b) => (b.distance > a.distance ? b : a));
    const face = el('span', 'ue-face', helmetCanvas(2));
    if (who.avatarUrl !== undefined) {
      void pixelAvatar(who.avatarUrl, 2).then((cv) => {
        if (cv !== null) face.replaceChildren(cv);
      });
    }
    const gap = Math.abs(who.distance - dayBest);
    const m = gap < 10 ? gap.toFixed(1) : groupInt(Math.round(gap));
    const name = el('b', '', tagText(who.name));
    // The number and its word never split over two lines.
    const words = lead
      ? el('span', 'ue-who', el('strong', 'ue-lead', 'You lead!'), ' ', name, ' is ', el('span', 'ue-nowrap', `${m} m back`))
      : el('span', 'ue-who', name, ' is ', el('span', 'ue-nowrap', `${m} m ahead`));
    const row = el('div', 'ue-rival', face, el('span', 'ue-thanks-words', words));
    if (lead) row.prepend(uiIcon('crown', 2, 0, 'ui-art ue-crown'));
    return row;
  }

  /** The thanks row of the day's last scored throw, for the result card (null with none). */
  private lastThanks: ThanksPick | null = null;

  /** "day|id" of the placed bombs thanked on this page: a later throw over the same bomb shows "Thanked ✓" at once. */
  private thanked = new Set<string>();

  /**
   * The thanks row: the owner's snoovatar (the helmet while it loads or with none), "u/name's bomb launched
   * you!", "+N more" when other players' bombs launched him too, and one fixed "Thanks!" button. No text input.
   */
  private thanksRow(pick: ThanksPick): HTMLDivElement {
    const gs = this.gs;
    const day = gs.field.day;
    const key = `${day}|${pick.id}`;
    const face = el('span', 'ue-face', helmetCanvas(2));
    if (pick.avatarUrl !== undefined) {
      void pixelAvatar(pick.avatarUrl, 2).then((cv) => {
        if (cv !== null) face.replaceChildren(cv);
      });
    }
    const who = el('span', 'ue-who', el('b', '', `u/${pick.name}`), "'s bomb launched you!");
    const words = el('span', 'ue-thanks-words', who);
    if (pick.more > 0) words.append(el('small', 'ue-more', `+${pick.more} more`));
    const btn = button('Thanks!', false, (b) => {
      b.blur();
      if (b.disabled) return;
      gs.sfxMap.uiTap();
      const s = gameSession();
      if (s === null) return;
      b.disabled = true;
      b.textContent = '…';
      void s.thank(day, pick.id).then((out) => {
        if (out.kind === 'done' || out.kind === 'already') {
          this.thanked.add(key);
          thankedButton(b);
          return;
        }
        b.disabled = false;
        b.textContent = 'Thanks!';
        if (out.kind === 'failed') quietNote(out.note);
      });
    });
    btn.classList.add('ue-thanks-btn');
    if (this.thanked.has(key)) thankedButton(btn);
    return el('div', 'ue-thanks', face, words, btn);
  }

  /** Brings the end card in now (a tap on the landed scene skips the wait). */
  revealEnd(): void {
    if (this.end !== null && this.endAge < this.endDelay) this.endAge = this.endDelay;
  }

  /** The last measured end card top: reading offsetTop forces a layout, and the landed camera asks every frame. */
  private endTopCache: { card: HTMLDivElement | null; w: number; h: number; at: number; v: number } = { card: null, w: 0, h: 0, at: -1e9, v: 1 };

  /**
   * The end card's top edge as a share of the screen height (1 with no card); it is laid out while it waits. Measured
   * again at most every 300 ms (its gap line fills in a frame later), or at once when the card or the window changes.
   */
  endTop(): number {
    const c = this.end;
    if (c === null) return 1;
    const k = this.endTopCache;
    const now = performance.now();
    if (k.card === c && k.w === window.innerWidth && k.h === window.innerHeight && now - k.at < 300) return k.v;
    const H = this.root.clientHeight;
    const v = H <= 0 ? 1 : c.offsetTop / H;
    this.endTopCache = { card: c, w: window.innerWidth, h: window.innerHeight, at: now, v };
    return v;
  }

  /** Seconds until the end card comes on screen: 0 once it shows, Infinity with no card. */
  endCardIn(): number {
    return this.end === null ? Infinity : Math.max(0, this.endDelay - this.endAge);
  }

  /** Seconds since the end card came on screen; -1 while it waits or with no card. */
  endShownFor(): number {
    return this.end !== null && this.endAge >= this.endDelay ? this.endAge - this.endDelay : -1;
  }

  /** The end card is on screen and takes Throw again. */
  endUp(): boolean {
    // A short guard after it appears: a late BOOST tap on the slide never throws again by accident.
    return this.end !== null && this.endAge >= this.endDelay + END_GUARD;
  }

  private hideEnd(now = false): void {
    const c = this.end;
    const d = this.endDlg;
    if (c === null) return;
    this.end = null;
    this.endDlg = null;
    this.endGap = null;
    if (now || this.gs.fx.reducedMotion) {
      d?.remove();
      return;
    }
    c.classList.add('ue-out');
    d?.classList.add('ue-out');
    setTimeout(() => d?.remove(), 180);
  }

  /** The card's cosmetics row: "Unlocked: Soup Pot" (+n more), and the crown chest (closed, or what it gave). */
  private lootRow(day: string, crowned: boolean): HTMLDivElement | null {
    const gs = this.gs;
    if (!WARDROBE_ON) return null;
    const got = gs.net.lastUnlocked.map((id) => cosmetic(id)).filter((c): c is Cosmetic => c !== undefined);
    const w = gs.net.wardrobe;
    const chestOpen = w !== null && w.chestDays.includes(day);
    // User, 2026-11-14: keep it simple. No crown chest for now (the code stays behind CHEST_ON); one short line.
    if (got.length === 0 && !(CHEST_ON && crowned)) return null;
    const row = el('div', 'uc-loot');
    if (got.length > 0 && !CHEST_ON) {
      const first = got[0] as Cosmetic;
      const more = got.length > 1 ? ` +${got.length - 1}` : '';
      row.append(el('div', 'uc-unlock-line', `Unlocked: ${first.name}${more}`));
    } else if (got.length > 0) {
      const first = got[0] as Cosmetic;
      const ic = el('canvas', 'uc-loot-icon');
      ic.width = 56;
      ic.height = 56;
      void loadAll(first).then((c) => c.drawIcon(ic, first, 56));
      const more = got.length > 1 ? ` +${got.length - 1}` : '';
      const toast = el('button', 'uc-unlock', ic, el('span', '', el('small', '', 'Unlocked'), el('b', '', `${first.name}${more}`)));
      toast.type = 'button';
      toast.addEventListener('pointerdown', (e) => e.stopPropagation());
      toast.addEventListener('click', (e) => {
        e.stopPropagation();
        openWardrobe();
      });
      row.append(toast);
    }
    if (CHEST_ON && crowned && w !== null) {
      const chest = el('button', chestOpen ? 'uc-chest uc-chest-open' : 'uc-chest', chestArt(chestOpen), el('small', '', chestOpen ? 'Opened' : 'Crown chest'));
      chest.type = 'button';
      chest.disabled = chestOpen;
      chest.addEventListener('pointerdown', (e) => e.stopPropagation());
      chest.addEventListener('click', (e) => {
        e.stopPropagation();
        void this.openChest(chest);
      });
      row.append(chest);
    }
    return row.childElementCount > 0 ? row : null;
  }

  /** Opens the crown chest: a shake, a pop, then the item it gave (tap it to wear it in the wardrobe). */
  private async openChest(b: HTMLButtonElement): Promise<void> {
    const gs = this.gs;
    if (b.disabled) return;
    b.disabled = true;
    b.classList.add('uc-chest-shake');
    gs.sfxMap.uiTap();
    const [r] = await Promise.all([gameSession()?.openChest(), new Promise((res) => setTimeout(res, 650))]);
    b.classList.remove('uc-chest-shake');
    if (r === null || r === undefined) {
      b.disabled = false;
      return;
    }
    takeWardrobe(gs, r.wardrobe, r.item !== null ? [r.item] : undefined);
    gs.sfxMap.play('crown');
    b.classList.add('uc-chest-open', 'uc-chest-pop');
    const item = r.item !== null ? cosmetic(r.item) : undefined;
    if (item !== undefined) {
      const ic = el('canvas', 'uc-loot-icon');
      ic.width = 56;
      ic.height = 56;
      const c = await loadAll(item);
      c.drawIcon(ic, item, 56);
      b.replaceChildren(ic, el('small', '', item.name));
      b.disabled = false;
      b.onclick = (e): void => {
        e.stopPropagation();
        openWardrobe();
      };
    } else b.replaceChildren(chestArt(true), el('small', '', `+${r.stars} stars`));
  }

  // ------------------------------------------------------------ card
  showCard(): void {
    const gs = this.gs;
    this.hideTicket(true);
    this.hideEnd(true);
    this.hideCard(true);
    const distances = gs.distances;
    if (distances.length === 0) return;
    const best = Math.max(...distances);
    const bestIndex = distances.indexOf(best);
    const zone = Math.max(0, Math.min(ZONE_COUNT - 1, gs.reachedTier));
    const col = zoneColours(biomeOf(gs.field.day, zone));
    const summaries = gs.day.summaries();
    const bestCombo = Math.max(0, ...summaries.map((s) => s.bestCombo));
    const stars = summaries.reduce((s, x) => s + x.stars, 0);
    const missions = missionItems(gs);
    const crowned = gs.day.crowned;
    // The streak and the rank from the API (server, guest, or local fake); the device count only before init answered.
    const streak = gs.net.start !== null ? gs.net.streak : localStreak();
    const before = this.cel.recordBefore;
    const day = gs.field.day;
    // A reload after the day opens on the card at rest: no drop, no count, no sound.
    const animate = gs.readyMarked && !gs.fx.reducedMotion;

    const shade = el('div', 'uc-shade');
    // Header: the day and the furthest zone, in the zone's colour.
    const head = el(
      'div',
      'uc-head',
      el('span', 'uc-day', `Day ${dayNo(gs, day)}`),
      el('span', 'uc-date', dateLabel(day))
    );
    // The best distance: very large digits in the zone's ramp, counting up.
    const num = el('canvas', 'uc-num');
    const numBox = el('div', 'uc-best', num);
    const tall = window.innerHeight >= 660;
    // Solid ink on the cream card (user: the zone-ramp numbers blurred on the phone); the size fits the card.
    const scale = Math.max(2, Math.min(tall ? 4 : 3, Math.floor(300 / (`${group1(best)}m`.length * 13))));
    drawDigits(num, `${group1(best)}m`, 'large', scale, INK);
    // The claim under it: a record, the gap to the record, or a first day.
    let claim: HTMLDivElement;
    // Done for today before the last scored throw: the card says how many it counts and offers the rest.
    const left = gs.demo === null ? Math.max(0, THROWS_PER_DAY - distances.length) : 0;
    const bestOf = el('div', 'uc-claim', `Best of ${Math.min(distances.length, THROWS_PER_DAY)}`);
    if (before === null) claim = bestOf;
    else if (best > before.distance + 0.05)
      claim = el(
        'div',
        'uc-claim uc-gold',
        el('span', 'uc-ribbon', 'NEW RECORD'),
        ' +',
        digitsEl(`${group1((best - before.distance))}m`)
      );
    else if (left > 0) claim = bestOf;
    else
      claim = el(
        'div',
        'uc-claim',
        digitsEl(`${group1((before.distance - best))}m`),
        ' short of your record'
      );
    // The day's rank among all players: logged in and scored on the server only.
    const rankLine = el('div', 'uc-rank');
    rankLine.dataset['net'] = 'rank';
    if (gs.net.rank !== null) setRank(rankLine, gs.net.rank, gs.net.players);
    // Eight zone marks that light one by one, with the zone's name.
    const marks = el('div', 'uc-marks');
    const markIcons = Array.from({ length: ZONE_COUNT }, (_, i) => {
      const m = uiIcon(`zone-${biomeOf(gs.field.day, i)}`, 2, 1, 'ui-art uc-mark');
      marks.append(m);
      return m;
    });
    const zoneLabel = el('div', 'uc-zone', zoneName(gs.field.day, 0));
    // The day's throws as bars, the best starred.
    const bars = el('div', 'uc-bars');
    const fills: HTMLElement[] = [];
    distances.slice(0, THROWS_PER_DAY).forEach((d, i) => {
      const fill = el(
        'i',
        i === bestIndex ? 'uc-fill uc-fill-best' : 'uc-fill'
      );
      fill.style.setProperty('--w', `${Math.max(4, (d / best) * 100)}%`);
      fills.push(fill);
      const star =
        i === bestIndex ? uiIcon('star', 2) : el('span', 'uc-nostar');
      bars.append(
        el(
          'div',
          'uc-bar',
          digitsEl(`${i + 1}`, 'uc-n', INK, 'small', window.innerHeight < 760 ? 2 : 3),
          el('div', 'uc-track', fill),
          // Five rows on a phone: the bar numbers one step smaller, so each row stays one line.
          digitsEl(group1(d), 'uc-d', INK, 'small', window.innerHeight < 760 ? 2 : 3),
          star
        )
      );
    });
    // Stats: best combo with its word, highest point, stars today.
    const word = Object.entries(COMBO_WORDS)
      .filter(([n]) => Number(n) <= bestCombo)
      .map(([, w]) => w)
      .pop();
    const stats = el('div', 'uc-stats');
    stats.append(
      el(
        'div',
        'uc-stat',
        uiIcon('bomb', 2),
        bestCombo >= 2 ? digitsEl(`x${bestCombo}`) : el('b', '', '—'),
        el('small', '', word ?? 'combo')
      )
    );
    stats.append(
      el(
        'div',
        'uc-stat',
        uiIcon('peak', 2),
        digitsEl(`${groupInt(Math.round(gs.dayTop))}m`),
        el('small', '', 'highest')
      )
    );
    stats.append(
      el(
        'div',
        'uc-stat',
        uiIcon('star', 2),
        digitsEl(`${stars}`),
        el('small', '', 'stars')
      )
    );
    // Missions, with a crown when all three are done.
    const mlist = el('div', 'uc-missions');
    for (const m of missions)
      mlist.append(
        el(
          'div',
          m.done ? 'uc-mission uc-done' : 'uc-mission',
          uiIcon(m.done ? 'tick' : 'box', 2),
          el('span', '', m.label)
        )
      );
    // Short screens: one row of ticks and the count instead of the list (the CSS picks one).
    const doneCount = missions.filter((m) => m.done).length;
    mlist.append(
      el(
        'div',
        'uc-mission-row',
        ...missions.map((m) => uiIcon(m.done ? 'tick' : 'box', 2)),
        el('span', '', `${doneCount}/${missions.length} missions`)
      )
    );
    const crown = uiIcon('crown-big', 2, 0, 'ui-art uc-crown');
    if (crowned) mlist.append(crown);
    // Players shape tomorrow: what the player's object on the field did, and whose objects are on this one.
    const builder = builderLine(gs);
    // The last throw's thanks row takes the place of the "built today's field" line: the card stays one height.
    const thanks = this.lastThanks;
    this.lastThanks = null;
    const shaped = thanks !== null ? this.thanksRow(thanks) : shapedLine(gs);
    // Streak and tomorrow.
    const flame = uiIcon('flame', 2, 0, 'ui-art uc-flame');
    const tomorrowTw = dayTwist(addDays(day, 1), false);
    const hoursLeft = Math.max(1, Math.ceil((Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 1) - Date.now()) / 3600000));
    const foot = el(
      'div',
      'uc-foot',
      el(
        'div',
        'uc-streak',
        flame,
        digitsEl(`${Math.max(1, streak)}`),
        // The hook (advisor, 2026-11-18): a soft word on the streak, never a threat.
        // The tail is a span: a 320 px card drops it so Set as flair stays inside the card (ui.css).
        el('small', 'uc-hook', streak >= 2 ? 'days' : 'day', el('span', 'uc-hook-tail', streak >= 2 ? ' · keep it up!' : ' · see you tomorrow')),
        // The score flair, on the streak chip (judge audit: in the board sheet only, two taps away). Its own tap only.
        // Logged out it is gone (first1 audit: a guest's tap only opened the login prompt).
        ...(canFlair() ? [flairLink(gs)] : [])
      ),
      el(
        'div',
        'uc-tomorrow',
        ...(() => {
          // Tomorrow's twist is known from the day alone: its icon and words; a mystery box on a day without one. With
          // the hours left until the new field (the day turns at 00:00 UTC).
          return tomorrowTw === null
            ? [uiIcon('mystery', 2), el('small', '', `New in ${hoursLeft}h`)]
            : [twistIcon(tomorrowTw, 2, 'uc-tw'), el('small', '', `Tomorrow: ${twistName(tomorrowTw, addDays(day, 1))}`)];
          // (Tomorrow's rule is in the chip's title: no room for a line on a phone card.)
        })()
      ),
    );
    // Cosmetics: the items today's throws unlocked, and the crown chest when the day is crowned (one row, so the card
    // still fits a short phone).
    const loot = this.lootRow(day, crowned);
    // Actions, low on the card: one main step, then the small ones.
    // Each Reddit action runs only on its own tap (CLAUDE.md, Devvit user action rules): never merged with play.
    // Main: post the throw as a comment in the player's name.
    // The label is an invitation with the number in it (REVIEW-11 #9: no comment prompt was felt): "Comment my 1,204 m".
    const commentLabel = best > 0 ? `Comment my ${groupInt(Math.floor(best))} m` : 'Post my throw';
    const comment = button(commentLabel, true, (b) => {
      gs.sfxMap.uiTap();
      runAction(b, commentLabel, 'Posted!', () => gameSession()?.comment());
    });
    if (gs.net.commented) doneButton(comment, 'Posted');
    // The day's card: the best throw's path, the day's bars, the day's best combo.
    const dayCard = (): string =>
      throwCard(gs, { distance: best, practice: false, events: gs.day.best()?.result.events ?? [], combo: gs.day.best()?.summary.bestCombo ?? bestCombo, dayBest: true });
    // Secondary: Share copies the result line (replay posts are off, user 2026-11-23: the server refuses /api/share).
    const share = button('Share', false, (b) => {
      gs.sfxMap.uiTap();
      void shareResult(dayCard()).then((ok) => {
        b.textContent = ok ? 'Copied!' : 'Copy failed';
        setTimeout(() => {
          if (b.isConnected) b.textContent = 'Share';
        }, 1400);
      });
    });
    share.classList.add('uc-share');
    const practice = button('Practice', false, () => {
      gs.sfxMap.uiTap();
      this.hideCard(false, () => gs.startThrow());
    });
    const board = button('Board', false, () => openLeaderboard()); // start: the leaderboard sheet (start.ts)
    // One secondary row: Share | Practice | Board. Join and flair live in the Board sheet (review 3: one main step).
    // With scored throws left there is no practice yet: Share | Board, and the link back to the aim under them.
    const row = left > 0 ? el('div', 'uc-row', share, board) : el('div', 'uc-row', share, practice, board);
    let keep: HTMLButtonElement | null = null;
    if (left > 0) {
      keep = el('button', 'uc-link uc-keep', `${left} throw${left === 1 ? '' : 's'} left: Keep throwing`);
      keep.type = 'button';
      keep.addEventListener('pointerdown', (e) => e.stopPropagation());
      keep.addEventListener('click', (e) => {
        e.stopPropagation();
        gs.sfxMap.uiTap();
        this.hideCard(false, () => gs.startThrow());
      });
    }
    const copy = el('button', 'uc-link', 'Copy result');
    copy.type = 'button';
    copy.addEventListener('pointerdown', (e) => e.stopPropagation());
    copy.addEventListener('click', (e) => {
      e.stopPropagation();
      gs.sfxMap.uiTap();
      void shareResult(dayCard()).then((ok) => {
        copy.textContent = ok ? 'Copied!' : 'Copy result';
        setTimeout(() => (copy.textContent = 'Copy result'), 1400);
      });
    });
    // Dev only (`?dev`): copy the result line and play the day again; never on captures or in Reddit.
    const links = el('div', 'uc-links', copy);
    const devLinks = import.meta.env.DEV && new URLSearchParams(window.location.search).has('dev');
    if (devLinks) {
      const again = el('button', 'uc-link', 'Again');
      again.type = 'button';
      again.addEventListener('pointerdown', (e) => e.stopPropagation());
      again.addEventListener('click', (e) => {
        e.stopPropagation();
        this.hideCard(true);
        restartDay(gs);
      });
      links.append(again);
    }
    const place = placeEntry(gs);
    const actions = el('div', 'uc-actions', comment, row, ...(keep !== null ? [keep] : []), ...(place !== null ? [place] : []), ...(devLinks ? [links] : []));
    const body = el(
      'div',
      'uc-body',
      numBox,
      claim,
      rankLine,
      marks,
      zoneLabel,
      bars,
      stats,
      // Missions only once one is done: an empty checklist adds nothing.
      ...(doneCount > 0 ? [mlist] : []),
      ...(builder !== null ? [builder] : []),
      ...(shaped !== null ? [shaped] : []),
      ...(loot !== null ? [loot] : []),
      foot
    );
    const card = el('div', 'uc', head, body, actions);
    card.style.borderImageSource = `url(${uiUrl(`frame-${zone}`)})`;
    card.style.setProperty('--z0', col[0] ?? '#1b192e');
    card.style.setProperty('--z1', col[1] ?? '#363247');
    card.style.setProperty('--z2', col[2] ?? '#ffffff');
    card.style.setProperty('--z3', col[3] ?? '#fffae6');
    {
      const h = (col[2] ?? '#ffffff').replace('#', '');
      const lum = 0.3 * parseInt(h.slice(0, 2), 16) + 0.59 * parseInt(h.slice(2, 4), 16) + 0.11 * parseInt(h.slice(4, 6), 16);
      card.style.setProperty('--head-ink', lum > 150 ? '#1b192e' : '#fffae6');
      card.style.setProperty('--head-shadow', lum > 150 ? 'none' : '1px 0 0 #1b192e, -1px 0 0 #1b192e, 0 1px 0 #1b192e, 0 -1px 0 #1b192e');
    }
    if (!tall) card.classList.add('uc-short');
    // Phones (and the Reddit expanded view): the compact layout, so the actions never cover the body.
    if (window.innerHeight < 760) card.classList.add('uc-compact');
    // A tap on the card during its entrance skips to the end.
    card.addEventListener('pointerdown', () => {
      if (this.cardAge < CARD.end) this.cardAge = CARD.end;
    });
    this.root.append(shade, card);
    this.card = card;
    this.shade = shade;
    this.cardAge = animate ? 0 : CARD.end;
    this.lastCount = -1;
    card.classList.toggle('uc-in', animate);
    shade.classList.toggle('uc-in', animate);
    if (animate) gs.sfxMap.play('resultIn');
    let lit = -1;
    let crownShown = false;
    this.cardSteps = (t) => {
      // Digits count up with a tick; the final value lands on the frame the count ends.
      const c = Math.max(0, Math.min(1, (t - CARD.count) / CARD.countLen));
      const e = 1 - (1 - c) ** 3;
      const v = c >= 1 ? best : Math.floor(best * e * 10) / 10;
      const shown = Math.round(v * 10);
      if (shown !== this.lastCount) {
        // A tick per whole metre at most; the engine also drops ticks closer than 20 ms.
        if (
          animate &&
          t < CARD.end &&
          c > 0 &&
          c < 1 &&
          Math.floor(v) !== Math.floor(this.lastCount / 10)
        )
          gs.sfxMap.play('countTick', { pitch: Math.min(12, c * 12) });
        this.lastCount = shown;
        num.dataset.value = `${group1(v)}m`;
        drawDigits(num, `${group1(v)}m`, 'large', scale, INK);
      }
      if (c >= 1 && !numBox.classList.contains('uc-landed')) {
        numBox.classList.add('uc-landed');
        claim.classList.add('uc-show');
        rankLine.classList.add('uc-show');
      }
      // Zone marks light one by one up to the furthest reached; the name follows the newest.
      const want =
        t < CARD.marks
          ? -1
          : Math.min(zone, Math.floor((t - CARD.marks) / CARD.markStep));
      while (lit < want) {
        lit++;
        const m = markIcons[lit];
        if (m !== undefined) {
          setUiIcon(m, `zone-${biomeOf(gs.field.day, lit)}`, 0);
          m.classList.add('uc-lit');
        }
        zoneLabel.textContent = zoneName(gs.field.day, lit);
        if (animate && t < CARD.end) gs.sfxMap.play('star', { combo: lit });
      }
      if (t >= CARD.bars) bars.classList.add('uc-grow');
      if (t >= CARD.rest) {
        stats.classList.add('uc-show');
        mlist.classList.add('uc-show');
        foot.classList.add('uc-show');
        builder?.classList.add('uc-show');
        shaped?.classList.add('uc-show');
        if (crowned && !crownShown) {
          crownShown = true;
          crown.classList.add('uc-pop');
          if (animate && t < CARD.end) gs.sfxMap.play('crown');
        }
      }
      if (t >= CARD.buttons) actions.classList.add('uc-show');
    };
    this.cardSteps(this.cardAge);
  }

  hideCard(now: boolean, then?: () => void): void {
    const card = this.card;
    const shade = this.shade;
    this.card = null;
    this.shade = null;
    this.cardSteps = null;
    if (card === null) {
      then?.();
      return;
    }
    if (now || this.gs.fx.reducedMotion) {
      card.remove();
      shade?.remove();
      then?.();
      return;
    }
    // Out: the card sinks and fades (220 ms) while the shade lifts; the next step starts after it.
    card.classList.add('uc-out');
    shade?.classList.add('uc-out');
    setTimeout(() => {
      card.remove();
      shade?.remove();
      then?.();
    }, 220);
  }

  update(dt: number): void {
    if (this.end !== null) {
      this.endAge += dt;
      const g = this.endGap;
      if (g !== null) {
        // GameScene sets the gap to the next bomb in the same frame as the stop, after the card was made.
        this.endGap = null;
        const gap = this.gs.shortGap;
        if (gap >= 0) {
          g.append(digitsEl(`${group1(gap)}m`, 'uc-digits', ['#943b1e'], 'small', window.innerWidth >= 700 && window.innerHeight >= 700 ? 3 : 2), 'short of a bomb!');
          g.hidden = false;
        }
      }
      // Shown once its wait is over, by the waiting class, not by the moment the age passes the delay: a tap or a key
      // at the stop (revealEnd) moves the age to the delay before this runs, and the card then stayed hidden for good.
      if (this.endAge >= this.endDelay && this.end.classList.contains('ue-wait')) {
        // The card comes alone: banners fold away first.
        this.cel.clearBanners();
        this.end.classList.remove('ue-wait');
        this.endDlg?.classList.remove('ue-wait');
        this.gs.sfxMap.ticketIn();
      }
      // "You lead!": a small sparkle just after the card's whoosh, once the card shows.
      if (this.endLeadAt >= 0 && this.endAge >= this.endLeadAt && !this.end.classList.contains('ue-wait')) {
        this.endLeadAt = -1;
        this.gs.sfxMap.rivalLead();
      }
    }
    if (this.ticket !== null) {
      const was = this.ticketAge;
      this.ticketAge += dt;
      if (this.ticketAge >= this.ticketDelay && was < this.ticketDelay) {
        // The ticket comes alone: banners fold away first.
        this.cel.clearBanners();
        this.ticket.classList.remove('ut-wait');
        this.gs.sfxMap.ticketIn();
      }
      this.placeTicket();
    }
    if (this.cardSteps !== null) {
      this.cardAge += dt;
      this.cardSteps(this.cardAge);
    }
  }
}

/** Watch mode's card after the shared throw: whose throw, then "Throw today's" and "Watch again". */
function watchCard(gs: GameScene, root: HTMLElement): void {
  const w = gs.watch;
  if (w === null) return;
  root.querySelector('.uc-watch')?.remove();
  root.querySelector('.uc-shade')?.remove();
  const shade = el('div', 'uc-shade uc-in');
  const zone = Math.max(0, Math.min(ZONE_COUNT - 1, gs.reachedTier));
  const col = zoneColours(biomeOf(gs.field.day, zone));
  const num = el('canvas', 'uc-num');
  drawDigits(num, `${group1(w.distance)}m`, 'large', Math.max(2, Math.min(3, Math.floor(300 / (`${group1(w.distance)}m`.length * 13)))), INK);
  const head = el(
    'div',
    'uc-head',
    el('span', 'uc-day', replayWho(w.name, w.own === true)),
    el('span', 'uc-date', `Day ${dayNo(gs, gs.field.day)}`)
  );
  const today = button(
    w.back !== undefined ? 'Back' : "Throw today's",
    true,
    () => {
      // start: Back after a leaderboard watch
      gs.sfxMap.uiTap();
      if (w.back !== undefined)
        return void (card.remove(), shade.remove(), w.back()); // start: leaderboard watch
      const s = gameSession();
      if (w.todayUrl !== null && s !== null) s.open(w.todayUrl);
      else {
        // No link to today's post (local dev, or the post is not made yet): the game without the replay.
        const url = new URL(window.location.href);
        url.searchParams.delete('replay');
        window.location.href = url.toString();
      }
    }
  );
  const again = button('Watch again', false, () => {
    gs.sfxMap.uiTap();
    card.remove();
    shade.remove();
    gs.watchAgain();
  });
  const body = el(
    'div',
    'uc-body',
    el('div', 'uc-best uc-landed', num),
    el(
      'div',
      'uc-claim uc-show',
      w.back !== undefined ? 'today' : 'a shared throw'
    )
  );
  const card = el(
    'div',
    'uc uc-watch uc-in',
    head,
    body,
    el('div', 'uc-actions uc-show', today, el('div', 'uc-row', again))
  );
  card.style.borderImageSource = `url(${uiUrl(`frame-${zone}`)})`;
  card.style.setProperty('--z0', col[0] ?? '#1b192e');
  card.style.setProperty('--z1', col[1] ?? '#363247');
  card.style.setProperty('--z2', col[2] ?? '#ffffff');
  card.style.setProperty('--z3', col[3] ?? '#fffae6');
  root.append(shade, card);
}

export function showWatchCard(gs: GameScene): void {
  gs.hud.showMissions(null);
  gs.hud.showPractice(null);
  const root = document.getElementById('hud');
  if (root !== null) watchCard(gs, root);
}

let ui: ResultUi | null = null;

export function installResult(
  gs: GameScene,
  cel: Celebrate
): { update(dt: number): void } {
  ui = new ResultUi(gs, cel);
  return ui;
}

/** The end card's re-simulations step at most about this long per idle slot (ms; perf11: whole runs were 8 to 36 ms at 4x). */
const RESIM_SLICE_MS = 3;

/** Runs `cb` in the next idle slot (or after 250 ms with no requestIdleCallback), measured in a DEV or VITE_PERF build. */
function idleSlice(cb: () => void): void {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  const timed = import.meta.env.DEV || import.meta.env.VITE_PERF === '1'
    ? (): void => {
        const t0 = performance.now();
        cb();
        // scripts/perf.ts lists the slices (moe:resim) and so their longest.
        performance.measure('moe:resim', { start: t0, end: performance.now() });
      }
    : cb;
  if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(timed, { timeout: 1500 });
  else window.setTimeout(timed, 250);
}

/** The end card's "Your boosts" line shows from this gain (m). */
/** "Your boosts" shows from this gain (m): smaller gains read as noise (REVIEW-10: +30 to +483). */
const BOOSTS_MIN = 50;
/** "Best boost" is measured for throws with at most this many boosts (one simulation each, in idle time). */
const BEST_BOOST_MAX = 24;
/** "best" shows only when the best boost made at most this share of the boosts' gain. */
const BEST_BOOST_SHARE = 0.95;

/** Seconds after the end card appears before a tap off its buttons throws again (0.7: a player who mashes BOOST at the stop must see the card; smoke1, 2026-12-07). */
const END_GUARD = 0.7;

/** A tap on the landed scene or on the end card off its buttons: throws again once the card is up, else brings it. */
/**
 * The most middle lines (near miss or post, boosts, crew, tip) an end card shows at once: with the "mark to beat" line
 * that makes three small lines in all (REVIEW-10: "the card stacks 4 to 6 small lines"). The thanks row is a button row.
 */
const END_LINES_MAX = 2;

/**
 * Keeps the end card short enough for its buttons (2026-11-19: crew, post, thanks and boosts lines made it long): at
 * most END_LINES_MAX middle lines, and fewer while the card runs past the bottom of the view. The lowest priority goes
 * first (data-pri: 1 a near miss or a post, 1.5 the day's hero thing, 2 the boosts, 2.5 boosts unused, 3 the crew or same-spot joke, 3.5 a
 * missed hero thing, 4 a tip).
 */
function fitEnd(card: HTMLElement): void {
  const lines = (): HTMLElement[] => [...card.querySelectorAll<HTMLElement>('[data-pri]')].sort((a, b) => Number(b.dataset.pri) - Number(a.dataset.pri));
  while (lines().length > END_LINES_MAX) lines()[0]!.remove();
  const room = (): boolean => {
    const actions = card.querySelector('.ue-actions');
    const bottom = (actions ?? card).getBoundingClientRect().bottom;
    return bottom <= window.innerHeight - 4;
  };
  while (!room() && lines().length > 0) lines()[0]!.remove();
}
// Dev: the fit check (scripts/endfit-shots.ts fills a card with every line and fits it again).
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __fitEnd?: (c: HTMLElement) => void }).__fitEnd = fitEnd;

export function continueFromEnd(gs: GameScene): void {
  if (gs.phase.kind !== 'landed') return;
  if (endCardUp()) gs.afterLanding();
  else revealEndCard();
}

/** The end card is up (GameScene: Space or Enter throws again; flight.ts: the stop callout hands over to it). */
export function endCardUp(): boolean {
  return ui?.endUp() ?? false;
}

/** Seconds since the end card came on screen; -1 while it waits or with no card (flight.ts fades the gap label). */
export function endCardShownFor(): number {
  return ui?.endShownFor() ?? -1;
}

/** The end card's top edge as a share of the screen height; 1 with no card (GameScene keeps the ground above it). */
export function endCardTop(): number {
  return ui?.endTop() ?? 1;
}

/** Seconds until the end card comes on screen (0 once it shows; Infinity with none). */
export function endCardIn(): number {
  return ui?.endCardIn() ?? Infinity;
}

/** A tap on the landed scene: the end card comes at once. */
export function revealEndCard(): void {
  ui?.revealEnd();
}

/**
 * The end card's Share label: "Share as post" when the tap makes a replay post (logged in, scored on the server,
 * nothing shared yet today), else "Share" (the line goes to the clipboard).
 */
/** Share never posts a replay to the subreddit: it holds only the daily posts (user, 2026-11-23). Share copies a line. */
const REPLAY_POSTS = false;

function shareLabel(gs: GameScene, index: number | null): string {
  const s = gameSession();
  return REPLAY_POSTS && index !== null && s !== null && s.choice.loggedIn && gs.net.start?.source === 'server' && !gs.net.shared ? 'Share as post' : 'Share';
}

/** Flair is a logged-in player's (or the local dev fake's): a guest has no flair to set. */
function canFlair(): boolean {
  return gameSession()?.canPlace === true;
}

/** "Set as flair" on the result card's streak chip: the player's best and streak as their user flair, on this tap only. */
function flairLink(gs: GameScene): HTMLButtonElement {
  const idle = gs.net.flairSet ? 'Update flair' : 'Set as flair';
  const b = el('button', 'uc-flair', idle);
  b.type = 'button';
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    gs.sfxMap.uiTap();
    runAction(b, idle, 'Flair set!', () => gameSession()?.setFlair());
  });
  return b;
}

/** start: hides the result card at once, for a leaderboard watch (start.ts). */
export function hideResultCard(): void {
  ui?.hideCard(true);
}

/** A scored throw here goes on the day's leaderboard: logged in on the server (or the local dev fake). */
function onBoard(gs: GameScene): boolean {
  const s = gameSession();
  const src = gs.net.start?.source;
  return s !== null && ((s.loggedIn && src === 'server') || src === 'local');
}

export function showResultCard(gs: GameScene): void {
  gs.hud.showMissions(null);
  gs.hud.showPractice(null);
  if (ui === null) throw new Error('result module not installed');
  ui.showCard();
}

/** "Join r/<sub>" for the board sheet's header (judge audit), hidden once joined from the game; on its own tap only. */
export function joinLink(gs: GameScene): HTMLButtonElement | null {
  if (gs.net.subscribed) return null;
  const sub = gameSession()?.choice.subreddit ?? DEFAULT_SUB;
  const label = `Join r/${sub}`;
  const b = el('button', 'uc-link st-link st-join', label);
  b.type = 'button';
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    gs.sfxMap.uiTap();
    runAction(b, label, 'Joined!', () => gameSession()?.subscribe());
  });
  return b;
}

/**
 * The small Reddit link under the leaderboard: the score as flair (only with a scored throw today). It runs only on
 * its own tap.
 */
export function boardLinks(gs: GameScene): HTMLDivElement | null {
  const kids: HTMLButtonElement[] = [];
  const link = (label: string, done: string, call: () => Promise<ActionOutcome> | undefined): HTMLButtonElement => {
    const b = el('button', 'uc-link st-link', label);
    b.type = 'button';
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      gs.sfxMap.uiTap();
      runAction(b, label, done, call);
    });
    return b;
  };
  // Join sits in the board's header (joinLink); flair also on the result card's streak chip.
  if (gs.distances.length > 0 && canFlair())
    kids.push(link(gs.net.flairSet ? 'Update my flair' : 'Set my flair', 'Flair set!', () => gameSession()?.setFlair()));
  return kids.length > 0 ? el('div', 'st-links', ...kids) : null;
}
