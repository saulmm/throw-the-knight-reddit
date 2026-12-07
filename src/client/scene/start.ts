import * as Phaser from 'phaser';
import { claimKey } from './keyClaims';
import { getWebViewMode } from '@devvit/web/client';
import type { BoardRow, GameApi } from '../../shared/api';
import { countStreak, dateLabel } from '../../shared/days';
import type { FlierId, ThrowRecord } from '../../shared/sim/types';
import { createLocalApi } from '../api/local';
import { todayUtc } from '../day';
import { THROWS_PER_DAY } from '../tuning';
import type { GameScene } from './GameScene';
import { HAND, storeCount } from './shared';
import { pixelIcon } from './hud';
import { HANGER, openWardrobe } from './wardrobeEntry';
import { WARDROBE_ON } from '../../shared/wardrobe';
import { perfectAngleBand } from './arc';
import { DayStore, replaySetup } from '../dayStore';
import { boardLinks, hideResultCard, joinLink, showResultCard } from './result';
import { dayNo, gameSession } from './net';
import { drawDigits, drawTightInk, uiIcon } from './uiArt';
import type { HowTo } from './startHowTo';
import { howToModule } from './lazyModules';
import { everyDaySection, todayCard } from './todayCard';
import { replayTutorialButton } from './tutorial'; // today: the Today card and How to play's Every day
import { builderBadge } from './placeLines'; // place: "Your bomb launched N knights"
import startJson from '../../../assets/sprites/gba/start/start.json';
import startPng from '../../../assets/sprites/gba/start/start.png?url';
import './start.css';
import { group1 } from '../../shared/format';

/**
 * The start screen over the live aim scene, the leaderboard sheet, and the
 * how-to-play sheet. DOM in #hud, drawn with the start sheet (art/start),
 * the ui sheet, the knight sheets, and the digit glyphs.
 *
 * While the start screen is up the scene holds the aim (gs.held): the
 * castle, the commander, and the knight in the bucket idle, the sweep waits,
 * and taps on the scene do nothing. THROW lets go: the screen slides away in
 * about 300 ms and the crank starts turning.
 */

type Sheet = { frames: Record<string, { x: number; y: number; w: number; h: number }>; anims: Record<string, { frames: string[]; holds: number[] }>; points: Record<string, unknown> };
/** The start screen's largest UI zoom on a wide desktop window (start.ts zoom). */
const DESK_ZOOM_MAX = 1.6;
/** On a wide desktop the start screen's top block ends above this share of the height (start.ts zoom). */
const DESK_TOP_ROOM = 0.55;
/** A portrait tablet's top block ends above this share of the height (the catapult and the knight stay under it). */
const TABLET_TOP_ROOM = 0.45;
const SHEET = startJson as unknown as Sheet;
const KNIGHT_PNGS = import.meta.glob('../../../assets/sprites/gba/knight-*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const KNIGHT_JSONS = import.meta.glob('../../../assets/sprites/gba/knight-*.json', { eager: true, import: 'default' }) as Record<string, Sheet>;
const FRAME_URLS = import.meta.glob('../../../assets/sprites/gba/start/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** The one-line jokes under the logo, one per day in turn. */
export const TAGLINES = ['He volunteered. Probably.', 'He has been briefed. Loosely.', 'He signed the form. Unread.'];

/** Milliseconds: the start screen slides away, and the knight salutes, after THROW. */
const LEAVE_MS = 300;
const SALUTE_MS = 650;

// ------------------------------------------------------------ small DOM helpers
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls !== '') e.className = cls;
  e.append(...kids);
  return e;
}

function dpr(): number {
  return Math.max(1, Math.round(window.devicePixelRatio || 1));
}

const images = new Map<string, HTMLImageElement>();
function withImage(url: string, draw: (img: HTMLImageElement) => void): void {
  let img = images.get(url);
  if (img === undefined) {
    img = new Image();
    img.src = url;
    images.set(url, img);
  }
  const ready = img;
  if (ready.complete && ready.naturalWidth > 0) draw(ready);
  else ready.addEventListener('load', () => draw(ready), { once: true });
}

/** A rectangle of a sprite sheet as a canvas, `scale` CSS px per art pixel, nearest neighbour. */
function sprite(url: string, r: { x: number; y: number; w: number; h: number }, scale: number, cls: string): HTMLCanvasElement {
  const cv = el('canvas', `st-art ${cls}`);
  const k = scale * dpr();
  cv.width = r.w * k;
  cv.height = r.h * k;
  cv.style.width = `${r.w * scale}px`;
  cv.style.height = `${r.h * scale}px`;
  withImage(url, (img) => {
    const ctx = cv.getContext('2d');
    if (ctx === null) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, cv.width, cv.height);
  });
  return cv;
}

/** A frame of the start sheet. */
export function startIcon(anim: string, scale: number, frame = 0, cls = ''): HTMLCanvasElement {
  const key = SHEET.anims[anim]?.frames[frame] ?? '';
  const r = SHEET.frames[key];
  if (r === undefined) throw new Error(`no start frame ${anim}`);
  return sprite(startPng, r, scale, cls);
}

/** A knight's head (helmet and plume) from the seated frame. */
export function helmet(flier: FlierId, scale: number, cls = '', face = false): HTMLCanvasElement {
  const png = Object.entries(KNIGHT_PNGS).find(([p]) => p.endsWith(`/knight-${flier}.png`))?.[1];
  const json = Object.entries(KNIGHT_JSONS).find(([p]) => p.endsWith(`/knight-${flier}.json`))?.[1];
  const f = json?.frames['loaded-0'];
  if (png === undefined || f === undefined) throw new Error(`no knight sheet ${flier}`);
  // face: the helmet alone (13 x 13), to sit inside a round avatar ring.
  return sprite(png, face ? { x: f.x + 5, y: f.y, w: 13, h: 13 } : { x: f.x + 3, y: f.y, w: 18, h: 15 }, scale, cls);
}

export function frameUrl(name: string): string {
  const u = Object.entries(FRAME_URLS).find(([p]) => p.endsWith(`/${name}.png`))?.[1];
  if (u === undefined) throw new Error(`no start frame file ${name}`);
  return u;
}

/** The pointing glove of the first-throw hints (shared.ts HAND), as a canvas. */
function glove(scale: number): HTMLCanvasElement {
  const cv = el('canvas', 'st-art st-glove');
  const k = scale * dpr();
  const w = HAND[0]?.length ?? 0;
  cv.width = w * k;
  cv.height = HAND.length * k;
  cv.style.width = `${w * scale}px`;
  cv.style.height = `${HAND.length * scale}px`;
  const ctx = cv.getContext('2d');
  if (ctx !== null)
    HAND.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch === '.') return;
        ctx.fillStyle = ch === 'k' ? '#1b192e' : ch === 's' ? '#afb7c7' : '#ffffff';
        ctx.fillRect(x * k, y * k, k, k);
      })
    );
  return cv;
}

/** A number in the digit glyphs, recoloured to a ramp (or the glyphs' own cream). */
const NAVY = ['#323ba6', '#5584e0', '#99d4ff', '#e0faff'];
const RED = ['#731d48', '#b2243c', '#eb493b', '#ffa273'];
function digits(text: string, scale: number, cls = '', colours: readonly string[] | null = NAVY, size: 'small' | 'large' = 'small'): HTMLCanvasElement {
  const cv = el('canvas', `st-art st-digits ${cls}`);
  drawDigits(cv, text, size, scale, colours);
  return cv;
}

/**
 * A board number in tight solid ink (uiArt.ts drawTightInk): its digits 7/6 of the row's art `scale` (7 device px per
 * art px at 3x, 16 CSS px tall), the unit at 5/6, so "1,098.2m" is about as wide as the outlined digits it replaced
 * and the names keep their room (REVIEW-15 #10).
 */
const BOARD_DIGIT_K = 7 / 6;
const BOARD_UNIT_K = 5 / 6;
function boardNumber(text: string, scale: number, cls: string, unit = ''): HTMLCanvasElement {
  const cv = el('canvas', `st-art st-digits ${cls}`);
  drawTightInk(cv, text, scale * BOARD_DIGIT_K, unit, scale * BOARD_UNIT_K);
  return cv;
}

/** A pixel button: `kind` picks the 9-slice. Clicks never reach the scene. */
function button(cls: string, onTap: () => void, ...kids: (Node | string)[]): HTMLButtonElement {
  const b = el('button', `st-btn ${cls}`, ...kids);
  b.type = 'button';
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onTap();
  });
  return b;
}

/** A distance with one decimal, as the score shows it. */
function metres(d: number): string {
  return group1(d);
}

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

// ------------------------------------------------------------ the leaderboard data
/** A row, with its throw's record when the API sent one (for Watch). */
export type { BoardRow };
export type Board = { rows: BoardRow[]; me: BoardRow | null; players: number };

/**
 * The API the leaderboard reads: the session's chosen API (the server client,
 * the guest API, or the local fake), never fetch. The local fake when the
 * page has no session (a demo).
 */
let fallbackApi: GameApi | null = null;
export function boardApi(): GameApi {
  const s = gameSession();
  if (s !== null) return s.choice.api;
  fallbackApi ??= createLocalApi();
  return fallbackApi;
}

/** Ranks mean something only among all players: the local fake's "1 of 1" is not shown. */
function ranksAreReal(): boolean {
  return gameSession()?.scoresOnServer === true;
}

/** Sample rows for captures (?lb=sample in DEV): clearly made-up names. */
function sampleRows(): BoardRow[] {
  const names = ['sir_sample', 'lady_lorem', 'baron_ipsum', 'test_knight', 'dame_dolor', 'sir_amet', 'squire_dummy', 'count_mock', 'duke_stub', 'page_placeholder', 'sir_fake'];
  const fliers: FlierId[] = ['heavy', 'balanced', 'light'];
  return names.map((name, i) => ({
    rank: i + 1,
    name,
    distance: Math.round((1408.6 - i * 97.3 - i * i * 4.1) * 10) / 10,
    flier: fliers[i % 3] ?? 'balanced',
  }));
}

/** Today's board: the API's rows, with the player's own best from this device when the API does not know it. */
export async function loadBoard(gs: GameScene): Promise<Board> {
  const mode = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('lb') : null;
  let rows: BoardRow[] = [];
  let me: BoardRow | null = null;
  let players = 0;
  if (mode === 'sample') {
    rows = sampleRows().slice(0, 10);
    players = 1288;
  } else if (mode !== 'empty') {
    try {
      const r = await boardApi().leaderboard(gs.field.day);
      rows = r.rows;
      me = r.me ?? null;
      players = r.players;
    } catch {
      // No board: the screen hides the top badge and the sheet shows its empty state.
    }
  }
  const best = gs.day.best();
  if (me === null && best !== null && gs.demo === null) {
    const d = best.result.distance;
    const rank = 1 + rows.filter((r) => r.distance > d).length;
    me = { rank, name: 'you', distance: d, flier: best.record.flier, record: best.record, earlier: gs.day.scored.slice(0, best.index).map((t) => t.record) };
    if (mode === 'sample') me = { ...me, rank: 23 };
    if (rows.length < 10 && rank <= 10 && !rows.some((r) => r.name === 'you')) {
      rows = [...rows.slice(0, rank - 1), me, ...rows.slice(rank - 1).map((r) => ({ ...r, rank: r.rank + 1 }))].slice(0, 10);
      players = Math.max(players, rows.length);
    }
  }
  return { rows: rows.slice(0, 10), me, players };
}

/** The board's line when the player is its only row. */
function soloNote(): HTMLDivElement {
  const onServer = gameSession()?.scoresOnServer === true;
  return el(
    'div',
    'st-solo',
    el('p', '', onServer ? 'First knight today!' : 'Only you so far.'),
    el('p', 'st-quiet', onServer ? 'Your name sign stands on the field for every knight after you.' : 'Log in and your name sign stands on the field for every knight after you.')
  );
}

// ------------------------------------------------------------ the start screen
class StartUi {
  private readonly gs: GameScene;
  private readonly hud: HTMLElement;
  private root: HTMLDivElement | null = null;
  private sheet: HTMLDivElement | null = null;
  private board: Board | null = null;
  private topBadge: HTMLElement | null = null;
  private rankBadge: HTMLElement | null = null;
  private saluteAt = -1;
  private howTo: HowTo | null = null;
  /** Today's top 3 on tall phones, in the sky band between the badges and the castle. */
  private preview: HTMLDivElement | null = null;
  private readonly chip: HTMLButtonElement;
  private chipMode: 'board' | null = null;
  /** The "?" chip beside the trophy: How to play during the aim. */
  private readonly help: HTMLButtonElement;
  /** Opened from the feed splash's Launch: no second title screen, and the chips show from the first throw. */
  direct = false;

  constructor(gs: GameScene) {
    this.gs = gs;
    const hud = document.getElementById('hud');
    if (hud === null) throw new Error('missing #hud element');
    this.hud = hud;
    // The top-bar chip next to the sound button: Board during the aim.
    this.chip = button('icon st-chip', () => this.onChip());
    this.chip.hidden = true;
    this.help = button('icon st-chip st-help', () => this.openHowTo(), pixelIcon(HELP, '#2a2a7a', 2));
    this.help.querySelector('canvas')?.classList.add('icon-art');
    this.help.setAttribute('aria-label', 'How to play');
    this.help.hidden = true;
    hud.append(this.chip, this.help);
    gs.events.on(Phaser.Scenes.Events.POST_UPDATE, () => this.afterUpdate());
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('resize', () => this.fit());
  }

  /** CSS px per art pixel: 4 on a large desktop window, 3 on tall phones, 2 on small ones. */
  private scale(): number {
    if (window.innerHeight >= 860 && window.innerWidth >= 900) return 4;
    return window.innerHeight >= 800 && window.innerWidth >= 400 ? 3 : 2;
  }

  /**
   * The start screen's UI zoom on a wide landscape window (user, 2026-11-16: it read at phone size in the middle of
   * a huge scene): from 1 at about 1100 px wide up to DESK_ZOOM_MAX, held by the height so it always fits, and so the
   * top block (measured at zoom 1, `topBottom` px from the top) ends above DESK_TOP_ROOM of the height: the catapult's
   * bucket with the knight in it sits under that line. Phones keep 1. A portrait tablet (700 px wide or more, layout
   * audit 2026-11-23: phone-sized type in the top fifth of an 820x1180 screen) zooms by its width, its top block ending
   * above TABLET_TOP_ROOM of the height.
   */
  private zoom(topBottom: number): number {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w >= 700 && h >= 900 && w < h * 1.2) return Math.max(1, Math.min(DESK_ZOOM_MAX, w / 600, (h * TABLET_TOP_ROOM) / Math.max(1, topBottom)));
    if (w < 1100 || w < h * 1.2) return 1;
    return Math.max(1, Math.min(DESK_ZOOM_MAX, w / 1100, h / 620, (h * DESK_TOP_ROOM) / Math.max(1, topBottom)));
  }

  /**
   * Layout classes: st-short (under 720 px tall) puts the two small buttons
   * beside THROW as icon buttons, so the catapult stays in view above them;
   * st-big enlarges the type on a large desktop window.
   */
  private fit(): void {
    this.hud.style.setProperty('--st-k', `${this.scale()}px`);
    const r = this.root;
    // The top block's bottom at zoom 1 (measured with the zoom off for a moment), then the zoom for this window.
    this.hud.style.setProperty('--st-z', '1');
    const top = r?.querySelector<HTMLElement>('.st-top');
    const z = this.zoom(top?.getBoundingClientRect().bottom ?? 0);
    this.hud.style.setProperty('--st-z', z.toFixed(3));
    this.hud.style.setProperty('--st-za', (1 + (z - 1) * 0.5).toFixed(3));
    if (r === null) return;
    r.classList.toggle('st-short', window.innerHeight < 720);
    r.classList.toggle('st-big', this.scale() === 4);
  }

  show(): void {
    const gs = this.gs;
    if (this.root !== null) return;
    gs.held = true;
    gs.aimReadyAt = Infinity;
    this.hud.classList.add('st-holding');
    this.fit();
    const k = this.scale();
    const day = gs.field.day;
    const used = gs.distances.length;
    const best = used > 0 ? Math.max(...gs.distances) : 0;
    const first = gs.throwsSeen === 0;

    // Top: the day in a framed capital with the date, the logo, and the line.
    const cap = el('div', 'st-cap', el('span', 'st-cap-label', 'DAY'), digits(`${dayNo(gs, day)}`, k === 4 ? 3 : 2, 'st-cap-n', RED, 'large'));
    cap.style.borderImageSource = `url(${frameUrl('cap')})`;
    const dayBox = el('div', 'st-day', cap, el('span', 'st-date', dateLabel(day)));
    const logo = startIcon('logo', k + 1, 0, 'st-logo');
    const spark = startIcon('spark', k + 1, 0, 'st-spark');
    const sp = SHEET.points['logoSpark'] as [number, number];
    spark.style.left = `${(sp[0] - 2) * (k + 1)}px`;
    spark.style.top = `${(sp[1] - 3) * (k + 1)}px`;
    const title = el('div', 'st-title', logo, spark);
    const line = el('div', 'st-line', TAGLINES[dayNo(gs, day) % TAGLINES.length] ?? TAGLINES[0] ?? '');
    // What is different today (player feedback, 2026-11-16): the twist with its rule, the lands, and the guests.
    const route = todayCard(gs, k);

    // Stats: the best today, throws left, the streak, today's top (and the player's rank).
    const stats = el('div', 'st-stats');
    const badge = (...kids: (Node | string)[]): HTMLDivElement => {
      const b = el('div', 'st-badge', ...kids);
      b.style.borderImageSource = `url(${frameUrl('badge')})`;
      return b;
    };
    stats.append(used > 0 ? badge(uiIcon('star', k, 0, 'ui-art'), el('span', 'st-b-label', 'Best'), digits(`${metres(best)}m`, k)) : badge(el('span', 'st-b-label st-quiet', 'No throws yet')));
    const helmets = el('div', 'st-helmets');
    for (let i = 0; i < THROWS_PER_DAY; i++) helmets.append(helmet(gs.flier, k === 3 ? 2 : 1, i < used ? 'st-used' : ''));
    stats.append(badge(helmets, el('span', 'st-b-label', used >= THROWS_PER_DAY ? 'All used' : `${THROWS_PER_DAY - used} left`)));
    // The server's streak counts days played on any device; the device's count is the floor before init answers.
    const streak = Math.max(localStreak(), gs.net.start !== null ? gs.net.streak : 0);
    if (streak > 0) stats.append(badge(uiIcon('flame', k, 0, 'ui-art st-flame'), digits(`${streak}`, k, '', RED), el('span', 'st-b-label', streak === 1 ? 'day' : 'days')));
    this.topBadge = badge();
    this.topBadge.classList.add('st-hidden');
    this.rankBadge = badge();
    this.rankBadge.classList.add('st-hidden');
    stats.append(this.topBadge, this.rankBadge);

    // The main button and the two small ones.
    const label = used >= THROWS_PER_DAY ? 'PRACTICE' : used > 0 ? 'THROW AGAIN!' : 'THROW!';
    const go = button('st-throw', () => this.start(), helmet(gs.flier, Math.min(k, 3), 'st-throw-icon'), el('span', 'st-throw-label', label));
    if (first) go.classList.add('st-first');
    if (label.length > 8) go.classList.add('st-long');
    const lb = button('st-small st-lb-btn', () => this.openBoard(), startIcon('trophy', Math.min(k, 3), 0, 'st-icon'), el('span', 'st-small-label', 'Leaderboard'));
    const how = button('st-small st-how-btn', () => this.openHowTo(), startIcon('scroll', Math.min(k, 3), 0, 'st-icon'), el('span', 'st-small-label', 'How to play'));
    lb.setAttribute('aria-label', 'Leaderboard');
    how.setAttribute('aria-label', 'How to play');
    const actions = el('div', 'st-actions', lb, go, how);
    // The wardrobe: a small icon at the top beside sound and settings, with a dot after an unlock.
    const hangerArt = pixelIcon(HANGER, '#2a2a7a', 2);
    hangerArt.classList.add('icon-art');
    const wardrobe = button('icon st-wd-chip', () => openWardrobe(), hangerArt);
    wardrobe.setAttribute('aria-label', 'Wardrobe');
    if (gs.net.unseen.length > 0) wardrobe.append(el('i', 'st-wd-dot'));
    if (first) actions.append(el('div', 'st-hand', glove(k)));

    const built = builderBadge(gs);
    // Tall phones have a sky band between the badges and the castle: today's top 3 sits there (filled by refreshBoard).
    const tallPhone = window.innerHeight >= 780 && window.innerHeight / Math.max(1, window.innerWidth) >= 1.9;
    this.preview = tallPhone ? el('div', 'st-preview st-hidden') : null;
    const top = el('div', 'st-top', dayBox, title, line, route, stats, ...(built !== null ? [built] : []), ...(this.preview !== null ? [this.preview] : []));
    const root = el('div', 'st-root', el('div', 'st-shade'), top, actions, ...(WARDROBE_ON ? [wardrobe] : []));
    // The first load enters too, once the loader has gone (start.css pauses the entrance while #loader is in the page).
    if (gs.fx.reducedMotion) root.classList.add('st-still');
    this.hud.append(root);
    this.root = root;
    this.fit();
    void this.refreshBoard();
  }

  /** Reads the board for the badges (and keeps it for the sheet). */
  private async refreshBoard(): Promise<Board> {
    const b = await loadBoard(this.gs);
    this.board = b;
    const k = this.scale();
    if (this.preview !== null) {
      const p = this.preview;
      p.replaceChildren(el('div', 'st-preview-head', startIcon('trophy', 1, 0, 'st-icon'), el('span', '', 'Today')));
      if (b.rows.length === 0) p.append(el('div', 'st-preview-empty', 'Nobody yet. Be the first.'));
      for (const r of b.rows.slice(0, 3)) p.append(this.row(r, b.me !== null && r.rank === b.me.rank && r.name === b.me.name));
      p.classList.remove('st-hidden');
    }
    const top = b.rows[0];
    if (this.topBadge !== null && top !== undefined && top.name !== 'you') {
      this.topBadge.replaceChildren(startIcon('trophy', k === 3 ? 2 : 1, 0, 'st-icon'), el('span', 'st-b-label', 'Top'), digits(`${metres(top.distance)}m`, k), el('span', 'st-b-name', `u/${top.name}`));
      this.topBadge.classList.remove('st-hidden');
    }
    if (this.rankBadge !== null && b.me !== null && ranksAreReal()) {
      this.rankBadge.replaceChildren(el('span', 'st-b-label', 'You'), digits(`${b.me.rank}`, k, '', RED), el('span', 'st-b-label st-quiet', b.players > 1 ? `of ${b.players}` : 'today'));
      this.rankBadge.classList.remove('st-hidden');
    }
    return b;
  }

  /** THROW: the commander snaps to it, the screen slides away, the aim starts, the knight salutes. */
  start(): void {
    const gs = this.gs;
    const root = this.root;
    if (root === null || !gs.held) return;
    this.closeSheet(true);
    gs.sfxMap.uiTap();
    gs.bus.emit('startPressed', { throwsUsed: gs.distances.length, first: gs.throwsSeen === 0 });
    gs.held = false;
    for (const h of gs.helmets) h.setVisible(true);
    const quick = gs.fx.reducedMotion;
    gs.aimReadyAt = gs.time.now + (quick ? 0 : LEAVE_MS);
    this.saluteAt = quick ? -1 : gs.time.now;
    this.hud.classList.remove('st-holding');
    root.classList.add('st-out');
    this.root = null;
    setTimeout(() => root.remove(), quick ? 0 : LEAVE_MS + 40);
    // Practice after the day: the throw is practice from the start.
    if (gs.distances.length >= THROWS_PER_DAY && gs.phase.kind === 'result') gs.startThrow();
  }

  /** Whether the top bar shows the Board chip: while aiming, not on the very first throw. */
  private chipNow(): 'board' | null {
    const gs = this.gs;
    if (gs.demo !== null || this.root !== null || this.sheet !== null) return null;
    const k = gs.phase.kind;
    if (!gs.held && (gs.throwsSeen > 0 || this.direct) && (k === 'angle' || k === 'lock' || k === 'power')) return 'board';
    return null;
  }

  private updateChip(): void {
    const mode = this.chipNow();
    if (mode === this.chipMode) return;
    this.chipMode = mode;
    this.chip.hidden = mode === null;
    this.help.hidden = mode === null || !this.direct;
    if (mode === null) return;
    const art = startIcon('trophy', 2, 0, 'icon-art');
    this.chip.replaceChildren(art);
    this.chip.setAttribute('aria-label', 'Leaderboard');
  }

  private onChip(): void {
    if (this.chipMode === 'board') this.openBoard();
  }

  /** From the day's result card back to the start screen (PRACTICE on its button). */
  home(): void {
    const gs = this.gs;
    gs.sfxMap.uiTap();
    hideResultCard();
    gs.startThrow();
    this.show();
  }

  // ------------------------------------------------------------ the scene behind
  private afterUpdate(): void {
    const gs = this.gs;
    this.updateChip();
    // The very first throw is uncluttered: no flier choice (the wind flag hides in hudFlight.ts).
    this.hud.classList.toggle('st-first-throw', gs.throwsSeen === 0 && gs.demo === null);
    const tick = gs.time.now / (1000 / 60);
    // The aim HUD is not drawn under the start screen: its helmet counter and the HUD graphics left from the result card go too.
    if (gs.held) {
      for (const h of gs.helmets) h.setVisible(false);
      gs.ui.clear();
    }
    if (gs.held && gs.phase.kind === 'angle') {
      // The commander idles (breathing, blinking) instead of holding the crank still.
      gs.sMonk.setTexture(gs.art.texture('monk'), gs.art.frame('monk', 'idle', tick));
    }
    if (this.saluteAt >= 0) {
      const t = gs.time.now - this.saluteAt;
      if (t > SALUTE_MS || gs.phase.kind !== 'angle') {
        this.saluteAt = -1;
        gs.sMonk.setScale(gs.sMonk.scaleX);
        return;
      }
      // The commander snaps to it: a quick stretch up and settle over 200 ms, arms up for a beat.
      if (t < 220) {
        const s = Math.sin((t / 220) * Math.PI);
        gs.sMonk.setTexture(gs.art.texture('monk'), gs.art.index('monk', 'celebrate', 0));
        gs.sMonk.setScale(gs.sMonk.scaleX * (1 - 0.06 * s), gs.sMonk.scaleY * (1 + 0.1 * s));
      }
      // The knight in the bucket salutes (the comic frames share his box and centre).
      const sheet = `gags-${gs.flier}`;
      gs.sKnight.setTexture(gs.art.texture(sheet), gs.art.frame(sheet, 'salute', (t / 1000) * 60, false));
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (this.sheet !== null && e.key === 'Escape') {
      e.preventDefault();
      this.closeSheet();
      return;
    }
    if (this.sheet !== null && (e.key === ' ' || e.key === 'Enter')) {
      // A sheet over the aim: the key must not tap the aim behind it.
      e.stopImmediatePropagation();
      claimKey(e);
      return;
    }
    if (this.root === null) return;
    if (e.key === ' ' || e.key === 'Enter') {
      // Before the scene's own key handler: the same key must not also tap the aim (keyClaims.ts).
      e.preventDefault();
      e.stopImmediatePropagation();
      claimKey(e);
      if (!e.repeat) this.start();
    }
  }

  // ------------------------------------------------------------ sheets
  private openSheet(cls: string, title: Node[], body: Node[]): HTMLDivElement {
    this.closeSheet(true);
    const close = button('st-close', () => this.closeSheet(), startIcon('close', this.scale(), 0, 'st-icon'));
    close.setAttribute('aria-label', 'Close');
    const head = el('div', 'st-sheet-head', el('div', 'st-sheet-title', ...title), close);
    const panel = el('div', `st-sheet ${cls}`, head, ...body);
    if (this.scale() === 4) panel.classList.add('st-big');
    panel.style.borderImageSource = `url(${frameUrl('panel')})`;
    const back = el('div', 'st-backdrop');
    back.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.closeSheet();
    });
    const wrap = el('div', 'st-sheet-wrap', back, panel);
    if (this.gs.fx.reducedMotion) wrap.classList.add('st-still');
    this.hud.append(wrap);
    this.sheet = wrap;
    this.root?.classList.add('st-dim');
    return panel;
  }

  closeSheet(now = false): void {
    const s = this.sheet;
    if (s === null) return;
    this.sheet = null;
    this.howTo?.stop();
    this.howTo = null;
    this.root?.classList.remove('st-dim');
    if (now || this.gs.fx.reducedMotion) {
      s.remove();
      return;
    }
    s.classList.add('st-sheet-out');
    setTimeout(() => s.remove(), 220);
  }

  openBoard(): void {
    const gs = this.gs;
    gs.sfxMap.uiTap();
    gs.bus.emit('leaderboardOpened', { from: this.root !== null ? 'start' : 'result' });
    const k = this.scale();
    const list = el('div', 'st-board-list', el('div', 'st-loading', 'Counting knights...'));
    const pinned = el('div', 'st-pinned');
    const total = el('div', 'st-total');
    const links = boardLinks(gs); // result: join the subreddit, set my flair
    const panel = this.openSheet('st-board', [startIcon('trophy', k, 0, 'st-icon'), el('span', 'st-tab st-tab-on', 'Today')], [total, list, pinned, ...(links !== null ? [links] : [])]);
    // Join the subreddit, in the header beside the title (judge audit: under the list it was easy to miss).
    const join = joinLink(gs);
    if (join !== null) panel.querySelector('.st-sheet-title')?.after(join);
    const fill = (b: Board): void => {
      list.replaceChildren();
      total.replaceChildren();
      if (b.players > 0) total.append(el('span', '', 'Total players today'), digits(`${b.players}`, this.boardScale()));
      if (b.rows.length === 0) {
        list.append(
          el('div', 'st-empty', el('p', '', 'Nobody has thrown a knight today.'), el('p', '', 'Be the first.'), el('p', 'st-quiet', 'He is ready. He is not ready.')),
          button('st-throw st-throw-mini', () => this.throwFromSheet(), helmet(gs.flier, k, 'st-throw-icon'), el('span', 'st-throw-label', 'THROW!'))
        );
        return;
      }
      list.classList.toggle('st-no-watch', ![...b.rows, b.me].some((r) => r?.record !== undefined && r.record.day === gs.field.day));
      for (const r of b.rows) list.append(this.row(r, b.me !== null && r.rank === b.me.rank && r.name === b.me.name));
      // The player's own row outside the top 10 stays pinned under the list, never scrolled away.
      pinned.replaceChildren();
      if (b.me !== null && b.me.rank > 10) pinned.append(this.row(b.me, true));
      pinned.classList.toggle('st-no-watch', list.classList.contains('st-no-watch'));
      // Alone on the board (an early or quiet day): say what the player's throw does for the others, so the day
      // reads as shared, not single-player. Only true things: a scored throw on the server puts his sign on
      // everyone's field (signs.ts); a logged-out throw stays on the device.
      if (b.rows.length === 1 && b.me !== null && b.rows[0]?.name === b.me.name) list.append(soloNote());
    };
    if (this.board !== null) fill(this.board);
    void this.refreshBoard().then((b) => {
      if (this.sheet !== null && panel.isConnected) fill(b);
    });
  }

  /** Art scale of the board's rows: 3 on a large desktop window, 2 elsewhere (the medals, avatars, and digits agree). */
  private boardScale(): number {
    return this.scale() === 4 ? 3 : 2;
  }

  private row(r: BoardRow, mine: boolean): HTMLDivElement {
    const k = this.boardScale();
    // The rank and the distance in solid ink (REVIEW-15 #10: navy outlined digits on the grey rows smudged at phone size):
    // one dark fill, as the end card's numerals, packed tight so they can be larger in the same width.
    const place = r.rank <= 3 ? startIcon('medal', k, r.rank - 1, 'st-medal') : boardNumber(`${r.rank}`, k, 'st-rank');
    const name = r.name === 'you' ? 'You' : `u/${r.name}`;
    const kids: (Node | string)[] = [el('div', 'st-place', place), this.avatar(r), el('span', 'st-name', mine && r.name !== 'you' ? `${name} (you)` : name), boardNumber(metres(r.distance), k, 'st-dist', 'm')];
    const row = el('div', mine ? 'st-lrow st-mine' : 'st-lrow', ...kids);
    if (r.rank <= 3) row.classList.add(`st-top${r.rank}`);
    // Watch: only for rows that carry a real record of this day.
    const rec = r.record;
    if (rec !== undefined && rec.day === this.gs.field.day) {
      const w = button('st-watch', () => this.watch(r, rec), startIcon('play', k, 0, 'st-icon'));
      w.setAttribute('aria-label', `Watch ${r.name}`);
      row.append(w);
    } else row.append(el('span', 'st-watch-none'));
    return row;
  }

  /**
   * The round avatar slot at the start of a row: the player's snoovatar when
   * the row has an avatarUrl, the flier's helmet otherwise (and when the image
   * fails), under a pixel ring.
   */
  private avatar(r: BoardRow): HTMLDivElement {
    const slot = el('div', 'st-avatar');
    const url = (r as { avatarUrl?: unknown }).avatarUrl;
    const fallback = (): void => {
      slot.prepend(helmet(r.flier, this.boardScale(), 'st-row-helmet', true));
    };
    if (typeof url === 'string' && /^https:\/\//.test(url)) {
      const img = el('img', 'st-avatar-img');
      img.alt = '';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => {
        img.remove();
        fallback();
      }, { once: true });
      img.src = url;
      slot.append(img);
    } else fallback();
    slot.append(startIcon('ring', this.boardScale(), 0, 'st-ring'));
    return slot;
  }

  /**
   * Watch: the demo runner plays the row's throw in this scene as the server
   * scored it: on that throw's own field (throwField by its index in its
   * player's day) over the craters of that player's earlier throws
   * (BoardRow.earlier), never the watcher's. The watch card's Back restores
   * the player's day and returns to where the sheet opened: the start screen
   * or the result card.
   */
  private watch(r: BoardRow, rec: ThrowRecord): void {
    const gs = this.gs;
    const fromStart = this.root !== null;
    gs.sfxMap.uiTap();
    this.closeSheet(true);
    if (fromStart) this.dismiss();
    else hideResultCard();
    // The watched throw never touches the player's day: a throwaway store, and practice so nothing is scored or sent.
    const saved = { flier: gs.flier, craters: gs.dayCraters, seen: gs.throwsSeen, day: gs.day, practice: gs.practice, index: gs.watchIndex, streak: { ...gs.pStreak }, announced: new Set(gs.announced) };
    // The store stays empty (no ghost, no flags of the watched player's other throws); their effect on the best throw
    // is its index and craters.
    const setup = replaySetup(gs.baseField, r.earlier ?? []);
    gs.day = new DayStore(gs.baseField, false, (field, f) => perfectAngleBand(field, f));
    gs.watchIndex = setup.index;
    gs.held = false;
    for (const h of gs.helmets) h.setVisible(true);
    gs.demo = { record: rec };
    gs.flier = rec.flier;
    gs.dayCraters = setup.craters;
    gs.watch = {
      name: r.name === 'you' ? (gs.net.start?.init.user.name ?? 'you') : r.name,
      distance: r.distance,
      todayUrl: null,
      own: r.name === 'you' || (gs.net.start?.init.user.name !== undefined && r.name === gs.net.start.init.user.name),
      back: () => {
        gs.demo = null;
        gs.watch = null;
        gs.watchIndex = saved.index;
        gs.flier = saved.flier;
        gs.dayCraters = saved.craters;
        gs.throwsSeen = saved.seen;
        gs.day = saved.day;
        gs.practice = saved.practice;
        // The watched throw's stop counted as a practice throw and announced its zones: neither is the player's.
        Object.assign(gs.pStreak, saved.streak);
        gs.announced = saved.announced;
        storeCount('moe:throws', saved.seen);
        gs.findBand();
        if (fromStart || gs.distances.length < THROWS_PER_DAY) {
          gs.startThrow();
          this.show();
        } else {
          gs.startThrow();
          gs.phase = { kind: 'result' };
          showResultCard(gs);
        }
      },
    };
    gs.watchAgain();
    gs.practice = true; // after watchAgain: prepareThrow sets it from the day
  }

  /** Removes the start screen at once (a watch starts from it). */
  private dismiss(): void {
    this.root?.remove();
    this.root = null;
    this.hud.classList.remove('st-holding');
  }

  private throwFromSheet(): void {
    if (this.root !== null) this.start();
    else this.closeSheet();
  }

  openHowTo(): void {
    const gs = this.gs;
    gs.sfxMap.uiTap();
    gs.bus.emit('howToOpened', { from: this.root !== null ? 'start' : 'result' });
    const k = this.scale();
    const strip = el('div', 'st-how-strip');
    this.openSheet('st-how', [startIcon('scroll', k, 0, 'st-icon'), el('span', 'st-tab st-tab-on', 'How to play')], [strip]);
    // The panels' module loads in idle time after the first frame (lazyModules.ts): a tap before that fills the
    // sheet once it is in, if the sheet is still open.
    const fill = (m: typeof import('./startHowTo')): void => {
      if (this.sheet?.contains(strip) !== true) return;
      this.howTo = new m.HowTo(strip, gs.keyboard, gs.fx.reducedMotion, gs.flier);
      // today and tutorial: the daily rules with today's card, and a small Replay tutorial (it starts from the start screen).
      strip.append(
        everyDaySection(gs, k),
        replayTutorialButton(() => {
          this.closeSheet(true);
          if (this.root !== null) this.start();
        })
      );
    };
    const m = howToModule.get();
    if (m !== null) fill(m);
    else void howToModule.load().then(fill, () => undefined);
  }
}

/** A question mark for the How to play chip. */
const HELP = ['.####.', '##..##', '....##', '...##.', '..##..', '..##..', '......', '..##..'];

let ui: StartUi | null = null;

/**
 * Creates the start module. The start screen shows at load unless a demo
 * plays or the day's throws are done (the result card is the landing
 * screen then; its Leaderboard button opens the sheet here).
 */
export function installStart(gs: GameScene): void {
  ui = new StartUi(gs);
  const params = new URLSearchParams(window.location.search);
  if (gs.demo !== null || params.has('nostart')) return;
  if (gs.phase.kind === 'result') return;
  // From the splash's Launch (Reddit's expanded view, or ?from=splash here): straight to the aim. The start screen
  // stays for a direct open, the result card's home button, and a day with all throws spent (the result card then).
  if (openedFromSplash(params)) {
    ui.direct = true;
    return;
  }
  ui.show();
}

/** The splash opens the game with requestExpandedMode: inside Reddit, an expanded web view came from its Launch. */
function openedFromSplash(params: URLSearchParams): boolean {
  if (params.get('from') === 'splash') return true;
  if (gameSession()?.choice.inReddit !== true) return false;
  try {
    return getWebViewMode() === 'expanded';
  } catch {
    return false;
  }
}

/** The leaderboard sheet, from anywhere (the result card's button). */
export function openLeaderboard(): void {
  ui?.openBoard();
}
