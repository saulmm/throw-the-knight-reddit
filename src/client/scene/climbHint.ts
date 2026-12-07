/**
 * "BOOST to grow the combo!" (balance 6: past COMBO.passiveCap the combo climbs only with a player input in the chain). When
 * the combo stands at the cap or more and the chain has no input yet, a small label shows under the combo word,
 * once per throw, for at most HINT_MS, and goes the moment he boosts. It takes the big-word lane (hudStack.ts).
 * Presentation only.
 */
import * as Phaser from 'phaser';
import { COMBO } from '../../shared/sim/tuning';
import type { ThrowRunner } from './runner';
import type { GameScene } from './GameScene';
import { tutorialSpeaking } from './tutorial';
import { ribbonShowing } from './celebrate';
import { laneAlpha, laneBusy, laneDepth, laneTop, stackClaimObject } from './hudStack';

/** The label's longest life (ms) and its fade (ms). */
const HINT_MS = 2600;
const FADE_MS = 250;

type View = { label: Phaser.GameObjects.Text; runner: ThrowRunner | null; at: number; done: boolean };
let view: View | null = null;
let viewScene: GameScene | null = null;

export function drawClimbHint(gs: GameScene, runner: ThrowRunner | null): void {
  if (view === null || viewScene !== gs) {
    viewScene = gs;
    const label = gs.add
      .text(0, 0, 'BOOST to grow the combo!', { fontFamily: '"Pixelify Sans", monospace', fontSize: '28px', fontStyle: '700', color: '#fffae6', stroke: '#1b192e', strokeThickness: 7 })
      .setOrigin(0.5, 0)
      .setDepth(3.02)
      .setVisible(false);
    view = { label, runner: null, at: -1, done: false };
  }
  const v = view;
  // A new throw: the hint may show once again.
  if (v.runner !== runner) {
    v.runner = runner;
    v.at = -1;
    v.done = false;
  }
  const s = runner?.state;
  const now = gs.time.now;
  if (s === undefined || gs.phase.kind !== 'flight' || gs.demo !== null || v.done) {
    v.label.setVisible(false);
    return;
  }
  // Not in FRENZY (its boosts are free and the ladder is past this), on a ride, a dragon, or a form, or from x10.
  const busy = s.frenzyLeft > 0 || s.ride > 0 || s.mount > 0 || s.form !== null || s.combo >= 10;
  // A tutorial callout or a ribbon has the screen: the hint waits for it (review 7, R7-7; REVIEW-9 #6).
  const stalled = s.combo >= COMBO.passiveCap && !s.chainInput && s.charges > 0 && !busy && !tutorialSpeaking() && !ribbonShowing() && !laneBusy(gs, 'hint');
  if (v.at < 0) {
    if (!stalled) {
      v.label.setVisible(false);
      return;
    }
    v.at = now;
  }
  const age = now - v.at;
  // Gone after the boost, when the chain ends, or after its time.
  if (s.chainInput || s.combo < COMBO.passiveCap || age > HINT_MS || busy) {
    v.done = true;
    v.label.setVisible(false);
    return;
  }
  // In the top band's stack (hudStack.ts), centred under the combo word: REVIEW-9 #6 found it under the counter by the
  // knight, on top of the blast he had just made.
  const H = gs.hudT();
  const W = gs.scale.width;
  const scale = (11 * H) / Math.max(1, v.label.height);
  const w = v.label.width * scale;
  const h = v.label.height * scale;
  // A big word in the lane under the readout (hudStack.ts; REVIEW-11 #6): it waits for the word there, then holds it.
  const y = laneTop(gs, h, w, W / 2);
  const cx = W / 2;
  const fade = age > HINT_MS - FADE_MS ? (HINT_MS - age) / FADE_MS : Math.min(1, age / 120);
  const lane = laneAlpha(gs, 'hint', v.at);
  v.label.setVisible(lane > 0).setDepth(laneDepth(3.02, lane)).setScale(scale).setPosition(Math.round(cx), Math.round(y)).setAlpha(Math.max(0, fade) * lane);
  if (lane > 0) stackClaimObject(gs, v.label);
}
