/**
 * The transformations on screen (sim FORMS): the bubbles in the field, and
 * the knight drawn as his form while it lasts (a hand-typed sprite with his
 * helmet and eyes still on it), with a poof of smoke and sparkles when he
 * changes and when he changes back.
 */
import { formOf, isFormPickup } from '../../shared/sim/forms';
import type { FieldObject, FormPickup, SimEvent } from '../../shared/sim/types';
import { UPSCALE } from '../gba/art';
import { spawnFx } from './pickups';
import type { ThrowRunner } from './runner';
import type { GameScene } from './GameScene';
import { fewer } from '../quality';

export { isFormPickup };

/** Draws a bubble centred on its place, bobbing in its own loop; gone once taken. */
export function drawFormPickup(gs: GameScene, o: FieldObject, index: number, runner: ThrowRunner | null): void {
  let img = gs.objImages.get(index);
  if (img === undefined) {
    img = gs.add.image(0, 0, gs.art.texture('form-bubble'), gs.art.index('form-bubble', 'ball', 0)).setDepth(0.6).setOrigin(0.5, 0.5);
    gs.objImages.set(index, img);
  }
  if (runner?.state.consumed[index] === true) {
    img.setVisible(false);
    return;
  }
  const c = gs.camera;
  const anim = formOf(o.kind as FormPickup);
  const key = gs.art.frame('form-bubble', anim, gs.time.now / (1000 / 60) + index * 11);
  img
    .setVisible(true)
    .setTexture(gs.art.texture('form-bubble'), key)
    .setScale(gs.worldT() / UPSCALE)
    .setPosition(c.sx(o.x) + gs.shake.x, c.sy(o.y) + gs.shake.y);
}

/** The knight's sprite while he is transformed: the form's sheet and frame, or null when he is himself. */
export function formFrame(gs: GameScene, runner: ThrowRunner | null): { sheet: string; key: string } | null {
  const f = runner !== null && gs.phase.kind === 'flight' ? runner.state.form : null;
  if (f === null || f === undefined) return null;
  const sheet = `form-${f}`;
  return { sheet, key: gs.art.frame(sheet, 'fly', gs.time.now / (1000 / 60)) };
}

/** A poof where he changes: smoke puffs in a ring and sparkles. */
function poof(gs: GameScene, x: number, y: number): void {
  if (gs.fx.reducedMotion) return;
  spawnFx(gs, 'gem-burst', x, y, { size: 1 });
  const n = fewer(6);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    gs.puffs.push({ x: x + Math.cos(a) * 1.5, y: y + Math.sin(a) * 1.5, t0: gs.time.now - i * 20, vx: Math.cos(a) * 3 });
  }
}

/** Reacts to the sim events of one frame: poofs in and out. */
export function onFormEvents(gs: GameScene, events: readonly SimEvent[]): void {
  for (const e of events) {
    if (e.type === 'formStart' || e.type === 'formEnd') poof(gs, e.x, e.y);
  }
}
