/**
 * Watch mode's own HUD (user, 2026-12-07: "replay options and clear indicators is a replay"). While a board row's
 * throw plays (gs.watch):
 *  - a badge top left, where the day's throw helmets sit in play: a play triangle, REPLAY, and whose throw it is;
 *  - a thin gold frame round the view, still (no flashing);
 *  - a bar low in the thumb zone, in the BOOST button's place (the button is hidden: the watcher has no control):
 *    Back (leave at once), Speed (1x / 2x) and Skip (the stop and the watch card at once).
 * Escape leaves too (flight.ts onKey). The watch card at the end keeps Back and Watch again (result.ts).
 */
import Phaser from 'phaser';
import type { GameScene } from './GameScene';
import { pixelIcon } from './hud';
import './replayUi.css';

/** The playback speeds, in the order the Speed button steps through them. */
export const REPLAY_SPEEDS = [1, 2] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

/** The speed after `s` on a Speed tap (the last wraps to the first). */
export function nextSpeed(s: ReplaySpeed): ReplaySpeed {
  return REPLAY_SPEEDS[(REPLAY_SPEEDS.indexOf(s) + 1) % REPLAY_SPEEDS.length] ?? 1;
}

/** The Speed button's text: the speed playing now. */
export function speedLabel(s: ReplaySpeed): string {
  return `${s}x`;
}

/** Whose throw the badge names: "You" for the player's own row, else u/name. */
export function replayWho(name: string, own: boolean): string {
  return own || name === 'you' ? 'You' : `u/${name}`;
}

/** The badge as one line (its accessible name). */
export function replayLabel(name: string, own: boolean): string {
  return `REPLAY · ${replayWho(name, own)}`;
}

/** What the bar offers in a phase: nothing at the card (it has its own buttons); Back only with a way back. */
export function replayOptions(phase: string, canLeave: boolean): { bar: boolean; back: boolean; speed: boolean; skip: boolean } {
  const bar = phase === 'fire' || phase === 'flight' || phase === 'landed';
  const live = phase === 'fire' || phase === 'flight';
  return { bar, back: bar && canLeave, speed: bar && live, skip: bar && live };
}

/** How long the playback speed takes to ease to a new value (ms): time-scale changes ease, never step. */
const SPEED_EASE_MS = 260;

/** The next eased speed toward `want` after `dtMs`; at once with reduced motion. */
export function easeSpeed(now: number, want: number, dtMs: number, reduced: boolean): number {
  if (reduced) return want;
  const k = 1 - Math.exp(-dtMs / (SPEED_EASE_MS / 3));
  const next = now + (want - now) * k;
  return Math.abs(want - next) < 0.01 ? want : next;
}

const PLAY = ['#.....', '###...', '#####.', '######', '#####.', '###...', '#.....'];
const CLOSE = ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'];
const FAST = ['#..#..', '##.##.', '######', '##.##.', '#..#..'];
const TO_END = ['#..#.#', '##.###', '######', '##.###', '#..#.#'];
const INK = '#2a2a7a';

type State = { want: ReplaySpeed; now: number; skip: boolean; leaving: boolean };
const states = new WeakMap<GameScene, State>();
function stateOf(gs: GameScene): State {
  let s = states.get(gs);
  if (s === undefined) states.set(gs, (s = { want: 1, now: 1, skip: false, leaving: false }));
  return s;
}

/** The flight's time factor in watch mode this frame (1 outside it), eased toward the chosen speed. */
export function replayPace(gs: GameScene, dtSeconds: number): number {
  const s = stateOf(gs);
  if (gs.watch === null) {
    s.want = 1;
    s.now = 1;
    return 1;
  }
  s.now = easeSpeed(s.now, s.want, dtSeconds * 1000, gs.fx.reducedMotion);
  return s.now;
}

/** Whether Skip was asked for since the last call (the flight step takes it once). */
export function takeReplaySkip(gs: GameScene): boolean {
  const s = stateOf(gs);
  const skip = s.skip && gs.watch !== null;
  s.skip = false;
  return skip;
}

/** Skip: the flight step finishes the throw on its next frame (also from the hammer fall, once he has left). */
export function skipReplay(gs: GameScene): void {
  if (gs.watch === null) return;
  const k = gs.phase.kind;
  if (k === 'landed') return void gs.afterLanding();
  if (k !== 'fire' && k !== 'flight') return;
  stateOf(gs).skip = true;
}

/**
 * Leaves the watched throw at once, from any point of it: the watch card (if up) goes, and the watch's own `back`
 * restores the player's day and returns to where the board was opened. Nothing without a way back (a shared-throw post).
 */
export function leaveReplay(gs: GameScene): boolean {
  const w = gs.watch;
  if (w?.back === undefined) return false;
  const s = stateOf(gs);
  if (s.leaving) return true;
  s.skip = false;
  const root = document.getElementById('hud');
  root?.querySelector('.uc-watch')?.remove();
  root?.querySelector('.uc-shade')?.remove();
  gs.sfxMap.uiTap();
  const back = w.back;
  const go = (): void => {
    s.leaving = false;
    s.want = 1;
    s.now = 1;
    if (gs.watch === w) back();
  };
  if (gs.phase.kind === 'result') go();
  else {
    // Mid-throw: one frame as the card's phase first, as at the throw's own end. That frame puts away the flight's
    // HUD (the readout, the edge and sky markers, the gauge), which the start screen that may come next never draws.
    s.leaving = true;
    gs.phase = { kind: 'result' };
    gs.events.once(Phaser.Scenes.Events.POST_UPDATE, go);
  }
  return true;
}

function barButton(cls: string, label: string, onTap: () => void, ...kids: (Node | string)[]): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `rp-btn ${cls}`;
  b.setAttribute('aria-label', label);
  b.append(...kids);
  // The scene's tap listener is on the canvas; a bar press never reaches it.
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    // The mouse leaves no focus on it: Space and Enter stay the game's keys (noFocus.ts), Escape leaves.
    if (e.detail > 0) b.blur();
    onTap();
  });
  return b;
}

function span(cls: string, text: string): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = cls;
  s.textContent = text;
  return s;
}

export function installReplayUi(gs: GameScene): void {
  const root = document.getElementById('hud');
  if (root === null) return;
  const who = span('rp-who', '');
  const badge = document.createElement('div');
  badge.className = 'rp-badge';
  badge.setAttribute('role', 'status');
  badge.append(pixelIcon(PLAY, '#fffae6', 2), span('rp-word', 'REPLAY'), who);
  const frame = document.createElement('div');
  frame.className = 'rp-frame';
  const speedText = span('rp-speed-text', speedLabel(1));
  const back = barButton('rp-back', 'Leave the replay', () => leaveReplay(gs), pixelIcon(CLOSE, INK, 2), span('rp-label', 'Back'));
  const speed = barButton(
    'rp-speed',
    'Playback speed',
    () => {
      const s = stateOf(gs);
      s.want = nextSpeed(s.want);
      gs.sfxMap.uiTap();
    },
    pixelIcon(FAST, INK, 2),
    speedText
  );
  const skip = barButton(
    'rp-skip',
    'Skip to the end',
    () => {
      gs.sfxMap.uiTap();
      skipReplay(gs);
    },
    span('rp-label', 'Skip'),
    pixelIcon(TO_END, INK, 2)
  );
  const bar = document.createElement('div');
  bar.className = 'rp-bar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Replay controls');
  bar.append(back, speed, skip);
  badge.hidden = frame.hidden = bar.hidden = true;
  root.append(frame, badge, bar);

  let shownWho = '';
  let shownSpeed: ReplaySpeed = 1;
  gs.events.on(Phaser.Scenes.Events.POST_UPDATE, () => {
    const w = gs.watch;
    const on = w !== null;
    root.classList.toggle('rp-on', on);
    badge.hidden = frame.hidden = !on;
    if (w === null) {
      bar.hidden = true;
      return;
    }
    const text = replayWho(w.name, w.own === true);
    if (text !== shownWho) {
      shownWho = text;
      who.textContent = text;
      badge.setAttribute('aria-label', replayLabel(w.name, w.own === true));
    }
    const o = replayOptions(gs.phase.kind, w.back !== undefined);
    // The badge and the frame go with the bar on the frame that leaves.
    badge.hidden = frame.hidden = stateOf(gs).leaving;
    bar.hidden = !o.bar;
    back.hidden = !o.back;
    speed.disabled = !o.speed;
    skip.disabled = !o.skip;
    const s = stateOf(gs).want;
    if (s !== shownSpeed) {
      shownSpeed = s;
      speedText.textContent = speedLabel(s);
      speed.classList.toggle('rp-fast', s !== 1);
      speed.setAttribute('aria-pressed', s !== 1 ? 'true' : 'false');
    }
  });
}
