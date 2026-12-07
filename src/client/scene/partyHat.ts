/**
 * The streak party hat (delight3): on the third day in a row and later, the commander wears a pink party hat with a
 * yellow pompom, all day. It pairs with the streak greeting (quip.ts) and gives a reason to come back tomorrow.
 * Presentation only. The hat follows his helmet top in every frame through the sheets' `points.heads` (baked in
 * art/gba/monk.ts); frames without a worn helmet (the toss, the faint on the ground) hide it. The pompom wobbles
 * now and then; reduced motion keeps it still.
 * Dev: `?hat=1` forces the hat on.
 */
import type * as Phaser from 'phaser';
import type { GameScene } from './GameScene';
import { UPSCALE } from '../gba/art';

/** The hat, two frames (the pompom tips right), typed by hand: K plum ink, P pink, p its shade, Q the dark side, Y yellow, y its shade, W the pompom's light. */
const HAT: readonly (readonly string[])[] = [
  ['....KKK..', '...KWYyK.', '...KYyyK.', '....KKK..', '....KPK..', '...KPPpK.', '...KYPpK.', '..KPPYpQK', '.KPYPPpQK', '.KYYYYyyK', '.KKKKKKKK'],
  ['.....KKK.', '....KWYyK', '....KYyyK', '....KKK..', '....KPK..', '...KPPpK.', '...KYPpK.', '..KPPYpQK', '.KPYPPpQK', '.KYYYYyyK', '.KKKKKKKK'],
];
const COLOUR: Readonly<Record<string, number>> = {
  K: 0x4a1d3f,
  P: 0xff7eb6,
  p: 0xe0508f,
  Q: 0xa8336b,
  Y: 0xffd23a,
  y: 0xe39a1c,
  W: 0xfff6c9,
};
const W = 9;
const H = 11;
/** The hat's column that sits over the helmet-top anchor, and the rows it sinks into the dome. */
const SEAT_X = 5;
const SINK = 1;

let img: Phaser.GameObjects.Image | null = null;
let onFor: unknown = undefined;
let on = false;
const forced = import.meta.env.DEV && new URLSearchParams(window.location.search).get('hat') === '1';

function textures(gs: GameScene): void {
  HAT.forEach((rows, f) => {
    const key = `party-hat-${f}`;
    if (gs.textures.exists(key)) return;
    const g = gs.make.graphics({}, false);
    rows.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        const c = COLOUR[row[rx] ?? '.'];
        if (c !== undefined) g.fillStyle(c, 1).fillRect(rx * UPSCALE, ry * UPSCALE, UPSCALE, UPSCALE);
      }
    });
    g.generateTexture(key, W * UPSCALE, H * UPSCALE);
    g.destroy();
  });
}

/** Third day in a row or later: the streak at start counts today once a throw of today is in. */
function hatToday(gs: GameScene): boolean {
  const start = gs.net.start;
  if (start !== onFor) {
    onFor = start;
    on = start !== null && (start.init.throws.length > 0 ? start.streak : start.streak + 1) >= 3;
  }
  return forced || on;
}

/** Each frame, after drawMonk: puts the hat on his helmet top, or hides it. */
export function updatePartyHat(gs: GameScene): void {
  // A restarted scene destroyed the old image (its scene is then unset).
  if (img === null || (img.scene as GameScene | undefined) !== gs) {
    textures(gs);
    img = gs.add.image(0, 0, 'party-hat-0').setOrigin(0, 0).setDepth(1.105);
  }
  const m = gs.sMonk;
  const sheet = m.texture.key === gs.art.texture('monk') ? 'monk' : m.texture.key === gs.art.texture('commander-extra') ? 'commander-extra' : null;
  const head = sheet === null || !m.visible || gs.demo !== null || !hatToday(gs) ? undefined : (gs.art.sheet(sheet).points.heads as Record<string, readonly [number, number]> | undefined)?.[m.frame.name];
  if (head === undefined || sheet === null) {
    img.setVisible(false);
    return;
  }
  const feet = gs.art.sheet(sheet).points.feet as readonly [number, number];
  // Screen px per art px: the monk sheets are enlarged upscaleOf times, the hat UPSCALE times.
  const k = m.scaleX * gs.art.upscaleOf(sheet);
  const s = k / UPSCALE;
  const left = head[0] - SEAT_X;
  const top = head[1] - (H - 1) + SINK;
  // Mirrored (jogging back), column c sits at fx - c from the feet.
  const x = m.flipX ? m.x + (feet[0] - (left + W - 1)) * k : m.x + (left - feet[0]) * k;
  const y = m.y + (top - (feet[1] + 1)) * k;
  // The pompom tips over for a moment about every 2.4 s.
  const wobble = !gs.fx.reducedMotion && gs.time.now % 2400 < 300;
  img.setTexture(wobble ? 'party-hat-1' : 'party-hat-0').setFlipX(m.flipX).setScale(s).setPosition(x, y).setVisible(true);
}
