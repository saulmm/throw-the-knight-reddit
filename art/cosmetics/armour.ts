/**
 * Armour colour sets: the knight's body layer (breastplate, tabard, boots)
 * and hands layer (mitten hands, plus the dizzy stars, which must sit in
 * front of any hat), and the ground shadow shared by all.
 *
 * Design:
 * - What: the knight's round breastplate, a tabard over it, two boots, one
 *   mitten hand. The set also names the metal the metal helmets take.
 * - Box: the padded knight box (rig.ts); body rows 16-26, boots 25-28.
 * - Colours: body 4, tabard 4, boots 3 (bomb navy), hands 4.
 * - Read test: each set must read as "the same knight in another suit".
 *   Silver is the baked knight; leftovers is deliberately mismatched.
 */
import type { Img } from '../image';
import { compose, type Patch } from '../gba/draw';
import type { Ramp } from '../gba/style';
import { BOX_H, BOX_W, KEY, PAD, PAD_TOP, Rig } from './rig';
import { layer, part } from './parts';

export type ArmourSet = {
  id: string;
  body: Ramp;
  tabard: Ramp;
  boots: Ramp;
  hands: Ramp;
  /** The metal of tinted helmets worn with this set. */
  metal: Ramp;
};

export const ARMOURS: readonly ArmourSet[] = [
  { id: 'armour-silver', body: 'steel', tabard: 'blue', boots: 'bomb', hands: 'steel', metal: 'steel' },
  { id: 'armour-gold', body: 'gold', tabard: 'red', boots: 'wood', hands: 'gold', metal: 'gold' },
  { id: 'armour-rose', body: 'purple', tabard: 'gold', boots: 'bomb', hands: 'purple', metal: 'purple' },
  { id: 'armour-mint', body: 'grass', tabard: 'purple', boots: 'leaf', hands: 'grass', metal: 'grass' },
  { id: 'armour-coal', body: 'bomb', tabard: 'fire', boots: 'stone', hands: 'bomb', metal: 'bomb' },
  // Odds and ends from the bottom of the armoury: a gold chest, a purple tabard, one red boot, one wooden glove, a steel lid.
  { id: 'armour-leftovers', body: 'gold', tabard: 'purple', boots: 'red', hands: 'wood', metal: 'steel' },
];

/** The breastplate, the tabard, and the boots. */
export function bodyPart(a: ArmourSet, rig: Rig): Img {
  const p = rig.pose;
  const sq = rig.sq;
  const roll = rig.roll;
  const body = layer('body', a.body, 3, 1);
  const [bx, by] = rig.R(12, 15.5, roll);
  body.ellipse(bx, by + sq, 5.6 * (1 + sq * 0.3), 4.8 * (1 - sq * 0.3));
  const tabard = layer('tabard', a.tabard, 4, 1);
  const [tx, ty] = rig.R(12.3, 16.6, roll);
  tabard.ellipse(tx, ty + sq, 4.2 * (1 + sq * 0.3), 3.6 * (1 - sq * 0.3));
  const layers = [body, tabard];
  const patches: Patch[] = [];
  if (p.boots !== false) {
    const boots = layer('boots', a.boots, 2, 0);
    if (p.sit === true) {
      const [a1, a2] = rig.R(16, 19.5, roll);
      const [b1, b2] = rig.R(18.5, 19, roll);
      boots.ellipse(a1, a2, 2, 1.5).ellipse(b1, b2, 2, 1.5);
    } else {
      const [a1, a2] = rig.R(9.5, 20.2, roll);
      const [b1, b2] = rig.R(14.5, 20.2, roll);
      boots.ellipse(a1, a2, 2.1, 1.6).ellipse(b1, b2, 2.1, 1.6);
    }
    layers.push(boots);
  }
  if (a.id === 'armour-leftovers' && p.boots !== false) {
    // One boot is red, the other is the usual navy: a 3 px sock of navy over the far boot.
    const far = p.sit === true ? rig.R(18.5, 19, roll) : rig.R(14.5, 20.2, roll);
    patches.push({ x: Math.round(far[0]) - 1, y: Math.round(far[1]) - 1, rows: ['bb', 'bb'], key: { b: ['bomb', 2] } });
  }
  if (a.id === 'armour-leftovers') {
    // A steel patch riveted on the gold chest.
    const [px, py] = rig.R(9.5, 14, roll);
    patches.push({ x: Math.round(px), y: Math.round(py + sq), rows: ['ss', 'sS'], key: { s: ['steel', 2], S: ['steel', 1] } });
  }
  return part(layers, patches);
}

/** The mitten hand and the dizzy stars: the front-most layer. */
export function handsPart(a: ArmourSet, rig: Rig): Img {
  const p = rig.pose;
  const roll = rig.roll;
  const arm = layer('arm', a.hands, 7, 1);
  if (p.wave === true) {
    const [e1, e2] = rig.R(18.5, 9, roll);
    arm.ellipse(e1, e2, 1.9, 1.9);
  } else {
    const [e1, e2] = rig.R(17.3, 16, roll);
    arm.ellipse(e1, e2, 1.8, 1.8);
  }
  const patches: Patch[] = [];
  const [hx, hy] = rig.R(12.5, 8.5);
  for (let i = 0; i < (p.stars ?? 0); i++) {
    const t = (i / Math.max(1, p.stars ?? 1)) * Math.PI * 2 + roll * 0.02;
    // The baked knight clamps the stars to the top of its 24 px frame; keep the same place in the padded box.
    patches.push({ x: Math.round(hx + Math.cos(t) * 6) - 1, y: Math.max(PAD_TOP, Math.round(hy - 6 + Math.sin(t) * 1.5) - 1), rows: ['.y.', 'yWy', '.y.'], key: KEY });
  }
  return part([arm], patches);
}

/** The ground shadow under standing and landing poses; empty when seated or in the air. */
export function shadowPart(rig: Rig): Img {
  const p = rig.pose;
  const none = p.boots === false || p.sit === true;
  return compose({ w: BOX_W, h: BOX_H, layers: [], ...(none ? {} : { shadow: { cx: 12 + PAD, y: 23 + PAD_TOP, rx: 6 } }) });
}
