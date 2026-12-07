import * as Phaser from 'phaser';
import { OBJECTS } from '../../shared/sim/tuning';
import type { GameScene } from './GameScene';
import { visibleSigns } from './signs';
import { isCrewName } from '../../shared/placements';

/**
 * Small, calm name tags in the world: "u/<name>" over each placed object on
 * today's field ("a builder" when the owner hid the name). They are world text
 * at one scale with the scene, fade out when the camera is far out, and step up
 * when two would overlap or a board or sign is in the way. Where other players'
 * throws ended, a name sign stands instead (signs.ts).
 */
const POOL = 16;
const ANON = 'a builder';

let pool: Phaser.GameObjects.Text[] = [];
let poolScene: GameScene | null = null;

function texts(gs: GameScene): Phaser.GameObjects.Text[] {
  if (poolScene !== gs) {
    poolScene = gs;
    pool = [];
    for (let i = 0; i < POOL; i++) {
      pool.push(
        gs.add
          .text(0, 0, '', { fontFamily: '"Pixelify Sans", monospace', fontSize: `${Math.round(22 * gs.u)}px`, fontStyle: '700', color: '#fffae6', stroke: '#1b192e', strokeThickness: Math.round(5 * gs.u) })
          .setOrigin(0.5, 1)
          .setDepth(0.65)
          .setVisible(false)
      );
    }
  }
  return pool;
}

// The catapult crew's bombs carry the crew's name as it is: the game's own, never a u/ name.
export const tagText = (name: string): string => (name === ANON || isCrewName(name) ? name : `u/${name}`);

/** DEV ?placed=nameless (clean videos): the sample bombs stay, their name tags do not show. */
const NAMELESS = import.meta.env.DEV && new URLSearchParams(window.location.search).get('placed') === 'nameless';

export function drawTags(gs: GameScene, shake: { x: number; y: number }): void {
  const list = texts(gs);
  const c = gs.camera;
  const T = gs.worldT();
  const z = c.scale / gs.zoomOneScale();
  const alpha = 0.9 * Math.max(0, Math.min(1, (z - 0.5) / 0.2));
  const items: { x: number; y: number; text: string }[] = [];
  if (alpha > 0 && gs.phase.kind !== 'result') {
    const [left, right] = c.visibleX();
    const runner = gs.phase.kind === 'flight' || gs.phase.kind === 'landed' ? gs.phase.runner : null;
    gs.field.objects.forEach((o, i) => {
      if (o.owner === null || o.x < left - 10 || o.x > right + 10) return;
      if (runner?.state.consumed[i] === true) return;
      const name = gs.net.nameTags.get(o.owner);
      if (name === undefined || NAMELESS) return;
      const spec = OBJECTS[o.kind];
      const top = o.y + (spec.shape === 'circle' ? spec.r : spec.hh);
      items.push({ x: c.sx(o.x) + shake.x, y: c.sy(top) + shake.y - 5 * T, text: tagText(name) });
    });
  }
  items.sort((a, b) => a.x - b.x);
  const placed: { l: number; r: number; y: number }[] = [];
  let n = 0;
  for (const it of items) {
    const t = list[n];
    if (t === undefined) break;
    t.setText(it.text);
    const k = (9 * T) / Math.max(1, t.height);
    const tw = t.width * k;
    const w = tw;
    const h = 10 * T;
    let y = it.y;
    // Step up over any distance board and any tag it would overlap (the text sits on y: its box is y - h to y).
    for (const s of gs.signRects) if (it.x - w / 2 < s.r && it.x + w / 2 > s.l && y - h < s.b && y > s.t) y = s.t - T;
    for (const p of placed) if (it.x - w / 2 < p.r && it.x + w / 2 > p.l && Math.abs(y - p.y) < h) y = p.y - h;
    placed.push({ l: it.x - w / 2, r: it.x + w / 2, y });
    t.setScale(k).setPosition(Math.round(it.x), Math.round(y)).setAlpha(alpha).setVisible(true);
    n++;
  }
  for (; n < list.length; n++) list[n]?.setVisible(false);
}

/** The tags and name signs inside the screen now (DEV checks). */
export function visibleTags(): string[] {
  const w = poolScene?.scale.width ?? 0;
  const h = poolScene?.scale.height ?? 0;
  return [...pool.filter((t) => t.visible && t.alpha > 0 && t.x > 0 && t.x < w && t.y > 0 && t.y < h).map((t) => t.text), ...visibleSigns()];
}
