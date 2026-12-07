import type * as Phaser from 'phaser';

// Phaser's event names (Phaser.Textures.Events.REMOVE, Phaser.Renderer.Events.RESTORE_WEBGL), as strings: a value
// import of Phaser here would load it in the node tests that read art.ts.
const TEXTURE_REMOVED = 'removetexture';
const WEBGL_RESTORED = 'restorewebgl';

/**
 * Textures drawn once into a canvas (the enlarged sprite sheets, the ui sheet, landscape layers, strip chunks).
 * Phaser's CanvasTexture keeps three copies: the canvas, a full getImageData copy (read back at creation), and the
 * WebGL texture; the first two came to about 340 MB at the aim and 440 MB after a long throw (docs/perf.md,
 * 2026-11-16). Here the canvas becomes a plain texture (one upload, no read back), and the canvas is then cut to
 * 1 x 1 px, so only the GPU copy stays. On a WebGL context restore every live baked texture is drawn and uploaded
 * again. With the canvas renderer (no WebGL) the canvas is the texture and stays.
 */
type Entry = { tex: Phaser.Textures.Texture; canvas: HTMLCanvasElement; w: number; h: number; draw: (ctx: CanvasRenderingContext2D) => void };
const baked = new WeakMap<Phaser.Textures.TextureManager, Map<string, Entry>>();

function registry(scene: Phaser.Scene): Map<string, Entry> {
  const tm = scene.textures;
  let m = baked.get(tm);
  if (m === undefined) {
    const map = new Map<string, Entry>();
    m = map;
    baked.set(tm, map);
    tm.on(TEXTURE_REMOVED, (key: string) => map.delete(key));
    // Phaser restores each texture from its source first (here a 1 x 1 canvas); then the full one is drawn again.
    scene.game.renderer.on(WEBGL_RESTORED, () => {
      for (const e of map.values()) {
        paint(e.canvas, e.w, e.h, e.draw);
        e.tex.source[0]?.update();
        e.canvas.width = 1;
        e.canvas.height = 1;
      }
    });
  }
  return m;
}

function paint(canvas: HTMLCanvasElement, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): void {
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('no 2d context');
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
}

/**
 * A w x h texture drawn once by `draw` (image smoothing off) and uploaded once; its canvas memory is freed after.
 * Add frames to the returned texture with `add`.
 */
export function bakeTexture(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): Phaser.Textures.Texture {
  const t0 = performance.now();
  const canvas = document.createElement('canvas');
  paint(canvas, w, h, draw);
  const t1 = performance.now();
  // A canvas source is uploaded as it is; addImage takes it like an image (types aside), with no CanvasTexture.
  const tex = scene.textures.addImage(key, canvas as unknown as HTMLImageElement);
  if (tex === null) throw new Error(`cannot create texture ${key}`);
  if ('gl' in scene.game.renderer) {
    canvas.width = 1;
    canvas.height = 1;
    registry(scene).set(key, { tex, canvas, w, h, draw });
  }
  // scripts/perf.ts lists bakes over 8 ms (a DEV or VITE_PERF build): the paint and the upload apart.
  if (import.meta.env.DEV || import.meta.env.VITE_PERF === '1') {
    performance.measure(`moe:paint ${key} ${w}x${h}`, { start: t0, end: t1 });
    performance.measure(`moe:upload ${key} ${w}x${h}`, { start: t1, end: performance.now() });
  }
  return tex;
}

type Rect = { x: number; y: number; w: number; h: number };

/**
 * Packs a sheet's frames tighter (shelf packing, tallest first) with one empty pixel around each, so linear
 * filtering at a frame's edge reads transparency as it does in the authored sheet (every sheet keeps a gap of at
 * least one pixel). Returns the packed size and each distinct source rectangle's new place, all in sheet pixels.
 * The authored layout is kept when packing would not be smaller, or would pass `maxSide`.
 */
export function packFrames(frames: readonly Rect[], sheetW: number, sheetH: number, maxSide: number): { w: number; h: number; at: Map<string, { x: number; y: number }> } {
  const key = (r: Rect): string => `${r.x},${r.y},${r.w},${r.h}`;
  const uniq = [...new Map(frames.map((r) => [key(r), r])).values()].sort((a, b) => b.h - a.h || b.w - a.w);
  const keep = { w: sheetW, h: sheetH, at: new Map(uniq.map((r) => [key(r), { x: r.x, y: r.y }])) };
  if (uniq.length === 0) return keep;
  const area = uniq.reduce((s, r) => s + (r.w + 1) * (r.h + 1), 0);
  const widest = Math.max(...uniq.map((r) => r.w)) + 2;
  let best: typeof keep | null = null;
  // A few shelf widths around the square root of the area; the smallest packed area wins.
  for (const f of [0.9, 1, 1.1, 1.25, 1.5, 2]) {
    const W = Math.min(maxSide, Math.max(widest, Math.ceil(Math.sqrt(area) * f)));
    const at = new Map<string, { x: number; y: number }>();
    let x = 1;
    let y = 1;
    let shelf = 0;
    let usedW = 0;
    for (const r of uniq) {
      if (x + r.w + 1 > W) {
        x = 1;
        y += shelf + 1;
        shelf = 0;
      }
      at.set(key(r), { x, y });
      x += r.w + 1;
      usedW = Math.max(usedW, x);
      shelf = Math.max(shelf, r.h);
    }
    const H = y + shelf + 1;
    if (H > maxSide || usedW > maxSide) continue;
    if (best === null || usedW * H < best.w * best.h) best = { w: usedW, h: H, at };
  }
  return best !== null && best.w * best.h < sheetW * sheetH ? best : keep;
}

/**
 * A sprite sheet enlarged k times with nearest neighbour into a baked texture (bakeTexture), its frames packed
 * tighter first (packFrames): the same pixels on screen in less texture memory. Adds every frame by its name.
 */
export function bakeSheet(scene: Phaser.Scene, key: string, src: HTMLImageElement, frames: Record<string, Rect>, k: number): Phaser.Textures.Texture {
  const list = Object.values(frames);
  const p = packFrames(list, src.width, src.height, Math.floor(MAX_SIDE / k));
  const place = (r: Rect): { x: number; y: number } => p.at.get(`${r.x},${r.y},${r.w},${r.h}`) ?? r;
  const tex = bakeTexture(scene, key, p.w * k, p.h * k, (ctx) => {
    const drawn = new Set<string>();
    for (const r of list) {
      const id = `${r.x},${r.y},${r.w},${r.h}`;
      if (drawn.has(id)) continue;
      drawn.add(id);
      const d = place(r);
      ctx.drawImage(src, r.x, r.y, r.w, r.h, d.x * k, d.y * k, r.w * k, r.h * k);
    }
  });
  for (const [name, r] of Object.entries(frames)) {
    const d = place(r);
    tex.add(name, 0, d.x * k, d.y * k, r.w * k, r.h * k);
  }
  return tex;
}

/** The largest texture side every phone GPU takes (src/client/gba/textures.test.ts). */
const MAX_SIDE = 4096;

/**
 * Deletes the WebGL copy of a loaded image that is only a drawing source for a baked texture (the raw sprite
 * sheets): Phaser uploads every loaded image, and those copies were never drawn (about 21 MB). The image stays.
 */
export function dropGpuCopy(scene: Phaser.Scene, key: string): void {
  const s = scene.textures.get(key).source[0] as { glTexture: unknown } | undefined;
  const r = scene.game.renderer as { deleteTexture?: (t: unknown) => void };
  if (s === undefined || s.glTexture === null || s.glTexture === undefined || r.deleteTexture === undefined) return;
  r.deleteTexture(s.glTexture);
  s.glTexture = null;
}
