import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { devvit } from '@devvit/start/vite';
import { deferred, firstViewSheet } from './src/client/gba/sheetRules';
import { allOrders } from './src/shared/sim/zones';

/**
 * The first view's images, asked for by the page itself (docs/perf.md perf5): `<link rel="preload">` for the sheets
 * every day's first aim draws (src/client/gba/sheetRules.ts firstViewSheet) and the Camp's sky, clouds and props.
 * The browser starts them while game.js downloads and runs, instead of after it (gameMain.ts asks for them again, and
 * for the day's own fliers and zones; those requests find the preloaded responses). Low priority, so game.js keeps
 * the bandwidth first.
 */
function preloadFirstView(): Plugin {
  let base = '/';
  return {
    name: 'preload-first-view',
    apply: 'build',
    configResolved(c) {
      base = c.base;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (ctx.bundle !== undefined && ctx.filename.endsWith('splash.html')) {
          // The feed splash (docs/perf.md load3): its one sprite atlas (the logo and the whole picture) starts with
          // the page, not after the script has run.
          const atlas = Object.values(ctx.bundle).find((o) => o.type === 'asset' && (o.originalFileNames ?? []).some((n) => n.replace(/\\/g, '/').endsWith('assets/sprites/splash/atlas.png')));
          return atlas === undefined ? html : html.replace('</head>', `<link rel="preload" as="image" href="${base}${atlas.fileName}">\n  </head>`);
        }
        if (ctx.bundle === undefined || !ctx.filename.endsWith('game.html')) return html;
        type Strip = { tileW: number; parallax: number; originPx: number };
        type Zones = { pxPerM: number; strips: Record<string, Strip>; tiles: string[]; orders: Record<string, Record<string, number[]>>; zones: { id: string; sky: { file: string }; clouds: { file: string }[]; props: { file: string }[] }[] };
        const zones = JSON.parse(fs.readFileSync('assets/landscape/zones.json', 'utf8')) as Zones;
        const camp = zones.zones.find((z) => z.id === 'camp');
        const files = camp === undefined ? [] : [camp.sky.file, ...camp.clouds.map((c) => c.file), ...camp.props.map((p) => p.file)];
        // The strip tiles around the catapult (world.ts HOME_M, -150 to 200 m) that every zone order shares.
        const perOrder = Object.values(zones.orders).map((order) => {
          const here = new Set<string>();
          for (const [kind, sp] of Object.entries(zones.strips)) {
            const tiles = (order[kind] ?? []).map((i) => zones.tiles[i] ?? '');
            const at = (m: number): number => Math.floor((m * zones.pxPerM * sp.parallax + sp.originPx) / sp.tileW);
            for (let i = Math.max(0, at(-150)); i <= Math.min(tiles.length - 1, at(200)); i++) here.add(tiles[i] ?? '');
          }
          return here;
        });
        const home = perOrder.reduce((a, b) => new Set([...a].filter((t) => b.has(t))), perOrder[0] ?? new Set<string>());
        const land = new Set([...files, ...home].filter((f) => f !== '').map((f) => `assets/landscape/${f}`));
        const links: string[] = [];
        // The game's main chunk (game.ts imports it dynamically after starting init and the field worker): asked for
        // by the page at once, so the split adds no round trip.
        const main = Object.values(ctx.bundle).find((o) => o.type === 'chunk' && (o.facadeModuleId ?? '').endsWith('/gameMain.ts'));
        // Phaser's own chunk (game.ts evaluates it before the main chunk, load3).
        const phaser = Object.values(ctx.bundle).find((o) => o.type === 'chunk' && o.moduleIds.some((id) => id.endsWith('/phaserLite.cjs')));
        // And every chunk and stylesheet the main chunk needs: game.ts asks for it only once Phaser has run, so the
        // browser would find these late (one more round trip) without the page asking for them first.
        const chunks = new Set<string>();
        const css = new Set<string>();
        const visit = (name: string): void => {
          const c = ctx.bundle?.[name];
          if (c === undefined || c.type !== 'chunk' || chunks.has(name)) return;
          chunks.add(name);
          for (const f of c.viteMetadata?.importedCss ?? []) css.add(f);
          c.imports.forEach(visit);
        };
        if (phaser !== undefined) visit(phaser.fileName);
        if (main !== undefined) visit(main.fileName);
        // Files the page already names (the entry, its stylesheet) are left out.
        for (const f of [...chunks]) if (html.includes(`"${base}${f}"`)) chunks.delete(f);
        for (const f of [...css]) if (html.includes(`"${base}${f}"`)) css.delete(f);
        const mainLink = [
          ...[...chunks].map((f) => `<link rel="modulepreload" crossorigin href="${base}${f}">\n    `),
          ...[...css].map((f) => `<link rel="preload" as="style" crossorigin href="${base}${f}">\n    `),
        ].join('');
        for (const out of Object.values(ctx.bundle)) {
          if (out.type !== 'asset' || !out.fileName.endsWith('.png')) continue;
          const src = (out.originalFileNames ?? []).map((n) => n.replace(/\\/g, '/'));
          // One file can stand for several sources with the same bytes (knight-balanced is knight-knight).
          const sheets = src.map((n) => /assets\/sprites\/gba\/([^/]+)\.png$/.exec(n)?.[1]).filter((n) => n !== undefined);
          const wanted = sheets.some(firstViewSheet) || src.some((n) => [...land].some((l) => n.endsWith(l)));
          if (wanted) links.push(`<link rel="preload" as="image" fetchpriority="low" href="${base}${out.fileName}">`);
        }
        // The text font (game.css; the patch faces are inlined there as data URLs): asked for with the first view, so
        // the boot's font wait (gameMain.ts GLYPH_WAIT_MS) rarely has to wait.
        const font = Object.values(ctx.bundle).find((o) => o.type === 'asset' && (o.originalFileNames ?? []).some((n) => n.replace(/\\/g, '/').endsWith('assets/fonts/PixelifySans-wght.ttf')));
        const fontLink = font === undefined ? '' : `<link rel="preload" as="font" type="font/ttf" crossorigin href="${base}${font.fileName}">\n    `;
        return html.replace('</head>', `${fontLink}${mainLink}${links.sort().join('\n    ')}\n  </head>`);
      },
    },
  };
}

/**
 * The build ships a trimmed Phaser (src/client/phaserLite.cjs, from Phaser's own sources) in place of the full
 * bundle (docs/perf.md load2). Phaser's sources read build flags as `typeof FLAG`; they get the values Phaser's
 * own dist build uses (webpack.dist.config.js): both renderers and sound on, debug and the optional plugins off.
 */
function phaserLite(): Plugin {
  const lite = fileURLToPath(new URL('./src/client/phaserLite.cjs', import.meta.url));
  const flags: Record<string, string> = {
    WEBGL_RENDERER: 'true',
    CANVAS_RENDERER: 'true',
    FEATURE_SOUND: 'true',
    WEBGL_DEBUG: 'false',
    EXPERIMENTAL: 'false',
    PLUGIN_CAMERA3D: 'false',
    PLUGIN_FBINSTANT: 'false',
  };
  const re = new RegExp(`typeof (${Object.keys(flags).join('|')})\\b`, 'g');
  return {
    name: 'phaser-lite',
    apply: 'build',
    enforce: 'pre',
    resolveId(id) {
      return id === 'phaser' && this.environment.name === 'client' ? lite : null;
    },
    transform(code, id) {
      if (!id.includes('/node_modules/phaser/src/') || !re.test(code)) return null;
      re.lastIndex = 0;
      return { code: code.replace(re, (_, f: string) => flags[f] ?? 'false'), map: null };
    },
  };
}

/**
 * Biomes whose landscape files can load before the first frame: the first two of any day's order (world.ts
 * FIRST_ZONES: the Camp and band A). The other biomes' files load after it (World.loadRest).
 */
const EARLY_BIOMES = new Set(allOrders().flatMap((o) => o.slice(0, 2)));

/**
 * Whether a small image may be inlined in the main script as a data URL (docs/perf.md load3). Never the strip tiles
 * (loaded by URL near the camera; inlined they added about 1 MB of base64 for every order). Never the files that
 * load only after the first frame: the later biomes' clouds, props and landmarks, and the deferred sheets
 * (gba/sheetRules.ts deferred). Inlined, their bytes (about 100 KB gzipped) came with the main script, before the aim.
 */
function inlineOk(file: string): false | undefined {
  const f = file.replace(/\\/g, '/');
  if (/assets\/landscape\/strip-/.test(f)) return false;
  // Skies stay inlined: the World asks for every sky of the day's order at its start (a few KB each).
  const land = /assets\/landscape\/([^/]+)\/(?!sky)[^/]+\.png$/.exec(f)?.[1];
  if (land !== undefined && !EARLY_BIOMES.has(land as never)) return false;
  const sheet = /assets\/sprites\/gba\/([^/]+)\.png$/.exec(f)?.[1];
  if (sheet !== undefined && deferred(sheet)) return false;
  return undefined;
}

export default defineConfig({
  plugins: [
    phaserLite(),
    devvit({
      client: {
        build: {
          chunkSizeWarningLimit: 2000,
          // Small images not needed before the first frame stay files (inlineOk).
          assetsInlineLimit: inlineOk,
        },
      },
    }),
    preloadFirstView(),
  ],
});
