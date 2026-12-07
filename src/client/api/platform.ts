/**
 * The game's session with the real Devvit client: the context, the login
 * prompt, navigation, and Journeys. Only the game page imports this module;
 * the session logic itself (session.ts) is pure and tested without Devvit.
 *
 * How the game knows it runs inside Reddit: '@devvit/web/client' exports
 * `context`, which is `globalThis.devvit?.context`. The Reddit web view sets
 * it, with `postId` always and `userId` when the player is logged in. Under
 * `npm run dev:local` the module is aliased to splash/devvit-stub.ts, whose
 * context has no postId. In a Devvit web view, `fetch('/api/...')` goes to
 * the app's server.
 */
import { context, navigateTo, showLoginPrompt } from '@devvit/web/client';
import { telemetry } from '@devvit/analytics/client/reddit';
import type { ReplayResponse } from '../../shared/api';
import { fieldForDay } from '../../shared/placements';
import { simulate } from '../../shared/sim/sim';
import type { ThrowRecord } from '../../shared/sim/types';
import { readCachedScored } from '../dayStore';
import { chooseApi, type DevvitContextLike } from './choose';
import { createLocalApi } from './local';
import { GameSession, type SessionPlatform } from './session';

/** The stored demos, in the dev server only: a build leaves the 50 KB file out of the main script (docs/perf.md load2). */
const DEV_DEMOS: unknown = import.meta.env.DEV ? await (Object.values(import.meta.glob('../demos.json', { import: 'default' }))[0]?.() ?? {}) : {};

/** Local dev only: ?replay=<demo name> opens watch mode on that stored demo. */
function devReplay(): ReplayResponse | undefined {
  if (!import.meta.env.DEV) return undefined;
  const name = new URLSearchParams(window.location.search).get('replay');
  if (name === null) return undefined;
  const demos = DEV_DEMOS as Record<string, { record: ThrowRecord } | undefined>;
  const record = demos[name]?.record;
  if (record === undefined) return undefined;
  return { day: record.day, record, name: 'sample_ann', distance: simulate(record, fieldForDay(record.day, [])).distance, placements: [] };
}

export function createGameSession(): GameSession {
  const ctx = (context as DevvitContextLike | undefined) ?? undefined;
  const replay = devReplay();
  const choice = chooseApi(ctx, replay !== undefined ? { localReplay: replay } : {});
  const platform: SessionPlatform = {
    showLoginPrompt: () => showLoginPrompt(),
    navigateTo: (url) => navigateTo(url),
  };
  // Journeys go to /api/telemetry on the app's server; only inside Reddit.
  if (choice.inReddit) platform.telemetry = telemetry;
  return new GameSession(choice, {
    platform,
    // The scene's own cache and the logged-out store: throws this device has and the server may not (a lost answer, a login after play).
    cachedThrows: (day) => [...readCachedScored(day), ...createLocalApi({ day }).throwsOf(day)],
    warn: (msg) => {
      if (import.meta.env.DEV) console.warn(msg);
    },
  });
}
