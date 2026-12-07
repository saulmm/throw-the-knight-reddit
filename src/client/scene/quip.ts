/**
 * The commander's remark (delights: "the world notices the knight"): a short speech bubble over the commander as the
 * aim opens, about the throw before. Presentation only, words from fixed lists, never free text.
 *
 * - After a throw: a record, a new best today, the last scored throw next, a throw with no BOOST tap, a dud, or a
 *   middling throw each have a few lines; the throw number and the day pick one, so two throws rarely repeat.
 *   Practice gets a remark only for a best or a dud (unlimited practice must not nag).
 * - The day's first aim on this device: the streak ("3 days in a row!") or yesterday's best to beat.
 * It shows once the camera is back at the catapult, holds BUBBLE_MS, and goes on the angle lock (the tap still locks
 * as usual). No taps on it. Reduced motion: no pop, it just appears and goes.
 *
 * Dev: `?quip=<category>` forces that category on every aim (record, best, last, tip, dud, meh, near, streak,
 * yesterday); `window.__quip.state()`.
 */
import { THROWS_PER_DAY } from '../tuning';
import type { GameScene } from './GameScene';
import './quip.css';

type Cat = 'record' | 'best' | 'last' | 'tip' | 'dud' | 'meh' | 'near' | 'good' | 'streak' | 'yesterday';

/** The lines. {n} is a number filled in (the streak, or yesterday's best in metres). */
/** The tips on a keyboard or a desktop pointer: the key, not a tap. */
const KEY_TIPS: readonly string[] = ['Press SPACE as he falls!', 'Use the boosts! SPACE, SPACE!', 'He has boosts. SPACE!'];

const LINES: Record<Cat, readonly string[]> = {
  record: ['A RECORD! I need to sit down.', 'Record! Tell the whole castle!', 'History! I saw it!'],
  best: ['Again! Again!', 'Now THAT is a throw!', 'Ha! Do it once more!', 'The crowd goes wild!'],
  last: ['Last one. Make it count!', 'Final throw. No pressure!', 'Last throw. Give it all!'],
  tip: ['Tap BOOST as he falls!', 'Use the boosts! Tap, tap!', 'He has boosts. Tap!'],
  dud: ['Was that the wind?', 'He is fine. Probably.', 'I blinked. Was that it?', 'A warm-up. Surely.'],
  meh: ['Not bad. Not great.', 'Again, with feeling!', 'More oomph next time!', 'Hmm. The hammer is fine.'],
  near: ['So close to your best!', 'Almost! Once more.', 'Nearly your best!'],
  good: ['Nice arc, sir knight!', 'Good one! Keep going.', 'Lovely flight!'],
  streak: ['{n} days in a row! Hello!', 'Day {n} in a row! Ready?', '{n} days running. Hero!'],
  yesterday: ['Yesterday: {n} m. Beat it!', 'Beat yesterday: {n} m!'],
};

/** On screen this long (ms) unless the angle lock comes first. */
const BUBBLE_MS = 2800;
const FADE_MS = 220;
const KEY = 'moe:quipDay';
/** A throw this long (m) or more is "good"; shorter than DUD_UNDER is a dud; within NEAR of the best is "near". */
const GOOD_FROM = 500;
const DUD_UNDER = 100;
const NEAR = 0.1;

/** A small stable hash of a string (FNV-1a), to pick a line. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** The pure choice after a throw (exported for the test): the category, or null for no remark. */
export function quipAfter(o: {
  distance: number;
  practice: boolean;
  /** The best of the earlier throws it is measured against (0 with none). */
  bestBefore: number;
  newRecord: boolean;
  /** Scored throws done so far, this one included. */
  scored: number;
  /** He tapped BOOST at least once on this throw. */
  tapped: boolean;
  firstEver: boolean;
}): Cat | null {
  if (o.firstEver) return null;
  const best = o.bestBefore > 0 && o.distance > o.bestBefore + 0.05;
  if (o.newRecord && !o.practice) return 'record';
  if (best) return 'best';
  if (o.practice) return o.distance < DUD_UNDER ? 'dud' : null;
  if (o.scored >= THROWS_PER_DAY) return null;
  if (o.scored === THROWS_PER_DAY - 1) return 'last';
  if (!o.tapped) return 'tip';
  if (o.distance < DUD_UNDER) return 'dud';
  if (o.bestBefore > 0 && o.distance >= o.bestBefore * (1 - NEAR)) return 'near';
  return o.distance >= GOOD_FROM ? 'good' : 'meh';
}

/** The line for a category, picked by the day and a salt; {n} filled in. */
export function quipLine(cat: Cat, day: string, salt: number, n = 0, keys = false): string {
  const list = keys && cat === 'tip' ? KEY_TIPS : LINES[cat];
  const line = list[hash(`${day}|${cat}|${salt}`) % list.length] ?? list[0] ?? '';
  return line.replace('{n}', Math.round(n).toLocaleString('en-US'));
}

let pending: { cat: Cat; n: number; salt: number } | null = null;
let bubble: HTMLDivElement | null = null;
let shownAt = 0;
/** The day's first-aim remark was already used on this page. */
let greeted = '';

function devCat(): Cat | null {
  if (!import.meta.env.DEV) return null;
  const q = new URLSearchParams(window.location.search).get('quip');
  return q !== null && q in LINES ? (q as Cat) : null;
}

function storedDay(): string {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

function hide(gs: GameScene): void {
  const b = bubble;
  if (b === null) return;
  bubble = null;
  if (gs.fx.reducedMotion) return void b.remove();
  b.classList.add('cq-out');
  setTimeout(() => b.remove(), FADE_MS);
}

/** Over the commander's head, its tail at his helmet; always inside the screen with a 10 px margin. */
function place(gs: GameScene, b: HTMLDivElement): void {
  const cv = gs.canvasRect();
  const k = cv.width / Math.max(1, gs.scale.width);
  const m = gs.sMonk.getBounds();
  const cx = m.centerX * k;
  const top = m.top * k;
  // The text never changes while shown: its size is read once (a read each frame after last frame's writes forced
  // a layout per frame), and the style is written only when a rounded value moves.
  if (size === null) size = { w: b.offsetWidth, h: b.offsetHeight };
  const { w, h } = size;
  const x = Math.round(Math.max(10, Math.min(cv.width - w - 10, cx - w * 0.3)));
  const y = Math.round(Math.max(10, top - h + 2));
  const tail = Math.round(Math.max(12, Math.min(w - 12, cx - x)));
  if (x === placed.x && y === placed.y && tail === placed.tail) return;
  placed.x = x;
  placed.y = y;
  placed.tail = tail;
  b.style.left = `${x}px`;
  b.style.top = `${y}px`;
  b.style.setProperty('--tail', `${tail}px`);
}

/** The shown bubble's size (read once) and its last written place. */
let size: { w: number; h: number } | null = null;
const placed = { x: NaN, y: NaN, tail: NaN };

/** Wires the remark to the scene's events (GameScene.create). */
export function installQuip(gs: GameScene): void {
  gs.bus.on('throwEnded', (e) => {
    const p = gs.phase;
    const others = e.practice ? gs.distances : gs.distances.slice(0, -1);
    const bestBefore = Math.max(0, ...others, ...(e.practice ? gs.day.practiceDistances.slice(0, -1) : []));
    const tapped = (p.kind === 'flight' || p.kind === 'landed') && p.runner.tapped;
    const cat = quipAfter({ distance: e.distance, practice: e.practice, bestBefore, newRecord: e.newRecord, scored: gs.distances.length, tapped, firstEver: gs.firstEver });
    pending = cat === null ? null : { cat, n: 0, salt: gs.distances.length * 7 + gs.day.practiceDistances.length };
  });
  if (import.meta.env.DEV)
    (window as unknown as { __quip: unknown }).__quip = {
      state: () => ({ text: bubble?.textContent ?? null, box: bubble === null ? null : [bubble.offsetLeft, bubble.offsetTop, bubble.offsetWidth, bubble.offsetHeight] }),
    };
}

/** Each frame (GameScene): shows the remark once the aim is ready, keeps it over the commander, and hides it. */
export function updateQuip(gs: GameScene): void {
  const p = gs.phase.kind;
  if (bubble !== null) {
    if (p !== 'angle' || performance.now() - shownAt > BUBBLE_MS) hide(gs);
    else place(gs, bubble);
    return;
  }
  if (p !== 'angle' || gs.held || gs.demo !== null || gs.watch !== null || gs.time.now < gs.aimReadyAt) return;
  const day = gs.field.day;
  const forced = devCat();
  // The day's first aim on this device: the streak, else yesterday's best (none on a first throw ever: the tutorial).
  if (pending === null && greeted !== day && gs.throwsSeen > 0 && gs.distances.length === 0 && storedDay() !== day) {
    greeted = day;
    const streak = gs.net.start !== null ? gs.net.streak : 0;
    if (streak >= 2) pending = { cat: 'streak', n: streak, salt: streak };
    else if (gs.yesterdayBest > 0) pending = { cat: 'yesterday', n: gs.yesterdayBest, salt: 0 };
  }
  greeted = day;
  if (forced !== null) pending = { cat: forced, n: forced === 'streak' ? 3 : 1204.6, salt: gs.distances.length };
  const q = pending;
  pending = null;
  if (q === null) return;
  try {
    localStorage.setItem(KEY, day);
  } catch {
    // No storage: the greeting may come again on a later visit today, which does no harm.
  }
  const hud = document.getElementById('hud');
  if (hud === null) return;
  const b = document.createElement('div');
  b.className = gs.fx.reducedMotion ? 'cq cq-still' : 'cq';
  b.setAttribute('role', 'status');
  b.textContent = quipLine(q.cat, day, q.salt, q.n, gs.keyboard);
  hud.append(b);
  bubble = b;
  gs.sfxMap.quip();
  shownAt = performance.now();
  size = null;
  placed.x = NaN;
  place(gs, b);
}
