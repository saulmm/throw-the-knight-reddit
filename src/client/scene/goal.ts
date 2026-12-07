/**
 * One goal for each throw after the first (gameplay review 1, G1-8): the nearest mark beyond the player's best today,
 * another player's flag or the next zone gate. The aim screen shows one line ("Next: 412 m" with a flag icon and
 * the name under it, or "Next: 450 m" with a gate icon), and the field marks the same flag or gate with a gold NEXT tag. Passing it in
 * flight flips the tag to PASSED! with a chime. Presentation only.
 *
 * A goal stays in reach (review 6, R6-8): never more than 1.5 times today's best away, or 400 m past it, whichever is
 * smaller. With no flag or gate in reach, the next 100 m flag is the goal ("Next: 2,000 m").
 *
 * Dev: `window.__goal.state()`, `window.__goal.onScreen()`.
 */
import * as Phaser from 'phaser';
import { LAUNCH } from '../../shared/sim/tuning';
import { dayZones } from '../../shared/sim/zones';
import type { GameScene } from './GameScene';
import { tagText } from './tags';
import { recordHolds, smallLane } from './hudStack';
import { metresText } from './hudFlight';

import { pickGoal, type Goal } from './goalPick';

export type { Goal };

/** The field tag's height over the ground (world texels): over a flag's name tag, over a gate's banner, over a 100 m flag. */
const TAG_UP = { flag: 44, gate: 58, mark: 44 } as const;
/** PASSED! shows this long (ms). */
const PASSED_MS = 1400;

let line: HTMLDivElement | null = null;
let tag: Phaser.GameObjects.Text | null = null;
let passedAt = -1e9;
let passedKey = '';
let lastOnScreen = false;

/** The nearest flag or gate beyond today's best, or null on the first throw, in demos and on watch posts. */
export function nextGoal(gs: GameScene): Goal | null {
  if (gs.demo !== null || gs.watch !== null || gs.distances.length === 0) return null;
  return pickGoal(
    Math.max(...gs.distances),
    gs.net.others.map((o) => ({ name: tagText(o.name), dist: o.distance })),
    dayZones(gs.field.day, gs.field.length).map((z) => ({ name: z.name, dist: z.startM }))
  );
}

/** Hand-typed icons for the aim line: a zone gate (two posts under a banner) and a player's flag. */
const GATE_ICON = ['#########', '##.....##', '#########', '.#.....#.', '.#.....#.', '.#.....#.', '.#.....#.', '##.....##'];
const FLAG_ICON = ['#####...', '#######.', '######..', '#.......', '#.......', '#.......', '#.......', '##......'];

/** The line's words: the metres always whole (REVIEW-11 #8: "gate to The Edge o..." was cut at 375 px). */
function goalText(g: Goal): string {
  return `Next: ${metresText(g.dist)}`;
}

/** The icon's pixels on a small canvas in the line's ink. */
function goalIcon(rows: readonly string[]): HTMLCanvasElement {
  const cell = 2;
  const cv = document.createElement('canvas');
  cv.className = 'goal-icon';
  cv.width = (rows[0]?.length ?? 0) * cell;
  cv.height = rows.length * cell;
  const ctx = cv.getContext('2d');
  if (ctx !== null) {
    ctx.fillStyle = '#2a2a7a';
    rows.forEach((r, y) => [...r].forEach((ch, x) => ch === '#' && ctx.fillRect(x * cell, y * cell, cell, cell)));
  }
  return cv;
}

/**
 * The aim line: shown on the aim screen only, under the start screen never. Call each frame. "Next: 1,000 m" and an
 * icon (a gate, or a flag with its owner's name under it in smaller type): nothing in it is ever cut off.
 */
export function updateGoalLine(gs: GameScene, goal: Goal | null): void {
  if (line === null || !line.isConnected) {
    const hud = document.getElementById('hud');
    if (hud === null) return;
    line = document.createElement('div');
    line.className = 'goal-line';
    line.hidden = true;
    hud.append(line);
  }
  const k = gs.phase.kind;
  const aim = k === 'angle' || k === 'lock' || k === 'power';
  const show = aim && !gs.held && goal !== null;
  if (show && goal !== null) {
    const key = `${goal.kind}|${goal.dist}|${goal.kind === 'mark' ? '' : goal.name}`;
    if (line.dataset['key'] !== key) {
      line.dataset['key'] = key;
      const words = document.createElement('span');
      words.className = 'goal-words';
      words.textContent = goalText(goal);
      const head = document.createElement('span');
      head.className = 'goal-head';
      head.append(words);
      if (goal.kind !== 'mark') head.append(goalIcon(goal.kind === 'gate' ? GATE_ICON : FLAG_ICON));
      const kids: HTMLElement[] = [head];
      if (goal.kind === 'flag') {
        const name = document.createElement('span');
        name.className = 'goal-name';
        name.textContent = goal.name;
        kids.push(name);
      }
      line.replaceChildren(...kids);
      line.setAttribute('aria-label', goal.kind === 'gate' ? `${goalText(goal)}, gate to ${goal.name}` : goal.kind === 'flag' ? `${goalText(goal)}, ${goal.name}` : goalText(goal));
    }
    line.dataset['kind'] = goal.kind;
  }
  if (line.hidden === show) line.hidden = !show;
}

/** The field's NEXT tag over the goal's flag or gate, and PASSED! as he goes by. Call each frame after the tags. */
export function drawGoalTag(gs: GameScene, goal: Goal | null, shake: { x: number; y: number }): void {
  if (tag === null || tag.scene !== gs) {
    tag = gs.add
      .text(0, 0, '', { fontFamily: '"Pixelify Sans", monospace', fontSize: '24px', fontStyle: '700', color: '#fac832', stroke: '#1b192e', strokeThickness: 6 })
      .setOrigin(0.5, 1)
      .setDepth(1.19)
      .setVisible(false);
  }
  lastOnScreen = false;
  const p = gs.phase;
  if (goal === null || (p.kind !== 'angle' && p.kind !== 'lock' && p.kind !== 'power' && p.kind !== 'fire' && p.kind !== 'flight')) {
    tag.setVisible(false);
    return;
  }
  const key = `${gs.field.day}|${goal.kind}|${goal.dist}`;
  const wx = LAUNCH.x + goal.dist;
  if (p.kind === 'flight' && p.runner.state.x >= wx && passedKey !== key) {
    passedKey = key;
    passedAt = gs.time.now;
    gs.sfxMap.sfx.play('star', { combo: 8 });
  }
  const passing = passedKey === key && gs.time.now - passedAt < PASSED_MS;
  if (passedKey === key && !passing) {
    tag.setVisible(false);
    return;
  }
  const c = gs.camera;
  const T = gs.worldT();
  // PASSED! rides over his head while the mark slides out behind him.
  const kb = gs.sKnight.getBounds();
  // The record celebration wins (REVIEW-14 #3: PASSED! on the zone title and the readout under NEW BEST!): the tag
  // stays away while a record ribbon holds the lane.
  if (passing && recordHolds(gs)) {
    // Gone for good: it never comes up late, once the ribbon folds.
    passedAt = -1e9;
    tag.setVisible(false);
    return;
  }
  const x = passing ? kb.centerX : c.sx(wx) + shake.x;
  // Over his head, or under his feet when over him it would meet the readout, its lines or the small lane.
  const lanes = smallLane(gs);
  const over = kb.top - 6 * T;
  const y = passing ? (over - 15 * T < lanes.top + lanes.h ? kb.bottom + 19 * T : over) : c.sy(gs.groundH(wx)) + shake.y - TAG_UP[goal.kind] * T;
  if (x < -40 * T || x > gs.scale.width + 40 * T) {
    tag.setVisible(false);
    return;
  }
  const text = passing ? 'PASSED!' : 'NEXT ▼';
  if (tag.text !== text) tag.setText(text);
  const bob = passing || gs.fx.reducedMotion ? 0 : Math.sin(gs.time.now / 260) * 1.5 * T;
  tag.setColor(passing ? '#d7f073' : '#fac832').setVisible(true).setPosition(Math.round(x), Math.round(y + bob)).setScale((15 * T) / Math.max(1, tag.height));
  lastOnScreen = true;
}

if (import.meta.env.DEV) {
  (window as unknown as { __goal: unknown }).__goal = {
    state: () => ({ line: line?.hidden === false ? line.textContent : null, passedKey }),
    onScreen: () => lastOnScreen,
  };
}
