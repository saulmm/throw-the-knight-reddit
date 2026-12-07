/**
 * The personal-best chase (advisor, 2026-11-18): once he passes today's best in flight, a small "+12 m" ticker beside
 * the readout keeps counting while he stays ahead, so the last seconds of a record throw feel like a chase. It
 * replaces nothing, and it steps aside while a big combo word (FRENZY, the ladder's top) has the stage.
 */
import * as Phaser from 'phaser';
import type { GameScene } from './GameScene';
import { bigComboWord } from './hudFlight';
import { groupInt } from '../../shared/format';

let label: Phaser.GameObjects.Text | null = null;
let labelScene: GameScene | null = null;
/** When the ticker first showed this throw (ms), for its pop; -1 while hidden. */
let shownAt = -1;

/** Draws the ticker; `dist` is the readout's distance (m), or under 0 with no readout. Call after the readout. */
export function drawBestChase(gs: GameScene, dist: number): void {
  if (label === null || labelScene !== gs) {
    labelScene = gs;
    label = gs.add
      .text(0, 0, '', { fontFamily: '"Pixelify Sans", monospace', fontSize: '32px', fontStyle: '700', color: '#d7f073', stroke: '#1b192e', strokeThickness: 8 })
      .setOrigin(0, 0.5)
      .setDepth(3.02)
      .setVisible(false);
    shownAt = -1;
  }
  const best = Math.max(0, ...gs.distances, ...(gs.practice ? gs.day.practiceDistances : []));
  const ahead = dist - best;
  const r = gs.readoutRect;
  if (gs.phase.kind !== 'flight' || dist < 0 || best <= 0 || ahead < 1 || r === null || gs.demo !== null || bigComboWord(gs)) {
    label.setVisible(false);
    if (gs.phase.kind !== 'flight') shownAt = -1;
    return;
  }
  if (shownAt < 0) shownAt = gs.time.now;
  const H = gs.hudT();
  const age = (gs.time.now - shownAt) / 1000;
  const pop = gs.fx.reducedMotion ? 1 : 1 + 0.2 * Math.max(0, 1 - age / 0.3);
  const text = `+${groupInt(Math.floor(ahead))} m`;
  if (label.text !== text) label.setText(text);
  // Under the readout's right end, clear of the practice streak's flame (right of the readout).
  label
    .setScale(((10 * H) / Math.max(1, label.height)) * pop)
    .setPosition(Math.round(r.x + r.w - 4 * H), Math.round(r.y + r.h + 13 * H))
    .setVisible(true);
  // The zone title shares that row (REVIEW-14 #7, r14client capture: "The Mushroom Grove" ran into "+521 m"): the
  // ticker steps aside while the title shows on it.
  const zb = gs.banner;
  if (zb.visible && zb.alpha > 0.05) {
    const a = label.getBounds();
    const b = zb.getBounds();
    if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) label.setVisible(false);
  }
}
