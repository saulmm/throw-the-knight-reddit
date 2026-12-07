import type * as Phaser from 'phaser';
import { bakeSheet, dropGpuCopy } from './bake';
import { dailyCast } from '../../shared/sim/fliers';
import { CREATURE_KINDS } from '../../shared/sim/creatures';
import { CREATURES } from '../../shared/sim/tuning';
import { lowSheets } from '../quality';
import { FALLBACK_FLIER, UNUSED, deferred, flierOf, zoneOfSheet } from './sheetRules';

export { UNUSED, deferred, zoneOfSheet } from './sheetRules';

/**
 * The handheld sprites (assets/sprites/gba/), drawn the sharp-bilinear way:
 * each sheet is enlarged UPSCALE times with nearest neighbour into a canvas
 * texture on its first use (the rest are enlarged in idle time after the
 * first frame), then drawn with linear filtering. Pixels stay crisp
 * under the smooth camera and any zoom, with at most one soft screen pixel
 * at their edges.
 */
/** The most a sheet is enlarged (a phone at 3x density, a large desktop window). */
const UPSCALE_MAX = 5;
/** Spare factor over the device's pixels per art texel: a later larger window or a zoom past 1 stays crisp. */
const UPSCALE_SPARE = 1.15;

/**
 * The enlargement for this device: the screen pixels per art texel at zoom 1 (the game canvas height in device pixels
 * over CAMERA.spriteTexelsPerHeight, 260), rounded up, from 3 to UPSCALE_MAX. Past that the texture is only drawn
 * smaller (no sharper, and a 6x sheet on a 1x screen cost about 2.5 times the texture memory; perf3). A phone at 3x
 * density keeps 6; a 1x desktop window or a 390 x 664 view at 1x gets 3. Outside a browser (tests): UPSCALE_MAX.
 */
export const UPSCALE = deviceUpscale();

function deviceUpscale(): number {
  if (typeof window === 'undefined' || typeof window.innerHeight !== 'number' || window.innerHeight <= 0) return UPSCALE_MAX;
  const h = window.innerHeight * (window.devicePixelRatio || 1);
  const full = Math.max(3, Math.min(UPSCALE_MAX, Math.ceil((h / 260) * UPSCALE_SPARE)));
  // The low-end guard stepped down on an earlier visit (quality.ts): one step less, a little softer, less memory.
  return lowSheets ? full - 1 : full;
}

type Rect = { x: number; y: number; w: number; h: number };
export type SheetJson = {
  image: string;
  frames: Record<string, Rect>;
  anims: Record<string, { frames: string[]; holds: number[] }>;
  points: Record<string, unknown>;
};

const PNGS = import.meta.glob('../../../assets/sprites/gba/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const JSONS = import.meta.glob('../../../assets/sprites/gba/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;

function baseName(path: string): string {
  const f = path.slice(path.lastIndexOf('/') + 1);
  return f.slice(0, f.lastIndexOf('.'));
}

function isSheet(v: unknown): v is SheetJson {
  return typeof v === 'object' && v !== null && 'frames' in v && 'anims' in v;
}

/** Big sheets enlarged less than UPSCALE to save texture memory (they are large props or effects). */
const UPSCALE_BY_SHEET: Record<string, number> = { castle: 4, launcher: 4, fx: 4 };

/** How many times a sheet is enlarged, from its name and its JSON `points`. */
export function upscaleFor(name: string, points: Record<string, unknown>): number {
  const u = points.upscale;
  const own = typeof u === 'number' && u >= 1 ? u : UPSCALE_BY_SHEET[name];
  // A sheet's own smaller enlargement steps down with the rest at the low level (never under 2).
  return Math.min(UPSCALE, own === undefined ? UPSCALE : Math.max(2, own - (lowSheets ? 1 : 0)));
}


/** The fliers whose sheets load before the first frame: the day's cast, plus the demos' flier (?demo) or ?flier. */
export function firstFliers(day: string, search: string): string[] {
  const p = new URLSearchParams(search);
  return [...dailyCast(day), ...(p.has('demo') ? ['balanced'] : []), ...(p.get('flier') !== null ? [p.get('flier') ?? ''] : [])];
}

export function preloadGba(scene: Phaser.Scene, fliers?: readonly string[]): void {
  for (const [name, url] of gbaPreloadFiles(fliers)) scene.load.image(`gbaraw:${name}`, url);
}

/**
 * The sheets preloadGba loads, by name, with their URLs (also fetched early by game.ts). With `fliers`, only
 * those fliers' sheets (and the fallback flier's) load before the first frame: the other fliers' 14 to 18 sheets
 * (about 300 KB, 2026-11-16) load when first drawn (GbaArt.texture).
 */
export function gbaPreloadFiles(fliers?: readonly string[]): [string, string][] {
  const keep = fliers === undefined ? null : new Set([...fliers, FALLBACK_FLIER]);
  return Object.entries(PNGS)
    .filter(([path]) => {
      const name = baseName(path);
      const f = flierOf(name);
      return !UNUSED.has(name) && (keep === null || !deferred(name)) && (keep === null || f === null || keep.has(f));
    })
    .map(([path, url]) => [baseName(path), url]);
}

/**
 * A zone-only sheet (sheetRules.ts ZONE_SHEETS) is built (in idle time) once the view is within ZONE_AHEAD_M metres
 * before its zone, and its enlarged texture is freed ZONE_FREE_MS after the last use away from it (crystal,
 * 2026-11-19: the zones' sheets stayed for the whole throw; the throw peak was 391 to 397 MB against 380).
 */
const ZONE_AHEAD_M = 300;
const ZONE_BEHIND_M = 60;
const ZONE_FREE_MS = 3000;
/** The longest the zone sheet queue waits for an idle slot before its next sheet builds anyway (world.ts IDLE_WAIT_MS). */
const ZONE_IDLE_WAIT_MS = 120;

function pngUrl(name: string): string | undefined {
  return Object.entries(PNGS).find(([path]) => baseName(path) === name)?.[1];
}

/** Every zone creature kind: their `creature-<kind>` and `ride-<kind>` sheets load only on days that have them. */
const KINDS: ReadonlySet<string> = new Set(CREATURE_KINDS);
/**
 * Sheets no ordinary day draws, kept off the warm-up (perf10, about 10 MB at 3x density): the golden bomb blows at size
 * 1, or 2 when slammed (blasts.ts spawnBoom), and Golden Day's hero blast is size 2. A draw still builds one.
 */
const ON_DEMAND: ReadonlySet<string> = new Set(['blast-gold-0', 'blast-gold-3']);
/** Stampede Day's herd (scene/heroes.ts): drawn from these creature sheets anywhere on the field. */
const HERD: ReadonlySet<string> = new Set(['cow', 'goat', 'pony', 'rooster']);

function idleCall(cb: (d: { timeRemaining: () => number }) => void): void {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(cb, { timeout: 4000 });
  else setTimeout(() => cb({ timeRemaining: () => 8 }), 16);
}

export class GbaArt {
  private readonly sheets = new Map<string, SheetJson>();
  private readonly built = new Set<string>();
  /** The fliers whose sheets are enlarged ahead (the day's): warmUp's list. */
  private readonly warmFliers = new Set<string>();
  private readonly scene: Phaser.Scene;

  /** The day's zones: a zone-only sheet (zoneOfSheet) of another zone is neither loaded nor warmed unless drawn. */
  private readonly zones: ReadonlySet<string> | null;

  /** The kinds of zone creature on today's field: another kind's creature and ride sheets wait for a draw. */
  private readonly creatures: ReadonlySet<string> | null;

  /** The day's theme (twist id): Red Dragon Day's red dragon sheets load only on that day (else they wait for a draw); Stampede Day's herd sheets load that day. */
  private readonly theme: string | null;

  /**
   * Reads the sheet data. Call in create(), after preloadGba's images have loaded. `zones`: the day's zone order;
   * `creatures`: the creature kinds on the day's field (each kind's two sheets are about 5 MB of textures; perf5).
   */
  constructor(scene: Phaser.Scene, zones?: readonly string[], creatures?: readonly string[], theme?: string) {
    this.scene = scene;
    this.theme = theme ?? null;
    this.zones = zones === undefined ? null : new Set(zones);
    this.creatures = creatures === undefined ? null : new Set(creatures);
    for (const [path, json] of Object.entries(JSONS)) {
      const name = baseName(path);
      if (UNUSED.has(name)) continue;
      if (!isSheet(json)) throw new Error(`assets/sprites/gba/${name}.json is not a sheet`);
      this.sheets.set(name, json);
    }
  }

  /**
   * Enlarges the sheets not built yet in idle time (one sheet only when the frame has a few ms left), so no first
   * use later costs a frame and the warm-up itself never lands in a busy frame.
   */
  warmUp(fliers: readonly string[] = []): void {
    // Flier sheets (knight-<id>, gags-<id>) are only warmed for the day's fliers: all eleven at 6x cost about
    // 160 MB, and on phones that memory made the web view reload. The others are built on first use.
    const keep = new Set(fliers);
    for (const f of fliers) this.warmFliers.add(f);
    const left = [...this.sheets.keys()].filter((n) => {
      // Zone-only sheets and zone creatures' sheets are built near their zone (tendZones).
      if (this.built.has(n) || !this.today(n) || this.streamed(n)) return false;
      const f = flierOf(n);
      return f === null || keep.has(f);
    });
    const idle = (cb: (d: { timeRemaining: () => number }) => void): void => {
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(cb, { timeout: 4000 });
      else setTimeout(() => cb({ timeRemaining: () => 8 }), 16);
    };
    const next = (d: { timeRemaining: () => number }): void => {
      while (left.length > 0 && d.timeRemaining() > 6) {
        const name = left.shift();
        if (name !== undefined) this.build(name);
      }
      if (left.length > 0) idle(next);
    };
    idle(next);
  }

  /** Dev and perf: how many sheets are built, and how many of the deferred kinds (blasts, creatures). */
  stats(): { built: number; sheets: number; blasts: number; creatures: number; zone: string[] } {
    const b = [...this.built];
    // The zone-only sheets built now (tendZones builds and frees them; scripts/zone-free-check.ts).
    const zone = b.filter((n) => this.streamed(n)).sort();
    return { built: b.length, sheets: this.sheets.size, blasts: b.filter((n) => n.startsWith('blast-')).length, creatures: b.filter((n) => n.startsWith('creature-')).length, zone };
  }

  private build(name: string): void {
    if (this.built.has(name)) return;
    // A flier sheet not loaded yet (preloadGba keeps to the day's fliers) is asked for now and built once here.
    const late = this.late.get(name);
    if (late === undefined && !this.scene.textures.exists(`gbaraw:${name}`)) {
      this.request(name);
      return;
    }
    const json = this.sheet(name);
    const k = this.upscaleOf(name);
    const src = late ?? (this.scene.textures.get(`gbaraw:${name}`).getSourceImage() as HTMLImageElement);
    bakeSheet(this.scene, `gba:${name}`, src, json.frames, k);
    // The raw sheet is only the source of the enlarged one: its GPU copy is never drawn.
    // A zone-only sheet keeps its source: tendZones frees the enlarged one away from its zone and builds it again.
    if (late !== undefined) {
      if (!this.streamed(name)) this.late.delete(name);
    }
    else dropGpuCopy(this.scene, `gbaraw:${name}`);
    this.built.add(name);
  }

  /** How many times a sheet is enlarged: UPSCALE, or the sheet's own `points.upscale` (big sheets use less memory). */
  upscaleOf(name: string): number {
    return upscaleFor(name, this.sheet(name).points);
  }

  /** Whether a sheet exists (a new sheet still on an art branch is drawn with a stand-in). */
  has(name: string): boolean {
    return this.sheets.has(name);
  }

  sheet(name: string): SheetJson {
    const s = this.sheets.get(name);
    if (s === undefined) throw new Error(`no sprite sheet ${name}`);
    return s;
  }

  texture(name: string): string {
    this.touch(name);
    this.build(name);
    if (this.built.has(name)) return `gba:${name}`;
    // Still loading: the fallback flier's sheet has the same frame names; any other sheet draws nothing meanwhile.
    const f = flierOf(name);
    if (f !== null && f !== FALLBACK_FLIER) return this.texture(name.replace(/-.+$/, `-${FALLBACK_FLIER}`));
    return this.scene.textures.exists(`gba:${name}`) ? `gba:${name}` : this.blank(name);
  }

  /** True once a sheet is built and draws its real frames (texture() gives a blank stand-in before that). */
  ready(name: string): boolean {
    this.touch(name);
    this.build(name);
    return this.built.has(name);
  }

  /**
   * A transparent 1 px stand-in with every frame name of the sheet, so an image set to a frame of a sheet still
   * loading draws nothing and Phaser does not warn about a missing frame.
   */
  private blank(name: string): string {
    const key = `gbablank:${name}`;
    if (this.scene.textures.exists(key)) return key;
    const tex = this.scene.textures.createCanvas(key, 1, 1);
    if (tex === null) return '__DEFAULT';
    for (const frame of Object.keys(this.sheet(name).frames)) tex.add(frame, 0, 0, 0, 1, 1);
    return key;
  }

  /** The first frame: requests every deferred sheet (gbaPreloadFiles) now, so they are in before the first launch. */
  loadDeferred(): void {
    this.deferOpen = true;
    // The blasts first: the first bomb can blow seconds after the launch, before the rest is in.
    const names = [...this.sheets.keys()].filter((n) => deferred(n) && this.today(n) && !this.scene.textures.exists(`gbaraw:${n}`) && !this.late.has(n));
    for (const name of [...names.filter((n) => n.startsWith('blast-')), ...names.filter((n) => !n.startsWith('blast-'))]) this.request(name);
  }

  /** The last use (scene ms) of each zone-only sheet: texture(), ready(), or the view near its zone. */
  private readonly zoneUse = new Map<string, number>();
  private zoneBuilding = false;

  private touch(name: string): void {
    if (this.streamed(name)) this.zoneUse.set(name, this.scene.time.now);
  }

  /**
   * Call each frame with the view's field metre and the day's zones: builds the zone-only sheets of a zone the view
   * is near (one per idle slot), and frees those nothing used for ZONE_FREE_MS. A sheet still drawn is never freed.
   */
  tendZones(m: number, zones: readonly { id: string; startM: number; endM: number }[]): void {
    const now = this.scene.time.now;
    const close = (a: number, b: number): boolean => m >= a - ZONE_AHEAD_M && m <= b + ZONE_BEHIND_M;
    const near = new Set(zones.filter((z) => close(z.startM, z.endM)).map((z) => z.id));
    const ahead: string[] = [];
    for (const name of this.sheets.keys()) {
      if (!this.streamed(name) || !this.today(name)) continue;
      const at = this.spans.get(name);
      if (at !== undefined ? at.some((s) => close(s.startM, s.endM)) : near.has(this.zoneOf(name) ?? '')) {
        this.zoneUse.set(name, now);
        if (!this.built.has(name)) ahead.push(name);
      } else if (this.built.has(name) && now - (this.zoneUse.get(name) ?? 0) > ZONE_FREE_MS) this.free(name);
    }
    if (ahead.length === 0 || this.zoneBuilding) return;
    this.zoneBuilding = true;
    let since = performance.now();
    const idle = (cb: (d: { timeRemaining: () => number }) => void): void => {
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(cb, { timeout: ZONE_IDLE_WAIT_MS });
      else setTimeout(() => cb({ timeRemaining: () => 8 }), 16);
    };
    const next = (d: { timeRemaining: () => number }): void => {
      // The first sheet also builds once the queue has waited ZONE_IDLE_WAIT_MS: a busy flight at 120 Hz has idle
      // slots of 1 to 5 ms only, and a queue that waited for 6 ms never ran (the sheet was then built in a frame).
      let first = true;
      while (ahead.length > 0 && (d.timeRemaining() > 6 || (first && performance.now() - since >= ZONE_IDLE_WAIT_MS))) {
        first = false;
        since = performance.now();
        const name = ahead.shift();
        if (name !== undefined) this.build(name);
      }
      if (ahead.length > 0) idle(next);
      else this.zoneBuilding = false;
    };
    idle(next);
  }

  /** Frees a built sheet's enlarged texture, unless a shown object draws it; hidden ones fall back to the default. */
  private free(name: string): void {
    const key = `gba:${name}`;
    const users: Phaser.GameObjects.GameObject[] = [];
    const walk = (list: readonly Phaser.GameObjects.GameObject[]): boolean => {
      for (const o of list) {
        const t = (o as { texture?: { key: string } }).texture;
        if (t?.key === key) {
          if ((o as { visible?: boolean }).visible === true) return false;
          users.push(o);
        }
        const kids = (o as { list?: Phaser.GameObjects.GameObject[] }).list;
        if (Array.isArray(kids) && !walk(kids)) return false;
      }
      return true;
    };
    if (!walk(this.scene.children.list)) return;
    for (const o of users) (o as unknown as { setTexture(k: string): void }).setTexture('__DEFAULT');
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    this.built.delete(name);
  }

  /** Sheets built near their own field spans and freed away from them (tendZones), by name (streamAt). */
  private readonly spans = new Map<string, readonly { startM: number; endM: number }[]>();

  /**
   * Streams a sheet by place: it is built only within ZONE_AHEAD_M before one of `spans` (field metres) and freed
   * ZONE_FREE_MS after the view left them all, like a zone sheet (perf10: the lava pools' 15 MB sheet stayed all day).
   * Call before warmUp; a later call moves the spans (a sheet in use is kept while drawn: texture() touches it).
   */
  streamAt(name: string, spans: readonly { startM: number; endM: number }[]): void {
    if (this.sheets.has(name)) this.spans.set(name, spans);
  }

  /**
   * Streams the zone creatures' own and ride sheets by where the throw's field stands each kind (call on each throw:
   * vary.ts throwField trades kinds between the opening's slots, across biomes, and turns them round past it). A kind
   * absent from the field is not built. Stampede Day's herd stays a sheet kept all day (zoneOf).
   */
  streamCreatures(creatures: readonly { kind: string; x: number }[]): void {
    for (const kind of KINDS) {
      if (this.theme === 'stampede' && HERD.has(kind)) continue;
      const at = creatures.filter((c) => c.kind === kind).map((c) => ({ startM: c.x, endM: c.x }));
      for (const n of [`creature-${kind}`, `ride-${kind}`]) this.streamAt(n, at);
    }
  }

  /** Whether a sheet is built and freed by place (tendZones): by its zone, or by its spans (streamAt). */
  private streamed(name: string): boolean {
    return this.spans.has(name) || this.zoneOf(name) !== null;
  }

  /**
   * The zone that a sheet is built near and freed away from (tendZones), or null for a sheet kept all day: a zone-only
   * sheet (zoneOfSheet), and a zone creature's own and ride sheets, by the creature's biome (perf10: the day's eight
   * or so creature kinds kept about 30 MB alive all throw). On Stampede Day the herd's four kinds run anywhere.
   */
  private zoneOf(name: string): string | null {
    const z = zoneOfSheet(name);
    if (z !== null) return z;
    const kind = /^(?:creature|ride)-(.+)$/.exec(name)?.[1];
    if (kind === undefined || !KINDS.has(kind)) return null;
    if (this.theme === 'stampede' && HERD.has(kind)) return null;
    return CREATURES.kinds[kind as keyof typeof CREATURES.kinds].biome;
  }

  /** Whether a sheet belongs to today: any sheet but another zone's own. */
  private today(name: string): boolean {
    // Drawn by nothing on a normal day: built on a draw only (texture() builds any sheet it is asked for).
    if (ON_DEMAND.has(name)) return false;
    const z = zoneOfSheet(name);
    if (z !== null && this.zones !== null && !this.zones.has(z)) return false;
    if (name.startsWith('dragon-ride-red') && this.theme !== 'redDragon') return false;
    // On Red Dragon Day every dragon is red: the purple sheets are not needed.
    if ((name === 'dragon-ride' || name === 'dragon-ride-front') && this.theme === 'redDragon') return false;
    // Stampede Day's herd (scene/heroes.ts) is drawn from four creature sheets, whichever zones the day has.
    if (this.theme === 'stampede' && /^creature-(?:cow|goat|pony|rooster)$/.test(name)) return true;
    const kind = /^(?:creature|ride)-(.+)$/.exec(name)?.[1];
    return kind === undefined || this.creatures === null || !KINDS.has(kind) || this.creatures.has(kind);
  }

  private readonly requested = new Set<string>();

  /** False until the first frame: deferred sheets asked for during create() wait for loadDeferred. */
  private deferOpen = false;

  private request(name: string): void {
    const url = pngUrl(name);
    if (this.requested.has(name) || url === undefined) return;
    if (!this.deferOpen && deferred(name)) return;
    this.requested.add(name);
    // A plain image, decoded off the main thread, not Phaser's loader: the loader uploads every image it gets to the
    // GPU (a raw sheet arriving mid-throw cost a 20 ms upload at 6x, only to be dropped once enlarged; perf5).
    const img = new Image();
    img.src = url;
    img
      .decode()
      .then(() => {
        this.late.set(name, img);
        // Enlarged in idle time as it arrives, so its first draw (often mid-throw) costs nothing.
        this.buildSoon(name);
      })
      .catch(() => {
        // Asked for again on its next use.
        this.requested.delete(name);
      });
  }

  /** Raw sheets that arrived after the preload (plain images), until enlarged. */
  private readonly late = new Map<string, HTMLImageElement>();
  private readonly soon: string[] = [];

  /** Enlarges arrived sheets in idle time, one per idle slot with a few ms left. */
  private buildSoon(name: string): void {
    const f = flierOf(name);
    // Other fliers' sheets wait for their first use (warmUp keeps to the day's fliers).
    if (f !== null && !this.warmFliers.has(f)) return;
    // Zone sheets wait for tendZones, which builds them near their zone (built now, they were freed 3 s later).
    if (this.streamed(name)) return;
    this.soon.push(name);
    if (this.soon.length > 1) return;
    const step = (d: { timeRemaining: () => number }): void => {
      while (this.soon.length > 0 && d.timeRemaining() > 6) {
        const n = this.soon.shift();
        if (n !== undefined && !this.built.has(n) && this.scene.sys.isActive()) this.build(n);
      }
      if (this.soon.length > 0) idleCall(step);
    };
    idleCall(step);
  }

  /** The frame key of an animation at a time in 60 Hz ticks; looping or held on the last frame. */
  frame(sheet: string, anim: string, tick: number, loop = true): string {
    const a = this.sheet(sheet).anims[anim];
    if (a === undefined) throw new Error(`no animation ${sheet}/${anim}`);
    const total = a.holds.reduce((s, h) => s + h, 0);
    let t = loop ? ((Math.floor(tick) % total) + total) % total : Math.min(Math.floor(tick), total - 1);
    for (let i = 0; i < a.holds.length; i++) {
      const h = a.holds[i] ?? 1;
      if (t < h) return a.frames[i] ?? a.frames[0] ?? '';
      t -= h;
    }
    return a.frames[a.frames.length - 1] ?? '';
  }

  /** The frame key at a fixed index. */
  index(sheet: string, anim: string, i: number): string {
    const a = this.sheet(sheet).anims[anim];
    if (a === undefined) throw new Error(`no animation ${sheet}/${anim}`);
    return a.frames[Math.max(0, Math.min(a.frames.length - 1, i))] ?? '';
  }

  /** Total ticks of an animation. */
  length(sheet: string, anim: string): number {
    return (this.sheet(sheet).anims[anim]?.holds ?? []).reduce((s, h) => s + h, 0);
  }

  /** Frame size in sprite pixels. */
  size(sheet: string, key: string): { w: number; h: number } {
    const r = this.sheet(sheet).frames[key];
    if (r === undefined) throw new Error(`no frame ${sheet}/${key}`);
    return { w: r.w, h: r.h };
  }
}
