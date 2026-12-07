import type * as Phaser from 'phaser';
import type { SimEvent } from '../../shared/sim/index';
import { slotAlpha, stackClaim, stackLastFrame, type StackBox } from './hudStack';
import { endCardUp } from './result';
import type { ThrowRunner } from './runner';
import type { GameScene } from './GameScene';

/** The run ends this long after its last star (ms); the word then fades out over FADE_MS. */
const HOLD_MS = 1400;
const FADE_MS = 450;
/** Each new star pops the word this much bigger, easing back in POP_MS (small: HUD pops are small). */
const POP = 0.16;
const POP_MS = 160;
/** A star of the same run comes within this long of the last one (ms), or is one of the next stars of its trail (sounds.ts: the same rule). */
const RUN_MS = 1200;

/**
 * The glide trail's counter (GLIDE_STARS): a small gold word just behind and over the sliding knight that counts the
 * run of trail stars, "+1", then "+2 stars" ... "+7 stars", with a small pop per star. It fades out after the run.
 */
export class GlideCount {
  private text: Phaser.GameObjects.Text | null = null;
  private n = 0;
  /** Its box as last claimed (it skips its own box among the last frame's words). */
  private box: StackBox | null = null;
  private lastAt = -1e9;
  private line = -1;
  private index = -1;

  constructor(private readonly gs: GameScene) {
    gs.bus.on('phaseChanged', (e) => {
      if (e.to === 'angle') this.reset();
    });
  }

  private reset(): void {
    this.n = 0;
    this.lastAt = -1e9;
    this.line = -1;
    this.index = -1;
    this.text?.setVisible(false);
  }

  /** A star event: trail stars (ground) count; the others leave the run as it is. */
  onStar(e: Extract<SimEvent, { type: 'star' }>): void {
    if (e.ground !== true) return;
    const now = this.gs.time.now;
    const next = e.line === this.line && e.index > this.index && e.index - this.index <= 4;
    this.n = now - this.lastAt < RUN_MS || next ? this.n + 1 : 1;
    this.lastAt = now;
    this.line = e.line;
    this.index = e.index;
  }

  /** Each frame in flight and landed: the word over the knight, popping on a new star and fading after the run. */
  update(runner: ThrowRunner): void {
    const gs = this.gs;
    const age = gs.time.now - this.lastAt;
    // Gone once the end card is up (REVIEW-13 #4: "+7 stars" lay over the card's top line).
    if (this.n === 0 || age > HOLD_MS + FADE_MS || endCardUp()) {
      this.text?.setVisible(false);
      return;
    }
    if (this.text === null || this.text.scene !== gs)
      this.text = gs.add
        .text(0, 0, '', { fontSize: `${Math.round(24 * gs.u)}px`, fontStyle: '700', fontFamily: '"Pixelify Sans", monospace', color: '#ffe14d', stroke: '#1b192e', strokeThickness: 8 })
        .setOrigin(0.5, 1)
        .setDepth(3.4);
    const pos = runner.position();
    const pop = gs.fx.reducedMotion ? 0 : POP * Math.max(0, 1 - age / POP_MS) ** 2;
    // One label over the knight at a time (REVIEW-13 #4): the stars give way to the ending's other labels.
    const slotA = slotAlpha(gs, 'stars', this.lastAt);
    if (slotA <= 0) {
      this.text.setVisible(false);
      return;
    }
    const alpha = (age < HOLD_MS ? 1 : 1 - (age - HOLD_MS) / FADE_MS) * slotA;
    const T = gs.worldT();
    // Behind and over him: the goal's countdown stands over the post ahead.
    const x = gs.camera.sx(pos.x) + gs.shake.x - 34 * gs.u;
    const y = gs.camera.sy(pos.y) + gs.shake.y - 18 * T - 10 * gs.u;
    const W = gs.scale.width;
    this.text
      .setText(this.n === 1 ? '+1' : `+${this.n} stars`)
      .setVisible(true)
      .setAlpha(Math.max(0, alpha))
      .setScale(1 + pop);
    const half = (this.text.width * (1 + pop)) / 2;
    const m = 12 * gs.u;
    const px = Math.round(Math.max(m + half, Math.min(W - m - half, x)));
    let py = Math.round(Math.max(this.text.height + m, y));
    // Never on the zone title, the readout's lines or another placed word (REVIEW-14 #7: "+8 stars" ran into "The Fen"):
    // over him when that is clear, else under his feet.
    const h = this.text.height * (1 + pop);
    const top = Math.max(gs.hudLines, 0);
    const meets = (yb: number): boolean =>
      yb - h < top + 2 * gs.u || stackLastFrame(gs).some((o) => o !== this.box && o.r > px - half && o.l < px + half && o.b > yb - h && o.t < yb);
    if (meets(py)) {
      const kb = gs.sKnight.getBounds();
      const under = Math.round(kb.bottom + 4 * gs.u + h);
      if (!meets(under) && under < gs.scale.height * 0.8) py = under;
      else {
        this.text.setVisible(false);
        this.box = null;
        return;
      }
    }
    this.text.setPosition(px, py);
    const b = this.text.getBounds();
    this.box = { l: b.left, r: b.right, t: b.top, b: b.bottom };
    if (this.text.alpha >= 0.05) stackClaim(gs, this.box);
  }
}
