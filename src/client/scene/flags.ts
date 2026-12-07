import * as Phaser from 'phaser';
import { LAUNCH } from '../../shared/sim/tuning';
import { THROWS_PER_DAY } from '../tuning';
import { biomeAt, biomeIndex, dayZones, zoneOrder, type BiomeId } from '../../shared/sim/zones';
import { FLIER_FLAG, MARK, GATE_COLOURS } from './shared';
import type { GameScene } from './GameScene';
import { drawSigns, signBoxes } from './signs';
import { creatureImages } from './creatures';
import { drawPerch, perchAt } from './perch';
import { lapAt, lapLabel } from './laps';
import { group1, groupInt } from '../../shared/format';

/**
 * The distance marks, behind the play objects and at the sprite texel
 * size at any zoom: a post with a board every 50 m, a tall flag every
 * 100 m, a gate with the zone's name at each zone start, and a gold flag
 * at today's best throw. When the camera is far out, marks thin to 100,
 * 250, or 500 m so the boards never touch.
 */
/** How high (texels over the ground) a post's board may climb its pole to keep clear of a bomb. */
const BOARD_REACH = 64;

export function drawRuler(gs: GameScene, groundY: number, shake: { x: number; y: number }): void {
  const g = gs.gfx;
  const c = gs.camera;
  // Signs are scenery: one scale with the world. Small numerals drop out when the camera is far out.
  const T = gs.worldT();
  const z = gs.camera.scale / gs.zoomOneScale();
  /** Device px per CSS px. */
  const css = gs.scale.width / Math.max(1, gs.canvasRect().width);
  const [left, right] = c.visibleX();
  const d = gs.rulerDigits;
  // The ground under the sign being drawn: each sign stands on the terrain.
  let base = groundY;
  d.begin();
  // A rectangle in texels, left x and top y in device pixels.
  let alpha = 1;
  const clear = gs.finale.clearBand();
  // The knight's screen x while he is in the world (flight or landed), for the gates' fade.
  const kp = gs.phase.kind === 'flight' || gs.phase.kind === 'landed' ? gs.phase.runner.position() : null;
  const kx = kp === null ? null : c.sx(kp.x) + shake.x;
  const ky = kp === null ? null : c.sy(kp.y) + shake.y;
  const rect = (x: number, y: number, w: number, h: number, col: number): void => {
    g.fillStyle(col, alpha).fillRect(Math.round(x), Math.round(y), Math.round(w * T), Math.round(h * T));
  };
  // A pole of height h texels with its foot on the ground at x.
  const pole = (x: number, h: number, dark: number, light: number, w = 2): void => {
    rect(x - (w / 2 + 1) * T, base + shake.y - (h + 1) * T, w + 2, h + 1, MARK.ink);
    rect(x - (w / 2) * T, base + shake.y - h * T, w, h, dark);
    rect(x - (w / 2) * T, base + shake.y - h * T, 1, h, light);
  };
  // The play objects on screen (last frame's sprite boxes): a post's board keeps clear of them (review 6, R6-10).
  const objBoxes: { l: number; r: number; t: number; b: number }[] = [];
  for (const img of gs.objImages.values()) {
    if (!img.visible || img.alpha < 0.05) continue;
    const bb = img.getBounds();
    objBoxes.push({ l: bb.left, r: bb.right, t: bb.top, b: bb.bottom });
  }
  // A hanging bomb's balloon too, and the zone creatures (a later throw's far field moves them next to a post, vary.ts).
  for (const img of [...gs.balloons.values(), ...creatureImages(gs)]) {
    if (!img.visible || img.alpha < 0.05) continue;
    const bb = img.getBounds();
    objBoxes.push({ l: bb.left, r: bb.right, t: bb.top, b: bb.bottom });
  }
  // A board's size in texels.
  const boardSize = (text: string, size: 'small' | 'large'): { bw: number; bh: number } => {
    const th = size === 'large' ? 16 : 9;
    return { bw: d.width(text, size, T) / T + 4, bh: th + 4 };
  };
  // Where a board with a number goes: its bottom `lift` texels above the ground, or, with a bomb in its way, up or
  // down its pole (to whichever side is nearer, within a reach), so the numerals always read; the post stays at its
  // metre. Null when no place is clear (a windmill or a bell tower is taller than the reach).
  const boardLift = (x: number, text: string, size: 'small' | 'large', lift: number): number | null => {
    const { bw, bh } = boardSize(text, size);
    const l = x - (bw / 2) * T;
    const r = x + (bw / 2) * T;
    const hit = (lf: number): { t: number; b: number } | undefined => {
      const t0 = base + shake.y - (lf + bh) * T;
      return objBoxes.find((o) => o.r > l - T && o.l < r + T && o.b > t0 - T && o.t < t0 + bh * T + T);
    };
    if (hit(lift) === undefined) return lift;
    // Above the object, or below it (never under the ground's own row): the nearer side that is clear.
    // Step past each box in the way (a bomb, then its balloon), up or down.
    const climb = (dir: 1 | -1): number => {
      let lf = lift;
      for (let i = 0, h = hit(lf); h !== undefined && i < 4; i++, h = hit(lf))
        lf = dir > 0 ? Math.ceil((base + shake.y - h.t) / T) + 2 : Math.floor((base + shake.y - h.b) / T) - bh - 2;
      return hit(lf) === undefined ? lf : -1;
    };
    const options = [climb(1), climb(-1)].filter((lf) => lf >= 2 && lf <= BOARD_REACH).sort((a, b) => Math.abs(a - lift) - Math.abs(b - lift));
    return options[0] ?? null;
  };
  // A board at `lift` (from boardLift); the pole reaches a board moved up it.
  const board = (x: number, text: string, size: 'small' | 'large', lift: number, at: number, fill: number, light: number): void => {
    const { bw, bh } = boardSize(text, size);
    if (at > lift) pole(x, at + 1, MARK.wood, MARK.woodLight);
    lift = at;
    const top = base + shake.y - (lift + bh) * T;
    rect(x - (bw / 2) * T, top, bw, bh, MARK.ink);
    rect(x - (bw / 2 - 1) * T, top + T, bw - 2, bh - 2, fill);
    rect(x - (bw / 2 - 1) * T, top + T, bw - 2, 1, light);
    d.draw(text, x, top + (bh - 2) * T, size, T);
    gs.signRects.push({ l: x - (bw / 2) * T, r: x + (bw / 2) * T, t: top, b: top + bh * T });
  };
  // A pennant on a pole top, its tip waving.
  const pennant = (x: number, h: number, len: number, tall: number, fill: number, light: number, seed: number): void => {
    const top = base + shake.y - h * T;
    // On a tailwind day the pennants stand out stiff and flutter fast.
    const stiff = gs.field.twist === 'tailwind';
    if (stiff) len += 4;
    const wave = Math.round(Math.sin(gs.time.now / (stiff ? 70 : 260) + seed) * (stiff ? 0.6 : 1.5)) * T;
    const pts = (k: number): Phaser.Math.Vector2[] => [
      new Phaser.Math.Vector2(x + T, top - k * T),
      new Phaser.Math.Vector2(x + (len + k) * T, top + (tall / 2) * T + wave),
      new Phaser.Math.Vector2(x + T, top + (tall + k) * T),
    ];
    g.fillStyle(MARK.ink, alpha).fillPoints(pts(1), true);
    g.fillStyle(fill, alpha).fillPoints(pts(0), true);
    g.fillStyle(light, alpha).fillRect(Math.round(x + T), Math.round(top), Math.round(2 * T), Math.round(tall * T));
  };
  // Boards drawn this frame, in screen pixels: name tags step over them (tags.ts).
  gs.signRects.length = 0;
  // World x of things with their own label near the ground: placed bombs with a name tag, other players' flags,
  // today's throw flags, yesterday's best, and the record. A post next to one drops its numerals.
  const labelled: number[] = [];
  for (const o of gs.field.objects) if (o.owner !== null && gs.net.nameTags.has(o.owner)) labelled.push(o.x);
  for (const o of gs.net.others) labelled.push(LAUNCH.x + o.distance);
  for (const dd of gs.distances) labelled.push(LAUNCH.x + dd);
  if (gs.yesterdayBest > 0) labelled.push(LAUNCH.x + gs.yesterdayBest);
  if (gs.record !== null) labelled.push(LAUNCH.x + gs.record.distance);
  const crowded = (wx: number, halfPx: number): boolean => labelled.some((lx) => Math.abs(lx - wx) * c.scale < halfPx);
  // Thin out the marks until the widest board fits with room to spare.
  const widest = (d.width('1,500', 'large', T) + 8 * T) * 1.4;
  const every = [50, 100, 250, 500].find((m) => m * c.scale >= widest) ?? 1000;
  const goalPost = gs.finale.goalPost();
  postPerchN = 0;
  gatePerch.clear();
  for (let m = Math.max(every, Math.ceil((left - 20) / every) * every); m <= right + 20; m += every) {
    // The glide's goal post (finale.ts) and a post reacting to a pass or a near miss: bright, never faded.
    const goal = goalPost === m;
    const fx = gs.finale.postFx(m);
    const still = gs.fx.reducedMotion;
    // A pass wobbles the post; a near miss shakes its board like a head saying no.
    const wob = fx === null || still ? 0 : fx.kind === 'pass' ? Math.sin(fx.age / 40) * 3 * Math.exp(-fx.age / 450) : Math.sin(fx.age / 70) * 2 * Math.exp(-fx.age / 900);
    const x = c.sx(LAUNCH.x + m) + shake.x + wob * T;
    base = c.sy(gs.groundH(LAUNCH.x + m));
    // A zone gate stands near this mark: the gate carries the distance instead (and the post's robin sits on its banner).
    const gateZone = dayZones(gs.field.day, gs.field.length).find((zone) => zone.startM > 0 && Math.abs(zone.startM - m) * c.scale < widest);
    if (gateZone !== undefined) {
      if (m % 100 === 0 && perchAt(gs.field.day, m) && !gatePerch.has(gateZone.startM)) gatePerch.set(gateZone.startM, m);
      continue;
    }
    // Over the ending's pair (finale.ts) a post goes faint and drops its board, so it never hides them.
    const over = clear !== null && x + 20 * T > clear.l && x - 20 * T < clear.r;
    alpha = over && !goal && fx === null ? 0.3 : 1;
    // Half the board's width plus a tag's reach: a labelled thing this close would cross the numerals.
    const near = !goal && fx === null && (over || crowded(LAUNCH.x + m, (d.width(postLabel(m), m % 100 === 0 ? 'large' : 'small', T) / 2 + 30 * T)));
    if (goal || fx !== null) {
      // The goal: a small gold arrow bobbing over the post, and a soft pulse round its foot; a pass rings it.
      const bob = still ? 0 : Math.round(Math.sin(gs.time.now / 180) * 2);
      const topY = base + shake.y - ((m % 100 === 0 ? 46 : 30) + bob) * T;
      if (goal) {
        g.fillStyle(MARK.ink, 1).fillTriangle(x - 6 * T, topY - 7 * T, x + 6 * T, topY - 7 * T, x, topY + T);
        g.fillStyle(MARK.gold, 1).fillTriangle(x - 4 * T, topY - 6 * T, x + 4 * T, topY - 6 * T, x, topY - T);
        const pu = still ? 0.5 : 0.5 + 0.5 * Math.sin(gs.time.now / 200);
        g.lineStyle(Math.max(1, T), MARK.gold, 0.35 + 0.35 * pu).strokeEllipse(x, base + shake.y, (14 + 4 * pu) * T, (5 + 1.5 * pu) * T);
      }
      if (fx !== null && fx.kind === 'pass' && fx.age < 700 && !still) {
        const u = fx.age / 700;
        g.lineStyle(Math.max(1, 1.5 * T), MARK.gold, 1 - u).strokeCircle(x, base + shake.y - 20 * T, (6 + 22 * u) * T);
      }
    }
    // A board with no clear place (a windmill or a bell tower stands by the post, vary.ts) takes its whole post with
    // it: no bare pole or lone pennant poking out from behind the element.
    const size = m % 100 === 0 ? 'large' : 'small';
    const at = near || (size === 'small' && z < 0.6) ? null : boardLift(x, postLabel(m), size, size === 'large' ? 12 : 10);
    if (at === null && !near && !goal && fx === null && (size === 'large' || z >= 0.6)) continue;
    if (m % 100 === 0) {
      pole(x, 38, MARK.wood, MARK.woodLight);
      // A near miss: the pennant droops down its pole.
      const droop = fx !== null && fx.kind === 'near' ? Math.min(12, fx.age / 60) : 0;
      pennant(x, 38 - droop, 14 - droop * 0.4, 9, MARK.red, MARK.redLight, m);
      // A robin on the pole top watches him come and bursts off as he passes (perch.ts).
      // Drawn after the name signs (drawFlags): a sign standing over the post carries the robin on its board instead.
      if (alpha === 1 && perchAt(gs.field.day, m)) {
        const pp = (postPerches[postPerchN++] ??= { m: 0, x: 0, topY: 0 });
        pp.m = m;
        pp.x = x;
        pp.topY = base + shake.y - 39 * T;
      }
      if (at !== null) board(x, postLabel(m), 'large', 12, at, MARK.wood, MARK.woodLight);
    } else if (z >= 0.6 && !near) {
      pole(x, 12, MARK.wood, MARK.woodLight);
      if (at !== null) board(x, postLabel(m), 'small', 10, at, MARK.wood, MARK.woodLight);
    } else {
      // At its smallest a post drops its numerals: a plain marker; the readout carries the distance.
      pole(x, 16, MARK.wood, MARK.woodLight);
      rect(x - 3 * T, base + shake.y - 19 * T, 6, 4, MARK.ink);
      rect(x - 2 * T, base + shake.y - 18 * T, 4, 2, MARK.red);
    }
  }
  alpha = 1;
  // Zone gates: two tall posts and a banner with the zone's name.
  let gi = 0;
  gateBoxes.length = 0;
  // A hanging bomb with its balloon and string is one box for the gates: the banner never crosses the string.
  // Built only when a gate is on screen (most frames have none), into pooled boxes: no per-frame garbage.
  let gateObjN = -1;
  const k = c.scale / view.a;
  const ox = c.sx(0);
  const oy = c.sy(0);
  const gateObjs = (): number => {
    if (gateObjN >= 0) return gateObjN;
    gateObjN = 0;
    for (const [i, img] of gs.objImages) {
      if (!img.visible || img.alpha < 0.05) continue;
      const bb = img.getBounds(boundsTmp);
      let l = bb.left;
      let r = bb.right;
      let t = bb.top;
      const b = bb.bottom;
      const bal = gs.balloons.get(i);
      if (bal !== undefined && bal.visible && bal.alpha >= 0.05) {
        const ba = bal.getBounds(boundsTmp);
        l = Math.min(l, ba.left);
        r = Math.max(r, ba.right);
        t = Math.min(t, ba.top);
      }
      // The sprites still hold last frame's place: carry the box through last frame's camera into this one's, so a
      // moving camera never reads a bomb where it is not.
      const o = (gateBoxPool[gateObjN] ??= { l: 0, r: 0, t: 0, b: 0 });
      o.l = (l - view.x) * k + ox;
      o.r = (r - view.x) * k + ox;
      o.t = (t - view.y) * k + oy;
      o.b = (b - view.y) * k + oy;
      gateObjN++;
    }
    return gateObjN;
  };
  dayZones(gs.field.day, gs.field.length).forEach((zone, zi) => {
    if (zi === 0) return;
    const x = c.sx(LAUNCH.x + zone.startM) + shake.x;
    base = c.sy(gs.groundH(LAUNCH.x + zone.startM));
    if (x < -60 * T || x > gs.scale.width + 60 * T) return;
    const col = GATE_COLOURS[biomeIndex(zone.id) % GATE_COLOURS.length] ?? MARK.red;
    // The ending's pair (the knight and the bomb, finale.ts) is never hidden: a gate over them goes faint (review 5 item 7).
    // Nor the knight himself: a gate over him (sliding past or stopped under it) goes faint, as the signs dim (REVIEW-10).
    // Only when he is in front of the gate itself (between its top and the ground, eased over 8 texels at the
    // sides): high above it, or ahead and behind, the sign stays solid (r11polish: signs read washed out in flight).
    // The banner climbs or drops on its posts to the nearest clear height, so a bomb never covers the zone's name.
    const found = gateLift(gateBoxPool, gateObjs(), x, base + shake.y, T, gateLifts.get(zone.startM));
    gateLifts.set(zone.startM, found);
    const lift = Math.abs(found);
    const top = base + shake.y - lift * T;
    const inBand = ky !== null && ky > top - 10 * T && ky < base + shake.y + 4 * T;
    const front = kx === null || !inBand ? 0 : Math.max(0, Math.min(1, (44 * T - Math.abs(kx - x)) / (8 * T)));
    const overPair = clear !== null && x + 36 * T > clear.l && x - 36 * T < clear.r;
    alpha = overPair ? 0.3 : 1 - 0.7 * front;
    pole(x - 32 * T, lift, MARK.stone, MARK.stoneLight, 4);
    pole(x + 32 * T, lift, MARK.stone, MARK.stoneLight, 4);
    gateBoxes.push({ l: x - 36 * T, r: x + 36 * T, t: top - T, b: top + 15 * T });
    rect(x - 36 * T, top - T, 72, 16, MARK.ink);
    rect(x - 35 * T, top, 70, 14, col);
    rect(x - 35 * T, top, 70, 1, 0xffffff);
    // The robin of a 100 m post this gate stands in for: on the banner's top edge over its right post, clear of the
    // name (feet on the ink edge). Not while the gate is faint over the ending's pair.
    const pm = gatePerch.get(zone.startM);
    if (pm !== undefined && !overPair) drawPerch(g, pm, x + 28 * T, top - T, T, 1, gs.time.now, kp, gs.groundH(LAUNCH.x + zone.startM), c.scale, LAUNCH.x + zone.startM);
    // A loop gate (lap 2 on, laps.ts) carries a gold tab with its lap on the banner's top edge, left of the robin.
    const lap = lapAt(LAUNCH.x + zone.startM);
    const lapTab = gs.gateLaps[gi];
    if (lap > 1) {
      rect(x - 13 * T, top - 9 * T, 26, 9, MARK.ink);
      rect(x - 12 * T, top - 8 * T, 24, 8, MARK.gold);
      rect(x - 12 * T, top - 8 * T, 24, 1, 0xfff58c);
    }
    const label = gs.gateLabels[gi++];
    if (label === undefined) return;
    if (lapTab !== undefined) {
      lapTab.setVisible(lap > 1 && legibleAt(T, css) > 0);
      if (lap > 1) {
        lapTab.setText(lapLabel(lap)).setAlpha(alpha * legibleAt(T, css));
        lapTab.setScale(Math.min((20 * T) / Math.max(1, lapTab.width), (6 * T) / Math.max(1, lapTab.height)));
        lapTab.setPosition(Math.round(x), Math.round(top - 4.5 * T));
      }
    }
    // A solid sign: the name at the board's alpha while it can be read (letters at least 6 CSS px tall), fading out
    // only below that on a far zoom (the entry banner names the zone too).
    const legible = legibleAt(T, css);
    label.setText(zone.name).setVisible(legible > 0).setAlpha(alpha * legible);
    label.setScale(Math.min((66 * T) / Math.max(1, label.width), (11 * T) / Math.max(1, label.height)));
    label.setPosition(Math.round(x), Math.round(top + 7 * T));
  });
  alpha = 1;
  view.a = c.scale;
  view.x = ox;
  view.y = oy;
  for (; gi < gs.gateLabels.length; gi++) {
    gs.gateLabels[gi]?.setVisible(false);
    gs.gateLaps[gi]?.setVisible(false);
  }
  drawFlags(gs, shake);
  // The posts' robins, now that the name signs are placed: a board that hides the post's top takes the robin on its
  // top edge (feet on the edge, above the name); otherwise it sits on the pole top.
  for (let i = 0; i < postPerchN; i++) {
    const pp = postPerches[i];
    if (pp === undefined) continue;
    let px = pp.x;
    let py = pp.topY;
    for (const b of signBoxes) {
      if (pp.x > b.l && pp.x < b.r && pp.topY > b.t && pp.topY - 12 * T < b.b + 2 * T) {
        px = Math.max(b.l + 8 * T, Math.min(b.r - 8 * T, pp.x));
        py = b.edge;
        break;
      }
    }
    drawPerch(g, pp.m, px, py, T, 1, gs.time.now, kp, gs.groundH(LAUNCH.x + pp.m), c.scale);
  }
  d.end();
}

/** This frame's robins on 100 m posts (pooled: no per-frame garbage), drawn after the name signs. */
const postPerches: { m: number; x: number; topY: number }[] = [];
let postPerchN = 0;
/** A gate sign's legibility (0 to 1): its letters at least 6 CSS px tall, fading out below that on a far zoom. */
function legibleAt(T: number, css: number): number {
  return Math.max(0, Math.min(1, ((11 * T) / css - 5) / 1.5));
}

/** Zone gate start (m) to the 100 m post it replaces this frame whose robin perches on the gate. */
const gatePerch = new Map<number, number>();


type Box = { l: number; r: number; t: number; b: number };

/** Last frame's camera: scale, and the screen place of world point 0 (the gates read last frame's sprite boxes). */
const view = { a: 1, x: 0, y: 0 };

/** Reused each frame by the gate search: the bomb boxes, the ones near a gate, and Phaser's bounds output. */
const gateBoxPool: Box[] = [];
const nearTmp: Box[] = [];
const boundsTmp = new Phaser.Geom.Rectangle();

/** Each gate's banner top last frame (texels; negative when no height was clear), by the zone's start metre. */
export const gateLifts = new Map<number, number>();

/** A gate banner's usual top, and the lowest and highest tops (texels over the ground) its posts may carry it to. */
const GATE_LIFT = 52;
const GATE_LOW = 30;
const GATE_HIGH = 100;

/**
 * The top of a gate's banner (texels over the ground at baseY) that keeps its whole board clear of the play objects:
 * last frame's height while it stays clear, else the usual height when clear, else the nearest clear height between
 * GATE_LOW and GATE_HIGH (up first on a tie), else minus the usual height. Bombs are sim truth and never move; the
 * board moves on its posts.
 */
export function gateLift(objs: readonly Box[], n: number, x: number, baseY: number, T: number, prev = GATE_LIFT): number {
  const l = x - 37 * T;
  const r = x + 37 * T;
  let near = 0;
  for (let i = 0; i < n; i++) {
    const o = objs[i]!;
    if (o.r > l && o.l < r) nearTmp[near++] = o;
  }
  // The board (lift + 1 down to lift - 15) and one texel of air round it.
  const clear = (lift: number): boolean => {
    const t = baseY - (lift + 2) * T;
    const b = baseY - (lift - 16) * T;
    for (let i = 0; i < near; i++) {
      const o = nearTmp[i]!;
      if (o.b > t && o.t < b) return false;
    }
    return true;
  };
  // A moved banner stays put while it is clear: a bobbing bomb never makes it hop, and a blast that clears the bomb
  // never makes it jump back home in view.
  if (prev !== GATE_LIFT && prev >= GATE_LOW && prev <= GATE_HIGH && clear(prev)) return prev;
  if (near === 0 || clear(GATE_LIFT)) return GATE_LIFT;
  for (let k = 1; k <= Math.max(GATE_HIGH - GATE_LIFT, GATE_LIFT - GATE_LOW); k++) {
    if (GATE_LIFT + k <= GATE_HIGH && clear(GATE_LIFT + k)) return GATE_LIFT + k;
    if (GATE_LIFT - k >= GATE_LOW && clear(GATE_LIFT - k)) return GATE_LIFT - k;
  }
  // No clear height: the board stays home (negative: the dev hook reports it blocked).
  return -GATE_LIFT;
}

/** The zone gates' name banners drawn this frame, in canvas pixels: the name signs climb clear of them (signs.ts). */
export const gateBoxes: { l: number; r: number; t: number; b: number }[] = [];

/**
 * Flags where earlier throws stopped: a numbered pennant in that throw's
 * flier colour, and yesterday's best faded. Today's best and the other
 * players' bests are name signs (signs.ts), drawn from here.
 * Near the camera each shows its distance. The knight knocks a flag flat
 * when he passes through it, and it springs back up.
 */
export function drawFlags(gs: GameScene, shake: { x: number; y: number }): void {
  const g = gs.gfx;
  const c = gs.camera;
  const T = gs.worldT();
  const d = gs.rulerDigits;
  const best = gs.distances.length > 0 ? Math.max(...gs.distances) : -1;
  const flags: { dist: number; label: string; tall: number; fill: number; light: number; alpha: number; id: string; sign?: boolean }[] = [];
  if (gs.yesterdayBest > 0) flags.push({ dist: gs.yesterdayBest, label: '', tall: 30, fill: 0xafb7c7, light: 0xdde5eb, alpha: 0.6, id: 'y' });
  // The personal record across days, when it is beyond today's best: a tall purple flag.
  if (gs.record !== null && gs.record.distance > best) flags.push({ dist: gs.record.distance, label: '', tall: 50, fill: 0xcc76cc, light: 0xf5b0e4, alpha: 1, id: 'pr' });
  // The previous practice throw: one small faint flag (user: in practice the best must stand out).
  if (gs.distances.length >= THROWS_PER_DAY) {
    const last = gs.day.practiceDistances[gs.day.practiceDistances.length - 1];
    if (last !== undefined) flags.push({ dist: last, label: '', tall: 22, fill: 0x7a7d99, light: 0xafb7c7, alpha: 0.45, id: 'p0' });
  }
  // Other players' best throws, and today's own best, stand as name signs (signs.ts), not flags.
  let plant = 1;
  gs.distances.forEach((dist, i) => {
    const isBest = dist === best;
    const col = FLIER_FLAG[gs.throwFliers[i] ?? 'balanced'];
    // The flag of the throw that just stopped is planted: it grows out of the ground at his feet with a small overshoot.
    // In practice today's best is the target: taller still, with its "BEST" tag.
    let tall = 32;
    if (i === gs.distances.length - 1 && gs.phase.kind === 'landed') {
      const u = Math.min(1, gs.phase.t / 0.45);
      const back = 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2;
      const grow = gs.fx.reducedMotion ? 1 : back;
      tall = Math.max(2, tall * grow);
      if (isBest) plant = grow;
    }
    // The best one is the player's own sign ("You"): kept here for its pass event only.
    flags.push({ dist, label: `${i + 1}`, tall, fill: isBest ? MARK.gold : col.fill, light: isBest ? MARK.goldLight : col.light, alpha: 1, id: `${i}`, sign: isBest });
  });
  const near = c.scale >= gs.worldT() * 1.2;
  const runner = gs.phase.kind === 'flight' || gs.phase.kind === 'landed' ? gs.phase.runner : null;
  for (const f of flags) {
    const wx = LAUNCH.x + f.dist;
    // The knight knocks the flag when he passes through it below its top.
    const heightM = (f.tall * T) / c.scale;
    // Passing a flag at any height, once per throw: for the presentation modules.
    if (runner !== null && gs.phase.kind === 'flight' && !f.id.startsWith('p') && !f.id.startsWith('o') && runner.state.x >= wx && !gs.passed.has(`flag:${f.id}`)) {
      gs.passed.add(`flag:${f.id}`);
      const kind = f.id === 'y' ? 'yesterday' : f.id === 'pr' ? 'record' : f.fill === MARK.gold ? 'best' : 'throw';
      gs.bus.emit('flagPassed', { index: f.id === 'y' || f.id === 'pr' ? -1 : Number(f.id), kind });
    }
    if (f.sign === true) continue;
    if (runner !== null && !gs.flagKnock.has(f.id)) {
      const s = runner.state;
      if (Math.abs(s.x - wx) < 1.5 && s.y < heightM) {
        gs.flagKnock.set(f.id, gs.time.now);
        gs.sfxMap.flagKnock(Math.max(-1, Math.min(1, (c.sx(wx) / gs.scale.width) * 2 - 1)));
      }
    }
    const x = c.sx(wx) + shake.x;
    if (x < -60 * T || x > gs.scale.width + 60 * T) continue;
    const knocked = gs.flagKnock.get(f.id);
    const t = knocked === undefined ? Infinity : (gs.time.now - knocked) / 1000;
    const lean = t === Infinity || gs.fx.reducedMotion ? 0 : 1.3 * Math.exp(-3 * t) * Math.cos(9 * t);
    const foot = { x, y: c.sy(gs.groundH(wx)) + shake.y };
    const along = (h: number, side = 0): Phaser.Math.Vector2 =>
      new Phaser.Math.Vector2(foot.x + Math.sin(lean) * h * T + Math.cos(lean) * side * T, foot.y - Math.cos(lean) * h * T + Math.sin(lean) * side * T);
    const top = along(f.tall);
    g.lineStyle(4 * T, MARK.ink, f.alpha).lineBetween(foot.x, foot.y, top.x, top.y);
    g.lineStyle(2 * T, f.fill === MARK.gold ? MARK.gold : MARK.woodLight, f.alpha).lineBetween(foot.x, foot.y, top.x, top.y);
    const wave = Math.sin(gs.time.now / 240 + f.dist) * 1.2;
    const pts = (o: number): Phaser.Math.Vector2[] => [along(f.tall + o, 1 - o), along(f.tall - 5 + wave, 13 + o * 1.5), along(f.tall - 10 - o, 1 - o)];
    g.fillStyle(MARK.ink, f.alpha).fillPoints(pts(1), true);
    g.fillStyle(f.fill, f.alpha).fillPoints(pts(0), true);
    if (f.label !== '' && lean === 0) d.draw(f.label, top.x + 6 * T, top.y + 8 * T, 'small', T);
    if (near && lean === 0 && !(gs.phase.kind === 'landed' && f.id === `${gs.distances.length - 1}`)) {
      // (the flag of the throw that just stopped carries no number: the stop callout says it)
      const text = group1(f.dist);
      d.draw(text, x, top.y - 2 * T, 'small', T);
      // A name tag steps up over the number, like over a board (tags.ts): "290.1" and "u/name" never overlap.
      const w = d.width(text, 'small', T);
      gs.signRects.push({ l: x - w / 2, r: x + w / 2, t: top.y - 2 * T - d.height('small', T), b: top.y - 2 * T });
    }
  }
  drawSigns(gs, shake, Math.max(0, best), plant);
}

/** Slick patches by biome: the surface colour and its shine (wet grass, mud, cobbles, moss, rain pools, ice, wet sand, crystal, starlight, salt crust, honeydew, blue ice, obsidian). */
const SLICK_LOOK: Record<BiomeId, { base: number; shine: number }> = {
  camp: { base: 0x6c8a3e, shine: 0xd7f073 },
  fields: { base: 0x8a5a36, shine: 0xf2d08d },
  village: { base: 0x7a7d99, shine: 0xdde5eb },
  wood: { base: 0x2e735c, shine: 0x74c763 },
  fen: { base: 0x3a6f86, shine: 0x99d4ff },
  // Rain pools on the heather: a deep blue wash with a sky glint (a pale cyan wash read as a white box on the lilac).
  moor: { base: 0x323ba6, shine: 0x99d4ff },
  coast: { base: 0xb89a6a, shine: 0xfff4d0 },
  edge: { base: 0x804394, shine: 0xf5b0e4 },
  beyond: { base: 0x323ba6, shine: 0xc4bce6 },
  dunes: { base: 0xdde5eb, shine: 0xffffff },
  grove: { base: 0xfac832, shine: 0xfff58c },
  ridge: { base: 0x5584e0, shine: 0xe0faff },
  // Cooled glass-smooth obsidian: a black glass sheet with an orange glint of the dusk sky.
  ember: { base: 0x3a2436, shine: 0xec7a54 },
  // Polished crystal floor: a deep teal glass sheet with a magenta-white glint.
  crystal: { base: 0x1b9c9e, shine: 0xffb0e0 },
  // zones5a. A kelp mat on the sea floor: a deep sea-green weave with a pale kelp glint.
  reef: { base: 0x136a6c, shine: 0x9ae8a8 },
  // A black oil puddle on the iron plates with a teal and magenta rainbow sheen.
  forge: { base: 0x1b192e, shine: 0x7af0d8 },
  // Melted butter on the cloth: a golden sheen with a pale glint (pats of butter stand on it, drawSlickBits).
  banquet: { base: 0xf4c83a, shine: 0xfffad0 },
  // A carpet of banana peels (drawn on it, drawSlickBits) over a lime sheen.
  temple: { base: 0xd8a818, shine: 0xfff8a0 },
};

const ICE_LOOK = { base: 0x99d4ff, shine: 0xe0faff };
/** Ice Day's crust (REVIEW-13 #6: "the ground is ice" must read in every zone): a white-blue rim, a pale ice body, a deeper blue lip, and short icicles. */
const ICE_CRUST = { rim: 0xf2fcff, body: 0xb8e6ff, lip: 0x6fb4ea, icicle: 0x9fd6ff } as const;

/** One screen step of Ice Day's crust (screen sx, sy on the ground edge, w px wide, u px per art pixel). */
function iceCrust(g: Phaser.GameObjects.Graphics, sx: number, sy: number, w: number, u: number, a = 1): void {
  g.fillStyle(ICE_CRUST.rim, 0.95 * a).fillRect(sx, sy - u, w, u);
  g.fillStyle(ICE_CRUST.body, 0.9 * a).fillRect(sx, sy, w, 3 * u);
  g.fillStyle(ICE_CRUST.lip, 0.85 * a).fillRect(sx, sy + 3 * u, w, u);
  // Frost on the grass under the lip: a pale see-through wash, so the whole top of the ground reads cold.
  g.fillStyle(ICE_CRUST.rim, 0.28 * a).fillRect(sx, sy + 4 * u, w, 4 * u);
}

/** A banana peel lying on the ground, its arms splayed (texels: k outline, y peel, Y lit peel, w the pale inside). */
const PEEL = ['...kk..', '..kYk..', '.kYwYk.', 'kYwkwYk', 'kyk.kyk', '.k...k.'];
const PEEL_FLIP = ['..kk...', '..kYk..', '.kYwYk.', 'kYwkwYk', 'kyk.kyk', '.k...k.'];
const PEEL_KEY: Readonly<Record<string, number>> = { k: 0x6a4a0a, y: 0xd8a818, Y: 0xffe040, w: 0xfff8a0 };
/** A pat of butter melting on the cloth. */
const PAT = ['.kkkk.', 'kWWWYk', 'kYYYyk', 'kkkkkk'];
const PAT_KEY: Readonly<Record<string, number>> = { k: 0xa8781e, y: 0xf4c83a, Y: 0xffe878, W: 0xfffad0 };
/**
 * Ice Day's crust starts ICE_LEAD_M behind its patch (under the catapult) and fades in over ICE_FADE_M, so no hard
 * edge shows at the start screen (desktop pass, 2026-11-26). Drawing only: the sim's slick still starts at x0.
 */
const ICE_LEAD_M = 9;
const ICE_FADE_M = 11;
const iceIn = (p: { x0: number }, x: number): number => Math.max(0, Math.min(1, (x - (p.x0 - ICE_LEAD_M)) / ICE_FADE_M));

/** Metres each side of a zone join where a slick patch is not drawn: the join's ground feature stands there. */
const JOIN_BARE_M = 3;
/** Metres at each end of a patch over which its wash and gloss fade in. */
const END_M = 2;

/**
 * Slick patches on the ground: a sheen, never a flat band (review: the Slick Ground twist read as a white render
 * glitch). A thin glossy line in the patch's shine colour follows the grass edge, a faint see-through wash of its
 * colour lies just under it (the grass and its tufts still show), and sparse pixel glints, fixed in the world, twinkle
 * along it; one bright glint runs along a short patch so it reads from the air.
 */
export function drawSlicks(gs: GameScene): void {
  const c = gs.camera;
  // Its own layer just above the near grass, so the tufts never hide a patch.
  const g = gs.slickGfx;
  g.clear();
  const T = gs.worldT();
  const u = Math.max(1, Math.round(T));
  const [left, right] = c.visibleX();
  const now = gs.time.now;
  for (const p of gs.field.slicks) {
    if (p.x1 < left - 2 || p.x0 > right + 2) continue;
    // The Slick Ground twist (one patch along the whole field) is ice in every zone: a light-blue gloss.
    const whole = p.x1 - p.x0 > 1000;
    const order = zoneOrder(gs.field.day);
    const look = whole ? ICE_LOOK : SLICK_LOOK[biomeAt(order, (p.x0 + p.x1) / 2)];
    const step = Math.max(0.25, 2 / Math.max(1e-6, c.scale));
    const x0 = Math.max(whole ? p.x0 - ICE_LEAD_M : p.x0, left - 1);
    const x1 = Math.min(p.x1, right + 1);
    for (let x = x0; x < x1; x += step) {
      const sx = Math.round(c.sx(x) + gs.shake.x);
      const sy = Math.round(c.sy(gs.groundH(x)) + gs.shake.y);
      // Each step's rect ends where the next begins: overlapping rects doubled the wash into a grid of lines.
      const w = Math.max(1, Math.round(c.sx(x + step) + gs.shake.x) - sx);
      // A patch across a zone join takes each zone's look, leaves the join's drawn feature (stumps, a log, a fence:
      // art/zones/strips.ts groundFeature) bare, and fades out toward it (advisor, 2026-11-19: a white strip at the
      // join into the Ember Foothills).
      const here = whole ? undefined : biomeAt(order, x);
      const near = (d: number): boolean => here !== undefined && (biomeAt(order, x - d) !== here || biomeAt(order, x + d) !== here);
      if (near(JOIN_BARE_M)) continue;
      // The ends taper over END_M, so a patch reads as a puddle or a sheet with soft edges, never a box.
      const end = whole ? 1 : Math.min(1, (x - p.x0) / END_M, (p.x1 - x) / END_M);
      const fade = (near(JOIN_BARE_M + 1.5) ? 0.35 : near(JOIN_BARE_M + 3) ? 0.7 : 1) * Math.max(0.15, end);
      if (whole) {
        iceCrust(g, sx, sy, w, u, iceIn(p, x));
        continue;
      }
      const lk = here === undefined ? look : SLICK_LOOK[here];
      // The wash: the patch colour, faint, over the top of the grass band.
      g.fillStyle(lk.base, (whole ? 0.38 : 0.3) * fade).fillRect(sx, sy, w, 3 * u);
      // The gloss line on the very edge, broken now and then so it reads as a sheen, not a stripe.
      const gap = (Math.floor(x * 1.7) * 2654435761) % 7 === 0;
      if (!gap) g.fillStyle(lk.shine, 0.85 * fade).fillRect(sx, sy - u, w, u);
    }
    // Ice Day: icicles under the crust's lip at seeded half-metre slots, 1 to 3 art pixels long, fixed in the world.
    if (whole) {
      for (let k = Math.floor(x0 * 2); k < x1 * 2; k++) {
        const h = (((k * 2654435761) >>> 0) % 1000) / 1000;
        if (h < 0.6) continue;
        const ix = k / 2 + h * 0.3;
        const a = iceIn(p, ix);
        if (a < 0.5) continue;
        g.fillStyle(ICE_CRUST.icicle, 0.85 * a);
        const sx = Math.round(c.sx(ix) + gs.shake.x);
        const sy = Math.round(c.sy(gs.groundH(ix)) + gs.shake.y);
        g.fillRect(sx, sy + 4 * u, u, (1 + Math.floor((h - 0.6) * 7.4)) * u);
      }
    }
    // Glints fixed in the world: a seeded few per 4 m (per 2 m on Ice Day's sheet), each twinkling on its own beat.
    const every = whole ? 2 : 4;
    for (let m = Math.floor(x0 / every) * every; m < x1; m += every) {
      const h = ((Math.round(m) * 2654435761) >>> 0) / 4294967296;
      if (h < (whole ? 0.3 : 0.45)) continue;
      const gx = m + h * (every - 1);
      if (gx < p.x0 || gx > p.x1 || (whole && iceIn(p, gx) < 1)) continue;
      if (!whole && (biomeAt(order, gx - JOIN_BARE_M - 1.5) !== biomeAt(order, gx) || biomeAt(order, gx + JOIN_BARE_M + 1.5) !== biomeAt(order, gx))) continue;
      const tw = Math.sin(now / (260 + h * 300) + h * 40);
      if (tw < 0.2) continue;
      const sx = Math.round(c.sx(gx) + gs.shake.x);
      const sy = Math.round(c.sy(gs.groundH(gx)) + gs.shake.y) - u;
      g.fillStyle(0xffffff, 0.95).fillRect(sx, sy - u, u, 3 * u).fillRect(sx - u, sy, 3 * u, u);
    }
    // The Temple's patches are banana peels and the Banquet's melted butter has pats in it: little sprites on the
    // ground every metre or so (seeded, fixed in the world), so the slick reads as the thing it is.
    for (let m = Math.ceil(x0 / 1.4) * 1.4; m < x1; m += 1.4) {
      const here = whole ? undefined : biomeAt(order, m);
      if (here !== 'temple' && here !== 'banquet') continue;
      const h = ((Math.round(m * 10) * 2654435761) >>> 0) / 4294967296;
      if (h < 0.3 || m - p.x0 < 1 || p.x1 - m < 1) continue;
      const bx = Math.round(c.sx(m + h * 0.6) + gs.shake.x);
      const by = Math.round(c.sy(gs.groundH(m)) + gs.shake.y);
      const rows = here === 'temple' ? (h < 0.65 ? PEEL : PEEL_FLIP) : PAT;
      const key = here === 'temple' ? PEEL_KEY : PAT_KEY;
      const w = rows[0]?.length ?? 0;
      // Plain loops, no callback: this runs for every bit on screen each frame.
      for (let ry = 0; ry < rows.length; ry++) {
        const row = rows[ry] ?? '';
        for (let rx = 0; rx < row.length; rx++) {
          const col = key[row[rx] ?? '.'];
          if (col !== undefined) g.fillStyle(col, 1).fillRect(bx + (rx - Math.floor(w / 2)) * u, by + (ry - rows.length + 1) * u, u, u);
        }
      }
    }
    // A short patch also gets one glint that runs along it, so a player can aim for it from the air.
    const len = p.x1 - p.x0;
    if (len < 60) {
      const x = p.x0 + ((now / 1000) * 3) % len;
      const sx = Math.round(c.sx(x) + gs.shake.x);
      const sy = Math.round(c.sy(gs.groundH(x)) + gs.shake.y);
      g.fillStyle(0xffffff, 0.9).fillRect(sx, sy - 2 * u, 3 * u, u);
    }
  }
}

/** A post's board text by metre ("1,500"), made once each: the posts redraw every frame. */
const postLabels = new Map<number, string>();
function postLabel(m: number): string {
  let s = postLabels.get(m);
  if (s === undefined) postLabels.set(m, (s = groupInt(m)));
  return s;
}
