import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { dateLabel, dayNumber } from './src/shared/days';

/**
 * Local stub of GET /api/splash for the splash review. ?data= picks a state:
 * played (default), empty (no answer: the client's fallbacks), logged-out,
 * new-day (no players yet: yesterday's winner shows), slow (answers after the client timeout), error,
 * leader (the viewer leads today), builder (the viewer's bomb launched knights yesterday), no-face (the leader's picture fails: the helmet shows).
 */
function splashApiStub(): Plugin {
  return {
    name: 'splash-api-stub',
    configureServer(server) {
      server.middlewares.use('/api/splash', (req, res) => {
        const q = new URL(req.url ?? '', 'http://x').searchParams;
        const day = q.get('day') ?? new Date().toISOString().slice(0, 10);
        const state = q.get('data') ?? 'played';
        const base = { day, dayNumber: dayNumber(day), dateLabel: dateLabel(day) };
        // A same-origin stand-in for the leader's snoovatar; the server only sends Reddit image hosts.
        // The leader changes with the day (REVIEW-11: the same name and number on all four days read as fake).
        const LEADERS = ['CatapultCarla', 'SirFlingsALot', 'moat_goblin', 'TrebuchetTina', 'KnightOwl_42', 'lancelobber', 'pigeon_pilot'];
        const pick = (d: string, add: number): { name: string; distance: number; avatarUrl: string } => {
          const n = Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000) + add;
          const i = ((n % LEADERS.length) + LEADERS.length) % LEADERS.length;
          return { name: `u/${LEADERS[i] ?? 'CatapultCarla'}`, distance: Math.round(9000 + ((n * 7919) % 6000)) / 10, avatarUrl: state === 'no-face' ? '/missing-avatar.png' : '/snoo.png' };
        };
        const top = pick(day, 0);
        const yesterday = pick(day, -1);
        const body =
          state === 'leader'
            ? { ...base, username: top.name.slice(2), best: top.distance, streak: 6, top, players: 1382 }
            : state === 'logged-out'
              ? { ...base, top, players: 1382 }
              : state === 'builder'
                ? { ...base, username: 'guest_knight', best: 642.3, streak: 6, top, players: 1382, builder: { today: 312, yesterday: 140, total: 1290 } }
                : state === 'new-day'
                ? { ...base, username: 'guest_knight', streak: 4, players: 0, yesterday }
                : { ...base, username: 'guest_knight', best: 642.3, streak: 6, top, players: 1382 };
        const send = (): void => {
          if (state === 'error' || state === 'empty') {
            res.statusCode = state === 'empty' ? 404 : 500;
            res.end('{}');
            return;
          }
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(body));
        };
        setTimeout(send, state === 'slow' ? 2500 : 60);
      });
    },
  };
}

/**
 * Local grey-box server: serves the client with no Devvit runtime and no
 * login. Open http://localhost:5173/game.html. Sound audition: /sfx.html.
 * Splash: /splash.html.
 */

/**
 * Dev only: a new or removed asset file reaches the import.meta.glob lists. Vite compiles a glob once, so a sprite
 * sheet added while the server runs was missing until a restart ("no sprite sheet ..."). On any add or unlink under
 * assets/, invalidate every module that uses import.meta.glob and reload the page.
 */
function assetGlobRefresh(): Plugin {
  return {
    name: 'asset-glob-refresh',
    apply: 'serve',
    configureServer(server) {
      const root = fileURLToPath(new URL('.', import.meta.url));
      const assets = path.join(root, 'assets');
      const src = path.join(root, 'src', 'client');
      const globUsers = (): string[] => {
        const out: string[] = [];
        const walk = (dir: string): void => {
          for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            const f = path.join(dir, e.name);
            if (e.isDirectory()) walk(f);
            else if (/\.(ts|tsx|js)$/.test(e.name) && !e.name.endsWith('.test.ts') && fs.readFileSync(f, 'utf8').includes('import.meta.glob')) out.push(f);
          }
        };
        walk(src);
        return out;
      };
      server.watcher.add(assets);
      const refresh = (file: string): void => {
        if (!file.startsWith(assets)) return;
        for (const f of globUsers()) for (const m of server.moduleGraph.getModulesByFile(f) ?? []) server.moduleGraph.invalidateModule(m);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', refresh);
      server.watcher.on('unlink', refresh);
    },
  };
}

export default defineConfig({
  root: 'src/client',
  publicDir: '../../public',
  server: { port: 5173, strictPort: true },
  plugins: [splashApiStub(), assetGlobRefresh()],
  resolve: {
    alias: {
      '@devvit/web/client': fileURLToPath(new URL('./src/client/splash/devvit-stub.ts', import.meta.url)),
    },
  },
});
