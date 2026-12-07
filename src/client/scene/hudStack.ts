import type { GameScene } from './GameScene';

/**
 * The words in flight stack, never overlap (REVIEW-9 #6, #9). Each word that shows under the readout (the combo word,
 * the sky band's name, "BOOST to grow the combo!", the zone title, the ribbon banners) claims its screen box once it is placed.
 * A word placed later in the frame starts under every claimed box that it shares columns with. Draw order is the
 * priority: the combo word and the band name are placed first (GameScene draw), then the hint, then the zone title,
 * and the ribbons last (celebrate.ts, after the update). The boxes reset each frame; the last frame's boxes stay
 * readable for things drawn before the words (the signs fade under them).
 */
export type StackBox = { l: number; r: number; t: number; b: number };

let frame = -1;
let boxes: StackBox[] = [];
let last: StackBox[] = [];

function sync(gs: GameScene): void {
  const f = gs.game.loop.frame;
  if (f === frame) return;
  frame = f;
  last = boxes;
  boxes = [];
}

/** The lowest top a word spanning columns l..r may take: `gap` under every box claimed this frame in those columns. */
export function stackBelow(gs: GameScene, l: number, r: number, gap: number): number {
  sync(gs);
  let y = -Infinity;
  for (const b of boxes) if (b.r > l && b.l < r) y = Math.max(y, b.b + gap);
  return y;
}

/** A word's box, once placed: the words placed after it this frame stay clear of it. */
export function stackClaim(gs: GameScene, box: StackBox): void {
  sync(gs);
  boxes.push(box);
}

/** A Phaser object's bounds as a claim (skipped when hidden or faded out). */
export function stackClaimObject(gs: GameScene, o: { visible: boolean; alpha: number; getBounds(): { left: number; right: number; top: number; bottom: number } }): void {
  if (!o.visible || o.alpha < 0.05) return;
  const b = o.getBounds();
  stackClaim(gs, { l: b.left, r: b.right, t: b.top, b: b.bottom });
}

/** The words' boxes of the last whole frame (for drawing that comes before them in the frame). */
export function stackLastFrame(gs: GameScene): readonly StackBox[] {
  sync(gs);
  return last;
}

/**
 * The big-word lane (REVIEW-11 #6: "ON FIRE!", "GIANT BOMB!", a theme ribbon and a mission chip on one another over
 * the knight). Every big word (the combo word, the ribbons, the hero word, the ending's CLUTCH! and "2.3 m short!",
 * "BOOST to grow the combo!") shows in one fixed lane under the readout, one at a time: the newest wins, an older one fades out
 * in LANE_FADE_MS and does not come back. The mission chips and the zone title have their own small lane above it.
 * Each word calls laneAlpha once per frame it wants to show, with the time it was born.
 */
const LANE_FADE_MS = 140;
/** An older word's alpha the moment a newer one takes the lane. */
const LANE_OLD_ALPHA = 0.4;
/** The small lane's height (HUD texels) between the readout's lines and the big lane, and the gaps round it. */
const SMALL_LANE_T = 13;
const LANE_GAP_T = 3;

type LaneClaim = { born: number; frame: number; dead: boolean; rank: number };
const lane = new Map<string, LaneClaim>();
/**
 * Which word wins when two are born together (REVIEW-12: one blast that is both a combo step and the theme's thing
 * gave "FEVER!" or "ON FIRE!" over "BALLOON POP!"; the combo word is set in the update a frame after the hero word,
 * so it read as the newer one, and on an equal time both held the lane). Within LANE_TIE_MS the rank decides: the
 * day's payoff words beat the combo word; a word not listed ranks lowest.
 */
const TIE_RANK: Readonly<Record<string, number>> = { record: 6, finale: 5, hero: 4, ribbon: 3, combo: 2, hint: 1, aimed: 0.5 };
const LANE_TIE_MS = 60;

/**
 * The record ribbons (NEW BEST!, NEW RECORD!, BEYOND!) hold the lane for their whole life (REVIEW-14 #3: at x15 the
 * combo word, NEW RECORD! and its "old record" line piled up): a word born while one shows never takes the lane; the
 * combo number beside the knight carries the step.
 */
const HOLD_RANK = 6;

/** Whether claim `a` is newer than claim `b`: born later, or born together and ranked higher; a record ribbon holds. */
function newer(a: LaneClaim, b: LaneClaim): boolean {
  if (a.rank >= HOLD_RANK !== b.rank >= HOLD_RANK) return a.rank >= HOLD_RANK;
  if (Math.abs(a.born - b.born) <= LANE_TIE_MS && a.rank !== b.rank) return a.rank > b.rank;
  return a.born > b.born;
}

/**
 * The tutorial's bomb lesson holds the lane (REVIEW-15 #3: at the first blast "BOOST DAY!", its rule, the x2 and "Bombs
 * launch you further!" piled up on the knight): while it shows, the big words wait unseen. Only the day's payoff word
 * and a record ribbon still take the lane; the lesson then gives way to them (tutorial.ts onWord). Set each frame by
 * tutorial.ts.
 */
let lessonHold = false;
const LESSON_PASSES: ReadonlySet<string> = new Set(['hero', 'record']);
export function setLessonHold(on: boolean): void {
  lessonHold = on;
}
/** Whether the tutorial's bomb lesson holds the screen now: the other words, the combo count and the ribbons wait. */
export function lessonHolds(): boolean {
  return lessonHold;
}

/** The alpha factor for big word `id` born at `born` (ms, scene time): 1 for the newest, fading for an older one. */
export function laneAlpha(gs: GameScene, id: string, born: number): number {
  const a = laneAlphaRaw(gs, id, born);
  return lessonHold && !LESSON_PASSES.has(id) ? 0 : a;
}

function laneAlphaRaw(gs: GameScene, id: string, born: number): number {
  const f = gs.game.loop.frame;
  const prev = lane.get(id);
  const claim: LaneClaim = prev !== undefined && prev.born === born ? prev : { born, frame: f, dead: false, rank: TIE_RANK[id] ?? 0 };
  claim.frame = f;
  lane.set(id, claim);
  if (claim.dead) return 0;
  let win = claim;
  for (const [k, c] of lane) {
    if (f - c.frame > 1) {
      lane.delete(k);
      continue;
    }
    if (!c.dead && newer(c, win)) win = c;
  }
  if (win === claim) return 1;
  // A word born under a record ribbon never shows (it does not fade in and out behind it).
  if (win.rank >= HOLD_RANK && claim.born >= win.born) {
    claim.dead = true;
    return 0;
  }
  const u = Math.max(0, 1 - (gs.time.now - win.born) / LANE_FADE_MS);
  // Eased out (squared) from under half: the older word drops back at once, so two words never read on one another,
  // and is gone in LANE_FADE_MS.
  const a = LANE_OLD_ALPHA * u * u;
  if (a <= 0) claim.dead = true;
  return a;
}

/** How long after a small sub-word a big word may be born and still be the one it belongs to (ms). */
const SUB_OWN_MS = 300;
const subDead = new Set<number>();

/**
 * The alpha factor for a small sub-word born at `born` that hangs under the lane's big word ("FULL POWER!" under its
 * set piece's word, armed.ts). It is not a big word of its own: it shows with the word that holds the lane when that
 * word was born with it (or with no word in the lane), and leaves as an older word does once a later big word takes the
 * lane. So the lane never shows two words of the same weight.
 */
export function laneSubAlpha(gs: GameScene, born: number): number {
  if (subDead.has(born) || lessonHold) return 0;
  const f = gs.game.loop.frame;
  let win: LaneClaim | null = null;
  for (const c of lane.values()) if (!c.dead && f - c.frame <= 1 && (win === null || newer(c, win))) win = c;
  if (win === null || win.born <= born + SUB_OWN_MS) return 1;
  const u = Math.max(0, 1 - (gs.time.now - win.born) / LANE_FADE_MS);
  const a = LANE_OLD_ALPHA * u * u;
  if (a <= 0) {
    if (subDead.size > 16) subDead.clear();
    subDead.add(born);
  }
  return a;
}

/**
 * The depth of an older word while it fades out of the lane (r11polish: the folding "BELL TOWER!" ribbon lay over the
 * new "ROYAL CROWN!" as a pale box): under every big word, so the newest always draws on top.
 */
const LANE_OLD_DEPTH = 2.99;

/** The depth for a big word with lane factor `a` (laneAlpha): its own `base` while it holds the lane, else under all. */
export function laneDepth(base: number, a: number): number {
  return a < 1 ? LANE_OLD_DEPTH : base;
}

/** Whether a big word other than `except` holds the lane (claimed this frame or the last). */
export function laneBusy(gs: GameScene, except = ''): boolean {
  const f = gs.game.loop.frame;
  for (const [k, c] of lane) if (k !== except && !c.dead && f - c.frame <= 1) return true;
  return false;
}

/** Whether a record ribbon holds the big-word lane now (claimed this frame or the last). */
export function recordHolds(gs: GameScene): boolean {
  const c = lane.get('record');
  return c !== undefined && !c.dead && gs.game.loop.frame - c.frame <= 1;
}

/** The readout's lines (device px), or 12% of the height before they are known. */
function laneLines(gs: GameScene): number {
  if (gs.hudLines > 0) return gs.hudLines;
  return gs.readoutRect === null ? gs.scale.height * 0.12 : gs.readoutRect.y + gs.readoutRect.h;
}

/** The small lane (mission chips, the zone title): its top and height in device px. */
export function smallLane(gs: GameScene): { top: number; h: number } {
  const T = gs.hudT();
  return { top: Math.max(gs.scale.height * 0.2, laneLines(gs) + LANE_GAP_T * T), h: SMALL_LANE_T * T };
}

/** The lane's band height (HUD texels) for the knight test: about the tallest big word, a ribbon with its sub-line. */
const LANE_BAND_T = 28;

/**
 * The top (device px) of a big word `h` px tall: the lane under the small lane; when the knight's sprite is in the
 * lane's band, under him (or over him when there is no room under him before the buttons). The knight test uses the
 * whole band across the screen, not the word's own box, so every big word in a frame takes the same row (REVIEW-12:
 * a wide ribbon dropped under the knight while the narrower "FULL POWER!" stayed over him, above the ribbon).
 * `w` and `cx` are kept for the callers; they no longer change the row.
 */
export function laneTop(gs: GameScene, h: number, _w: number, _cx: number): number {
  const T = gs.hudT();
  const s = smallLane(gs);
  const top = s.top + s.h + LANE_GAP_T * T;
  if (!gs.sKnight.visible) return top;
  const kb = riderBox(gs);
  const m = 6 * T;
  const meets = top < kb.bottom + m && top + LANE_BAND_T * T > kb.top - m;
  if (!meets) return top;
  let below = kb.bottom + m;
  // Under the tutorial's ring and label too (first1, 1280x800: "LAVA DAY!" dropped under him onto the ringed bomb).
  for (const k of keepBoxes.values()) {
    if (k !== null && below < k.b + m && below + h > k.t - m && _cx - _w / 2 < k.r && _cx + _w / 2 > k.l) below = k.b + m;
  }
  if (below + h <= gs.scale.height * 0.8) return below;
  return Math.max(s.top, kb.top - m - h);
}

/**
 * What he rides now, as boxes on screen (device px), set each frame by the rides (dragonRide.ts, creatureRides.ts);
 * null when that ride is not under him.
 */
const mountBoxes = new Map<string, { l: number; t: number; b: number; r: number } | null>();
export function setMountBox(id: string, box: { l: number; t: number; b: number; r: number } | null): void {
  mountBoxes.set(id, box);
}

/** Boxes a big word dropped under the knight must also clear (device px), set each frame: the tutorial's ring and label. */
const keepBoxes = new Map<string, { l: number; t: number; b: number; r: number } | null>();
export function setKeepBox(id: string, box: { l: number; t: number; b: number; r: number } | null): void {
  keepBoxes.set(id, box);
}

/**
 * The rider's box (device px): the knight, and on a ride the dragon or the creature under him too (first1: "RED
 * DRAGON!" and "WORM TUNNEL!" dropped under the knight's own sprite, onto the mount's body and head).
 */
function riderBox(gs: GameScene): { top: number; bottom: number } {
  const kb = gs.sKnight.getBounds();
  let top = kb.top;
  let bottom = kb.bottom;
  if (gs.phase.kind === 'flight') {
    for (const b of mountBoxes.values()) {
      if (b === null) continue;
      top = Math.min(top, b.t);
      bottom = Math.max(bottom, b.b);
    }
  }
  return { top, bottom };
}

/**
 * The bottom (device px) of a small quip over him ("close!", "phew!"), `h` px tall: `want` (over his place in the sim),
 * never lower than over the drawn rider (first1: on a ride he sits high on the mount and "close!" lay on his helmet);
 * under the rider when that would reach the readout or the small lane (the zone title, the mission chips).
 */
export function quipBottom(gs: GameScene, want: number, h: number, rise = 0): number {
  const T = gs.hudT();
  const kb = riderBox(gs);
  const over = Math.min(want, kb.top - 3 * T);
  // Clear of the small lane too (first1, 12-17: a fading "close!" sat beside the zone title over a ridden dragon).
  const s = smallLane(gs);
  // `rise`: how far the quip drifts up over its life, so the whole drift stays clear of the lane.
  if (over - h - rise >= s.top + s.h) return over;
  return kb.bottom + 3 * T + h + rise;
}

/**
 * The ending's one label slot (REVIEW-13 #4: up to six labels over the knight at the end: "+2 stars", "PAST 1,300!",
 * "40 m to 1,350", TAP!, a trait word, the stop callout). Each label near the knight asks once per frame it wants to
 * show; one label holds the slot: the highest rank, then the newest. A label that loses the slot fades out in
 * SLOT_FADE_MS when it held it, or never shows. Star runs keep merging into one "+N stars" (glideCount.ts).
 */
export const SLOT_RANK = { callout: 3, finale: 3, tap: 4, goal: 2, trait: 2, stars: 1 } as const;
const SLOT_FADE_MS = 140;

type SlotClaim = { born: number; frame: number; rank: number };
const slot = new Map<string, SlotClaim>();
let slotWin: string | null = null;
let slotPrev: string | null = null;
let slotWinAt = -1e9;

/** The alpha factor for ending label `id` (born at `born`, scene ms): 1 while it holds the slot, else fading or 0. */
export function slotAlpha(gs: GameScene, id: keyof typeof SLOT_RANK, born: number): number {
  const f = gs.game.loop.frame;
  slot.set(id, { born, frame: f, rank: SLOT_RANK[id] });
  let win: string | null = null;
  let wc: SlotClaim | null = null;
  for (const [k, c] of slot) {
    if (f - c.frame > 1) {
      slot.delete(k);
      continue;
    }
    if (wc === null || c.rank > wc.rank || (c.rank === wc.rank && c.born > wc.born)) {
      win = k;
      wc = c;
    }
  }
  if (win !== slotWin) {
    slotPrev = slotWin;
    slotWin = win;
    slotWinAt = gs.time.now;
  }
  if (id === win) return 1;
  if (id !== slotPrev) return 0;
  const u = Math.max(0, 1 - (gs.time.now - slotWinAt) / SLOT_FADE_MS);
  return LANE_OLD_ALPHA * u * u;
}

/** Eased gauge-fit factor per word object (the gauge comes and goes in flight: the word never jumps in size). */
const gaugeFits = new WeakMap<object, number>();
/** The smallest factor a word takes to clear the gauge; under it the word overlaps a little rather than turn tiny. */
const GAUGE_FIT_MIN = 0.55;

/**
 * The scale factor (eased, at most 1) that keeps a centred word of `width` px spanning `top`..`bottom` clear of the
 * altitude gauge and its number at the left edge (judge1: "BELL TOWER!" and "BOOST, then hit it" over the gauge's
 * "56m"). The combo word has its own rule (hudFlight.ts drawCombo).
 */
export function gaugeFit(gs: GameScene, key: object, top: number, bottom: number, width: number): number {
  const gb = gs.gaugeBox;
  let want = 1;
  if (gb !== null && top < gb.b && bottom > gb.t) {
    const room = gs.scale.width - 2 * (gb.r + 2 * gs.hudT());
    if (width > room) want = Math.max(GAUGE_FIT_MIN, room / Math.max(1, width));
  }
  const prev = gaugeFits.get(key) ?? want;
  const k = gs.fx.reducedMotion ? want : prev + (want - prev) * Math.min(1, gs.game.loop.delta / 90);
  gaugeFits.set(key, k);
  return k;
}
