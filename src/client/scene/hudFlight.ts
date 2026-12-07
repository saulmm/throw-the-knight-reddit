import { CRIDES } from '../../shared/sim/tuning';
import { RIDE_WORD } from './creatureRides';
import { shownTwist } from '../twistArt';
import { bandTop, dragonKeepBox, drawSkyMarkers, isSky, reserveKeepouts, rightSlot } from './sky';
import { drawLavaMarker, reserveBurnSlot } from './lava';
import * as Phaser from 'phaser';
import { distanceOf, startCharges } from '../../shared/sim/sim';
import { ALT_BANDS, FLIER_RADIUS, LAUNCH, TAP } from '../../shared/sim/tuning';
import { BOOST_LIVE, BOOST_REARM, COLORS, FX, THROWS_PER_DAY } from '../tuning';
import { tierAt } from '../../shared/sim/zones';
import { ThrowRunner } from './runner';
import { UPSCALE } from '../gba/art';
import { COMBO_BIG, COMBO_RUNGS, COMBO_WORDS, comboGlow, comboHeat, comboScale, comboWordSize, fillDisc, HELMET_MARK, lerpColour, MARK, MINI_BOMB, STAR, WING } from './shared';
import type { GameScene } from './GameScene';
import { drawGauge, drawAngleDial, drawHints } from './stage';
import { bombRects, type ScreenBox } from './flight';
import { ribbonShowing } from './celebrate';
import { laneAlpha, laneBusy, laneDepth, laneTop, lessonHolds, quipBottom, recordHolds, smallLane, stackClaimObject, stackLastFrame } from './hudStack';
import { drawBestChase } from './bestChase';
import { haloRadius, MYTHIC_FROM, mythicWordBox } from './mythic';
import { group1, groupInt } from '../../shared/format';

/** The altitude gauge's top (m): the edge of space and a little of it. */
const GAUGE_TOP = ALT_BANDS.space + 30;

/** Wind streaks at high speed: short pale lines that rush past, more of them farther into the journey. */
/** A fine glyph pixel in units of the old large digits' texel (the fine glyph is 28 px tall against 16). */
const FINE_K = 16 / 28;

export function drawStreaks(gs: GameScene, runner: ThrowRunner | null, W: number, H: number): void {
  if (runner === null) return;
  const s = runner.state;
  if (gs.fx.reducedMotion) return;
  const speed = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
  const sb = gs.fx.sinceBlast();
  const snap = sb >= 0 && sb < FX.snapLines;
  if (speed < FX.streakSpeed && !snap && !s.fever) return;
  const g = gs.gfx;
  const u = gs.u;
  // Review 5 (far throws turned to noise): from x8 the lines are half as many, thinner and fainter.
  const calm = s.combo >= 8 ? 0.5 : 1;
  const n = Math.round((6 + 2 * tierAt(s.x)) * (s.fever ? 2 : 1) * calm);
  const k = snap ? 1 : Math.min(1, (speed - FX.streakSpeed) / 40);
  // No line crosses the knight's halo: each line is cut around a circle on him.
  const kb = gs.sKnight.getBounds();
  const r = Math.max(14 * gs.worldT(), haloRadius(gs, s.combo));
  for (let i = 0; i < n; i++) {
    const seed = (i * 0.618 + 0.31) % 1;
    const y = (seed * 0.8 + 0.05) * H;
    const x = W - ((gs.time.now * (0.9 + seed) * speed * 0.02 + seed * W * 3) % (W * 1.4));
    const fever = runner.state.fever;
    const x1 = x + (fever ? 60 + 90 * seed : 30 + 50 * seed) * u * Math.max(k, fever ? 1 : 0);
    g.lineStyle((fever ? (calm < 1 ? 2 : 4) : 1.5) * u, fever ? (i % 3 === 0 ? 0xfa5119 : MARK.gold) : 0xfffaf0, (fever ? 0.8 : 0.35) * k * calm);
    const dy = y - kb.centerY;
    if (gs.sKnight.visible && Math.abs(dy) < r) {
      const dx = Math.sqrt(r * r - dy * dy);
      if (x < kb.centerX - dx) g.lineBetween(x, y, Math.min(x1, kb.centerX - dx), y);
      if (x1 > kb.centerX + dx) g.lineBetween(Math.max(x, kb.centerX + dx), y, x1, y);
    } else g.lineBetween(x, y, x1, y);
  }
}


/**
 * Near-plane wisps on the first climb (review 7, R7-5: the first seconds were empty sky): a few soft cloud wisps
 * nearer than the knight stream past against his travel, faster than the scene, so the launch reads as speed. Only
 * in the air for the first CLIMB_WISPS seconds of a throw, faded in and out; none with reduced motion.
 */
const CLIMB_WISPS = 3.2;
/** The wisps' travel so far (screen px), integrated each frame so a change of speed never jumps them. */
const wisp = { x: 0, y: 0, at: 0 };
export function drawClimbWisps(gs: GameScene, runner: ThrowRunner | null, W: number, H: number): void {
  const p = gs.phase;
  if (runner === null || p.kind !== 'flight' || gs.fx.reducedMotion || gs.demo !== null) return;
  const s = runner.state;
  const t = p.t;
  if (t > CLIMB_WISPS || s.grounded || s.y < 8) return;
  const fade = Math.min(1, (t - 0.15) / 0.3, (CLIMB_WISPS - t) / 0.6);
  if (fade <= 0) return;
  const g = gs.gfx;
  const T = gs.worldT();
  // Screen motion of a near plane: against his velocity, 1.7 times the scene's (camera px per metre).
  const k = gs.camera.scale * 1.7;
  const now = gs.time.now;
  const dt = Math.min(0.05, Math.max(0, (now - wisp.at) / 1000));
  wisp.at = now;
  wisp.x -= s.vx * k * dt;
  wisp.y += s.vy * k * dt * 0.6;
  const span = W * 1.5;
  for (let i = 0; i < 5; i++) {
    const seed = (i * 0.618 + 0.17) % 1;
    const len = (34 + 24 * seed) * T;
    const x = ((((seed * span + wisp.x * (0.8 + 0.4 * seed)) % span) + span) % span) - len;
    const y = (((((seed * 0.9 + 0.05) * H + wisp.y) % H) + H) % H);
    const a = (0.5 + 0.2 * seed) * fade;
    // A wisp: three soft overlapping ovals, the middle one brightest, along the direction of travel.
    g.fillStyle(0xffffff, Math.min(1, a * 1.1)).fillEllipse(x, y, len, 4 * T, 24);
    g.fillStyle(0xffffff, Math.min(1, a * 1.5)).fillEllipse(x + len * 0.15, y - 0.8 * T, len * 0.6, 3 * T, 24);
    g.fillStyle(0xdbe9f7, Math.min(1, a * 1.1)).fillEllipse(x - len * 0.2, y + 1.4 * T, len * 0.55, 2 * T, 24);
  }
}

/**
 * The combo: a big "x3" beside the knight from the second blast in a row,
 * popping on each new one; a word at 3, 5, 8, and 12; a small sad grey
 * drop when the ground ends it. Fever (a combo of 5) warms the screen.
 */
export function drawCombo(gs: GameScene, runner: ThrowRunner | null): void {
  const d = gs.comboDigits;
  d.begin();
  const p = gs.phase;
  const c = gs.camera;
  const T = gs.worldT();
  const combo = runner !== null && p.kind === 'flight' ? runner.state.combo : 0;
  gs.comboRect = null;
  if (combo !== gs.lastCombo) {
    if (combo > gs.lastCombo) {
      gs.comboPopAt = gs.time.now;
      gs.bestCombo = Math.max(gs.bestCombo, combo);
      // Under a ribbon or another big word in the lane a small rung's word stays away: the number carries it (review 7, R7-7).
      const word = (ribbonShowing() || laneBusy(gs, 'combo')) && combo < 8 ? undefined : COMBO_WORDS[combo];
      if (word !== undefined) {
        const heat = comboHeat(combo);
        // From x10 (mythic.ts) the word is drawn letter by letter in cycling colours: this one keeps only its box.
        const mythic = combo >= MYTHIC_FROM;
        // The x10+ words use a box text drawn once in idle time (mythic.ts): redrawing and uploading the scene's word
        // in the x10 frame was most of its long task at 6x (REVIEW-9). The others keep the scene's own word.
        const next = mythic ? mythicWordBox(gs, word) : gs.comboWordMain;
        if (next !== gs.comboWord) {
          gs.comboWord.setVisible(false);
          gs.comboWord = next;
        }
        if (!mythic) gs.comboWord.setText(word).setColor(`#${heat.toString(16).padStart(6, '0')}`);
        gs.comboWordCombo = combo;
        gs.comboWordAt = gs.time.now;
        // From x10 the rung has its own sound (transcend, mythic, legend).
        if (!mythic) gs.sfxMap.sfx.play('comboWord', { combo });
      }
    } else if (gs.lastCombo >= 2) {
      gs.comboDropAt = gs.time.now;
      gs.comboDropped = gs.lastCombo;
    }
    gs.lastCombo = combo;
  }
  if (runner !== null && p.kind === 'flight') {
    const pos = runner.position();
    // On a rocket the label rises above its nose.
    const ky = c.sy(pos.y) + gs.shake.y - (runner.state.ride > 0 ? 12 * T : 0);
    // Beside the knight's box, never on it: right of him, or left when the right edge has no room.
    const kb = gs.sKnight.getBounds();
    const W = gs.scale.width;
    const beside = (w: number): number => (kb.right + 4 * T + w <= W - 4 * T ? kb.right + 4 * T + w / 2 : kb.left - 4 * T - w / 2);
    // Review 5: one combo word at a time. While this step's word shows, it carries the step and the number waits.
    const wordAge = (gs.time.now - gs.comboWordAt) / 1000;
    const wordOn = gs.comboWordCombo === combo && wordAge < (COMBO_BIG.includes(combo) || combo >= MYTHIC_FROM ? 1.3 : 0.9);
    // Under the tutorial's bomb lesson the count waits too (REVIEW-15 #3): one text at a time on the knight.
    if (combo >= 2 && !wordOn && !lessonHolds()) {
      const age = (gs.time.now - gs.comboPopAt) / 1000;
      // Each step is bigger and hotter than the last; a big rung pops harder.
      const kick = COMBO_BIG.includes(combo) ? 0.3 : 0.14;
      const pop = gs.fx.reducedMotion ? 1 : 1 + kick * Math.sin(Math.min(1, age / 0.25) * Math.PI);
      const texel = T * comboScale(combo) * FINE_K;
      const text = `x${combo}`;
      // A free slot (review: it sat on distance posts and hanging bombs): right of him level with his helmet, then
      // left, above, below; the first whose box stays on screen and meets no bomb, post board, or the step's word.
      const w = d.width(text, 'fine', texel * pop);
      const h = d.height('fine', texel * pop);
      const H = gs.scale.height;
      const blockers: ScreenBox[] = [...bombRects(gs, runner, pos.x), ...gs.signRects, ...gs.cardBoxes, ...(gs.gaugeBox !== null ? [gs.gaugeBox] : [])];
      // On the dragon: off its body and head (its fire too), not only off the knight on its back.
      const dragon = runner.state.mount > 0 ? dragonKeepBox() : null;
      if (dragon !== null) blockers.push(dragon);
      // The readout and its lines, and the words placed in the last frame (a record ribbon and its sub-line): the count
      // never sits on them (REVIEW-14 #3: "x15" on the readout and NEW RECORD!, an "x" in front of the readout).
      const lines = gs.hudLines > 0 ? gs.hudLines : gs.readoutRect !== null ? gs.readoutRect.y + gs.readoutRect.h : -1;
      if (lines > 0) blockers.push({ l: 0, r: W, t: 0, b: lines });
      for (const sb of stackLastFrame(gs)) blockers.push(sb);
      if (gs.comboWord.visible) {
        const wb = gs.comboWord.getBounds();
        blockers.push({ l: wb.left, r: wb.right, t: wb.top, b: wb.bottom });
      }
      // The zone title in the small lane (last frame's place, drawBanner): the count takes another slot, so the name
      // never sits behind it (p320: "The Mill Fields" behind x4 on the dragon).
      if (gs.banner.visible) {
        const bb = gs.banner.getBounds(BANNER_BOX);
        blockers.push({ l: bb.left, r: bb.right, t: bb.top, b: bb.bottom });
      }
      // Each slot is the label's centre x and baseline y.
      // From x8 the label stays out of his clear halo (the aura from x10).
      const halo = haloRadius(gs, combo);
      const gx = Math.max(4 * T, halo - kb.width / 2);
      const gy = Math.max(4 * T, halo - kb.height / 2);
      const slots: [number, number][] = [
        [kb.right + gx + w / 2, ky + 2 * T],
        [kb.left - gx - w / 2, ky + 2 * T],
        [kb.centerX, kb.top - gy],
        [kb.centerX, kb.bottom + gy + h],
      ];
      const pad = 2 * T;
      const fits = ([x, y]: [number, number]): boolean =>
        x - w / 2 >= 4 * T && x + w / 2 <= W - 4 * T && y - h >= 0 && y <= H &&
        !blockers.some((b) => b.r > x - w / 2 - pad && b.l < x + w / 2 + pad && b.b > y - h - pad && b.t < y + pad);
      // No free slot: right of the halo, or left of it when the right edge has no room.
      const [rx, ry] = slots[0] ?? [0, 0];
      const free = slots.find(fits);
      const [x, y] = free ?? (rx + w / 2 <= W - 4 * T ? [rx, ry] : (slots[1] ?? [rx, ry]));
      // No free slot under a record ribbon: the record wins, the count waits (it shows again in a frame or two).
      const hold = free === undefined && recordHolds(gs);
      gs.comboRect = hold ? null : { x: x - w / 2, y: y - h, w, h };
      if (!hold) d.draw(text, x, y, 'fine', texel, pop, undefined, combo >= 3 ? comboHeat(combo) : undefined);
    }
    const da = (gs.time.now - gs.comboDropAt) / 1000;
    if (da < 0.6 && gs.comboDropped >= 2) {
      const text = `x${gs.comboDropped}`;
      const texel = T * (1 - da) * (9 / 28);
      d.draw(text, beside(d.width(text, 'fine', texel)), ky + 2 * T + da * 30 * T, 'fine', texel);
    }
  }
  d.end();
  const wa = (gs.time.now - gs.comboWordAt) / 1000;
  const big = COMBO_BIG.includes(gs.comboWordCombo);
  const wordLife = big || gs.comboWordCombo >= MYTHIC_FROM ? 1.3 : 0.9;
  if (wa < wordLife) {
    const H = gs.hudT();
    const pop = gs.fx.reducedMotion ? 1 : 1 + (big ? 0.2 : 0.12) * Math.sin(Math.min(1, wa / 0.3) * Math.PI);
    // Its size grows with the step; never wider than the screen less a margin.
    const want = comboWordSize(gs.comboWordCombo) * H;
    // From x10 the word is at most 78% of the screen's width, so it leaves the edges (and their markers) clear.
    const mythic = gs.comboWordCombo >= MYTHIC_FROM;
    const fit = Math.min(gs.scale.width - 24 * H, mythic ? gs.scale.width * 0.78 : Infinity) / Math.max(1, gs.comboWord.width);
    gs.comboWord
      .setVisible(true)
      .setAlpha(wa > wordLife - 0.3 ? 1 - (wa - (wordLife - 0.3)) / 0.3 : 1)
      // From x10 the pop stays inside the width cap too.
      .setScale(mythic ? Math.min((want / Math.max(1, gs.comboWord.height)) * pop, fit) : Math.min(want / Math.max(1, gs.comboWord.height), fit) * pop)
      // The big-word lane under the readout and the small lane (hudStack.ts laneTop), never on the knight.
      .setOrigin(0.5, 0)
      .setPosition(gs.scale.width / 2, laneTop(gs, 0, 0, -1e9));
    // Review 3: never on the knight. When the slot meets his box, the word goes under him (or over him near the buttons).
    if (runner !== null && p.kind === 'flight') {
      const kb = gs.sKnight.getBounds();
      const wb = gs.comboWord.getBounds();
      // From x10 the margin includes the aura and the halo (mythic.ts), and the letters' bounce (10 HUD texels).
      const m = Math.max(6 * H, haloRadius(gs, gs.comboWordCombo) - Math.min(kb.width, kb.height) / 2);
      const lift = mythic ? 10 * H : 0;
      if (wb.bottom > kb.top - m - lift && wb.top < kb.bottom + m && wb.right > kb.left - m && wb.left < kb.right + m) {
        const below = kb.bottom + m + lift;
        const above = kb.top - m - wb.height;
        const floor = gs.scale.height * 0.8;
        if (below + wb.height <= floor) gs.comboWord.setY(below);
        else if (above >= lift) gs.comboWord.setY(above);
        else if (mythic) {
          // No room for the whole word above or below: it shrinks into the larger gap.
          const roomBelow = floor - below;
          const roomAbove = kb.top - m - lift;
          const room = Math.max(roomBelow, roomAbove);
          const k = Math.min(1, Math.max(0.4, room / Math.max(1, wb.height)));
          gs.comboWord.setScale(gs.comboWord.scaleX * k);
          gs.comboWord.setY(roomBelow >= roomAbove ? below : kb.top - m - wb.height * k);
        } else gs.comboWord.setY(Math.max(0, above));
      }
      if (Phaser.Geom.Rectangle.Overlaps(gs.comboWord.getBounds(), kb)) gs.comboWord.setAlpha(Math.min(gs.comboWord.alpha, 0.25));
    }
    // The altitude gauge and its label at the left edge are a keep-out box too (the big x10+ words reached them): the
    // word stays centred and narrows to clear it; when it would get too small, it moves over or under the gauge.
    const gb = gs.gaugeBox;
    if (gb !== null) {
      const meets = (): boolean => {
        const wb = gs.comboWord.getBounds();
        return wb.left < gb.r && wb.right > gb.l && wb.top < gb.b && wb.bottom > gb.t;
      };
      if (meets()) {
        const wb = gs.comboWord.getBounds();
        const k = Math.min(1, (gs.scale.width - 2 * gb.r) / Math.max(1, wb.width));
        if (k >= 0.6) gs.comboWord.setScale(gs.comboWord.scaleX * k);
        if (meets()) {
          const h = gs.comboWord.getBounds().height;
          gs.comboWord.setY(gb.t - h - 2 * H >= gs.scale.height * 0.12 ? gb.t - h - 2 * H : gb.b + 2 * H);
        }
      }
    }
    // One big word at a time (hudStack.ts laneAlpha): a newer ribbon or hero word sends it out fast.
    const lane = laneAlpha(gs, 'combo', gs.comboWordAt);
    gs.comboWord.setAlpha(gs.comboWord.alpha * lane).setDepth(laneDepth(4.4, lane));
    stackClaimObject(gs, gs.comboWord);
  } else gs.comboWord.setVisible(false);
  // A full star line: "STAR LINE! +1 BOOST" pops by the knight and a charge wing flies to the HUD.
  const la = (gs.time.now - gs.lineAt) / 1000;
  if (LINE_WORD && la < 0.7 && runner !== null && p.kind === 'flight') {
    const pos = runner.position();
    const kx = c.sx(pos.x) + gs.shake.x;
    const ky = c.sy(pos.y) + gs.shake.y;
    const pop = gs.fx.reducedMotion ? 1 : 1 + 0.12 * Math.sin(Math.min(1, la / 0.25) * Math.PI);
    // Above his sprite's box with a gap, never on him.
    const kb = gs.sKnight.getBounds();
    const sc = ((14 * T) / Math.max(1, gs.lineWord.height)) * pop;
    gs.lineWord.setVisible(true).setAlpha(la > 0.5 ? 1 - (la - 0.5) / 0.2 : 1).setScale(sc).setPosition(kx, Math.min(ky - 20 * T, kb.top - 3 * T - (gs.lineWord.height * sc) / 2));
    // The line's stars fly into the PUSH button (pickups.ts lineToPush), so the word visibly gives a push.
  } else gs.lineWord.setVisible(false);
  // Fever: a pulsing glow and flames around the knight, embers off his trail, and a flickering warm vignette.
  const fever = runner !== null && p.kind === 'flight' && runner.state.fever;
  const fx = gs.feverFx;
  fx.clear();
  gs.sFever.setVisible(false);
  if (fever && runner !== null) {
    const pos = runner.position();
    const kx = c.sx(pos.x) + gs.shake.x;
    const ky = c.sy(pos.y) + gs.shake.y;
    const pulse = 0.5 + 0.5 * Math.sin(gs.time.now / 90);
    // From x10 the fever layer steps back to half, so the mythic aura (mythic.ts) leads.
    const dim = runner.state.combo >= MYTHIC_FROM ? 0.5 : 1;
    for (let r = 3; r >= 1; r--) fx.fillStyle(r === 3 ? 0xfa5119 : r === 2 ? 0xffb726 : 0xfff9b2, (0.12 + 0.08 * pulse) * dim).fillCircle(kx, ky, (6 + r * 5 + pulse * 2) * T);
    // The fever flame from the fx sheet, behind the knight (knight box, centre (12, 13)).
    const wt = gs.worldT();
    gs.sFever
      .setVisible(true)
      .setTexture(gs.art.texture('fx'), gs.art.frame('fx', 'fever', gs.time.now / (1000 / 60)))
      .setOrigin(12 / 24, 13 / 24)
      .setScale(wt / gs.art.upscaleOf('fx'))
      .setAlpha(dim)
      .setPosition(kx, ky);
    // Embers: small sparks falling off the path behind him.
    for (let i = 0; i < 10; i++) {
      const q = gs.trail[gs.trail.length - 1 - i * 3];
      if (q === undefined) break;
      const age = ((gs.time.now / 1000 + i * 0.13) % 0.8) / 0.8;
      fx.fillStyle(i % 2 === 0 ? 0xffb726 : 0xfa5119, 1 - age).fillRect(Math.round(c.sx(q.x) + (i % 3 - 1) * 3 * T), Math.round(c.sy(q.y) + age * 14 * T), Math.ceil(1.5 * T), Math.ceil(1.5 * T));
    }
  }
  // The screen-edge glow climbs the ladder: from x2 it grows wider, stronger, and hotter at each step; it breathes slowly.
  const combo2 = runner !== null && p.kind === 'flight' ? runner.state.combo : 0;
  const glow = comboGlow(combo2);
  // From x10 the glow stays with reduced motion too (still, no breathing): reduced motion keeps the colours.
  const still = gs.fx.reducedMotion;
  if (glow.alpha > 0 && (!still || combo2 >= MYTHIC_FROM)) {
    const W = gs.scale.width;
    const H = gs.scale.height;
    // From x12 the heat glows white-hot blue and gold in turn, slowly.
    const col = combo2 >= 12 && !still ? lerpColour(comboHeat(combo2), MARK.goldLight, 0.5 + 0.5 * Math.sin(gs.time.now / 450)) : comboHeat(combo2);
    // A big rung flares: the edges brighten and widen for half a second, then ease back.
    const fl = still ? 0 : Math.max(0, 1 - (gs.time.now - gs.comboFlareAt) / 500);
    // From x10 the edges glow at 60%, so the aura and the knight lead (review 5: pink everywhere).
    const top = combo2 >= MYTHIC_FROM ? 0.6 : 1;
    const a = Math.min(0.75, glow.alpha * (still ? 1 : 0.9 + 0.1 * Math.sin(gs.time.now / 220)) + 0.3 * fl * fl) * top;
    const band = Math.min(W, H) * Math.min(0.5, glow.band + 0.08 * fl);
    fx.fillGradientStyle(col, col, col, col, a, a, 0, 0).fillRect(0, 0, W, band);
    fx.fillGradientStyle(col, col, col, col, 0, 0, a, a).fillRect(0, H - band, W, band);
    fx.fillGradientStyle(col, col, col, col, a, 0, a, 0).fillRect(0, 0, band, H);
    fx.fillGradientStyle(col, col, col, col, 0, a, 0, a).fillRect(W - band, 0, band, H);
  }
}


/**
 * The near plane that carries the speed: pale streaks across the soil at high speed, and speed lines on a rocket
 * ride. No grass blades (user, 2026-11-23: "weird grasses on the floor"): a plane at another parallax cannot stand
 * on the ground line, so its blades sank into the soil band, green in every zone; the baked ground strip already
 * carries each zone's own plants on the surface (art/zones/*.ts top_decor).
 */
export function drawNearSpeed(gs: GameScene, runner: ThrowRunner | null, W: number): void {
  const g = gs.front;
  g.clear();
  const c = gs.camera;
  const T = gs.worldT();
  const [left] = c.visibleX();
  // Streaks on the soil at speed: short pale dashes, longer the faster.
  if (runner === null || gs.fx.reducedMotion) return;
  if (runner.state.ride > 0) {
    // Riding a rocket: long white speed lines rushing past him, above and below.
    const pos = runner.position();
    const ky = c.sy(pos.y) + gs.shake.y;
    const now = gs.time.now / 1000;
    for (let i = 0; i < 10; i++) {
      const seed = (i * 0.618 + 0.31) % 1;
      const y = ky + (seed - 0.5) * 70 * T;
      if (Math.abs(y - ky) < 6 * T) continue;
      const len = (30 + seed * 40) * T;
      const x = W - ((now * (900 + seed * 500) + seed * W * 3) % (W + len * 2));
      g.fillStyle(0xffffff, 0.55 + 0.3 * seed).fillRect(Math.round(x), Math.round(y), Math.round(len), Math.max(1, Math.round(T)));
    }
  }
  const sp = Math.abs(runner.state.vx);
  if (sp < 40) return;
  const len = Math.min(40, (sp - 40) * 0.25) * T;
  for (let i = 0; i < 9; i++) {
    const seed = (i * 0.618 + 0.17) % 1;
    const m = Math.floor(left / 11) * 11 + i * 11 + seed * 6;
    const x = c.sx(m) + gs.shake.x;
    const y = c.sy(gs.groundH(m)) + gs.shake.y + (14 + seed * 30) * T;
    g.fillStyle(0xf2d08d, 0.55).fillRect(Math.round(x), Math.round(y), Math.round(len), Math.round(T));
  }
}


/**
 * The zone name, shown briefly the first time the flier enters a zone today. One title at a time (review 4: the gate,
 * a low copy, and this one showed together): it has one slot under the readout and its lines (and under the combo
 * word while that shows), and it stays hidden while a zone gate's own sign is readable on screen.
 */
/** A big word holds the lane (hudStack.ts laneBusy): the armed word and the best chase wait for it. */
export function bigComboWord(gs: GameScene): boolean {
  return laneBusy(gs) || (gs.comboWord.visible && gs.comboWord.alpha > 0.05) || ribbonShowing();
}

/** A mission chip shows: the zone title waits (GameScene holds its clock), so the two never pile up. */
export function smallLaneBusy(gs: GameScene): boolean {
  return gs.hud.toastShowing() || recordHolds(gs);
}

/** drawBanner's knight box, reused: getBounds() makes a new Rectangle on each call (docs/perf.md perf9). */
const KNIGHT_BOX = new Phaser.Geom.Rectangle();
/** The zone title's box, reused (drawBanner and the combo count's slot test). */
const BANNER_BOX = new Phaser.Geom.Rectangle();

export function drawBanner(gs: GameScene, W: number, H: number): void {
  // In flight a mission chip drops in at the top edge, small, over the throw helmets (REVIEW-11/12: chips in the lane
  // under the readout sat over the knight and the big words); it fades back when the knight climbs into its band.
  // Elsewhere the chips keep their CSS place.
  const css = W / Math.max(1, gs.canvasRect().width);
  const flying = gs.phase.kind === 'flight';
  gs.hud.setToastEdge(flying, flying && gs.sKnight.visible ? gs.sKnight.getBounds(KNIGHT_BOX).top / css : null);
  gs.hud.setSmallLaneTop(flying ? 'edge' : null);
  const t = gs.bannerAge / FX.zoneBanner;
  // Never after the stop (review 7, R7-7: a zone title faded in over the end card's scene).
  const p = gs.phase;
  if (t < 1 && (p.kind === 'landed' || p.kind === 'result' || (p.kind === 'flight' && p.runner.state.atRest))) {
    gs.bannerAge = FX.zoneBanner;
    gs.banner.setVisible(false);
    return;
  }
  if (t < 1 && smallLaneBusy(gs)) {
    gs.banner.setVisible(false);
    return;
  }
  if (t >= 1) {
    gs.banner.setVisible(false);
    gs.bannerGate = 0;
    return;
  }
  const T = gs.hudT();
  const gate = gs.gateLabels.some((l) => l.visible && l.alpha > 0.5 && l.x > 0 && l.x < W && l.y > 0 && l.y < H);
  // The gate's sign carries the name: the banner fades out while it shows (eased, so it never pops).
  if (gs.bannerAge < 0.05) gs.bannerGate = gate ? 1 : 0;
  else gs.bannerGate += ((gate ? 1 : 0) - gs.bannerGate) * Math.min(1, (gs.game.loop.delta / 1000) * 8);
  const alpha = Math.min(1, t * 6, (1 - t) * 4) * (1 - gs.bannerGate);
  // In the small lane under the readout (hudStack.ts smallLane), with the mission chips: never in the big words' lane.
  const lane = smallLane(gs);
  const fit = Math.min(1, lane.h / Math.max(1, gs.banner.height), (W - 24 * T) / Math.max(1, gs.banner.width));
  const sc = fit * (0.92 + 0.08 * Math.min(1, t * 5));
  gs.banner.setScale(sc);
  gs.bannerY = lane.top + lane.h / 2;
  gs.banner.setVisible(alpha > 0.01).setAlpha(alpha).setPosition(W / 2, gs.bannerY);
  stackClaimObject(gs, gs.banner);
  // Over the knight it fades, so it never hides him. His combo count keeps off it (drawCombo); when the count has
  // no other slot, the name gives way (hidden, still claiming its place), never a pale word behind the count.
  const bb = gs.banner.getBounds(BANNER_BOX);
  const cr = gs.comboRect;
  const onCount = cr !== null && bb.x < cr.x + cr.w && bb.right > cr.x && bb.y < cr.y + cr.h && bb.bottom > cr.y;
  if (gs.phase.kind === 'flight' && onCount) gs.banner.setAlpha(0);
  else if (gs.phase.kind === 'flight' && Phaser.Geom.Rectangle.Overlaps(bb, gs.sKnight.getBounds(KNIGHT_BOX))) gs.banner.setAlpha(Math.min(alpha, 0.25));
}


/** The push meter: charges as gem sockets; at the aim it shows the start count. */
export function updateMeter(gs: GameScene, runner: ThrowRunner | null): void {
  const p = gs.phase;
  gs.hud.setKeys(gs.keyboard);
  if (p.kind === 'result' || gs.demo !== null && p.kind !== 'flight') {
    gs.hud.showPushes(null, { aim: false, pulse: false, keyboard: false });
    return;
  }
  // Gems still flying are not in their socket yet.
  const flying = gs.flyingGems.length;
  // At the aim: the launch count, with the day's twist (Boost Day starts with one more).
  const n = runner === null ? startCharges(gs.field.twist) : Math.max(0, runner.state.charges - flying);
  const falling = runner !== null && p.kind === 'flight' && !runner.state.grounded && runner.state.vy < -5;
  gs.hud.showPushes(n, { aim: runner === null, pulse: falling, keyboard: gs.keyboard, rest: p.kind === 'landed' });
  // REVIEW-13 #2: the button fills in while BOOST is not live yet (flight.ts push drops taps then): after the launch,
  // and after a BOOST that spent a charge (BOOST_REARM), while a charge is left to refill toward.
  const rearm = runner !== null && runner.state.charges > 0 ? Math.min(1, (gs.time.now - gs.boostSpentAt) / (BOOST_REARM * 1000)) : 1;
  gs.hud.boostWarm(p.kind === 'flight' && gs.demo === null ? Math.min(1, p.t / BOOST_LIVE, rearm) : 1);
  const s = runner?.state;
  const cr = p.kind === 'flight' && s !== undefined && s.cride.left > 0 && s.cride.kind !== null ? s.cride : null;
  // The dragon first, as in the sim's input order (sim.ts: on the dragon BOOST is its fire dash, even on a creature
  // ride; from RIDE_SINCE the two never run together, but a replay of an older day can still have both).
  if (p.kind === 'flight' && s !== undefined && s.mount > 0) gs.hud.dragonMode(s.dashUsed ? 'used' : 'dash');
  else if (cr !== null && cr.kind !== null) gs.hud.dragonMode(cr.acts < CRIDES.kinds[cr.kind].acts ? 'dash' : 'used', RIDE_WORD[cr.kind]);
  else gs.hud.dragonMode(null);
}


/**
 * Dashed lines at the highest points: the current throw's (rising with the
 * knight) and the day's (fainter, labelled); merged when they are close.
 * Passing above the day's line pops it with a chime.
 */
export function drawTopLines(gs: GameScene, runner: ThrowRunner | null): void {
  const c = gs.camera;
  const g = gs.gfx;
  const T = gs.worldT();
  const W = gs.scale.width;
  // Only in flight: at the aim the day's line and its label would sit behind the push preview, and the stop belongs to the callout.
  if (gs.phase.kind !== 'flight') {
    gs.maxLabel.setVisible(false);
    return;
  }
  // The throw's line shows once he has started to fall from his first apex, and only from 15 m up: none near the catapult.
  const top0 = runner !== null ? Math.max(0, runner.state.topY - FLIER_RADIUS) : 0;
  const falling = runner !== null && runner.state.y < runner.state.topY - 2;
  const throwTop = top0 >= 15 && falling ? top0 : 0;
  if (throwTop > gs.dayTop && gs.dayTop > 2 && !gs.passedDayTop && gs.phase.kind === 'flight' && !gs.practice) {
    gs.passedDayTop = true;
    gs.topPopAt = gs.time.now;
    gs.sfxMap.sfx.play('star', { combo: 10 });
  }
  const dash = (yM: number, alpha: number, width: number): void => {
    const y = c.sy(yM) + gs.shake.y;
    if (y < -4 || y > gs.scale.height + 4) return;
    const step = 10 * T;
    const off = ((c.sx(0) % step) + step) % step;
    for (let x = off - step; x < W; x += step) g.fillStyle(0xffffff, alpha).fillRect(Math.round(x), Math.round(y), Math.round(6 * T), Math.max(1, Math.round(width * T)));
  };
  const close = Math.abs(throwTop - gs.dayTop) < 3;
  const pop = Math.max(0, 1 - (gs.time.now - gs.topPopAt) / 400);
  if (throwTop > 2 && !close) dash(throwTop, 0.8, 1);
  const shownDay = Math.max(gs.dayTop, close ? throwTop : 0);
  if (shownDay >= 15) {
    dash(shownDay, close ? 0.75 : 0.45, 1 + pop);
    const y = c.sy(shownDay) + gs.shake.y;
    // Its own slot: on the line at the left edge, and never higher than under the readout, the "to beat" line, and the combo meter.
    const H = gs.hudT();
    const r = gs.readoutRect;
    const floor = (r !== null ? r.y + r.h : 26 * H) + 22 * H;
    gs.fontSize(gs.maxLabel, Math.round(7 * H * (1 + 0.4 * pop)))
      .setVisible(MAX_LABEL && y > 0 && y < gs.scale.height)
      .setText(`max ${group1(shownDay)} m`)
      .setPosition(16 * H, Math.max(floor, y - 2 * T)) // right of the altitude gauge (4 to 13 H)
      .setOrigin(0, 1);
  } else gs.maxLabel.setVisible(false);
}


/** Review 3 (simple): no wind icon and no LINE! word; the arc and the PUSH gems say it. */
const WIND_ICON = false;
const LINE_WORD = false;
const MAX_LABEL = false;

/**
 * The wind: a pixel pennant on a pole, top right. It streams out with the
 * wind's direction, longer for a stronger wind, and flutters; calm, it
 * hangs. Under it, an arrow and three strength bars: no number.
 */
export function drawWind(gs: GameScene, g: Phaser.GameObjects.Graphics, W: number): void {
  // The wind matters for the aim only: it shows there and not in flight, where the readout owns the top.
  const k = gs.phase.kind;
  if (k !== 'angle' && k !== 'lock' && k !== 'power' && k !== 'fire') {
    return;
  }
  // Review 3: the aim arc already shows the wind's effect; the flag-arrow-bars icon is clutter.
  if (!WIND_ICON) return;
  if (gs.throwsSeen === 0 && gs.demo === null) return; // start: the very first throw is uncluttered (no wind flag)
  const T = gs.hudT();
  const wind = gs.field.wind;
  const x = W - 30 * T;
  // Under the two icon buttons in the top right corner (their 44 CSS px touch row), with air between.
  const rect = gs.canvasRect();
  const top = 8 * T + 48 * (gs.scale.width / Math.max(1, rect.width));
  const px = (x0: number, y0: number, w: number, h: number, col: number): void => {
    g.fillStyle(col, 1).fillRect(Math.round(x0), Math.round(y0), Math.round(w * T), Math.round(h * T));
  };
  // The pole with a gold knob.
  px(x - 2 * T, top - T, 4, 24, MARK.ink);
  px(x - T, top, 2, 22, MARK.woodLight);
  px(x - 2 * T, top - 3 * T, 4, 3, MARK.ink);
  px(x - T, top - 2 * T, 2, 2, MARK.gold);
  const dir = wind >= 0 ? 1 : -1;
  const strength = Math.min(1, Math.abs(wind) / 5);
  const len = 6 + 12 * strength;
  const flutter = gs.fx.reducedMotion ? 0 : Math.sin(gs.time.now / (180 - 80 * strength)) * (1 + strength);
  // Calm hangs down along the pole; wind streams out and droops less the stronger it is.
  const droop = (1 - strength) * 6;
  const base = top + T;
  const tipX = x + dir * (len * T);
  const tipY = base + (3 + droop + flutter) * T;
  const pts = (o: number): Phaser.Math.Vector2[] => [
    new Phaser.Math.Vector2(x + dir * T, base - o * T),
    new Phaser.Math.Vector2(tipX + dir * o * T, tipY),
    new Phaser.Math.Vector2(x + dir * T, base + (7 + o) * T),
  ];
  g.fillStyle(MARK.ink, 1).fillPoints(pts(1), true);
  g.fillStyle(MARK.red, 1).fillPoints(pts(0), true);
  g.fillStyle(MARK.redLight, 1).fillRect(Math.round(dir > 0 ? x + T : x - 3 * T), Math.round(base), Math.round(2 * T), Math.round(7 * T));
  // Under the pole: an arrow the way the wind blows and three strength bars (no number), in ink with cream outlines.
  const ay = top + 27 * T;
  const ax = x - 10 * T;
  const tip = ax + dir * 7 * T;
  const tail = ax - dir * 7 * T;
  g.fillStyle(0xfffae6, 1).fillRect(Math.round(Math.min(tail, tip - dir * 3 * T) - T), Math.round(ay - 2 * T), Math.round(12 * T), Math.round(4 * T));
  g.fillTriangle(tip + dir * 2 * T, ay, tip - dir * 4 * T, ay - 5 * T, tip - dir * 4 * T, ay + 5 * T);
  g.fillStyle(MARK.ink, 1).fillRect(Math.round(Math.min(tail, tip - dir * 3 * T)), Math.round(ay - T), Math.round(10 * T), Math.round(2 * T));
  g.fillTriangle(tip, ay, tip - dir * 3 * T, ay - 3 * T, tip - dir * 3 * T, ay + 3 * T);
  const filled = Math.abs(wind) < 0.3 ? 0 : Math.max(1, Math.ceil(strength * 3));
  for (let i = 0; i < 3; i++) {
    const bh = (3 + i * 2) * T;
    const bx = x + 4 * T + i * 4 * T;
    g.fillStyle(MARK.ink, 1).fillRect(Math.round(bx - T), Math.round(ay + 3 * T - bh - T), Math.round(4 * T), Math.round(bh + 2 * T));
    g.fillStyle(i < filled ? MARK.gold : 0xfffae6, 1).fillRect(Math.round(bx), Math.round(ay + 3 * T - bh), Math.round(2 * T), Math.round(bh));
  }
}


/**
 * HUD markers for what the view cannot hold: the next two bombs ahead
 * beyond the right edge (a bomb icon in its colour at the bomb's height,
 * with the distance), and the knight when he is above the top edge (an
 * arrow with his height).
 */
/** An edge marker's bomb: the hand-typed mini bomb (ink outline, body in the bomb's colour, a gold spark), never a bare disc. */
export function markerBomb(gs: GameScene, g: Phaser.GameObjects.Graphics, cx: number, cy: number, T: number, body: number): void {
  const k = 1.3 * T;
  const w = (MINI_BOMB[0]?.length ?? 5) * k;
  const h = MINI_BOMB.length * k;
  // A cream backing one cell wider all round, so the marker reads on dark and light skies alike. Both are baked
  // stamps (stamps.ts), not one rectangle per pixel.
  gs.stamps.draw(g, MINI_BOMB_BACK, 'back', () => 0xfffae6, cx - w / 2 - k, cy - h / 2 - k, k);
  gs.stamps.draw(g, MINI_BOMB, `marker:${body}`, (ch) => (ch === 'k' ? MARK.ink : ch === 's' ? MARK.gold : body), cx - w / 2, cy - h / 2, k);
}

/** MINI_BOMB grown by one texel all round (the edge marker's cream backing). */
const MINI_BOMB_BACK: readonly string[] = (() => {
  const h = MINI_BOMB.length;
  const w = MINI_BOMB[0]?.length ?? 5;
  const on = (x: number, y: number): boolean => (MINI_BOMB[y]?.[x] ?? '.') !== '.';
  return Array.from({ length: h + 2 }, (_, y) =>
    Array.from({ length: w + 2 }, (_, x) => ([-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => on(x - 1 + dx, y - 1 + dy))) ? 'c' : '.')).join('')
  );
})();

/** The glide trail's edge pips: at most this many stars past the right edge, within this many metres of him. */
const TRAIL_PIPS = 3;
const TRAIL_AHEAD = 90;

/** Metre labels by whole metre ("1564m"), made once each: the edge markers redraw every frame. */
const metreLabels: string[] = [];

/**
 * A right-edge marker's distance, centred on cx but kept inside the screen: far out the next bomb can be 1000 m
 * and more ahead, and a four-digit label centred by the arrow ran off the right edge (farend).
 */
function edgeMetres(gs: GameScene, metres: number, cx: number, y: number, texel: number, W: number): void {
  const n = Math.max(0, Math.round(metres));
  const text = (metreLabels[n] ??= `${groupInt(n)}m`);
  const half = gs.uiDigits.width(text, 'small', texel) / 2;
  gs.uiDigits.draw(text, Math.min(cx, W - 2 * texel - half), y, 'small', texel);
}

export function drawEdgeMarkers(gs: GameScene, g: Phaser.GameObjects.Graphics, runner: ThrowRunner | null, W: number, H: number): void {
  const p = gs.phase;
  gs.gaugeBox = null;
  if (runner === null || p.kind !== 'flight') return;
  const c = gs.camera;
  const T = gs.hudT();
  const s = runner.state;
  gs.rightSlots = [];
  gs.cardBoxes = [];
  gs.cardDodged = false;
  // A lava burn keeps the right-edge cards off the knight (lava.ts); so does the knight anywhere near the edge, and a post's sign.
  reserveBurnSlot(gs);
  reserveKeepouts(gs);
  // At most the next two bombs ahead that are still off screen, as small icons on the right edge itself, at the
  // height where each will enter, with its distance. A marker goes as soon as its bomb is on screen.
  // The quiet first throw shows no bomb markers ahead; the altitude gauge below still orients.
  // Markers stay above the BOOST button, so a thumb never hides them.
  const rect = gs.canvasRect();
  const Hb = H - 88 * (gs.scale.width / Math.max(1, rect.width));
  let looked = gs.firstEver ? 1 : 0;
  /** The bomb marker's height when one is drawn: the trail's pips keep left of it. */
  let bombMarkY: number | null = null;
  // A lava lake next on the ground takes the marker's place (lava.ts).
  if (looked === 0 && drawLavaMarker(gs, g, runner, W, H, Hb, T)) looked = 1;
  for (let i = 0; i < gs.field.objects.length && looked < 1; i++) {
    const o = gs.field.objects[i];
    if (o === undefined || o.x <= s.x || s.consumed[i] || isSky(o)) continue;
    looked++;
    if (c.sx(o.x) <= W) continue;
    const y = rightSlot(gs, Math.min(Hb - 14 * T, Math.max(bandTop(gs, H, 6), c.sy(o.y))), 6, 14);
    if (y === null) continue;
    bombMarkY = y;
    const x = W - 4 * T;
    const col = o.kind === 'jackpot' ? MARK.gold : o.kind === 'giantKeg' ? MARK.red : 0x363247;
    g.fillStyle(MARK.ink, 0.9).fillTriangle(x + 3 * T, y, x - 1 * T, y - 3 * T, x - 1 * T, y + 3 * T);
    markerBomb(gs, g, x - 5 * T, y, T, col);
    edgeMetres(gs, o.x - s.x, x - 6 * T, y + 10 * T, T * 0.8, W);
  }
  // The glide trail (GLIDE_STARS) past the right edge: on or near the ground, the next untaken trail stars off screen
  // (up to TRAIL_PIPS, within TRAIL_AHEAD m) as small stars in a row at the edge, at the trail's height, fading with
  // distance, behind a marker arrow: with the big stars in view the trail reads as a line that goes on.
  if (s.y - gs.groundH(s.x) < 8 && !gs.firstEver) {
    const pips: number[] = [];
    const stars = gs.field.stars;
    for (let i = 0; i < stars.length && pips.length < TRAIL_PIPS; i++) {
      const st = stars[i];
      if (st === undefined || st.ground !== true || st.x <= s.x || s.starsTaken[i] === true) continue;
      if (st.x - s.x > TRAIL_AHEAD) break;
      if (c.sx(st.x) - 7 * gs.worldT() > W) pips.push(i);
    }
    const first = pips.length > 0 ? stars[pips[0] ?? 0] : undefined;
    if (first !== undefined) {
      // At the trail's height; just over the bomb marker's card when that one stands at the same height.
      const want = Math.min(Hb - 10 * T, Math.max(bandTop(gs, H, 6), c.sy(first.y)));
      const y = bombMarkY !== null && Math.abs(bombMarkY - want) < 20 * T ? bombMarkY - 13 * T : want;
      if (y > bandTop(gs, H, 6)) {
        const x = W - 4 * T;
        g.fillStyle(MARK.ink, 0.9).fillTriangle(x + 3 * T, y, x - 1 * T, y - 3 * T, x - 1 * T, y + 3 * T);
        // Nearest on the left (toward him), the furthest by the arrow, each a little fainter.
        pips.forEach((_, j) => {
          const px = x - 5 * T - (pips.length - j) * 11 * T;
          const a = 1 - j * 0.22;
          fillDisc(g.fillStyle(0xfffae6, 0.45 * a), px + 3.5 * T, y, 5 * T);
          gs.stamps.draw(g, STAR, 'star', (ch) => (ch === 'k' ? 0x943b1e : ch === 'w' ? 0xfff58c : 0xfac832), px, y - 3.5 * T, T, a);
        });
      }
    }
  }
  // Out of boosts in the air: the next gem ahead, off screen, on the right edge with its distance (judge pass: after
  // the early boosts a new player glided for seconds with nothing to aim for).
  if (s.charges === 0 && s.frenzyLeft === 0 && !s.grounded) {
    const gi = gs.field.gems.findIndex((gm, i) => s.gemsTaken[i] !== true && gm.x > s.x);
    const gm = gi >= 0 ? gs.field.gems[gi] : undefined;
    if (gm !== undefined && c.sx(gm.x) > W && gm.x - s.x < 160) {
      const y = rightSlot(gs, Math.min(Hb - 34 * T, Math.max(bandTop(gs, H, 8), c.sy(gm.y))), 8, 18);
      const x = W - 4 * T;
      if (y !== null) {
        g.fillStyle(MARK.ink, 0.9).fillRoundedRect(x - 21 * T, y - 8 * T, 20 * T, 26 * T, 4 * T);
        g.fillStyle(0xfffae6, 0.95).fillRoundedRect(x - 20 * T, y - 7 * T, 18 * T, 24 * T, 3 * T);
        g.fillStyle(MARK.ink, 0.95).fillTriangle(x + 3 * T, y, x - T, y - 3 * T, x - T, y + 3 * T);
        gs.stamps.draw(g, GEM_MARK, 'gem', (ch) => (ch === 'k' ? MARK.ink : ch === 'l' ? 0xf0b4ff : ch === 'd' ? 0x8a3cb5 : 0xc05cd6), x - 15 * T, y - 5 * T, T);
        edgeMetres(gs, gm.x - s.x, x - 11 * T, y + 13 * T, T, W);
      }
    }
  }
  // Practice: today's best flag ahead and off screen: a gold pennant on the right edge with the metres left.
  const dayBest = gs.distances.length > 0 ? Math.max(...gs.distances) : 0;
  if (gs.practice && dayBest > 0) {
    const fx = LAUNCH.x + dayBest;
    if (fx > s.x && c.sx(fx) > W) {
      const y = rightSlot(gs, Math.min(Hb - 34 * T, Math.max(bandTop(gs, H, 8), c.sy(gs.groundH(fx)) - 20 * T)), 8, 16);
      const x = W - 4 * T;
      if (y !== null) {
        g.fillStyle(MARK.ink, 0.9).fillTriangle(x + 3 * T, y, x - T, y - 3 * T, x - T, y + 3 * T);
        // The pennant: an ink pole and a gold flag, as in the world.
        g.fillStyle(MARK.ink, 1).fillRect(x - 14 * T, y - 7 * T, 3 * T, 14 * T);
        g.fillStyle(MARK.ink, 1).fillTriangle(x - 12 * T, y - 8 * T, x - 2 * T, y - 4 * T, x - 12 * T, y);
        g.fillStyle(MARK.gold, 1).fillTriangle(x - 11 * T, y - 6.5 * T, x - 4 * T, y - 4 * T, x - 11 * T, y - 1.5 * T);
        edgeMetres(gs, fx - s.x, x - 10 * T, y + 13 * T, T, W);
      }
    }
  }
  // While the ground is below the view: an altitude gauge on the left edge, a marker on the bottom edge where he
  // is over the ground, and markers pointing down to the next bombs below.
  const groundSy = c.sy(gs.groundH(s.x));
  const focused = gs.recordFocus !== null && (gs.time.now - gs.recordFocus.at) / 1000 < gs.recordFocus.life;
  if (groundSy > H && !focused && s.y - gs.groundH(s.x) > 25) {
    // Small (review: always on from 25 m, out of the way): the middle third of the left edge.
    const top = H * 0.36;
    const bottom = H * 0.66;
    const alt = Math.max(0, s.y - FLIER_RADIUS - gs.groundH(s.x));
    const k = Math.min(1, alt / GAUGE_TOP);
    // A framed pixel ruler: ink frame, cream face, the altitude bands in their sky colours (ALT_BANDS: low sky, cloud
    // sea, thin air, space) with a tick at each band's floor, a grass mark at the ground, and a helmet marker.
    g.fillStyle(MARK.ink, 1).fillRoundedRect(4 * T, top - 3 * T, 9 * T, bottom - top + 8 * T, 2 * T);
    g.fillStyle(0xfffae6, 1).fillRect(5 * T, top - 2 * T, 7 * T, bottom - top + 4 * T);
    const ya = (m: number): number => bottom - (Math.min(GAUGE_TOP, m) / GAUGE_TOP) * (bottom - top);
    const segs: [number, number, number][] = [
      [0, ALT_BANDS.low, 0xafe3fa],
      [ALT_BANDS.low, ALT_BANDS.clouds, 0x77aee6],
      [ALT_BANDS.clouds, ALT_BANDS.thin, 0xf0f7fa],
      [ALT_BANDS.thin, ALT_BANDS.space, 0x5584e0],
      [ALT_BANDS.space, GAUGE_TOP, 0x261a66],
    ];
    for (const [a0, a1, col] of segs) g.fillStyle(col, 1).fillRect(6 * T, Math.round(ya(a1)), 5 * T, Math.round(ya(a0)) - Math.round(ya(a1)));
    if (alt >= ALT_BANDS.space - 10) for (const [sx, sa] of [[7, ALT_BANDS.space + 8], [9, ALT_BANDS.space + 20]] as const) g.fillStyle(0xfff9b2, 1).fillRect(sx * T, ya(sa), T, T);
    for (const m of [ALT_BANDS.low, ALT_BANDS.clouds, ALT_BANDS.thin, ALT_BANDS.space]) g.fillStyle(MARK.ink, 1).fillRect(5 * T, Math.round(ya(m)), 6 * T, T);
    g.fillStyle(0x389447, 1).fillRect(6 * T, bottom, 5 * T, 3 * T);
    g.fillStyle(0x75c74c, 1).fillRect(6 * T, bottom, 5 * T, T);
    const my = bottom - k * (bottom - top);
    gs.stamps.draw(g, HELMET_MARK, 'helmet', (ch) => (ch === 'k' ? MARK.ink : ch === 'r' ? MARK.red : ch === 's' ? 0xadbdcc : 0xf0f7fa), 10 * T, my - 4 * T, T);
    const altText = `${groupInt(Math.round(alt))}m`;
    gs.uiDigits.draw(altText, 26 * T, my + 4 * T, 'small', T * 0.9);
    // The gauge and its label (which rides with the helmet) are a keep-out box for the combo texts (drawCombo).
    gs.gaugeBox = { l: 0, r: Math.max(15 * T, 26 * T + gs.uiDigits.width(altText, 'small', T * 0.9) / 2) + 2 * T, t: top - 5 * T, b: bottom + 12 * T };
    // Notches at the throw's and the day's highest points.
    const gh0 = gs.groundH(s.x);
    for (const [yTop, col] of [[s.topY - FLIER_RADIUS, 0xffffff], [gs.dayTop, 0xdde5eb]] as const) {
      if (yTop <= 0) continue;
      const ny = bottom - Math.min(1, Math.max(0, yTop - gh0) / GAUGE_TOP) * (bottom - top);
      g.fillStyle(MARK.ink, 1).fillRect(3 * T, ny - T, 11 * T, 3 * T);
      g.fillStyle(col, 1).fillRect(4 * T, ny, 9 * T, T);
    }
    const kx = c.sx(s.x);
    g.fillStyle(MARK.ink, 0.9).fillTriangle(kx, Hb - 2 * T, kx - 4 * T, Hb - 8 * T, kx + 4 * T, Hb - 8 * T);
    g.fillStyle(0xfffae6, 1).fillTriangle(kx, Hb - 4 * T, kx - 2.5 * T, Hb - 7.5 * T, kx + 2.5 * T, Hb - 7.5 * T);
    let below = 0;
    for (let i = 0; i < gs.field.objects.length && below < 2; i++) {
      const o = gs.field.objects[i];
      if (o === undefined || s.consumed[i] || o.x < s.x - 2 || isSky(o)) continue;
      const ox = c.sx(o.x);
      if (ox > W) break;
      if (c.sy(o.y) <= H) continue;
      below++;
      markerBomb(gs, g, ox, Hb - 14 * T, T, 0x363247);
      g.fillStyle(MARK.ink, 0.9).fillTriangle(ox, Hb - 7 * T, ox - 2 * T, Hb - 10 * T, ox + 2 * T, Hb - 10 * T);
    }
  }
  const ky = c.sy(s.y);
  if (ky < 0) {
    const kx = Math.min(W - 20 * T, Math.max(20 * T, c.sx(s.x)));
    g.fillStyle(MARK.ink, 1).fillTriangle(kx, 3 * T, kx - 6 * T, 11 * T, kx + 6 * T, 11 * T);
    g.fillStyle(0xfffae6, 1).fillTriangle(kx, 5 * T, kx - 4 * T, 10 * T, kx + 4 * T, 10 * T);
    gs.uiDigits.draw(`${groupInt(Math.round(s.y))}m`, kx, 22 * T, 'small', T);
  }
}


/**
 * Flap charges as little wings: a row under the helmets in the HUD, and a
 * small row floating beside the knight while he is in the air. Spent
 * charges show as faint outlines.
 */
export function drawCharges(gs: GameScene, g: Phaser.GameObjects.Graphics, runner: ThrowRunner | null): void {
  const p = gs.phase;
  if (runner === null || p.kind !== 'flight') return;
  const s = runner.state;
  const wing = (x: number, y: number, T: number, full: boolean): void => {
    WING.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx];
        if (ch === '.') continue;
        if (!full && ch !== 'k') continue;
        g.fillStyle(ch === 'k' ? 0x1b192e : ch === 'g' ? 0xfac832 : 0xffffff, full ? 1 : 0.35).fillRect(Math.round(x + rx * T), Math.round(y + ry * T), Math.ceil(T), Math.ceil(T));
      }
    });
  };
  const H = gs.hudT();
  // Charges show in one place only: the gems on the PUSH button. The star counter has its own line under the helmets.
  void wing;
  void TAP;
  // Shown only for 2 s after the total changes (review 3: small labels only when they just changed).
  const total = gs.dayStars + gs.throwStars;
  if (total !== gs.starsShown) {
    gs.starsShown = total;
    gs.starsChangedAt = gs.time.now;
  }
  // Not in watch mode: the count is the watcher's own day, and the REPLAY badge has this corner (replayUi.ts).
  if (total > 0 && gs.time.now - gs.starsChangedAt < 2000 && gs.watch === null) {
    // At the far left edge, never on the readout (digits audit, 2026-11-26): a 4-5 digit readout reaches far left, so
    // the count sits beside the star while it fits before the readout's first digit, else under the star, smaller
    // if it must be. It never drops below the readout's bottom: the zone title is under it.
    const count = groupInt(total);
    const sx = 3 * H;
    const sy = 24 * H;
    const rr = gs.readoutRect;
    const room = (rr !== null ? rr.x : gs.scale.width * 0.4) - 6 * H;
    const side = gs.uiDigits.width(count, 'small', H);
    const beside = sx + 8 * H + side <= room;
    const t = beside ? H : Math.min(H, (room - sx) / Math.max(1, gs.uiDigits.width(count, 'small', 1)));
    const w = gs.uiDigits.width(count, 'small', t);
    // Beside: the digits' left edge one texel past the star. Under: centred on the star, or flush left if wider.
    const cx = beside ? sx + 8 * H + w / 2 : Math.max(sx + 3.5 * H, sx + w / 2);
    const cy = beside ? sy + 8 * H : Math.min(sy + 8 * H + gs.uiDigits.height('small', t), rr !== null ? rr.y + rr.h : Infinity);
    gs.stamps.draw(g, STAR, 'star', (ch) => (ch === 'k' ? 0x943b1e : ch === 'w' ? 0xfff58c : 0xfac832), sx, sy, H);
    gs.uiDigits.draw(count, cx, cy, 'small', t);
    // The first star of an early throw: a small +1 rises beside the counter.
    const pa = (gs.time.now - gs.starPingAt) / 800;
    if (pa >= 0 && pa < 1) {
      const k = H * (1 + 0.2 * Math.max(0, 1 - pa * 4));
      // Under the counter, rising toward it as it fades: beside the counter it sat on the readout's first digit
      // (review 7, R7-7).
      const px = cx + w / 2 - 4 * H;
      const py = cy + 14 * H - pa * 6 * H;
      // The digit set has no plus: a pixel plus in ink and gold, then the 1.
      g.fillStyle(0x1b192e, 1).fillRect(Math.round(px - 3 * k), Math.round(py - 5 * k), Math.ceil(7 * k), Math.ceil(3 * k)).fillRect(Math.round(px - k), Math.round(py - 7 * k), Math.ceil(3 * k), Math.ceil(7 * k));
      g.fillStyle(0xfac832, 1).fillRect(Math.round(px - 2 * k), Math.round(py - 4 * k), Math.ceil(5 * k), Math.ceil(k)).fillRect(Math.round(px), Math.round(py - 6 * k), Math.ceil(k), Math.ceil(5 * k));
      gs.uiDigits.draw('1', px + 7 * k, py, 'small', k);
    }
  }
  void s;
}


/** The throw row's alpha (0 while a mission chip holds the top row in flight). */
let helmetRowA = 1;

/** The day's throws: the fliers' heads top left, greyed when used, a gold star on the best one. */
export function drawThrows(gs: GameScene, g: Phaser.GameObjects.Graphics): void {
  const T = gs.hudT();
  const sheet = `knight-${gs.flier}`;
  const key = gs.art.index(sheet, 'loaded', 0);
  const best = gs.distances.length > 0 ? gs.distances.indexOf(Math.max(...gs.distances)) : -1;
  // The row fits the left 56% of the screen (the icon chips sit on the right): smaller heads for more throws.
  const s = Math.min(1, (gs.scale.width * 0.56 - 8 * T) / (THROWS_PER_DAY * 20 * T));
  // In flight a mission chip takes the top row (REVIEW-14 #7: "Make a combo of 9" lay over the heads): the heads ease
  // out under it and back after it, so the two never show on one another.
  const chip = gs.phase.kind === 'flight' && gs.hud.toastShowing();
  helmetRowA += ((chip ? 0 : 1) - helmetRowA) * Math.min(1, (gs.game.loop.delta / 1000) * 12);
  if (Math.abs(helmetRowA - (chip ? 0 : 1)) < 0.02) helmetRowA = chip ? 0 : 1;
  // Watch mode: the row is the watcher's own day; the REPLAY badge takes its place (replayUi.ts).
  const rowA = gs.watch !== null ? 0 : helmetRowA;
  for (let i = 0; i < THROWS_PER_DAY; i++) {
    let img = gs.helmets[i];
    if (img === undefined) {
      // Above anything in the world (volcano smoke, sky bombs, confetti): the HUD's top row is always clear (REVIEW-10).
      img = gs.add.image(0, 0, gs.art.texture(sheet), key).setOrigin(0, 0).setDepth(3.95);
      gs.helmets.push(img);
    }
    const used = i < gs.distances.length;
    const x = 8 * T + i * 20 * T * s;
    // A used try shows the head of the flier that threw it; the tries left show the chosen one.
    const own = used ? `knight-${gs.throwFliers[i] ?? gs.flier}` : sheet;
    img.setTexture(gs.art.texture(own), own === sheet ? key : gs.art.index(own, 'loaded', 0)).setScale((T * s) / UPSCALE).setPosition(Math.round(x), Math.round(6 * T));
    // The head only: the helmet and the plume of the seated frame.
    img.setCrop(2 * UPSCALE, 0, 20 * UPSCALE, 16 * UPSCALE);
    // Opaque even when used: the world (a sky bomb at the top of the view) never shows through the HUD's top row (REVIEW-10).
    if (used) img.setTint(0x6e6e80).setTintMode(Phaser.TintModes.MULTIPLY);
    else img.clearTint();
    img.setAlpha(rowA);
    if (i === best && rowA > 0.5) {
      // A tiny gold star on the best throw's helmet.
      const cx = x + 18 * T * s;
      const cy = 8 * T;
      const star = (r: number, col: number): void => {
        const pts: Phaser.Math.Vector2[] = [];
        for (let k = 0; k < 10; k++) {
          const a = -Math.PI / 2 + (k * Math.PI) / 5;
          const rr = k % 2 === 0 ? r : r * 0.45;
          pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr));
        }
        g.fillStyle(col, 1).fillPoints(pts, true);
      };
      star(5 * T * s, MARK.ink);
      star(3.6 * T * s, MARK.gold);
    }
  }
}


export function drawUi(gs: GameScene, runner: ThrowRunner | null, W: number, H: number): void {
  const g = gs.ui;
  const u = gs.u;
  g.clear();
  gs.uiDigits.begin();
  const flash = gs.fx.screenFlash();
  if (flash > 0) {
    g.fillStyle(COLORS.burstCore, flash).fillRect(
      -60 * u,
      -60 * u,
      W + 120 * u,
      H + 120 * u
    );
  }

  // The ending's tension (finale.ts): a closing vignette and letterbox. Without it, the almost-moment's vignette: the
  // screen edges darken a little as he creeps toward the bomb (never full screen).
  if (gs.finale.drawUi(g, W, H)) {
    // drawn
  } else if (gs.almostK > 0 && gs.phase.kind === 'flight') {
    const a = 0.32 * gs.almostK;
    const band = Math.min(W, H) * 0.22;
    const ink = 0x1b192e;
    g.fillGradientStyle(ink, ink, ink, ink, a, a, 0, 0).fillRect(0, 0, W, band);
    g.fillGradientStyle(ink, ink, ink, ink, 0, 0, a, a).fillRect(0, H - band, W, band);
    g.fillGradientStyle(ink, ink, ink, ink, a, 0, a, 0).fillRect(0, 0, band, H);
    g.fillGradientStyle(ink, ink, ink, ink, 0, a, 0, a).fillRect(W - band, 0, band, H);
  }
  // "phew!" pops small over him when he just makes it to the bomb; "close!" when he just missed one (the later wins).
  const word = gs.closeAt > gs.phewAt ? 'close!' : 'phew!';
  const pa = (gs.time.now - Math.max(gs.phewAt, gs.closeAt)) / 1000;
  // Not under the tutorial's bomb lesson (REVIEW-15 #3): one text at a time on the knight.
  if (pa < 0.9 && runner !== null && !lessonHolds()) {
    const pos = runner.position();
    const T = gs.hudT();
    if (gs.phewText.text !== word) gs.phewText.setText(word);
    gs.phewText
      .setVisible(true)
      .setAlpha(pa > 0.6 ? 1 - (pa - 0.6) / 0.3 : 1)
      .setScale((((word === 'close!' ? 13 : 8) * T) / Math.max(1, gs.phewText.height)) * (1 + 0.2 * Math.sin(Math.min(1, pa / 0.2) * Math.PI)))
      .setPosition(gs.camera.sx(pos.x), quipBottom(gs, gs.camera.sy(pos.y) - 30 * T, gs.phewText.displayHeight, 0.9 * 16 * T) - pa * 16 * T);
  } else gs.phewText.setVisible(false);
  drawGauge(gs);
  drawAngleDial(gs);
  drawHints(gs, runner);

  drawWind(gs, g, W);
  // The day's twist shows on the aim screen only, and so does the practice tag.
  const k = gs.phase.kind;
  gs.hud.practiceTagVisible(k === 'angle' || k === 'lock' || k === 'power');
  const chip = gs.demo === null && !gs.held && gs.distances.length === 0 && (k === 'angle' || k === 'lock' || k === 'power');
  const tw = shownTwist(gs.field.twist, gs.field.day);
  gs.hud.showTwist(chip ? tw : null, gs.field.day);
  gs.hud.showThemeMark(!chip && gs.demo === null ? tw : null, gs.field.day, k === 'angle' || k === 'lock' || k === 'power');
  drawThrows(gs, g);
  drawCharges(gs, g, runner);
  updateMeter(gs, runner);
  drawEdgeMarkers(gs, g, runner, W, H);
  drawSkyMarkers(gs, g, runner, W, H);

  // The readout: large hand-typed numerals, top centre, with a pop at each 100 m.
  const pos = runner?.position();
  // Floored to 0.1 m like the scored distance, so the readout never shows more than the score.
  // The furthest point reached, like the score: the readout never counts down.
  // At the stop the callout over the knight is the distance: the top readout leaves.
  const dist = pos !== undefined && runner !== null && gs.phase.kind !== 'landed' ? distanceOf(runner.state) : -1;
  if (dist < 0) gs.readoutRect = null;
  if (dist < 0) drawBestChase(gs, -1);
  // The readout's text for the test hook (__moe.shownDistance): a plain string, never a hidden Text object, whose
  // re-render and texture upload every frame cost more than the whole HUD.
  gs.shownDist = dist >= 0 ? `${dist.toFixed(1)} m` : '';
  gs.hudDigits.begin();
  gs.fineDigits.begin();
  if (dist >= 0) {
    const hundred = Math.floor(dist / 100);
    if (hundred !== gs.readoutHundred) {
      if (hundred > gs.readoutHundred) {
        gs.readoutPop = gs.time.now;
        gs.sfxMap.hundred();
      }
      gs.readoutHundred = hundred;
    }
    const since = (gs.time.now - gs.readoutPop) / 1000;
    const pop = gs.readoutPop >= 0 && since < 0.3 && !gs.fx.reducedMotion ? 1 + 0.1 * Math.sin((since / 0.3) * Math.PI) : 1;
    // Below the helmet row, never wider than 55% of the screen.
    const text = `${group1(dist)}m`;
    const t0 = gs.hudT();
    // The fine numerals: a glyph pixel is FINE_K of the old large texel, so the readout keeps its size at twice the grain.
    const T = Math.min(t0 * 1.5, (W * 0.55) / (gs.fineDigits.width(text, 'fine', FINE_K) || 1));
    const readoutBottom = 26 * t0 + 18 * T;
    gs.fineDigits.draw(text, W / 2, readoutBottom, 'fine', T * FINE_K, pop, undefined, gs.readoutStyle === 'gold' ? 0xfac832 : undefined);
    const rw = gs.fineDigits.width(text, 'fine', T * FINE_K);
    gs.readoutRect = { x: W / 2 - rw / 2, y: readoutBottom - 18 * T, w: rw, h: 18 * T };
    gs.streakAnchor = { x: W / 2 + rw / 2 + 6 * t0, y: readoutBottom - 9 * T };
    drawComboMeter(gs, g, W / 2, readoutBottom + 5 * t0, runner);
    drawBestChase(gs, dist);
    // The gap to the next bomb shows once, in the world on the dotted line (flight.ts drawSlide), never here: a second
    // big number under the readout read like a second score.
    let lines = readoutBottom + (runner !== null && runner.state.combo >= 1 ? 11 : 4) * t0;
    // Practice (user: "make the last record more visible"): today's best to beat, all throw long, and the gap to it
    // counting down, then "+12 m NEW!" once past it.
    const dayBest = gs.distances.length > 0 ? Math.max(...gs.distances) : 0;
    // Not in watch mode: the watcher's own best is not what the watched throw plays against.
    const practiceBest = gs.practice && dayBest > 0 && gs.watch === null;
    if (practiceBest) {
      const diff = dist - dayBest;
      const gap = (m: number): string => (m < 10 ? `${m.toFixed(1)} m` : metresText(m));
      const text = diff < 0 ? `to beat ${metresText(dayBest)}   -${gap(-diff)}` : `+${gap(diff)} NEW!`;
      if (gs.practiceLine.text !== text) gs.practiceLine.setText(text);
      gs.practiceLine
        .setColor(diff < 0 ? '#fffae6' : '#fac832')
        .setVisible(true)
        .setPosition(W / 2, readoutBottom + 9 * t0)
        .setScale(((diff < 0 ? 8.5 : 10) * t0) / Math.max(1, gs.practiceLine.height));
      lines = Math.max(lines, readoutBottom + 20 * t0);
    } else gs.practiceLine.setVisible(false);
    // Review 5: no grey "to beat" line in flight; the flags in the world and the pass celebration say it.
    gs.toBeat.setVisible(false);
    gs.hudLines = lines;
  } else {
    gs.hudLines = -1;
    gs.readoutHundred = 0;
    gs.toBeat.setVisible(false);
    gs.practiceLine.setVisible(false);
  }
  // The practice streak beside the readout (and its break puff at the stop, where the readout has gone).
  if (gs.practice && gs.streakAnchor !== null) drawPracticeStreak(gs, g, dist, gs.streakAnchor.x, gs.streakAnchor.y, gs.hudT());
  gs.hudDigits.end();
  gs.fineDigits.end();

  // The verdict pops in, holds, and fades within about a second.
  const va = (gs.time.now - gs.verdictAt) / 1000;
  if (va < 1.1) {
    const T = gs.hudT();
    const pop = gs.fx.reducedMotion ? 1 : 1 + 0.12 * Math.sin(Math.min(1, va / 0.3) * Math.PI);
    gs.verdict.setVisible(true).setAlpha(va > 0.8 ? 1 - (va - 0.8) / 0.3 : 1);
    gs.verdict.setScale(((28 * T) / Math.max(1, gs.verdict.height)) * pop);
    // Stamped in the world over the catapult, left of the bucket (first-throw feel pass: centred on screen, he flew up
    // behind it for a second). He flies right and up, away from it, and the camera pans it out of view.
    const c = gs.camera;
    // Its world x is fixed on its first frame, far enough right that the whole word is on screen.
    if (va < 0.05 || gs.verdictWX === null) {
      const want = Math.max(c.sx(LAUNCH.x - 4), gs.verdict.displayWidth / 2 + 6 * T);
      gs.verdictWX = LAUNCH.x + (want - c.sx(LAUNCH.x)) / Math.max(1e-6, c.scale);
    }
    gs.verdict.setPosition(c.sx(gs.verdictWX), Math.max(gs.verdict.displayHeight, c.sy(LAUNCH.y + 13)));
    // As the camera pans it out to the left it fades, so it never shows cut-off letters at the edge.
    const left = gs.verdict.x - gs.verdict.displayWidth / 2;
    if (left < 4 * T) gs.verdict.setAlpha(gs.verdict.alpha * Math.max(0, 1 + (left - 4 * T) / (gs.verdict.displayWidth * 0.35)));
  } else {
    gs.verdict.setVisible(false);
    gs.verdictWX = null;
  }
  gs.uiDigits.end();
  // The band's bottom: the readout's lines, then the combo word and the zone title while they show in their top slots.
  let band = gs.hudLines;
  for (const o of [gs.comboWord, gs.banner]) {
    if (!o.visible || o.alpha < 0.05) continue;
    const b = o.getBounds();
    if (b.top < H * 0.45) band = Math.max(band, b.bottom);
  }
  if (band < 0) gs.hudBand = -1;
  else if (gs.hudBand < 0) gs.hudBand = band;
  else gs.hudBand += (band - gs.hudBand) * Math.min(1, (gs.game.loop.delta / 1000) * 8);
}

/** A small flame typed by hand: r red, o orange, y yellow, k ink. */
const FLAME = ['...k...', '..kok..', '.korok.', 'koryrok', 'koyyyok', '.kyyyk.', '..kkk..'];

/**
 * The practice streak, wordless and small, right of the readout (practice only): a flame and xN once two practice
 * throws in a row each beat the one before. Passing the previous practice distance in flight lights the next step
 * with a pop; a throw that stops short breaks it with a grey puff.
 */
function drawPracticeStreak(gs: GameScene, g: Phaser.GameObjects.Graphics, dist: number, x: number, cy: number, H: number): void {
  const ps = gs.pStreak;
  if (gs.practice && gs.phase.kind === 'flight' && ps.last >= 0 && !ps.beat && dist > ps.last) {
    ps.beat = true;
    ps.n = Math.max(2, ps.n + 1);
    ps.popAt = gs.time.now;
    gs.sfxMap.play('star', { combo: 6 + ps.n });
  }
  const puff = (gs.time.now - ps.puffAt) / 500;
  if (puff >= 0 && puff < 1) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      g.fillStyle(0xdde5eb, 0.8 * (1 - puff)).fillCircle(x + 5 * H + Math.cos(a) * (2 + 6 * puff) * H, cy + Math.sin(a) * (2 + 6 * puff) * H - puff * 4 * H, (2 + 2 * puff) * H);
    }
    gs.uiDigits.draw(`x${ps.broke}`, x + 16 * H, cy + 4 * H + puff * 10 * H, 'small', H * (1 - puff * 0.5));
  }
  if (!gs.practice || ps.n < 2 || !ps.beat) return;
  const pop = Math.max(0, 1 - (gs.time.now - ps.popAt) / 300);
  const k = H * (1 + 0.5 * pop * pop);
  const flicker = Math.floor(gs.time.now / 120) % 2;
  gs.stamps.draw(g, FLAME, `flame:${flicker}`, (ch) => (ch === 'k' ? 0x1b192e : ch === 'r' ? 0xfa5119 : ch === 'o' ? (flicker ? 0xffb726 : 0xfa8a1a) : 0xfff58c), x, cy - 3.5 * k, k);
  gs.uiDigits.draw(`x${ps.n}`, x + 8 * k + 8 * H, cy + 4 * H, 'small', k);
}

/**
 * The combo meter under the readout: one tiny bomb per step up to the next
 * milestone (3, fever at 4, 8, 12), the reached ones lit; it glows in fever.
 */
export function drawComboMeter(gs: GameScene, g: Phaser.GameObjects.Graphics, cx: number, top: number, runner: ThrowRunner | null): void {
  if (runner === null || gs.phase.kind !== 'flight') return;
  const combo = runner.state.combo;
  if (combo < 1) return;
  const H = gs.hudT();
  const next = COMBO_RUNGS.find((r) => r > combo) ?? combo + 1;
  const n = Math.min(12, next);
  const step = 7 * H;
  const x0 = cx - ((n - 1) * step) / 2;
  const fever = runner.state.fever;
  // The newest bomb fills with a pop (bigger, then settling over 250 ms), so the row reads as bombs in a row.
  const pop = gs.fx.reducedMotion ? 0 : Math.max(0, 1 - (gs.time.now - gs.comboPopAt) / 250);
  for (let i = 0; i < n; i++) {
    const lit = i < combo;
    const k = i === combo - 1 ? H * (1 + 0.8 * pop * pop) : H;
    const x = x0 + i * step - 2.5 * k;
    const y = top + 3 * H - 3 * k;
    gs.stamps.draw(
      g,
      MINI_BOMB,
      `meter:${fever}:${lit}`,
      (ch) => (!lit && ch !== 'k' ? null : ch === 'k' ? 0x1b192e : ch === 's' ? (fever ? 0xfa5119 : 0xfac832) : fever ? 0xffb726 : 0x6f7894),
      x,
      y,
      k,
      lit ? 1 : 0.5
    );
  }
}

/** Whole metres with a thousands comma: "1,204 m". */
export function metresText(m: number): string {
  return `${groupInt(Math.floor(m))} m`;
}

/** A small gem for the edge marker, 8 x 7: k ink, l light, m mid, d dark. */
const GEM_MARK = ['.kkkkkk.', 'kllmmmmk', 'kmmmmmmk', '.kmmmmk.', '..kddk..', '...kk...'];

