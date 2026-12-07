import * as Phaser from 'phaser';
import { ART_PX_PER_M, LAUNCH } from '../../shared/sim/tuning';
import { AVATAR_PX, helmetCanvas, pixelAvatar, portraitCanvas } from '../avatar';
import { CREW_BACKDROP, CREW_COLOURS, crewSigns } from '../../shared/crew';
import { bakeTexture } from '../gba/bake';
import type { GameScene } from './GameScene';
import { group1, groupInt } from '../../shared/format';
import { stackLastFrame } from './hudStack';
import { gateBoxes } from './flags';

/**
 * Name signs where throws ended: at each other player's best throw of the day, and at the player's own best, a small
 * wooden board on a post stands in the ground. A cream label on the board carries the snoovatar (or the knight's
 * helmet) and "u/name"; the distance is in the game's numerals on the board under it.
 *
 * Design, in words (pixel-drawing skill, step 1):
 * - What: a hand-made notice board, 76 x 28 texels, on a 4-texel post; the board's wood is the rank's material.
 * - One exaggerated feature: the cream name label pinned to a thick board, the face on its left like a portrait.
 * - Rank: the day's leader has a gold board and a crown on the face, 2nd steel (silver) and 3rd earth (bronze), each
 *   with a medal; everyone else plain wood; the player's own best is blue, labelled "You". The leader's is bigger.
 * - Colours: one ramp for the board (outline, shade, base, light), cream and its earth shade for the label, ink text.
 * - Read test: "a signpost with someone's name and how far they threw".
 *
 * Each sign is drawn once into a texture (board, face, name, numerals) and shown as one image at the world's scale;
 * the post is drawn in the ruler's graphics. Name text and numerals are at a finer grain than the board's texels
 * (the HUD's rule for numerals), so a name reads at flight zoom. A sign sways when the knight flies past and wobbles
 * with a knock when he hits it. Presentation only: the sim never sees a sign.
 */

/** How high (texels) a sign's board may climb its post to clear a bomb; past that it stays where it was. */
const SIGN_REACH = 90;
/** Board size in texels; the ornament (crown, medal) pokes up to ORN texels above the board. */
export const SIGN = { w: 76, h: 28, post: 14, orn: 4, leader: 1.15 } as const;
/** The own sign over a knight resting under it: its board this many texels over his helmet (a canary is 11 tall). */
const OWN_CLEAR = 14;
/** Signs drawn at once; the rest wait off the list (the leader, the top 3, and the player's own come first). */
const MAX_SHOWN = 4;
/** Two signs closer than this (texels between their posts) stack: the later one stands on a taller post. */
const STACK_GAP = SIGN.w + 4;
/**
 * Boards draw over the push gems (0.5) and the stars (Graphics, 0), under the balloons (0.55), the bombs (0.6) and the
 * name tags (0.65): a gem never hides a name (JUDGE-2 follow-up).
 */
const DEPTH = 0.52;
/** A board with no room to climb clear of a bomb draws over the bombs (0.6) and under the knight (1.2). */
const FRONT_DEPTH = 0.62;
/** Off-screen signs keep their texture this long (ms), then it is removed. */
const KEEP_MS = 2000;

type Ramp = readonly [string, string, string, string];
/** The ramps used here, as art/gba/style.ts has them (outline, shade, base, light); the client does not import art/. */
const GBA = {
  wood: ['#522534', '#854032', '#b87240', '#e0b365'],
  gold: ['#943b1e', '#d97d21', '#fac832', '#fff58c'],
  steel: ['#3f3f61', '#6f7894', '#adbdcc', '#f0f7fa'],
  earth: ['#662e3c', '#9e5942', '#d1945e', '#f2d08d'],
  blue: ['#261a66', '#323ba6', '#5584e0', '#99d4ff'],
  red: ['#731d48', '#b2243c', '#eb493b', '#ffa273'],
  stone: ['#504b6b', '#7a7d99', '#afb7c7', '#dde5eb'],
  ink: ['#1b192e', '#363247', '#ffffff', '#fffae6'],
} as const satisfies Record<string, Ramp>;
type Style = 'wood' | 'gold' | 'silver' | 'bronze' | 'own' | 'crew' | 'ghost';
/** Yesterday's signs: the wood, washed pale (and drawn at GHOST_ALPHA): real players, not today's. */
const PALE_WOOD: Ramp = ['#9e7f78', '#c9a894', '#e6cdb0', '#f7ead6'];
/** Yesterday's signs show at this opacity. */
const GHOST_ALPHA = 0.8;
const RAMPS: Record<Style, Ramp> = { wood: GBA.wood, gold: GBA.gold, silver: GBA.steel, bronze: GBA.earth, own: GBA.blue, crew: GBA.stone, ghost: PALE_WOOD };

const INK = GBA.ink[0];
const CREAM = GBA.ink[3];
const CREAM_SHADE = GBA.earth[3];
const SOFT_INK = GBA.stone[1];

/** The crown on the leader's face, typed by hand: O outline, Y gold, L light, D shade, R a red jewel. */
const CROWN = [
  '.O...O...O.',
  'OLO.OYO.OYO',
  'OLYOYYYOYYO',
  'OLYYYRYYYDO',
  'OYYYYYYYYDO',
  'ODDDDDDDDDO',
  '.OOOOOOOOO.',
];
/**
 * Medals for 2nd and 3rd, typed by hand: a red ribbon (R, r) over an ink-ringed disc (O) one step lighter than the
 * board's metal (S, M, L), so it reads on its own board, with the place in ink (K).
 */
const MEDAL_TOP = ['.RRR...RRR.', '..RrR.RrR..', '...RrRrR...', '....RrR....', '..OOOOOOO..', '.OLLMMMMSO.', 'OLLMKKKMMSO', 'OLMMMMKMMSO'];
const MEDAL_END = ['.OMMKKKMSO.', '..OSSSSSO..', '...OOOOO...'];
const MEDALS: Record<2 | 3, string[]> = {
  2: [...MEDAL_TOP, 'OMMMKKKMMSO', 'OMMMKMMMSSO', ...MEDAL_END],
  3: [...MEDAL_TOP, 'OMMMMKKMMSO', 'OMMMMMKMSSO', ...MEDAL_END],
};

/** `portrait`: a crew member's hand-typed face (crew.ts) in place of a snoovatar or the helmet. */
type SignSpec = { id: string; dist: number; label: string; prefix: string; face: string | null; portrait?: readonly string[]; style: Style; ornament: 'crown' | 2 | 3 | null; scale: number; priority: number };

/** The crew's mark on its boards: a small castle, typed by hand (O outline, L light stone, S shade, K the gate). */
const CASTLE = ['O.O.O.O.O', 'OLOLOLOSO', 'OLLLLLLSO', 'OLLOOOLSO', 'OLLOKOLSO', 'OOOOOOOOO'];

type Live = { img: Phaser.GameObjects.Image; key: string; seen: number };
const live = new Map<string, Live>();
/**
 * Per sign, how far it has stepped out under a big word (1 shown, 0 gone) and when that was last set (judge review
 * 2026-12-14: a faded "313.0m" board showed under the "ROOSTER RIDE!" ribbon; a half board under a word reads as
 * clutter). It eases out in VEIL_MS and back in after the word.
 */
const veils = new Map<string, { v: number; t: number }>();
const VEIL_MS = 160;
let liveScene: GameScene | null = null;
/** Snoovatar canvases by URL at a texel size: null while loading or when it failed (the helmet stands in). */
const faces = new Map<string, HTMLCanvasElement | null>();

/** A sign's face: the crew member's portrait, else the snoovatar (or the helmet while it loads or when there is none). */
function faceFor(s: SignSpec, k: number): { cv: HTMLCanvasElement; real: boolean } {
  if (s.portrait === undefined) return faceCanvas(s.face, k);
  const id = `${k}:crew:${s.id}`;
  let cv = faces.get(id);
  if (cv === undefined || cv === null) {
    cv = portraitCanvas(s.portrait, CREW_COLOURS, CREW_BACKDROP, k);
    faces.set(id, cv);
  }
  return { cv, real: true };
}

function faceCanvas(url: string | null, k: number): { cv: HTMLCanvasElement; real: boolean } {
  if (url !== null) {
    const id = `${k}:${url}`;
    const got = faces.get(id);
    if (got !== undefined && got !== null) return { cv: got, real: true };
    if (got === undefined) {
      faces.set(id, null);
      void pixelAvatar(url, k).then((cv) => {
        if (cv !== null) faces.set(id, cv);
      });
    }
  }
  const hid = `${k}:helmet`;
  let h = faces.get(hid);
  if (h === undefined || h === null) {
    h = helmetCanvas(k);
    faces.set(hid, h);
  }
  return { cv: h, real: false };
}

let fontOk = false;
/** The name font has loaded: a sign baked before it is baked again once it has. */
const fontReady = (): boolean => (fontOk ||= document.fonts.check('700 12px "Pixelify Sans"', 'BCGZ0123456789 Aa'));

function fmt(n: number): string {
  return `${Math.round(n * 10) / 10}`;
}

/** Fills a typed grid at (x, y) texels with `k` px per texel. */
function grid(ctx: CanvasRenderingContext2D, rows: readonly string[], x: number, y: number, k: number, colours: Record<string, string>): void {
  rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const c = colours[row[rx] ?? '.'];
      if (c === undefined) continue;
      ctx.fillStyle = c;
      ctx.fillRect((x + rx) * k, (y + ry) * k, k, k);
    }
  });
}

/** Draws one sign into ctx: `k` canvas px per texel. The board's top is at ORN texels. */
function paintSign(gs: GameScene, ctx: CanvasRenderingContext2D, s: SignSpec, k: number, face: HTMLCanvasElement): void {
  const r = RAMPS[s.style];
  const W = SIGN.w;
  const H = SIGN.h;
  const top = SIGN.orn;
  const px = (x: number, y: number, w: number, h: number, col: string): void => {
    ctx.fillStyle = col;
    ctx.fillRect(x * k, (top + y) * k, w * k, h * k);
  };
  // The board: its ramp's outline, rounded by one texel at each corner; light on the upper left, shade lower right.
  px(1, 0, W - 2, H, r[0]);
  px(0, 1, W, H - 2, r[0]);
  px(1, 1, W - 2, H - 2, r[2]);
  px(2, 1, W - 4, 1, r[3]);
  px(1, 2, 1, H - 4, r[3]);
  px(2, H - 2, W - 4, 1, r[1]);
  px(W - 2, 2, 1, H - 4, r[1]);
  // Two grain lines in the wood, short, not a pattern.
  px(6, 20, 9, 1, r[1]);
  px(W - 16, 23, 11, 1, r[1]);
  // The cream label: a 1-texel outline in the board's dark, a shade line at its top (it sits in the board).
  const lx = 3;
  const ly = 3;
  const lw = W - 6;
  const lh = 15;
  px(lx, ly, lw, lh, r[0]);
  px(lx + 1, ly + 1, lw - 2, lh - 2, CREAM);
  px(lx + 1, ly + 1, lw - 2, 1, CREAM_SHADE);
  // Pins at the label's two top corners.
  px(lx + 1, ly + 1, 1, 1, GBA.stone[2]);
  px(lx + lw - 2, ly + 1, 1, 1, GBA.stone[2]);
  // The face on the left of the label, its 12-texel disc overlapping the label's left edge by one.
  ctx.imageSmoothingEnabled = false;
  const fx = lx + 1;
  const fy = ly + Math.round((lh - AVATAR_PX) / 2);
  ctx.drawImage(face, fx * k, (top + fy) * k, AVATAR_PX * k, AVATAR_PX * k);
  // The name: "u/" soft, the name in ink, at the canvas's grain; long names shrink, then end in an ellipsis.
  const nx = (fx + AVATAR_PX + 2) * k;
  const room = (lx + lw - 3) * k - nx;
  const midY = (top + ly + lh / 2 + 0.5) * k;
  ctx.textBaseline = 'middle';
  let em = 10;
  const font = (e: number): string => `700 ${fmt(e * k)}px "Pixelify Sans", monospace`;
  const measure = (e: number, text: string): number => {
    ctx.font = font(e);
    return ctx.measureText(text).width;
  };
  let label = s.label;
  while (em > 6 && measure(em, s.prefix) + measure(em, label) > room) em -= 0.5;
  while (label.length > 2 && measure(em, s.prefix) + measure(em, label) > room) label = `${label.slice(0, -2)}…`;
  ctx.font = font(em);
  const pw = ctx.measureText(s.prefix).width;
  ctx.fillStyle = SOFT_INK;
  ctx.fillText(s.prefix, nx, midY);
  ctx.fillStyle = INK;
  ctx.fillText(label, nx + pw, midY);
  // The distance in the HUD's fine numerals, centred on the board under the label. Yesterday's sign says so on its
  // left, the distance moves right of it.
  if (s.style === 'ghost') {
    ctx.font = `700 ${fmt(5.5 * k)}px "Pixelify Sans", monospace`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = GBA.wood[1];
    ctx.fillText('yesterday', 3 * k, (top + H - 3.5) * k);
    drawNumber(gs, ctx, `${group1(s.dist)}m`, W * 0.73 * k, (top + H - 1.5) * k, 7 * k);
  } else drawNumber(gs, ctx, `${group1(s.dist)}m`, (W / 2) * k, (top + H - 1.5) * k, 8 * k);
  // The crew's castle mark at the lower right, clear of the centred distance (where a medal hangs on a player's board).
  if (s.style === 'crew') grid(ctx, CASTLE, W - 12, top + H - 9, k, { O: r[0], L: GBA.stone[3], S: r[1], K: INK });
  // The ornament over the face.
  const cx = fx + AVATAR_PX / 2;
  if (s.ornament === 'crown') grid(ctx, CROWN, cx - 5.5, top - SIGN.orn - 0, k, { O: GBA.gold[0], Y: GBA.gold[2], L: GBA.gold[3], D: GBA.gold[1], R: GBA.red[2] });
  // A medal hangs from the label's lower right over the board, clear of the centred distance.
  else if (s.ornament !== null) grid(ctx, MEDALS[s.ornament], W - 16, top + 15, k, { O: INK, K: INK, M: r[3], L: '#ffffff', S: r[2], R: GBA.red[1], r: GBA.red[2] });
}

/** The bottom-edge tab: height in its texels, the notch under it, its texel in HUD texels, and its widest share of the screen. */
const TAB = { h: 16, notch: 3, scale: 0.55, maxShare: 0.6 } as const;
/** Tabs keep this many HUD texels from each other, from the side edges, and above the BOOST button. */
const TAB_GAP = 3;

let measureCtx: CanvasRenderingContext2D | null = null;

/**
 * The tab's name (shortened with an ellipsis to fit `maxW` texels) and its width in texels at grain k. The text is
 * "u/name · 412 m" (the own sign: "You · 412 m").
 */
/** A sign board's texture key: one per look. */
function signKey(s: SignSpec, k: number, real: boolean): string {
  return `sign:${s.id}:${s.dist}:${s.label}:${s.style}:${s.ornament ?? ''}:${k}:${real ? 1 : 0}:${fontReady() ? 1 : 0}`;
}

let aheadPending = false;

/**
 * Bakes the next sign ahead of the view (x from `from` to `to` m) in idle time, one at a time, so a board never bakes in
 * the frame it comes on screen (18 to 25 ms at 6x with its text; perf5). It waits hidden as a live sign: unseen, it is
 * freed after KEEP_MS like any other.
 */
function bakeAhead(gs: GameScene, all: readonly SignSpec[], from: number, to: number, k: number): void {
  if (aheadPending || typeof window.requestIdleCallback !== 'function') return;
  const s = all.find((x) => {
    const wx = LAUNCH.x + x.dist;
    return wx > from && wx < to && !live.has(x.id);
  });
  if (s === undefined) return;
  aheadPending = true;
  window.requestIdleCallback(
    () => {
      aheadPending = false;
      if (live.has(s.id) || !gs.sys.isActive()) return;
      const face = faceFor(s, k);
      const key = signKey(s, k, face.real);
      if (!gs.textures.exists(key)) bakeTexture(gs, key, SIGN.w * k, (SIGN.h + SIGN.orn) * k, (ctx) => paintSign(gs, ctx, s, k, face.cv));
      live.set(s.id, { img: gs.add.image(0, 0, key).setDepth(DEPTH).setVisible(false), key, seen: gs.time.now });
    },
    { timeout: 500 }
  );
}

/** tabFit's answers: it measured text for every tab on every frame (5 to 8 ms a frame at 6x; perf5). */
const fits = new Map<string, { label: string; w: number }>();

function tabFit(s: SignSpec, k: number, maxW: number): { label: string; w: number } {
  const key = `${s.id}|${s.dist}|${s.prefix}|${s.label}|${k}|${Math.round(maxW)}|${fontReady() ? 1 : 0}`;
  const have = fits.get(key);
  if (have !== undefined) return have;
  if (fits.size > 200) fits.clear();
  const fit = measureTab(s, k, maxW);
  fits.set(key, fit);
  return fit;
}

function measureTab(s: SignSpec, k: number, maxW: number): { label: string; w: number } {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  const ctx = measureCtx;
  const tail = ` · ${groupInt(Math.floor(s.dist))} m`;
  if (ctx === null) return { label: s.label, w: 60 };
  ctx.font = `700 ${fmt(9 * k)}px "Pixelify Sans", monospace`;
  const width = (label: string): number => Math.ceil(ctx.measureText(`${s.prefix}${label}${tail}`).width / k) + AVATAR_PX + 9;
  let label = s.label;
  while (label.length > 3 && width(label) > maxW) label = `${label.slice(0, -2)}…`;
  return { label, w: width(label) };
}

/**
 * A compact marker for a sign the screen cuts off or the BOOST button covers (advisor, 2026-11-17), in the edge
 * markers' style: a cream tab with an ink outline and the rank's colour as a stripe, the face, "u/name · 412 m", and a
 * notch under it pointing down at the sign.
 */
function paintTab(ctx: CanvasRenderingContext2D, s: SignSpec, label: string, k: number, w: number, face: HTMLCanvasElement): void {
  const r = RAMPS[s.style];
  const H = TAB.h;
  const px = (x: number, y: number, ww: number, hh: number, col: string): void => {
    ctx.fillStyle = col;
    ctx.fillRect(x * k, y * k, ww * k, hh * k);
  };
  px(1, 0, w - 2, H, INK);
  px(0, 1, w, H - 2, INK);
  px(1, 1, w - 2, H - 2, CREAM);
  px(1, H - 3, w - 2, 2, CREAM_SHADE);
  // The rank's colour as a stripe on the left edge (gold, silver, bronze, wood, or the own blue).
  px(1, 1, 2, H - 2, r[2]);
  ctx.drawImage(face, 4 * k, 2 * k, AVATAR_PX * k, AVATAR_PX * k);
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${fmt(9 * k)}px "Pixelify Sans", monospace`;
  const tx = (4 + AVATAR_PX + 2) * k;
  const ty = (H / 2) * k;
  ctx.fillStyle = SOFT_INK;
  ctx.fillText(s.prefix, tx, ty);
  ctx.fillStyle = INK;
  ctx.fillText(`${label} · ${groupInt(Math.floor(s.dist))} m`, tx + ctx.measureText(s.prefix).width, ty);
}

type TabLive = { img: Phaser.GameObjects.Image; key: string; seen: number };
const tabs = new Map<string, TabLive>();
/** The tabs' notches: their own layer over the HUD graphics (drawUi clears those later in the frame). */
let tabGfx: Phaser.GameObjects.Graphics | null = null;

/** The fine digit glyphs (sheet digits-fine), `height` px tall, centred on x with their bottom on y. */
function drawNumber(gs: GameScene, ctx: CanvasRenderingContext2D, text: string, x: number, y: number, height: number): void {
  const name = 'digits-fine';
  const raw = `gbaraw:${name}`;
  if (!gs.textures.exists(raw)) return;
  const src = gs.textures.get(raw).getSourceImage() as CanvasImageSource;
  const sheet = gs.art.sheet(name);
  const chars = sheet.points.chars;
  if (typeof chars !== 'string') return;
  const overlap = typeof sheet.points.outline === 'number' ? sheet.points.outline : 1;
  const rects = [...text].map((ch) => sheet.frames[gs.art.index(name, 'fine', chars.indexOf(ch))]);
  const gh = rects[0]?.h ?? 1;
  const g = height / gh;
  const total = rects.reduce((w, rc) => w + ((rc?.w ?? 0) - overlap) * g, overlap * g);
  let gx = x - total / 2;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  for (const rc of rects) {
    if (rc === undefined) continue;
    ctx.drawImage(src, rc.x, rc.y, rc.w, rc.h, Math.round(gx), Math.round(y - rc.h * g), Math.round(rc.w * g), Math.round(rc.h * g));
    gx += (rc.w - overlap) * g;
  }
  ctx.imageSmoothingEnabled = false;
}

/** The signs to stand in the field this frame: the other players' bests and the player's own, most relevant first. */
function specs(gs: GameScene, ownBest: number): SignSpec[] {
  const out: SignSpec[] = [];
  for (const o of gs.net.others) {
    const style: Style = o.rank === 1 ? 'gold' : o.rank === 2 ? 'silver' : o.rank === 3 ? 'bronze' : 'wood';
    out.push({
      id: `o:${o.name}`,
      dist: o.distance,
      label: o.name,
      prefix: 'u/',
      face: o.avatarUrl ?? null,
      style,
      ornament: o.rank === 1 ? 'crown' : o.rank === 2 || o.rank === 3 ? o.rank : null,
      scale: o.rank === 1 ? SIGN.leader : 1,
      priority: o.rank <= 3 ? o.rank : 10,
    });
  }
  // Yesterday's top three, real players, while today has fewer than three signs of its own (judge audit).
  if (gs.net.others.length < 3) {
    for (const y of gs.net.ghosts.slice(0, 3)) {
      out.push({ id: `y:${y.name}`, dist: y.distance, label: y.name, prefix: 'u/', face: y.avatarUrl ?? null, style: 'ghost', ornament: null, scale: 1, priority: 20 + y.rank });
    }
  }
  // The catapult crew on a quiet field (shared/crew.ts): the game's own, a grey board, no u/ name.
  for (const c of crewSigns(gs.field.day, gs.net.others.length)) {
    out.push({ id: `c:${c.member.id}`, dist: c.dist, label: c.member.label, prefix: 'Crew ', face: null, portrait: c.member.rows, style: 'crew', ornament: null, scale: 1, priority: 30 });
  }
  if (ownBest > 0) {
    const rank = gs.net.rank;
    out.push({
      id: 'own',
      dist: ownBest,
      label: gs.practice ? 'Your best' : 'You',
      prefix: '',
      face: null,
      style: 'own',
      ornament: rank === 1 ? 'crown' : rank === 2 || rank === 3 ? rank : null,
      scale: rank === 1 ? SIGN.leader : 1,
      priority: 0,
    });
  }
  return out;
}

function scene(gs: GameScene): void {
  if (liveScene === gs) return;
  liveScene = gs;
  live.clear();
  tabs.clear();
  tabGfx = null;
}

/**
 * Draws the signs: posts into the ruler's graphics, boards as baked images. `ownBest` is today's best throw (0 for
 * none); `plant` grows the own sign out of the ground (0 to 1, with overshoot) while its throw has just stopped.
 */
export function drawSigns(gs: GameScene, shake: { x: number; y: number }, ownBest: number, plant: number): void {
  scene(gs);
  const c = gs.camera;
  const g = gs.gfx;
  const T = gs.worldT();
  const now = gs.time.now;
  const [left, right] = c.visibleX();
  const k = Math.max(2, Math.ceil(gs.hudT() * SIGN.leader));
  const runner = gs.phase.kind === 'flight' || gs.phase.kind === 'landed' ? gs.phase.runner : null;
  const kx = runner?.state.x ?? null;
  const clear = gs.finale.clearBand();
  const margin = SIGN.w / ART_PX_PER_M;
  const all = specs(gs, ownBest);
  signBoxes.length = 0;
  ownSignBox = null;
  const drawnBoxes: { img: Phaser.GameObjects.Image; box: Box }[] = [];
  if (runner !== null && gs.phase.kind === 'flight') bakeAhead(gs, all, right, right + 1.5 * (right - left), k);
  // Knocks and sways need every sign, on screen or not: the knight reaches a sign before the camera shows it.
  const heightM = (SIGN.post + SIGN.h) / ART_PX_PER_M;
  for (const s of all) {
    if (runner === null) break;
    const wx = LAUNCH.x + s.dist;
    const st = runner.state;
    if (gs.phase.kind === 'flight' && !gs.passed.has(`sign:${s.id}`) && st.x >= wx) {
      gs.passed.add(`sign:${s.id}`);
      if (!gs.flagKnock.has(`sk:${s.id}`)) gs.flagKnock.set(`sp:${s.id}`, now);
    }
    // Only in flight: at the stop he rests under his own new sign, and that is no knock.
    if (gs.phase.kind === 'flight' && !gs.flagKnock.has(`sk:${s.id}`) && Math.abs(st.x - wx) < 1.5 && st.y < heightM * s.scale) {
      gs.flagKnock.set(`sk:${s.id}`, now);
      gs.sfxMap.flagKnock(Math.max(-1, Math.min(1, (c.sx(wx) / gs.scale.width) * 2 - 1)));
    }
  }
  // The ones on screen, most relevant first: the player's own, the leader, the top 3, then the nearest to the knight.
  const focus = kx ?? (left + right) / 2;
  const shown = all
    .filter((s) => LAUNCH.x + s.dist > left - margin && LAUNCH.x + s.dist < right + margin)
    .sort((a, b) => a.priority - b.priority || Math.abs(a.dist - focus) - Math.abs(b.dist - focus))
    .slice(0, MAX_SHOWN)
    .sort((a, b) => a.dist - b.dist);
  // Stacking: a sign whose board would meet an earlier one's rises above it on a taller post. Each sign stacks on the
  // earlier boards' final heights (after their climb over a bomb), with the boards' own widths (the leader's is
  // larger): REVIEW-9 #6 found boards over one another when one had climbed clear of a bomb.
  const lifts: number[] = [];
  // On the end card the player's own sign at his stop comes first (REVIEW-15 #5): it never climbs over the other boards
  // (12-10: stacked over two near signs, it rose under the top HUD), and the boards it meets step back instead.
  const ownFirst = gs.phase.kind === 'landed' && kx !== null && all.some((s) => s.id === 'own' && Math.abs(kx - (LAUNCH.x + s.dist)) * ART_PX_PER_M < (SIGN.w / 2) * s.scale + 14);
  const stackLift = (i: number): number => {
    const s = shown[i];
    if (s === undefined) return 0;
    if (ownFirst && s.id === 'own') return 0;
    let lift = 0;
    for (let j = 0; j < i; j++) {
      const o = shown[j];
      const l = lifts[j];
      if (o === undefined || l === undefined || (ownFirst && o.id === 'own')) continue;
      const gap = (SIGN.w * (s.scale + o.scale)) / 2 + (STACK_GAP - SIGN.w);
      if (Math.abs(s.dist - o.dist) * ART_PX_PER_M < gap && lift < l + (SIGN.h + SIGN.orn) * o.scale + 3) lift = l + (SIGN.h + SIGN.orn) * o.scale + 3;
    }
    return lift;
  };
  const used = new Set<string>();
  const boost = boostBox(gs);
  // The knight's sprite box (last frame's) while he flies, for the boards he passes over.
  const kb = gs.phase.kind === 'flight' && gs.sKnight.visible ? gs.sKnight.getBounds() : null;
  const kBox = kb === null ? null : { l: kb.left, r: kb.right, t: kb.top, b: kb.bottom };
  // The play objects on screen (last frame's sprite boxes) and the hanging bombs' balloons: boards keep clear of them.
  const boxesOf = (imgs: Iterable<Phaser.GameObjects.Image>): { l: number; r: number; t: number; b: number }[] =>
    [...imgs].filter((img) => img.visible && img.alpha >= 0.05).map((img) => {
      const bb = img.getBounds();
      return { l: bb.left, r: bb.right, t: bb.top, b: bb.bottom };
    });
  // A zone gate's name banner counts as a bomb here: a board never covers it (REVIEW-9 #6: "Crew Mags" over "Sea").
  const bombBoxes = [...boxesOf(gs.objImages.values()), ...gateBoxes];
  const allBoxes = [...bombBoxes, ...boxesOf(gs.balloons.values())];
  const H = gs.scale.height;
  const tabbed: { s: SignSpec; x: number }[] = [];
  shown.forEach((s, i) => {
    const wx = LAUNCH.x + s.dist;
    let lift = stackLift(i);
    /** No room to climb clear of a bomb: the board draws in front of it instead (behind the knight). */
    let front = false;
    // The player's own sign over a knight who stopped within a board's width of it: the board rises over his head,
    // so its numbers are not behind him (advisor, 2026-11-17: "8__.5m").
    if (s.id === 'own' && kx !== null && runner?.state.grounded === true && Math.abs(kx - wx) * ART_PX_PER_M < (SIGN.w / 2) * s.scale + 14) {
      const kTop = gs.sKnight.getBounds().top;
      // Clear of his helmet by OWN_CLEAR texels: room for a crown or the perched canary (surprise.ts), never on them.
      const head = (c.sy(gs.groundH(wx)) - kTop) / T + OWN_CLEAR;
      lift = Math.max(lift, Math.ceil(head - SIGN.post));
    }
    // A field bomb over the board: the board climbs its post clear of it, the distance posts' rule
    // (advisor, 2026-11-17: a bomb hid u/dan_k's name end and medal).
    {
      const fy = c.sy(gs.groundH(wx)) + shake.y;
      const sx0 = c.sx(wx) + shake.x;
      const half = (SIGN.w / 2) * T * s.scale;
      const boardH = (SIGN.h + SIGN.orn) * T * s.scale;
      // Clear of the bomb and its balloon if the post can reach; else clear of the bomb alone (the balloon then draws
      // in front of the board); else where it was.
      const climb = (boxes: readonly { l: number; r: number; t: number; b: number }[], from: number): number => {
        let lf = from;
        const hit = (l: number): { t: number } | undefined => {
          const bot = fy - (SIGN.post + l) * T;
          return boxes.find((o) => o.r > sx0 - half && o.l < sx0 + half && o.b > bot - boardH && o.t < bot);
        };
        for (let n = 0, h = hit(lf); h !== undefined && n < 5; n++, h = hit(lf)) lf = Math.ceil((fy - h.t) / T - SIGN.post) + 2;
        return lf;
      };
      // Never up into the top HUD (the knights row, the readout and its lines).
      const top = gs.hudLines > 0 ? gs.hudLines : gs.scale.height * 0.12;
      const ok = (lf: number): boolean => lf <= SIGN_REACH && fy - (SIGN.post + lf) * T - boardH >= top + 2 * T;
      const both = climb(allBoxes, lift);
      const bombOnly = ok(both) ? both : climb(bombBoxes, lift);
      if (ok(bombOnly)) lift = bombOnly;
      else front = climb(bombBoxes, lift) !== lift;
    }
    lifts[i] = lift;
    const grow = s.id === 'own' ? plant : 1;
    const post0 = SIGN.post + lift;
    const postH = post0 * grow;
    // Cut off by the bottom edge, or under the BOOST button: in flight the board gives way to a bottom-edge tab.
    {
      const sx0 = c.sx(wx) + shake.x;
      const fy = c.sy(gs.groundH(wx)) + shake.y;
      const half = (SIGN.w / 2) * T * s.scale;
      const top0 = fy - (postH + (SIGN.h + SIGN.orn) * s.scale * grow) * T;
      const bot0 = fy - postH * T;
      const cut = bot0 > H - 2;
      const covered = boost !== null && sx0 + half > boost.l && sx0 - half < boost.r && bot0 > boost.t && top0 < boost.b;
      if (gs.phase.kind === 'flight' && grow > 0.05 && sx0 > 0 && sx0 < gs.scale.width && (cut || covered)) {
        tabbed.push({ s, x: sx0 });
        return;
      }
    }
    // The sway: a soft one when he passes, a hard wobble (and the knock) when he hits it.
    const hit = gs.flagKnock.get(`sk:${s.id}`);
    const pass = gs.flagKnock.get(`sp:${s.id}`);
    const t0 = hit ?? pass;
    const amp = hit !== undefined ? 0.32 : 0.07;
    const t = t0 === undefined ? Infinity : (now - t0) / 1000;
    const lean = t === Infinity || gs.fx.reducedMotion ? 0 : amp * Math.exp(-2.6 * t) * Math.sin(8.5 * t);
    // Behind the knight a sign fades: it has done its job; at the stop it never hides the ending's pair.
    const behind = kx === null ? 0 : kx - wx;
    let alpha = (s.style === 'ghost' ? GHOST_ALPHA : 1) * (1 - 0.6 * Math.max(0, Math.min(1, (behind - 30) / 120)));
    const sxp = c.sx(wx) + shake.x;
    const halfPx = (SIGN.w / 2) * T * s.scale;
    const foot0y = c.sy(gs.groundH(wx)) + shake.y;
    // Not the own sign on the end card (REVIEW-15 #5: "You 1,149.1 m" read as a pale box behind a bomb).
    if (clear !== null && !(ownFirst && s.id === 'own') && sxp + halfPx > clear.l && sxp - halfPx < clear.r) alpha = Math.min(alpha, 0.3);
    // The knight (and what he rides) always draws in front of a board (depth); while he passes over one, the board
    // also steps back to half, so he reads clearly and the name does not fight him (REVIEW-9 #6). Under a word in the
    // top band (a ribbon, the combo word, the zone title) it steps back the same way.
    {
      const bTop0 = foot0y - (postH + (SIGN.h + SIGN.orn) * s.scale * grow) * T;
      const bBot0 = foot0y - postH * T;
      const over = (o: { l: number; r: number; t: number; b: number }): boolean => o.r > sxp - halfPx && o.l < sxp + halfPx && o.b > bTop0 && o.t < bBot0;
      if (kBox !== null && over(kBox)) alpha = Math.min(alpha, 0.5);
      // Under a word in the top band the whole sign steps out (eased), so no faded board shows round the word.
      const under = stackLastFrame(gs).some(over);
      const veil = veils.get(s.id) ?? { v: 1, t: now };
      const step = Math.min(1, Math.max(0, now - veil.t) / VEIL_MS);
      veil.v = under ? Math.max(0, veil.v - step) : Math.min(1, veil.v + step);
      veil.t = now;
      veils.set(s.id, veil);
      alpha *= veil.v;
    }
    const foot = { x: sxp, y: c.sy(gs.groundH(wx)) + shake.y };
    const at = (h: number): { x: number; y: number } => ({ x: foot.x + Math.sin(lean) * h * T, y: foot.y - Math.cos(lean) * h * T });
    // The post: ink, then wood with a light edge on its left.
    const top = at(postH + 2);
    g.lineStyle(6 * T, INK_N, alpha).lineBetween(foot.x, foot.y, top.x, top.y);
    g.lineStyle(4 * T, WOOD_N, alpha).lineBetween(foot.x, foot.y, top.x, top.y);
    g.lineStyle(1 * T, WOOD_LIGHT_N, alpha).lineBetween(foot.x - 1.5 * T * Math.cos(lean), foot.y - 1.5 * T * Math.sin(lean), top.x - 1.5 * T * Math.cos(lean), top.y - 1.5 * T * Math.sin(lean));
    // The board, baked once per look.
    const face = faceFor(s, k);
    const key = signKey(s, k, face.real);
    let l = live.get(s.id);
    if (l === undefined || l.key !== key) {
      if (!gs.textures.exists(key)) {
        const spec = s;
        const cv = face.cv;
        bakeTexture(gs, key, SIGN.w * k, (SIGN.h + SIGN.orn) * k, (ctx) => paintSign(gs, ctx, spec, k, cv));
      }
      if (l === undefined) {
        l = { img: gs.add.image(0, 0, key).setDepth(DEPTH), key, seen: now };
        live.set(s.id, l);
      } else {
        const old = l.key;
        l.img.setTexture(key);
        l.key = key;
        if (gs.textures.exists(old)) gs.textures.remove(old);
      }
    }
    l.seen = now;
    used.add(s.id);
    // Scale: texels to screen; the origin is the post's foot, so the board turns with the post.
    const texH = SIGN.h + SIGN.orn;
    const sc = (T * s.scale) / k;
    l.img
      .setOrigin(0.5, (texH + post0 / s.scale) / texH)
      .setScale(sc, sc * grow)
      .setRotation(lean)
      .setPosition(Math.round(foot.x), Math.round(foot.y))
      .setDepth(ownFirst && s.id === 'own' ? OWN_END_DEPTH : front ? FRONT_DEPTH : DEPTH - lift * 0.0001)
      .setAlpha(alpha)
      .setVisible(grow > 0.05);
    // The board's box, for the placed bombs' name tags to step over (tags.ts).
    const bTop = foot.y - (postH + (SIGN.h + SIGN.orn) * s.scale * grow) * T;
    const box = { l: sxp - halfPx, r: sxp + halfPx, t: bTop, b: foot.y - postH * T };
    if (ownFirst && s.id === 'own' && grow > 0.05) ownSignBox = box;
    else drawnBoxes.push({ img: l.img, box });
    gs.signRects.push({ l: sxp - halfPx, r: sxp + halfPx, t: bTop, b: foot.y - postH * T });
    if (grow > 0.05 && alpha > 0.05) signBoxes.push({ l: sxp - halfPx, r: sxp + halfPx, t: bTop, b: foot.y - postH * T, edge: bTop + SIGN.orn * s.scale * grow * T });
  });
  // The other boards under the own one on the end card step back, eased (REVIEW-15 #5).
  const own = ownSignBox;
  if (own !== null) {
    const k2 = endFade(gs);
    for (const d of drawnBoxes) if (overlaps(d.box, own)) d.img.setAlpha(d.img.alpha * k2);
  }
  drawTabs(gs, tabbed, boost, k);
  for (const [id, l] of live) {
    if (used.has(id)) continue;
    l.img.setVisible(false);
    if (now - l.seen > KEEP_MS) {
      l.img.destroy();
      if (gs.textures.exists(l.key)) gs.textures.remove(l.key);
      live.delete(id);
      veils.delete(id);
    }
  }
}

const INK_N = 0x1b192e;
const WOOD_N = 0x854032;
const WOOD_LIGHT_N = 0xb87240;

type Box = { l: number; r: number; t: number; b: number };
function overlaps(a: Box, b: Box): boolean {
  return a.r > b.l && a.l < b.r && a.b > b.t && a.t < b.b;
}

/** The own sign's depth on the end card: over the field's bombs, balloons and creatures, under the knight. */
const OWN_END_DEPTH = 1.19;
/** The opacity a thing over the own sign steps back to on the end card, and how long that takes (ms). */
const END_FADE_TO = 0.25;
const END_FADE_MS = 250;

/** The own sign's board on the end card (canvas px), set each frame by drawSigns; null when it is not at his stop. */
let ownSignBox: Box | null = null;

/** Seconds until the end card shows (0 once it shows), as clearOwnSign last heard it. */
let cardIn = Infinity;

/**
 * The factor for things under or over the own sign: 1 through the stop's gag (the laughing bomb), easing to
 * END_FADE_TO over the END_FADE_MS before the end card comes.
 */
function endFade(gs: GameScene): number {
  if (gs.phase.kind !== 'landed') return 1;
  const u = gs.fx.reducedMotion ? (cardIn <= 0 ? 1 : 0) : Math.max(0, Math.min(1, 1 - (cardIn * 1000) / END_FADE_MS));
  return 1 - (1 - END_FADE_TO) * u * (2 - u);
}

/**
 * As the end card comes the field's things over the own sign (a hanging bomb and its balloon, a creature) step back, so
 * "You" and the distance read (REVIEW-15 #5: a balloon bomb covered "1,149.1 m"). Called after they are drawn.
 */
export function clearOwnSign(gs: GameScene, imgs: Iterable<Phaser.GameObjects.Image>, endCardIn: number): void {
  cardIn = endCardIn;
  const own = ownSignBox;
  if (own === null || gs.phase.kind !== 'landed') return;
  const k = endFade(gs);
  for (const img of imgs) {
    if (!img.visible || img.alpha < 0.05) continue;
    const bb = img.getBounds();
    if (overlaps({ l: bb.left, r: bb.right, t: bb.top, b: bb.bottom }, own)) img.setAlpha(img.alpha * k);
  }
}

/** The boards drawn this frame, in canvas pixels: the Today toast lets a sign show through (todayToast.ts). */
export const signBoxes: { l: number; r: number; t: number; b: number; edge: number }[] = [];

/** The names on the signs inside the screen now (DEV checks). */
export function visibleSigns(): string[] {
  return [...live.entries()].filter(([, l]) => l.img.visible && l.img.alpha > 0).map(([id]) => id);
}

/** The BOOST button's box in canvas pixels while it is live in flight, or null. */
function boostBox(gs: GameScene): { l: number; r: number; t: number; b: number } | null {
  const r = gs.hud.boostRect();
  if (r === null) return null;
  const cv = gs.canvasRect();
  const k = gs.scale.width / Math.max(1, cv.width);
  return { l: (r.left - cv.left) * k, r: (r.right - cv.left) * k, t: (r.top - cv.top) * k, b: (r.bottom - cv.top) * k };
}

/**
 * The bottom-edge tabs, HUD-sized, each over its sign's x: on the bottom edge, or above the BOOST button where it
 * spans; they never touch each other or a side edge.
 */
function drawTabs(gs: GameScene, list: { s: SignSpec; x: number }[], boost: { l: number; r: number; t: number; b: number } | null, k: number): void {
  const now = gs.time.now;
  const HT = gs.hudT() * TAB.scale;
  const W = gs.scale.width;
  const Hs = gs.scale.height;
  tabGfx ??= gs.add.graphics().setDepth(3.06);
  const g = tabGfx;
  g.clear();
  tabBoxes.length = 0;
  const used = new Set<string>();
  let lastRight = -Infinity;
  for (const { s, x } of list.sort((a, b) => a.x - b.x)) {
    const fit = tabFit(s, k, (W * TAB.maxShare) / HT);
    const w = fit.w;
    const wPx = w * HT;
    // Over its sign, inside the edges, right of the last tab; a tab with no room left is not shown.
    const cx = Math.max(wPx / 2 + TAB_GAP * HT, Math.min(W - wPx / 2 - TAB_GAP * HT, Math.max(x, lastRight + wPx / 2 + TAB_GAP * HT)));
    if (cx - wPx / 2 < lastRight + TAB_GAP * HT - 0.5) continue;
    const face = faceFor(s, k);
    const key = `signtab:${s.id}:${s.dist}:${fit.label}:${s.style}:${k}:${w}:${face.real ? 1 : 0}:${fontReady() ? 1 : 0}`;
    let t = tabs.get(s.id);
    if (t === undefined || t.key !== key) {
      if (!gs.textures.exists(key)) {
        const cv = face.cv;
        bakeTexture(gs, key, w * k, TAB.h * k, (ctx) => paintTab(ctx, s, fit.label, k, w, cv));
      }
      if (t === undefined) {
        t = { img: gs.add.image(0, 0, key).setDepth(3.05), key, seen: now };
        tabs.set(s.id, t);
      } else {
        const old = t.key;
        t.img.setTexture(key);
        t.key = key;
        if (gs.textures.exists(old)) gs.textures.remove(old);
      }
    }
    t.seen = now;
    used.add(s.id);
    const sc = HT / k;
    lastRight = cx + wPx / 2;
    const overBoost = boost !== null && cx + wPx / 2 > boost.l - TAB_GAP * HT && cx - wPx / 2 < boost.r + TAB_GAP * HT;
    // The notch hangs under the tab: the tab sits its height higher.
    const bottom = (overBoost && boost !== null ? boost.t : Hs) - (TAB_GAP + TAB.notch) * HT;
    t.img.setOrigin(0.5, 1).setScale(sc).setPosition(Math.round(cx), Math.round(bottom)).setVisible(true);
    tabBoxes.push({ l: cx - wPx / 2, r: cx + wPx / 2, t: bottom - TAB.h * HT, b: bottom + TAB.notch * HT });
    // The notch, under the tab at the sign's x (kept on the tab), pointing down at it.
    const nx = Math.max(cx - wPx / 2 + 5 * HT, Math.min(cx + wPx / 2 - 5 * HT, x));
    g.fillStyle(INK_N, 1).fillTriangle(nx - TAB.notch * HT, bottom - HT, nx + TAB.notch * HT, bottom - HT, nx, bottom + TAB.notch * HT);
  }
  for (const [id, t] of tabs) {
    if (used.has(id)) continue;
    t.img.setVisible(false);
    if (now - t.seen > KEEP_MS) {
      t.img.destroy();
      if (gs.textures.exists(t.key)) gs.textures.remove(t.key);
      tabs.delete(id);
    }
  }
}

/** The bottom-edge tabs drawn this frame, in canvas pixels (liftOverBoards). */
export const tabBoxes: { l: number; r: number; t: number; b: number }[] = [];

/**
 * How far (CSS px) a DOM label at `r` (CSS px, unlifted) must rise to clear the name signs and post boards drawn this
 * frame, and the signs' bottom-edge tabs (first-run walk: "Falling? Tap BOOST!" faded in over a crew sign); 0 when nothing
 * is under it.
 */
export function liftOverBoards(gs: GameScene, r: { left: number; right: number; top: number; bottom: number }): number {
  const cv = gs.canvasRect();
  const k = cv.width / Math.max(1, gs.scale.width);
  let bottom = r.bottom;
  const h = r.bottom - r.top;
  for (let i = 0; i < 4; i++) {
    const b = bottom;
    const hit = (o: { l: number; r: number; t: number; b: number }): boolean => cv.left + o.l * k < r.right && cv.left + o.r * k > r.left && cv.top + o.t * k < b + 4 && cv.top + o.b * k > b - h - 4;
    const s = gs.signRects.find(hit) ?? tabBoxes.find(hit);
    if (s === undefined) break;
    bottom = cv.top + s.t * k - 6;
  }
  return Math.max(0, Math.round(r.bottom - bottom));
}
