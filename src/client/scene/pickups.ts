import { biomeAt, zoneOrder, type BiomeId } from '../../shared/sim/zones';
import { ALT_BANDS, STARS } from '../../shared/sim/tuning';
import { ThrowRunner } from './runner';
import { UPSCALE } from '../gba/art';
import { bakeTexture } from '../gba/bake';
import { GLIDE_STAR, STAR, fillDisc } from './shared';
import type { GameScene } from './GameScene';

/**
 * The day's star lines: small gold pixel stars that bob gently; a star the
 * knight collects bursts in a sparkle and is gone for this throw.
 */
export function drawStars(gs: GameScene, runner: ThrowRunner | null): void {
  const g = gs.gfx;
  const c = gs.camera;
  const T = gs.worldT();
  const [left, right] = c.visibleX();
  const taken = runner?.state.starsTaken;
  gs.field.stars.forEach((st, i) => {
    if (st.x < left - 5 || st.x > right + 5 || taken?.[i] === true) return;
    // A glide trail's star bobs slowly (a long, calm sway along the line); a hanging star bobs quicker.
    const bob = st.ground === true ? Math.sin(gs.time.now / 650 + st.index * 0.9) * 1.2 * T : Math.sin(gs.time.now / 300 + st.x) * 0.6 * T;
    let wx = st.x;
    let wy = st.y;
    // A short magnet: stars near the knight slide toward him (presentation only; the sim decides the pick-up).
    if (runner !== null && gs.phase.kind === 'flight') {
      const pos = runner.position();
      const d = Math.hypot(pos.x - st.x, pos.y - st.y);
      const reach = STARS.radius * 1.8;
      if (d < reach) {
        const k = (1 - d / reach) * 0.6;
        wx += (pos.x - st.x) * k;
        wy += (pos.y - st.y) * k;
      }
    }
    const x = c.sx(wx) + gs.shake.x;
    const y = c.sy(wy) + gs.shake.y + bob;
    if (st.ground === true) {
      // The glide trail (GLIDE_STARS): the big star over a soft two-step gold glow that breathes slowly, so the
      // line of stars reads along the ground ahead of the slide. Centred where the sim collects it (the knight's centre).
      const glow = 0.5 + 0.5 * Math.sin(gs.time.now / 520 + st.index * 0.9);
      fillDisc(g.fillStyle(0xffe680, 0.16 + 0.06 * glow), x, y, 14 * T);
      fillDisc(g.fillStyle(0xfffae6, 0.34 + 0.1 * glow), x, y, 9 * T);
      gs.stamps.draw(g, GLIDE_STAR, 'glideStar', (ch) => (ch === 'k' ? 0x943b1e : ch === 'w' ? 0xfff58c : ch === 'o' ? 0xe08a1e : 0xfac832), x - 6.5 * T, y - 6.5 * T, T);
      return;
    }
    // A soft pale halo behind each star, pulsing gently, so gold reads on any backdrop (an orange mountain too).
    fillDisc(g.fillStyle(0xfffae6, 0.3 + 0.08 * Math.sin(gs.time.now / 260 + st.x)), x, y, 6.5 * T);
    gs.stamps.draw(g, STAR, 'star', (ch) => (ch === 'k' ? 0x943b1e : ch === 'w' ? 0xfff58c : 0xfac832), x - 3 * T, y - 3 * T, T);
  });
  // Sparkles where stars were collected: four pixels flying out and fading in 0.3 s.
  gs.sparkles = gs.sparkles.filter((sp) => gs.time.now - sp.t0 < 300);
  for (const sp of gs.sparkles) {
    const a = (gs.time.now - sp.t0) / 300;
    const x = c.sx(sp.x) + gs.shake.x;
    const y = c.sy(sp.y) + gs.shake.y;
    for (const [dx, dy] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ] as const)
      g.fillStyle(0xfff58c, 1 - a).fillRect(
        Math.round(x + dx * (2 + 8 * a) * T),
        Math.round(y + dy * (2 + 8 * a) * T),
        Math.ceil(1.5 * T),
        Math.ceil(1.5 * T)
      );
  }
}

/**
 * One-shot `fx` animations in the world (star and gem bursts, dust): each
 * plays once at its place and moves with `vx` m/s; `ground` puts its bottom
 * on the surface.
 */
export function spawnFx(
  gs: GameScene,
  anim: string,
  x: number,
  y: number,
  opts: { vx?: number; ground?: boolean; size?: number; scale?: number; depth?: number } = {}
): void {
  const img = gs.add
    .image(0, 0, gs.art.texture('fx'), gs.art.index('fx', anim, 0))
    .setDepth(opts.depth ?? 1.16);
  gs.fxAnims.push({
    img,
    anim,
    x,
    y,
    vx: opts.vx ?? 0,
    ground: opts.ground ?? false,
    size: opts.size ?? 1,
    scale: opts.scale ?? 1,
    t0: gs.time.now,
  });
}

/** Two dust puffs that move apart on the ground. */
export function spawnDust(gs: GameScene, x: number, size: number): void {
  spawnFx(gs, 'dust', x - 0.5, 0, { vx: -3, ground: true, size });
  spawnFx(gs, 'dust', x + 0.5, 0, { vx: 4, ground: true, size });
}

export function drawFxAnims(gs: GameScene): void {
  const c = gs.camera;
  const T = gs.worldT();
  gs.fxAnims = gs.fxAnims.filter((f) => {
    const ageTicks = (gs.time.now - f.t0) / (1000 / 60);
    if (ageTicks >= gs.art.length('fx', f.anim)) {
      f.img.destroy();
      return false;
    }
    const x = f.x + f.vx * (ageTicks / 60);
    const y = f.ground ? gs.groundH(x) : f.y;
    f.img
      .setTexture(
        gs.art.texture('fx'),
        gs.art.frame('fx', f.anim, ageTicks, false)
      )
      .setOrigin(0.5, f.ground ? 1 : 0.5)
      .setScale((T * f.scale) / gs.art.upscaleOf('fx'))
      .setPosition(c.sx(x) + gs.shake.x, c.sy(y) + gs.shake.y);
    return true;
  });
}

/** The star texture for HUD flights, typed from STAR once (one art pixel = UPSCALE texture pixels). */
function starTexture(gs: GameScene): string {
  const key = 'hud-star';
  if (gs.textures.exists(key)) return key;
  const g = gs.make.graphics({}, false);
  STAR.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx];
      if (ch === '.') continue;
      g.fillStyle(ch === 'k' ? 0x943b1e : ch === 'w' ? 0xfff58c : 0xfac832, 1).fillRect(rx * UPSCALE, ry * UPSCALE, UPSCALE, UPSCALE);
    }
  });
  g.generateTexture(key, (STAR[0]?.length ?? 7) * UPSCALE, STAR.length * UPSCALE);
  g.destroy();
  return key;
}

/** A full star line: three stars fly from the last star into the PUSH button's newest socket, which flashes as they land. */
export function lineToPush(gs: GameScene, x: number, y: number, chargesNow: number): void {
  const key = starTexture(gs);
  for (let i = 0; i < 3; i++) {
    const img = gs.add.image(0, 0, key).setDepth(3.3).setVisible(false);
    gs.flyingStars.push({ img, x: gs.camera.sx(x) + (i - 1) * 8 * gs.worldT(), y: gs.camera.sy(y), t0: gs.time.now + i * 70, socket: Math.max(0, chargesNow - 1), arrived: false });
  }
}

/** How long a gem's "+1 BOOST" word shows (ms). */
const GEM_WORD_MS = 900;

/**
 * A gem collected: it flies from where it hung to its socket in the push meter, with a burst and a chime, and a small
 * "+1 BOOST" pops where it was (REVIEW-11/12: players did not link the purple gems to the boost charges). With the
 * charges already full the word reads "BOOSTS FULL" and no gem flies.
 */
export function collectGem(
  gs: GameScene,
  x: number,
  y: number,
  chargesNow: number,
  full = false
): void {
  spawnFx(gs, 'gem-burst', x, y);
  const text = gs.add
    .text(0, 0, full ? 'BOOSTS FULL' : '+1 BOOST', { fontSize: '40px', fontStyle: '700', fontFamily: '"Pixelify Sans", monospace', color: full ? '#fff3c4' : '#ffa8f4', stroke: '#1b192e', strokeThickness: 9 })
    .setOrigin(0.5, 1)
    .setDepth(3.35)
    .setVisible(false);
  gs.gemWords.push({ text, x, y, t0: gs.time.now });
  if (full) return;
  const img = gs.add
    .image(0, 0, gs.art.texture('gem'), gs.art.index('gem', 'idle', 0))
    .setDepth(3.3)
    .setVisible(false);
  gs.flyingGems.push({
    img,
    x: gs.camera.sx(x),
    y: gs.camera.sy(y),
    t0: gs.time.now,
    socket: Math.max(0, chargesNow - 1),
  });
}

/** Push gems in the air: a bob and a sparkle; collected ones vanish (the sim decides the pick-up). */
export function drawGems(gs: GameScene, runner: ThrowRunner | null): void {
  const c = gs.camera;
  const T = gs.worldT();
  const [left, right] = c.visibleX();
  const taken = runner?.state.gemsTaken;
  gs.field.gems.forEach((gm, i) => {
    let img = gs.gemImages.get(i);
    const show = gm.x > left - 5 && gm.x < right + 5 && taken?.[i] !== true;
    if (!show) {
      img?.setVisible(false);
      return;
    }
    if (img === undefined) {
      img = gs.add
        .image(0, 0, gs.art.texture('gem'), gs.art.index('gem', 'idle', 0))
        // Under the name signs' boards (0.52 and up is theirs, signs.ts): a gem never hides a name.
        .setDepth(0.5);
      gs.gemImages.set(i, img);
    }
    const bob = gs.fx.reducedMotion
      ? 0
      : Math.sin(gs.time.now / 260 + gm.x) * 1.2 * T;
    const key = gs.art.frame('gem', 'idle', gs.time.now / (1000 / 60) + i * 11);
    // A soft pale halo behind the gem, pulsing gently: magenta reads on the pink fen sky too.
    fillDisc(gs.gfx.fillStyle(0xfffae6, 0.3 + 0.08 * Math.sin(gs.time.now / 260 + gm.x)), c.sx(gm.x) + gs.shake.x, c.sy(gm.y) + gs.shake.y + bob, 9 * T);
    img
      .setVisible(true)
      .setTexture(gs.art.texture('gem'), key)
      .setScale(T / UPSCALE)
      .setPosition(c.sx(gm.x) + gs.shake.x, c.sy(gm.y) + gs.shake.y + bob);
  });
  // "+1 BOOST" at each pick-up: a small pop, a slow rise, a fade (GEM_WORD_MS). Reduced motion: no pop, no rise.
  // In place, no new array per frame (docs/perf.md perf9).
  let keep = 0;
  for (const w of gs.gemWords) {
    const age = gs.time.now - w.t0;
    if (age > GEM_WORD_MS) {
      w.text.destroy();
      continue;
    }
    const T = gs.hudT();
    const reduced = gs.fx.reducedMotion;
    const pop = reduced ? 1 : 1 + 0.25 * Math.sin(Math.min(1, age / 200) * Math.PI);
    const rise = reduced ? 0 : (age / GEM_WORD_MS) * 14 * T;
    const fade = Math.min(1, age / 80, (GEM_WORD_MS - age) / 260);
    w.text.setVisible(true).setScale(((8 * T) / Math.max(1, w.text.height)) * pop).setAlpha(Math.max(0, fade));
    // Where the gem hung, in the world: it stays there as the camera moves on (kept inside the sides only).
    const half = w.text.displayWidth / 2 + 6 * T;
    const x = Math.max(half, Math.min(gs.scale.width - half, gs.camera.sx(w.x)));
    w.text.setPosition(Math.round(x), Math.round(gs.camera.sy(w.y) - 10 * gs.worldT() - rise));
    gs.gemWords[keep++] = w;
  }
  gs.gemWords.length = keep;
  // Gems flying to the meter: 0.45 s along a curve, growing, then the socket flashes.
  const rect = gs.canvasRect();
  const k = gs.scale.width / Math.max(1, rect.width);
  gs.flyingStars = gs.flyingStars.filter((f) => {
    const a = (gs.time.now - f.t0) / 500;
    const target = gs.hud.socketCentre(f.socket);
    if (a >= 1 || target === null) {
      if (target !== null && !f.arrived) gs.hud.flashSocket(f.socket);
      f.img.destroy();
      return false;
    }
    if (a < 0) return true;
    const e = a * a * (3 - 2 * a);
    const tx = (target.x - rect.left) * k;
    const ty = (target.y - rect.top) * k;
    const sc = gs.hudT() * (2.2 - 0.8 * e);
    f.img.setVisible(true).setDepth(a < 0.3 ? 1.1 : 3.3).setScale(sc / UPSCALE).setPosition(f.x + (tx - f.x) * e, f.y + (ty - f.y) * e - Math.sin(a * Math.PI) * 50 * gs.hudT());
    return true;
  });
  gs.flyingGems = gs.flyingGems.filter((f) => {
    const a = (gs.time.now - f.t0) / 450;
    const target = gs.hud.socketCentre(f.socket);
    if (a >= 1 || target === null) {
      f.img.destroy();
      return false;
    }
    const tx = (target.x - rect.left) * k;
    const ty = (target.y - rect.top) * k;
    const e = a * a * (3 - 2 * a);
    const x = f.x + (tx - f.x) * e;
    const y = f.y + (ty - f.y) * e - Math.sin(a * Math.PI) * 60 * gs.hudT();
    // In its own colours (no white flash frame), from its size in the world to its socket's size: never larger than the knight.
    const s0 = gs.worldT();
    const s1 = gs.hudT() * 1.2;
    f.img
      .setVisible(true)
      // Behind the knight while it leaves him, then over the scene on its way to the button.
      .setDepth(a < 0.3 ? 1.1 : 3.3)
      .setPosition(x, y)
      .setScale((s0 + (s1 - s0) * e) / UPSCALE)
      .setTexture(gs.art.texture('gem'), gs.art.frame('gem', 'idle', gs.time.now / (1000 / 60)));
    return true;
  });
}

/** A cloud puff typed by hand: w white, l light, b underside blue (a 26 x 9 mask). */
const HIGH_CLOUD = [
  '.........wwww.............',
  '......wwwwwwwww...wwww....',
  '....wwwwwwwwwwwwwwwwwwww..',
  '..wwwwwwwwwwwwwwwwwwwwwww.',
  '.wwwwwwwwwwwwwwwwwwwwwwwww',
  'wwwwwwwwwwwwwwwwwwwwwwwwww',
  'lllwwwwwwwwwwwwwwwwwwwllll',
  '.lllllllwwwwwwwwwwlllllll.',
  '...bbbbbbbbbbbbbbbbbbbb...',
];

/**
 * Clouds in the world between 45 and 120 m up, so the sky around a high
 * knight is never empty: seeded by place (the same each throw), drawn at the
 * world texel, moving with the world (the far sky picture stays still).
 */
/** The world clouds' tint per zone: white by day, pink in the fen and the grove, grey-violet on the moor, storm grey on the coast, pale violet at the edge, warm cream in the dunes, cold white on the ridge, dark ash over the Ember Foothills (advisor, 2026-11-19: no white cloud over a crater). */
const CLOUD_TINT: Record<BiomeId, number> = { camp: 0xffffff, fields: 0xffffff, village: 0xffffff, wood: 0xf4f8ff, fen: 0xffe6ee, moor: 0xdcd4e6, coast: 0x8a86a6, edge: 0xc8c4ec, beyond: 0xb4b0f0, dunes: 0xfff8e8, grove: 0xffe4f2, ridge: 0xf4faff, ember: 0x6e4c56, crystal: 0x2c5468, reef: 0x8cc8f4, forge: 0x7a8a96, banquet: 0xffe8c0, temple: 0xd8f0a0 };

export function drawHighClouds(gs: GameScene): void {
  const c = gs.camera;
  const T = gs.worldT();
  const [left, right] = c.visibleX();
  // The cloud is drawn once into a texture (nearest neighbour, UPSCALE per pixel), then pooled as sprites.
  if (!gs.textures.exists('hicloud')) {
    bakeTexture(gs, 'hicloud', HIGH_CLOUD[0]!.length * UPSCALE, HIGH_CLOUD.length * UPSCALE, (ctx) =>
      HIGH_CLOUD.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx++) {
          const ch = row[rx];
          if (ch === '.') continue;
          ctx.fillStyle = ch === 'w' ? '#ffffff' : ch === 'l' ? '#e0faff' : '#afe3fa';
          ctx.fillRect(rx * UPSCALE, ry * UPSCALE, UPSCALE, UPSCALE);
        }
      })
    );
  }
  const span = 14;
  let used = 0;
  for (let i = Math.floor(left / span) - 1; i <= Math.ceil(right / span) + 1; i++)
    for (let j = 0; j < 3; j++) {
      const seed = (((i * 2654435761) ^ (j * 40503)) >>> 0) / 4294967296;
      if (seed < 0.25) continue;
      const wx = i * span + seed * 12;
      const wy = gs.groundH(wx) + 25 + ((seed * 7.31) % 1) * (ALT_BANDS.thin - 34);
      const x0 = c.sx(wx) + gs.shake.x;
      const y0 = c.sy(wy) + gs.shake.y;
      if (y0 < -20 * T || y0 > gs.scale.height + 20 * T) continue;
      const k = seed > 0.7 ? 2 : 1;
      let img = gs.cloudImages[used];
      if (img === undefined) {
        img = gs.add.image(0, 0, 'hicloud').setOrigin(0, 0).setDepth(0.05).setAlpha(0.92);
        gs.cloudImages.push(img);
      }
      img.setVisible(true).setTint(CLOUD_TINT[biomeAt(zoneOrder(gs.field.day), wx)]).setScale((k * T) / UPSCALE).setPosition(Math.round(x0), Math.round(y0));
      used++;
    }
  for (let n = used; n < gs.cloudImages.length; n++) gs.cloudImages[n]?.setVisible(false);
}
