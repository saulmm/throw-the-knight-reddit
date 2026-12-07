import * as Phaser from 'phaser';
import { renderDpr } from './dpr';
import { GameScene } from './scene/GameScene';
import { createGameSession } from './api/platform';
import { provideSession } from './scene/net';
import { firstFliers, gbaPreloadFiles } from './gba/art';
import { worldPreloadFiles } from './gba/world';
import { todayUtc } from './day';

// The main chunk is evaluated (every bundled module above ran): the load's timeline in perf.ts (docs/perf.md load2).
performance.mark('moe:main');

// Uncaught errors go to the server log (seen with `devvit logs`), since nothing shows them on a phone.
function reportError(
  kind: string,
  message: string,
  stack: string | undefined
): void {
  try {
    void fetch('/api/client-error', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        kind,
        message,
        stack: (stack ?? '').slice(0, 1500),
        ua: navigator.userAgent,
        w: innerWidth,
        h: innerHeight,
      }),
    }).catch(() => {});
  } catch {
    // Reporting must never throw.
  }
}
window.addEventListener('error', (e) =>
  reportError(
    'error',
    String(e.message),
    e.error instanceof Error ? e.error.stack : undefined
  )
);
window.addEventListener('unhandledrejection', (e) => {
  const r: unknown = e.reason;
  reportError(
    'rejection',
    r instanceof Error ? r.message : String(r),
    r instanceof Error ? r.stack : undefined
  );
});

/**
 * Phaser queues a sort of the whole display list on every depth assignment, even one that changes nothing, and the
 * scene sets depths on pooled objects every frame: about a thousand objects were sorted each frame on a long throw
 * (docs/perf.md). An unchanged depth now skips the sort; adding or removing an object still sorts, as before.
 */
function skipUnchangedDepth(): void {
  for (const C of Object.values(Phaser.GameObjects) as unknown[]) {
    if (typeof C !== 'function') continue;
    const proto = (C as { prototype?: object }).prototype;
    if (proto === undefined || !('depth' in proto)) continue;
    let owner: object | null = proto;
    let d: PropertyDescriptor | undefined;
    while (owner !== null && (d = Object.getOwnPropertyDescriptor(owner, 'depth')) === undefined) owner = Object.getPrototypeOf(owner) as object | null;
    const set = d?.set;
    if (d === undefined || set === undefined || d.get === undefined) continue;
    Object.defineProperty(proto, 'depth', {
      configurable: true,
      get: d.get,
      set(this: { _depth?: number }, v: number) {
        if (this._depth !== v) set.call(this, v);
      },
    });
  }
}
skipUnchangedDepth();

/**
 * Raw sprite sheets and landscape files are only read as images to bake from (gba/art.ts, gba/world.ts), never drawn.
 * Phaser uploads every image it loads to the GPU at once, and the scene then dropped that copy (dropGpuCopy): a strip
 * tile or a sheet arriving mid-throw cost a 20 ms upload at 6x for nothing (perf5). Their sources now skip the upload.
 */
function skipRawUploads(): void {
  const proto = Phaser.Textures.TextureSource.prototype as unknown as { init(game: Phaser.Game): void };
  const init = proto.init;
  proto.init = function (this: { texture: { key: string } | null; glTexture: unknown }, game: Phaser.Game): void {
    const key = this.texture?.key ?? '';
    if (key.startsWith('gbaraw:') || key.startsWith('landraw:')) {
      this.glTexture = null;
      return;
    }
    init.call(this, game);
  };
}
skipRawUploads();

/**
 * The first view's images start downloading now, while the rest of this script runs (the local api's init, the
 * Phaser boot); the scene's loader then finds them in the page's memory cache. Phaser loads images as image
 * elements (game config below), so these requests are the same ones, never a second download. The references
 * are dropped after 30 s, long after the loader took the images over.
 */
const early: HTMLImageElement[] = [...gbaPreloadFiles(firstFliers(todayUtc(), window.location.search)), ...worldPreloadFiles(todayUtc())].map(([, url]) => {
  const img = new Image();
  img.src = url;
  return img;
});
setTimeout(() => (early.length = 0), 30000);

/**
 * The patched glyphs (digits, B, C, c, G, Z: MoeDigits faces in game.css, by unicode-range) and Pixelify itself load
 * only when some text asks for them. Canvas text drawn before its face loaded keeps the fallback glyph for good. All
 * three weights are asked for now (Pixelify is also preloaded by the page head, vite.config.ts), and Phaser boots once
 * they are in, or after GLYPH_WAIT_MS at most: on a slow link the first frame does not wait for them. Fonts that come
 * after the boot redraw every canvas text once (redrawTexts); the signs bake again on their own (signs.ts fontReady).
 */
const GLYPH_WAIT_MS = 600;
let glyphsIn = false;
const glyphs = Promise.all(
  [400, 600, 700].map((w) => (typeof document.fonts?.load === 'function' ? document.fonts.load(`${w} 16px "Pixelify Sans"`, 'BCGZc0123456789 Aa') : Promise.resolve([])))
)
  .catch(() => [])
  .then(() => {
    glyphsIn = true;
  });
const glyphsReady = Promise.race([glyphs, new Promise((r) => setTimeout(r, GLYPH_WAIT_MS))]);

/** Every Text in the running scenes draws again with the fonts now in (one pass, after a late font load). */
function redrawTexts(game: Phaser.Game): void {
  const visit = (list: readonly Phaser.GameObjects.GameObject[]): void => {
    for (const o of list) {
      if (o instanceof Phaser.GameObjects.Text) o.updateText();
      else if (o instanceof Phaser.GameObjects.Container) visit(o.list);
    }
  };
  for (const scene of game.scene.getScenes(true)) visit(scene.children.list);
}

// init starts at once, before Phaser boots, so it runs while the art loads.
const session = createGameSession();
provideSession(session, session.start());
performance.mark('moe:session');

/**
 * The canvas runs at device pixels and is shown at CSS size, so shapes and
 * text stay sharp on high-density phone screens.
 */
function start(): void {
  const parent = document.getElementById('game-container');
  if (parent === null) throw new Error('missing #game-container');
  const dpr = renderDpr();
  const size = () => ({
    w: Math.round(parent.clientWidth * dpr),
    h: Math.round(parent.clientHeight * dpr),
  });
  const { w, h } = size();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    // The first zone's sky, as the page's first paint: no cream flash between the loader and the first frame.
    backgroundColor: '#5584e0',
    // Images load as image elements, not XHR plus a blob URL: no second copy of each file, and the early requests
    // above are reused.
    loader: { imageLoadType: 'HTMLImageElement' },
    // The game synthesises its own sound (audio/sfx.ts): Phaser's sound manager made an AudioContext at boot that
    // nothing used (160 ms of the load at 4x; perf5).
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.NONE, width: w, height: h, zoom: 1 / dpr },
    scene: [GameScene],
  });
  new ResizeObserver(() => {
    const s = size();
    game.scale.resize(s.w, s.h);
  }).observe(parent);
  // The fonts came after the boot cap: once they are in, the texts drawn with a fallback draw again (once).
  if (!glyphsIn) void glyphs.then(() => {
    redrawTexts(game);
    performance.mark('moe:fonts-late');
  });
}

// This module loads after the page's entry (game.ts), often after DOMContentLoaded has fired.
const boot = (): void => void glyphsReady.then(start, start);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
