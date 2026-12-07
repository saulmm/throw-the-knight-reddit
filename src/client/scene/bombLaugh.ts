/**
 * The bomb laughs (user, 2026-11-18): when he comes to rest just short of a bomb without hitting it (the near-miss
 * ending, gs.shortGap under SHORT_GAP = 3 m), that bomb laughs at him: its laugh face and bounce (bomb sheets 'laugh',
 * 'laughStill' with reduced motion, drawn by blasts.ts), small "HA HA" letters popping above it, a snicker pitched by
 * its size (the golden bomb loudest), and the knight shakes his fist at it (gags 'fist', flight.ts). It starts when
 * he rests and loops softly behind the end card. Presentation only.
 */
import type * as Phaser from 'phaser';
import type { GameScene } from './GameScene';
import { OBJECTS } from '../../shared/sim/tuning';

/** Seconds between two snickers; behind the end card they are quieter. */
const SNICKER_EVERY = 1.1;
let letters: Phaser.GameObjects.Text[] = [];
let lettersScene: GameScene | null = null;
let lastSnicker = -1e9;

/** The bomb he stopped just short of, while it laughs (the landed phase of a near-miss ending), or -1. */
export function laughingBomb(gs: GameScene): number {
  const p = gs.phase;
  return p.kind === 'landed' && gs.shortGap >= 0 && gs.almostBomb >= 0 && p.t > 0.45 ? gs.almostBomb : -1;
}

/** Each frame: the HA HA letters over the laughing bomb, and the snicker loop. */
export function drawBombLaugh(gs: GameScene): void {
  if (lettersScene !== gs) {
    lettersScene = gs;
    letters = [0, 1].map(() =>
      gs.add
        .text(0, 0, 'HA', { fontFamily: '"Pixelify Sans", monospace', fontSize: '24px', fontStyle: '700', color: '#fff58c', stroke: '#1b192e', strokeThickness: 9 })
        .setOrigin(0.5, 1)
        .setDepth(1.19)
        .setVisible(false)
    );
  }
  const i = laughingBomb(gs);
  const o = i >= 0 ? gs.field.objects[i] : undefined;
  if (o === undefined) {
    for (const l of letters) l.setVisible(false);
    return;
  }
  const now = gs.time.now;
  const T = gs.worldT();
  const c = gs.camera;
  const spec = OBJECTS[o.kind];
  const r = spec.shape === 'circle' ? spec.r : spec.hh;
  const x = c.sx(o.x) + gs.shake.x;
  const top = c.sy(o.y + r) + gs.shake.y;
  // Two letters popping up in turn, left and right of the fuse, each rising and fading over 0.6 s.
  letters.forEach((l, k) => {
    const u = ((now / 1000 + k * 0.3) % 0.6) / 0.6;
    const still = gs.fx.reducedMotion;
    l.setVisible(true)
      .setScale(((17 + (o.kind === 'giantKeg' || o.kind === 'jackpot' ? 5 : 0)) * T) / Math.max(1, l.height))
      .setAlpha(still ? 1 : 1 - u * u)
      .setPosition(Math.round(x + (k === 0 ? -10 : 10) * T), Math.round(top - (4 + (still ? 3 : u * 8)) * T));
  });
  if ((now - lastSnicker) / 1000 >= SNICKER_EVERY) {
    lastSnicker = now;
    const card = document.querySelector('.ue-dlg:not(.ue-wait)') !== null;
    // Small bombs giggle high, giant ones low; the golden one laughs loudest.
    const pitch = o.kind === 'giantKeg' ? -7 : o.kind === 'keg' ? -3 : o.kind === 'jackpot' ? 2 : 4;
    const gain = (o.kind === 'jackpot' ? 1.2 : 0.8) * (card ? 0.45 : 1);
    gs.sfxMap.sfx.play('snicker', { pitch, gain, pan: Math.max(-1, Math.min(1, (x / gs.scale.width) * 2 - 1)) });
  }
}
