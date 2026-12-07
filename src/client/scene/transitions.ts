import * as Phaser from 'phaser';
import { RETURN_FADE_FROM } from './shared';
import type { GameScene } from './GameScene';
import { aimTarget } from './stage';

/**
 * The hand-overs between moments, all short (120 to 450 ms), eased, and
 * gentle: a fade or a glide, never a flash or a step. None blocks input for
 * more than 250 ms; a tap finishes the return to the catapult at once.
 *
 * The DOM HUD belongs to the HUD module; the transitions only set classes on
 * #hud that ui.css animates: `ui-enter` (page load, the groups slide in one
 * after another), `ui-returning` (the aim HUD waits until the catapult is in
 * view), `ui-reduced` (motion off).
 */

/**
 * Back to the catapult after a throw: a soft glide by the camera's own
 * spring when the knight stopped near (it settles in about 0.7 s), or a
 * quick fade through the sky colour (200 ms out, 200 ms in) when he went far.
 * The aim HUD fades in only after the catapult is in view.
 */
export function returnToCatapult(gs: GameScene): void {
  const aimX = aimTarget(gs).x;
  const far = Math.abs(gs.camera.x - aimX) > RETURN_FADE_FROM;
  if (gs.fx.reducedMotion || gs.demo !== null) {
    gs.camera.snap(aimTarget(gs));
    gs.aimReadyAt = 0;
    return;
  }
  hudClass('ui-returning', true);
  if (!far) {
    gs.aimReadyAt = gs.time.now + 700;
    return;
  }
  gs.returnFading = true;
  gs.aimReadyAt = gs.time.now + 450;
  const cam = gs.cameras.main;
  cam.fadeOut(200, 175, 227, 250);
  cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
    if (!gs.returnFading) return;
    gs.camera.snap(aimTarget(gs));
    cam.fadeIn(200, 175, 227, 250);
    gs.returnFading = false;
  });
}

/** A tap during the return: jump to the end of it. */
export function finishReturn(gs: GameScene): void {
  const cam = gs.cameras.main;
  if (gs.returnFading) {
    gs.returnFading = false;
    cam.resetFX();
  }
  gs.camera.snap(aimTarget(gs));
  gs.aimReadyAt = 0;
  hudClass('ui-returning', false);
}

function hudClass(name: string, on: boolean): void {
  document.getElementById('hud')?.classList.toggle(name, on);
}

/** Seconds of the flier hop: the old one hops out, the new one hops in with a small squash. */
const HOP = { out: 0.1, in: 0.2 } as const;

class Transitions {
  private readonly gs: GameScene;
  private entered = false;
  private flier: string;
  private hopAt = -1;
  private oldFlier = '';
  private clock = 0;

  constructor(gs: GameScene) {
    this.gs = gs;
    this.flier = gs.flier;
  }

  update(dt: number): void {
    const gs = this.gs;
    this.clock += dt;
    hudClass('ui-reduced', gs.fx.reducedMotion);
    // Page load: once the first aim frame is up, the HUD groups slide in, staggered (CSS, about 600 ms in all).
    if (!this.entered && gs.readyMarked) {
      this.entered = true;
      if (!gs.fx.reducedMotion && gs.phase.kind !== 'result') {
        hudClass('ui-enter', true);
        setTimeout(() => hudClass('ui-enter', false), 900);
      }
    }
    // The aim HUD waits for the catapult: it fades in when the return has ended.
    if (gs.time.now >= gs.aimReadyAt && !gs.returnFading) hudClass('ui-returning', false);
    this.hop();
  }

  /** Flier choice: the knight in the bucket hops out and the new one hops in. */
  private hop(): void {
    const gs = this.gs;
    if (gs.flier !== this.flier) {
      this.oldFlier = this.flier;
      this.flier = gs.flier;
      if (gs.phase.kind === 'angle' && !gs.fx.reducedMotion) this.hopAt = this.clock;
    }
    if (this.hopAt < 0) return;
    const t = this.clock - this.hopAt;
    if (t >= HOP.out + HOP.in || gs.phase.kind !== 'angle') {
      this.hopAt = -1;
      gs.sKnight.setAlpha(1);
      return;
    }
    const T = gs.worldT();
    const s = gs.sKnight;
    if (t < HOP.out) {
      // Out: the old knight jumps up and shrinks a little, gone at the top.
      const k = t / HOP.out;
      // The old flier in the same pose: from his gags sheet while the aim salute plays, else his base sheet.
      const gags = s.texture.key.startsWith('gba:gags-');
      const sheet = `${gags ? 'gags' : 'knight'}-${this.oldFlier}`;
      const name = String(s.frame.name);
      if (gs.art.has(sheet) && gs.art.sheet(sheet).frames[name] !== undefined) s.setTexture(gs.art.texture(sheet), name);
      s.y -= k * 7 * T;
      s.setScale(s.scaleX * (1 - 0.3 * k), s.scaleY * (1 - 0.3 * k)).setAlpha(1 - k);
      return;
    }
    // In: the new knight drops in from above and lands with a squash that settles.
    const k = (t - HOP.out) / HOP.in;
    const fall = Math.max(0, 1 - k / 0.6);
    const land = k > 0.6 ? Math.sin(((k - 0.6) / 0.4) * Math.PI) : 0;
    s.y -= fall * fall * 7 * T;
    s.setScale(s.scaleX * (1 + 0.15 * land), s.scaleY * (1 - 0.15 * land)).setAlpha(Math.min(1, k / 0.25));
  }
}

export function installTransitions(gs: GameScene): { update(dt: number): void } {
  return new Transitions(gs);
}
