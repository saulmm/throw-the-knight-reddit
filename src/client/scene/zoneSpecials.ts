/**
 * Zone specials on screen (src/shared/sim/specials.ts): the windmill and the bell tower, drawn so the sim's circle (the
 * sails' hub, the bell) sits on their sheet's `hub` or `bell` point; their act animations when the sim fires them; and
 * each special's name on a banner the first time it acts this session. The special bombs draw as bombs (blasts.ts), the
 * ballista as a cannon (rides.ts). Until a sheet is in, a plain shape stands in.
 */
import type * as Phaser from 'phaser';
import type { Field, FieldObject, ObjectKind, SimEvent, ThrowRecord } from '../../shared/sim/types';
import { createState, simulate, step } from '../../shared/sim/sim';
import { heightAt, type Crater } from '../../shared/sim/terrain';
import { OBJECTS, SPECIALS } from '../../shared/sim/tuning';
import type { ThrowRunner } from './runner';
import type { CameraTarget } from './camera';
import type { GameScene } from './GameScene';

/** The banner the first time each special acts in a session. */
export const SPECIAL_NAME: Readonly<Record<string, string>> = {
  firework: 'FIREWORK BOMB!',
  hay: 'HAY BALE BOMB!',
  bell: 'BELL BOMB!',
  ballista: 'BALLISTA!',
  windmill: 'WINDMILL FLING!',
  bellTower: 'BELL TOWER!',
  // zones5a.
  puffer: 'PUFFERFISH BOMB!',
  cog: 'COG BOMB!',
  piston: 'STEAM PISTON!',
  pudding: 'PLUM PUDDING!',
  coconut: 'COCONUT BOMB!',
  spoon: 'SPOON CATAPULT!',
  idol: 'GOLDEN IDOL!',
};

/** When (ms) each element acted in the current throw, by object index. */
const acted = new Map<number, number>();
let forRunner: ThrowRunner | null = null;
const named = new Set<string>();

function sync(runner: ThrowRunner | null): void {
  if (runner === forRunner) return;
  forRunner = runner;
  acted.clear();
}

/** The special a sim event is about (its object kind), or null. */
export function specialOf(gs: GameScene, e: SimEvent): FieldObject['kind'] | null {
  if (!('object' in e)) return null;
  const k = gs.field.objects[e.object]?.kind;
  if (k === undefined || !(k in SPECIAL_NAME)) return null;
  if (e.type === 'blast' && k !== 'firework' && k !== 'hay' && k !== 'bell' && k !== 'puffer' && k !== 'cog' && k !== 'pudding' && k !== 'coconut') return null;
  return k;
}

/** One frame's sim events: the elements' act timers. */
export function onSpecialEvents(gs: GameScene, runner: ThrowRunner, events: readonly SimEvent[]): void {
  sync(runner);
  for (const e of events) {
    if (e.type === 'windmill' || e.type === 'towerRing' || e.type === 'piston' || e.type === 'spoon' || e.type === 'idol') acted.set(e.object, gs.time.now);
    // The camera holds the element and him together (specialFocus): the sail fling, the bell's ring, the ballista's shot.
    const k = 'object' in e ? gs.field.objects[e.object]?.kind : undefined;
    if (e.type === 'windmill' || e.type === 'towerRing' || e.type === 'piston' || e.type === 'spoon' || e.type === 'idol' || ((e.type === 'cannonIn' || e.type === 'cannonFire') && k === 'ballista')) focus = { object: e.object, at: gs.time.now };
  }
}

/** The steam pistons' x on the current field (cached per field), for the approach framing. */
let pistonField: GameScene['field'] | null = null;
let pistonXs: number[] = [];
/** Metres ahead of a piston, and the height over the ground under which, the ground line rises (PISTON_GROUND_FRAC). */
const PISTON_AHEAD = 40;
const PISTON_LOW = 14;
/**
 * The ground line's screen fraction while he comes down on a steam piston (advisor, 2026-11-26: its glove sat behind
 * the BOOST button at contact): the view rises so the piston and the punch read above the thumb zone.
 */
const PISTON_GROUND_FRAC = 0.66;

function pistonApproach(gs: GameScene, base: CameraTarget, pos: { x: number; y: number }): CameraTarget | null {
  if (pistonField !== gs.field) {
    pistonField = gs.field;
    pistonXs = gs.field.objects.filter((o) => o.kind === 'piston').map((o) => o.x);
  }
  if (pistonXs.length === 0 || pos.y - gs.groundH(pos.x) > PISTON_LOW) return null;
  for (const x of pistonXs) if (x - pos.x > -4 && x - pos.x < PISTON_AHEAD) return { ...base, groundFrac: Math.min(base.groundFrac ?? 1, PISTON_GROUND_FRAC) };
  return null;
}

/** The element the camera holds with him, and since when (ms). */
let focus: { object: number; at: number } | null = null;
/** How long the view holds an element and him together (s); it eases back to him after FOCUS_HOLD s. */
const FOCUS_S = 1.2;
const FOCUS_HOLD = 0.75;

/**
 * The camera target while an element acts (advisor, 2026-11-19: "hold both in frame through the action for about 0.5 s,
 * no zoom punch"): the view centres between him and the element and is wide enough for both, easing back to him.
 */
export function specialFocus(gs: GameScene, base: CameraTarget, pos: { x: number; y: number }): CameraTarget | null {
  if (focus === null || gs.fx.reducedMotion) return pistonApproach(gs, base, pos);
  const age = (gs.time.now - focus.at) / 1000;
  const o = gs.field.objects[focus.object];
  if (age >= FOCUS_S || o === undefined) return null;
  const u = Math.max(0, (age - FOCUS_HOLD) / (FOCUS_S - FOCUS_HOLD));
  const e = u * u * (3 - 2 * u);
  const mx = (o.x + pos.x) / 2;
  const span = Math.abs(o.x - pos.x) + 20;
  const gy = gs.groundH(o.x);
  const top = Math.max(o.y, pos.y) + 3;
  // Not the climb's close floor, a ride's or the ground camera's: the hold must be free to zoom out to hold both.
  const { climb: _climb, floor: _floor, groundCam: _ground, ...rest } = base;
  void _climb;
  void _floor;
  void _ground;
  return {
    ...rest,
    x: mx + (pos.x - mx) * e,
    y: Math.min(base.y, (gy + top) / 2) + (base.y - Math.min(base.y, (gy + top) / 2)) * e,
    vx: base.vx * e,
    vy: base.vy * e,
    width: Math.max(span, base.width ?? 0),
    height: Math.max(top - gy + 4, 8),
    zoomRateMax: 3,
    kx: pos.x,
    ky: pos.y,
  };
}

/** The banner words for a sim event the first time its special acts this session, else null (celebrate.ts). */
export function specialBanner(gs: GameScene, e: SimEvent): string | null {
  if (e.type !== 'blast' && e.type !== 'windmill' && e.type !== 'towerRing' && e.type !== 'piston' && e.type !== 'cannonIn' && e.type !== 'spoon' && e.type !== 'idol') return null;
  const k = specialOf(gs, e);
  if (k === null || named.has(k)) return null;
  named.add(k);
  return SPECIAL_NAME[k] ?? null;
}

/** Each element's sheet, its act animation, and the sheet point the sim's circle sits on. */
const ELEMENT_ART: Readonly<Partial<Record<ObjectKind, { sheet: string; act: string; point: string }>>> = {
  windmill: { sheet: 'special-windmill', act: 'fling', point: 'hub' },
  bellTower: { sheet: 'special-belltower', act: 'ring', point: 'bell' },
  // zones5a.
  piston: { sheet: 'special-piston', act: 'punch', point: 'ram' },
};

/** The giant spoon and the golden idol: they stand on the ground, their sheet's `cx` column on the sim's x and its `base` row on the ground. */
function drawGrounded(gs: GameScene, o: FieldObject, index: number, img: Phaser.GameObjects.Image): void {
  const c = gs.camera;
  const T = gs.worldT();
  const sheet = o.kind === 'spoon' ? 'special-spoon' : 'special-idol';
  const at = acted.get(index);
  const age = at === undefined ? Infinity : (gs.time.now - at) / (1000 / 60);
  const x = c.sx(o.x) + gs.shake.x;
  const gy = c.sy(gs.groundH(o.x)) + gs.shake.y;
  if (gs.art.has(sheet) && gs.art.ready(sheet)) {
    const act = o.kind === 'spoon' ? 'flip' : 'gust';
    const len = gs.art.length(sheet, act);
    const key = age < len * 2 ? gs.art.frame(sheet, act, age, true) : gs.art.frame(sheet, 'idle', gs.time.now / (1000 / 60));
    const sz = gs.art.size(sheet, key);
    const pts = gs.art.sheet(sheet).points;
    const cx = (pts.cx as number | undefined) ?? sz.w / 2;
    const base = (pts.base as number | undefined) ?? sz.h - 1;
    img
      .setVisible(true)
      .setAlpha(1)
      .setDepth(0.55)
      .setRotation(0)
      .setTexture(gs.art.texture(sheet), key)
      .setScale(T / gs.art.upscaleOf(sheet))
      .setOrigin(cx / sz.w, (base + 1) / sz.h)
      .setPosition(Math.round(x), Math.round(gy));
    return;
  }
  // A stand-in until the sheet is in: a grey bar (the spoon) or a gold block (the idol).
  img.setVisible(false);
  const m = c.scale;
  if (o.kind === 'spoon') gs.gfx.fillStyle(0xadbdcc, 1).fillRect(x - 3 * m, gy - 1.5 * m, 7 * m, m);
  else gs.gfx.fillStyle(0xfac832, 1).fillRect(x - 1.5 * m, gy - 6 * m, 3 * m, 6 * m);
}

/** Draws a windmill, a bell tower, a steam piston, the giant spoon or the golden idol; true when `o` is one of them. */
export function drawElement(gs: GameScene, o: FieldObject, index: number, runner: ThrowRunner | null, img: Phaser.GameObjects.Image): boolean {
  if (o.kind === 'spoon' || o.kind === 'idol') {
    sync(runner);
    drawGrounded(gs, o, index, img);
    return true;
  }
  const art = ELEMENT_ART[o.kind];
  if (art === undefined) return false;
  sync(runner);
  const c = gs.camera;
  const T = gs.worldT();
  const mill = o.kind === 'windmill';
  const sheet = art.sheet;
  const at = acted.get(index);
  const age = at === undefined ? Infinity : (gs.time.now - at) / (1000 / 60);
  const x = c.sx(o.x) + gs.shake.x;
  const y = c.sy(o.y) + gs.shake.y;
  if (gs.art.has(sheet) && gs.art.ready(sheet)) {
    const act = art.act;
    const len = gs.art.length(sheet, act);
    const key = age < len * 2 ? gs.art.frame(sheet, act, age, true) : gs.art.frame(sheet, 'idle', gs.time.now / (1000 / 60));
    const sz = gs.art.size(sheet, key);
    const pts = gs.art.sheet(sheet).points;
    const anchor = (pts[art.point] as [number, number] | undefined) ?? [sz.w / 2, sz.h / 2];
    img
      .setVisible(true)
      .setAlpha(1)
      .setDepth(0.55)
      .setRotation(0)
      .setTexture(gs.art.texture(sheet), key)
      .setScale(T / gs.art.upscaleOf(sheet))
      .setOrigin(anchor[0] / sz.w, anchor[1] / sz.h)
      .setPosition(Math.round(x), Math.round(y));
    return true;
  }
  // Stand-in shapes until the sheets are in: a tower with turning sails, a column with a bell.
  img.setVisible(false);
  const g = gs.gfx;
  const ground = c.sy(gs.groundH(o.x)) + gs.shake.y;
  const m = c.scale;
  if (o.kind === 'piston') {
    // A brass cylinder with its ram head, punched out for a moment after it acts.
    const out = age < 30 ? Math.sin((age / 30) * Math.PI) * 2 * m : 0;
    g.fillStyle(0x17928f, 1).fillRect(x - 3.2 * m, y - 1.6 * m, 2.4 * m, ground - y + 1.6 * m);
    g.fillStyle(0xd97d21, 1).fillRect(x - 0.8 * m + out, y - 1.2 * m, 2 * m, 2.4 * m);
  } else if (mill) {
    g.fillStyle(0xd8c8a8, 1).fillRect(x - 1.2 * m, y, 2.4 * m, ground - y);
    const spin = gs.time.now / (age < 60 ? 120 : 600);
    g.lineStyle(Math.max(2, 0.5 * m), 0x8a5a3a, 1);
    for (let i = 0; i < 4; i++) {
      const a = spin + (i * Math.PI) / 2;
      g.lineBetween(x, y, x + Math.cos(a) * 4 * m, y + Math.sin(a) * 4 * m);
    }
  } else {
    const top = y - 2 * m;
    g.fillStyle(0xb0a898, 1).fillRect(x - 1.4 * m, top, 2.8 * m, ground - top);
    const swing = age < 60 ? Math.sin(age / 4) * 0.5 : 0;
    g.fillStyle(0xd09a3a, 1).fillCircle(x + swing * m, y, SPECIALS.towerBell > 0 ? 1.2 * m : m);
  }
  return true;
}

/**
 * Dev capture hook (?special=<kind>): the field with one special of `kind` on this throw's path, the first place past
 * 120 m where the throw meets it (a bomb hangs where he flies, an element stands where he comes down). Not in play.
 */
export function forceSpecial(field: Field, record: ThrowRecord, kind: ObjectKind, craters: readonly Crater[] = [], onGround = false): Field {
  // `onGround` (?special=<bomb>&ground): a bomb standing on the ground where he comes down, placed like an element.
  const element = kind === 'windmill' || kind === 'bellTower' || kind === 'ballista' || kind === 'piston' || kind === 'spoon' || kind === 'idol' || onGround;
  const lift = kind === 'windmill' ? SPECIALS.windmillHub : kind === 'bellTower' ? SPECIALS.towerBell : kind === 'ballista' ? SPECIALS.ballistaSeat : kind === 'piston' ? SPECIALS.pistonLift : kind === 'spoon' ? SPECIALS.spoonSeat : kind === 'idol' ? SPECIALS.idolGust : OBJECTS[kind].shape === 'circle' ? (OBJECTS[kind] as { r: number }).r : 1;
  const st = createState({ ...record, inputs: [] }, field, craters);
  const path: { x: number; y: number }[] = [];
  while (!st.atRest && st.tick < 6000) {
    step(st, { input: null });
    if (st.x > 120 && st.tick % 6 === 0) path.push({ x: st.x, y: st.y });
  }
  for (const p of path) {
    const g = heightAt(field.terrain, st.craters, p.x);
    const y = element ? g + lift : p.y;
    if (element && p.y - g > lift + 3) continue;
    const o: FieldObject = { kind, x: p.x + 1, y, owner: null, ...(kind === 'ballista' ? { angle: SPECIALS.ballistaDeg } : {}) };
    const objects = [...field.objects.filter((b) => Math.abs(b.x - o.x) > 8), o].sort((a, b) => a.x - b.x);
    const f: Field = { ...field, objects };
    const hit = simulate({ ...record, inputs: [] }, f, craters).events.some((e) => 'object' in e && f.objects[e.object]?.kind === kind);
    if (hit) return f;
  }
  return field;
}

/** The slow-down while an element acts: its depth (time scale at the deepest) and its length (s). */
const SLOW_SCALE = 0.35;
const SLOW_S = 0.6;

/**
 * The presentation time scale while an element acts (windmill fling, bell tower ring, ballista shot): eased down over
 * 0.1 s to SLOW_SCALE and back up by SLOW_S, so the act reads at phone zoom (the view cannot widen past ZOOM_MIN to hold
 * both). 1 otherwise, and always 1 with reduced motion. Presentation only: the sim's ticks are unchanged.
 */
export function specialTimeScale(gs: GameScene): number {
  if (focus === null || gs.fx.reducedMotion) return 1;
  const age = (gs.time.now - focus.at) / 1000;
  if (age < 0 || age >= SLOW_S) return 1;
  const down = Math.min(1, age / 0.1);
  const up = Math.min(1, (SLOW_S - age) / 0.25);
  const k = Math.min(down, up);
  const e = k * k * (3 - 2 * k);
  return 1 - (1 - SLOW_SCALE) * e;
}
