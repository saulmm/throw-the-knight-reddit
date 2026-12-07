/**
 * Bakes the zone backdrops: npx tsx art/zones/build.ts [zoneId ...]
 * Writes assets/landscape/<id>/*.png, the strip tiles of every daily zone
 * order (strips.ts), assets/landscape/zones.json, and review renders in
 * docs/gba/zones/ (for the first order). ZONES_PREVIEW=3 bakes only the first
 * three orders (which hold every biome), for quick review renders.
 */
import { mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Canvas } from './canvas';
import { sheet, upscale } from './compose';
import { RGB, c, value } from './pal';
import { flatBand, loadStrip, render, row, saveShot, type Shot, type World } from './view';
import { BAKE_END, FIELD_LENGTH, LOOP_BRIDGE, LOOP_PERIOD, LOOP_START, SLOT_STARTS, ZONE_TABLE, allOrders, checkZoneTable, orderKey, type ZoneArt, type ZoneId } from './types';
import { camp } from './camp';
import { fields } from './fields';
import { village } from './village';
import { wood } from './wood';
import { fen } from './fen';
import { moor } from './moor';
import { coast } from './coast';
import { edge } from './edge';
import { beyond } from './beyond';
import { dunes } from './dunes';
import { grove } from './grove';
import { ridge } from './ridge';
import { ember } from './ember';
import { crystal } from './crystal';
import { reef } from './reef';
import { forge } from './forge';
import { banquet } from './banquet';
import { temple } from './temple';
import { PXM, bakeStrips, clearTiles, type Strips } from './strips';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'assets', 'landscape');
const DOCS = join(ROOT, 'docs', 'gba', 'zones');

/** Biome builders in the order of ZONE_TABLE. */
const BUILDERS: (() => ZoneArt)[] = [camp, fields, village, wood, fen, moor, coast, edge, beyond, dunes, grove, ridge, ember, crystal, reef, forge, banquet, temple];

/** A biome's art placed on a slot: its props move by their share of the span the art was authored for. */
function placed(art: ZoneArt, from: { startM: number; endM: number }, startM: number, endM: number): ZoneArt {
  const k = (endM - startM) / Math.max(1, from.endM - from.startM);
  return { ...art, props: art.props.map((p) => ({ ...p, at: p.at.map((m) => startM + (m - from.startM) * k) })) };
}

/**
 * The baked spans of one order: the first pass (Camp to the Edge), the Beyond
 * bridge, slots 1 to 7 again (the loop), and a second bridge to BAKE_END.
 */
function loopSpans(order: readonly ZoneId[]): { id: ZoneId; startM: number; endM: number }[] {
  const first = order.slice(0, 8).map((id, i) => ({ id, startM: SLOT_STARTS[i] ?? 0, endM: SLOT_STARTS[i + 1] ?? LOOP_START }));
  const shift = LOOP_START + LOOP_BRIDGE - (SLOT_STARTS[1] ?? 205);
  const again = order.slice(1, 8).map((id, k) => ({ id, startM: (SLOT_STARTS[k + 1] ?? 0) + shift, endM: (SLOT_STARTS[k + 2] ?? LOOP_START) + shift }));
  return [
    ...first,
    { id: 'beyond' as ZoneId, startM: LOOP_START, endM: LOOP_START + LOOP_BRIDGE },
    ...again,
    { id: 'beyond' as ZoneId, startM: LOOP_START + LOOP_PERIOD, endM: BAKE_END },
  ];
}

/** Bakes the strips of every order the daily bands allow; tiles shared between orders are written once. */
function bakeOrders(built: readonly { art: ZoneArt; startM: number; endM: number }[]): { first: Strips; orders: Record<string, Record<'far' | 'mid' | 'ground', string[]>>; strips: Map<string, Strips> } {
  const byId = new Map<ZoneId, { art: ZoneArt; startM: number; endM: number }>(built.map((b) => [b.art.id, b]));
  clearTiles(OUT);
  const orders: Record<string, Record<'far' | 'mid' | 'ground', string[]>> = {};
  let first: Strips | undefined;
  const strips = new Map<string, Strips>();
  const t0 = Date.now();
  // ZONES_PREVIEW=n bakes only the first n orders, for quick review renders; the game then knows only those days.
  const preview = Number(process.env.ZONES_PREVIEW ?? 0);
  for (const order of preview > 0 ? allOrders().slice(0, preview) : allOrders()) {
    const zones = loopSpans(order).map(({ id, startM, endM }) => {
      const b = byId.get(id);
      if (b === undefined) throw new Error(`no art for ${id}`);
      return { art: placed(b.art, b, startM, endM), startM, endM };
    });
    const st = bakeStrips(zones, OUT);
    first ??= st;
    strips.set(orderKey(order), st);
    orders[orderKey(order)] = { far: st.far.tiles, mid: st.mid.tiles, ground: st.ground.tiles };
  }
  if (first === undefined) throw new Error('no orders');
  const unique = new Set(Object.values(orders).flatMap((o) => [...o.far, ...o.mid, ...o.ground]));
  console.log(`strips: ${Object.keys(orders).length} orders, ${unique.size} tiles (${Date.now() - t0} ms)`);
  return { first, orders, strips };
}

function stripFrames(frames: Canvas[]): Canvas {
  const fw = Math.max(...frames.map((f) => f.w));
  const fh = Math.max(...frames.map((f) => f.h));
  const out = new Canvas(fw * frames.length, fh);
  frames.forEach((f, i) => out.blit(f, i * fw, fh - f.h));
  return out;
}

/** Checks a tiled layer: no colour under V 30 except outline steps. */
function checkBrightness(name: string, cv: Canvas, allowDark: Set<number>): void {
  let bad = 0;
  for (const v of cv.px) if (v >= 0 && value(v) < 0.3 && !allowDark.has(v)) bad++;
  if (bad > 0) console.warn(`  ! ${name}: ${bad} px below V 30`);
}

function main(): void {
  checkZoneTable(ROOT);
  const only = new Set(process.argv.slice(2));
  if (existsSync(join(OUT, 'preview'))) rmSync(join(OUT, 'preview'), { recursive: true });
  mkdirSync(DOCS, { recursive: true });
  const built: { art: ZoneArt; startM: number; endM: number; name: string }[] = [];
  const outlineDarks = new Set([c('ink', 0), c('ink', 1)]);
  for (const b of BUILDERS) {
    const art = b();
    const idx = ZONE_TABLE.findIndex((z) => z.id === art.id);
    const row = ZONE_TABLE[idx];
    if (row === undefined) throw new Error(`unknown zone ${art.id}`);
    built.push({ art, startM: row.startM, endM: row.endM, name: row.name });
  }
  const json: unknown[] = [];
  for (const { art, startM, endM, name } of built) {
    const dir = join(OUT, art.id);
    const rel = (f: string): string => `${art.id}/${f}`;
    const write = !only.size || only.has(art.id);
    if (write) {
      rmSync(dir, { recursive: true, force: true });
      console.log(`zone ${art.id}`);
    }
    const save = (cv: Canvas, f: string): void => {
      if (write) cv.save(join(dir, f));
    };
    save(art.sky, 'sky.png');
    checkBrightness(`${art.id} sky`, art.sky, new Set());
    for (const cl of art.clouds) save(cl.cv, `${cl.name}.png`);
    for (const l of art.layers) {
      save(l.cv, `${l.name}.png`);
      checkBrightness(`${art.id} ${l.name}`, l.cv, new Set());
    }
    save(art.ground.cv, 'ground.png');
    checkBrightness(`${art.id} ground`, art.ground.cv, outlineDarks);
    for (const p of art.props) save(stripFrames(p.frames), `${p.name}.png`);
    json.push({
      id: art.id,
      name,
      startM,
      endM,
      drama: art.drama,
      ...(art.skyHigh !== undefined ? { skyHigh: hex(art.skyHigh) } : {}),
      sky: { file: rel('sky.png'), widthPx: art.sky.w, heightPx: art.sky.h },
      clouds: art.clouds.map((cl) => ({
        file: rel(`${cl.name}.png`),
        count: cl.count,
        parallax: cl.parallax,
        speed: cl.speed,
      })),
      layers: art.layers.map((l) => ({
        file: rel(`${l.name}.png`),
        parallax: l.parallax,
        widthPx: l.cv.w,
        heightPx: l.cv.h,
        tile: true,
        baseline: l.baseline,
      })),
      ground: {
        file: rel('ground.png'),
        widthPx: art.ground.cv.w,
        heightPx: art.ground.cv.h,
        topEdge: art.ground.topEdge,
        // The soil colour under the ground (its bottom-left pixel): the game fills below the strip with it.
        soil: art.ground.cv.get(0, art.ground.cv.h - 1) < 0 ? '#000000' : hex(art.ground.cv.get(0, art.ground.cv.h - 1)),
      },
      props: art.props.flatMap((p) =>
        p.at.map((xM) => ({
          file: rel(`${p.name}.png`),
          frames: p.frames.length,
          xM,
          parallax: p.parallax,
          baseline: p.baseline,
          heightPx: Math.max(...p.frames.map((f) => f.h)),
        }))
      ),
    });
    if (!write) continue;
    // Props and layers contact sheets for close review.
    const props = sheet(
      art.props.map((p) => p.frames),
      3,
      c('sky', 2)
    );
    props.save(join(DOCS, `${art.id}-props.png`));
    const cl = sheet([art.clouds.map((x) => x.cv)], 2, c('sky', 1));
    cl.save(join(DOCS, `${art.id}-clouds.png`));
    upscale(art.ground.cv.crop(0, 0, 256, 80), 3).save(join(DOCS, `${art.id}-ground.png`));
  }
  // One continuous strip per layer for the whole journey, per zone order.
  const { first, orders, strips } = bakeOrders(built);
  const geometry = (s: Strips[keyof Strips]): Omit<Strips[keyof Strips], 'tiles'> => {
    const { tiles: _tiles, ...rest } = s;
    void _tiles;
    return rest;
  };
  // Each tile file is named once in `tiles`; an order lists its strips' tiles as indices into it (the file is in the client bundle).
  const tiles = [...new Set(Object.values(orders).flatMap((o) => [...o.far, ...o.mid, ...o.ground]))].sort();
  const at = new Map(tiles.map((t, i) => [t, i]));
  const ix = (list: string[]): number[] => list.map((t) => at.get(t) ?? -1);
  const packed = Object.fromEntries(Object.entries(orders).map(([k, o]) => [k, { far: ix(o.far), mid: ix(o.mid), ground: ix(o.ground) }]));
  writeFileSync(
    join(OUT, 'zones.json'),
    `${JSON.stringify({ pxPerM: PXM, groundY: 0.78, strips: { far: geometry(first.far), mid: geometry(first.mid), ground: geometry(first.ground) }, tiles, orders: packed, zones: json })}\n`
  );
  const art = new Map(built.map((b) => [b.art.id, b.art]));
  const views = reviewOrders().map((order) => {
    const st = strips.get(orderKey(order));
    if (st === undefined) throw new Error(`no strips for ${orderKey(order)}`);
    const zones = order.map((id, i) => ({ art: art.get(id) as ZoneArt, startM: SLOT_STARTS[i] ?? 0, endM: SLOT_STARTS[i + 1] ?? FIELD_LENGTH }));
    return { order, world: { zones, far: loadStrip(OUT, st.far), mid: loadStrip(OUT, st.mid), ground: loadStrip(OUT, st.ground) } as World };
  });
  reviews(built.map((b) => ({ ...b, ...firstSlot(b.art.id) })), views, only);
  console.log(`zones.json: ${built.map((b) => b.art.id).join(', ')}`);
}

/** The orders the review renders show: the first order, then the first order that holds each biome the first lacks. */
function reviewOrders(): ZoneId[][] {
  const all = allOrders();
  const out: ZoneId[][] = [];
  for (const o of all) if (out.length === 0 || o.some((id) => !out.some((p) => p.includes(id)))) out.push(o);
  return out;
}

/** The slot span of a biome in the first review order that holds it. */
function firstSlot(id: ZoneId): { startM: number; endM: number } {
  const o = reviewOrders().find((p) => p.includes(id)) ?? [];
  const i = o.indexOf(id);
  return { startM: SLOT_STARTS[i] ?? 0, endM: SLOT_STARTS[i + 1] ?? FIELD_LENGTH };
}

/** Palette index as #rrggbb. */
function hex(i: number): string {
  const p = RGB[i] ?? [0, 0, 0];
  return `#${p.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Where each zone shows its character best (metres): the review camera centre. */
const SPOT: Record<string, number> = { camp: 60, fields: 262, village: 386, wood: 560, fen: 760, moor: 1000, coast: 1560, edge: 2120, beyond: 3000 };

/** The review camera centre of a biome: its SPOT in the first order, else the middle of its slot. */
function spotOf(id: string, z: { startM: number; endM: number }, inFirst: boolean): number {
  return inFirst ? (SPOT[id] ?? z.startM + 35) : (z.startM + z.endM) / 2;
}

/**
 * Review renders that copy the game's drawing (view.ts): per zone a phone
 * close view, a desktop wide view at zoom 0.4, and a phone view with the
 * knight 80 m up; the drama curve; the journey in rows. Each render is
 * checked for flat bands.
 */
function reviews(built: { art: ZoneArt; startM: number; endM: number }[], views: { order: ZoneId[]; world: World }[], only: Set<string>): void {
  const first = views[0];
  if (first === undefined) throw new Error('no review orders');
  const world = first.world;
  /** The review world of a biome: the first review order that holds it. */
  const worldOf = (id: ZoneId): World => (views.find((v) => v.order.includes(id)) ?? first).world;
  const inFirst = (id: ZoneId): boolean => first.order.includes(id);
  const terrain = (m: number): number => 1.2 * Math.sin(m / 9) + 0.8 * Math.sin(m / 23 + 1);
  const check = (name: string, r: ReturnType<typeof render>): void => {
    const fb = flatBand(r);
    if (fb > 0.3) console.warn(`  ! ${name}: a flat band ${Math.round(fb * 100)}% of the height`);
  };
  const shoot = (name: string, s: Shot, down = 1, wd = world): ReturnType<typeof render> => {
    const r = render(wd, { terrain, ...s });
    check(name, r);
    saveShot(join(DOCS, name), r, down);
    return r;
  };
  for (const z of built) {
    if (only.size && !only.has(z.art.id)) continue;
    const spot = spotOf(z.art.id, z, inFirst(z.art.id));
    const wd = worldOf(z.art.id);
    shoot(`${z.art.id}-near.png`, { w: 390, h: 700, zoom: 1, centreM: spot, altM: 2 }, 1, wd);
    shoot(`${z.art.id}-far.png`, { w: 1920, h: 1080, zoom: 0.4, centreM: spot + 20, altM: 12 }, 2, wd);
    shoot(`${z.art.id}-high.png`, { w: 390, h: 700, zoom: 0.9, centreM: spot + 10, altM: 80 }, 1, wd);
    // The joins into and out of the biome, at the closest zoom (new biomes and their band neighbours).
    if (!inFirst(z.art.id)) {
      shoot(`${z.art.id}-join-in.png`, { w: 390, h: 700, zoom: 1, centreM: z.startM, altM: 2 }, 1, wd);
      shoot(`${z.art.id}-join-out.png`, { w: 390, h: 700, zoom: 1, centreM: z.endM, altM: 2 }, 1, wd);
    }
  }
  // Sweep: phone and desktop at the closest and the widest zoom, at rest and 30 m up, every 50 m.
  let worst = 0;
  let where = '';
  for (const { world: wd } of views)
  for (let m = -20; m <= BAKE_END - 60; m += 50)
    for (const [w, h] of [
      [390, 700],
      [1920, 1080],
    ] as const)
      for (const zoom of [1, 0.4])
        for (const altM of [2, 30]) {
          const s = w > 1000 ? 4 : 1;
          const r = render(wd, { w: w / s, h: h / s, zoom, centreM: m, altM, terrain });
          const fb = flatBand(r);
          if (fb > worst) {
            worst = fb;
            where = `${m} m, ${w}x${h}, zoom ${zoom}, ${altM} m up`;
          }
        }
  console.log(`sweep: largest flat band ${Math.round(worst * 100)}% of the height (${where})`);
  if (worst > 0.3) console.warn('  ! sweep: a flat band over 30% of the height');
  shoot('edge-end.png', { w: 390, h: 700, zoom: 0.9, centreM: 2805, altM: 6 });
  // The drama curve: eight views at one scale, one row.
  const thumbs = built.map((z) => {
    const r = render(worldOf(z.art.id), { w: 300, h: 420, zoom: 0.45, centreM: spotOf(z.art.id, z, inFirst(z.art.id)) + 10, altM: 34, terrain });
    check(`drama ${z.art.id}`, r);
    return r;
  });
  saveShot(join(DOCS, 'drama-curve.png'), row(thumbs, 6));
  // The journey in rows of 500 m, seen wide.
  const rows: ReturnType<typeof render>[] = [];
  for (let m0 = -40; m0 < LOOP_START + 40; m0 += 500) {
    const H = 360;
    const zoom = 0.35;
    const scale = ((zoom * H) / 260) * PXM;
    const w = Math.round(500 * scale);
    rows.push(render(world, { w, h: H, zoom, centreM: m0 + 250, altM: 22, terrain }));
  }
  const W = Math.max(...rows.map((r) => r.w));
  const H = rows.reduce((a, r) => a + r.h + 4, 0);
  const o = new Uint8Array(W * H * 4);
  let y0 = 0;
  for (const r of rows) {
    for (let y = 0; y < r.h; y++) o.set(r.rgba.subarray(y * r.w * 4, (y + 1) * r.w * 4), ((y0 + y) * W) * 4);
    y0 += r.h + 4;
  }
  for (let i = 3; i < o.length; i += 4) o[i] = 255;
  saveShot(join(DOCS, 'journey-rows.png'), { rgba: o, w: W, h: H }, 2);
}

main();
