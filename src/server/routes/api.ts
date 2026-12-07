import { Hono } from 'hono';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import {
  clientAppReady,
  clientJourneyEnd,
  clientJourneyStart,
  comment,
  fail,
  init,
  leaderboard,
  postInfo,
  replay,
  share,
  splash,
  submitThrow,
} from '../core/game';
import {
  builders,
  deletePlacement,
  getPlacement,
  putPlacement,
  reportPlacement,
  thankPlacement,
} from '../core/placements';
import { setScoreFlair, subscribe } from '../core/community';
import { buy, chest, practice, wear } from '../core/wardrobe';
import type { Reply } from '../core/game';
import type { Deps } from '../core/ports';

/** Request bodies are small: a record with 60 inputs is under 2 KB. */
const MAX_BODY_BYTES = 8 * 1024;

function send<T>(c: Context, r: Reply<T>): Response {
  return c.json(r.body, r.status as ContentfulStatusCode);
}

/** Reads a JSON body. An empty body is undefined; anything malformed or too large is an error. */
async function readJson(
  c: Context
): Promise<{ ok: true; value: unknown } | { ok: false }> {
  const text = await c.req.text();
  if (text.length > MAX_BODY_BYTES) return { ok: false };
  if (text.trim() === '') return { ok: true, value: undefined };
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

/** The client API under /api. Every handler catches its own errors and answers JSON. */
export function createApi(deps: Deps): Hono {
  const api = new Hono();

  api.onError((err, c) => {
    deps.log.error(`api error on ${c.req.path}`, err);
    return send(c, fail(500, 'server', 'server error'));
  });

  api.get('/init', async (c) => send(c, await init(deps)));

  api.post('/throw', async (c) => {
    const body = await readJson(c);
    if (!body.ok) return send(c, fail(400, 'bad_request', 'body is not JSON'));
    return send(c, await submitThrow(deps, body.value));
  });

  api.get('/leaderboard', async (c) =>
    send(c, await leaderboard(deps, c.req.query('day')))
  );

  api.get('/splash', async (c) => send(c, await splash(deps)));

  api.post('/comment', async (c) => send(c, await comment(deps)));

  api.post('/share', async (c) => {
    const body = await readJson(c);
    if (!body.ok) return send(c, fail(400, 'bad_request', 'body is not JSON'));
    return send(c, await share(deps, body.value));
  });

  api.get('/replay', async (c) => send(c, await replay(deps)));

  api.get('/placement', async (c) => send(c, await getPlacement(deps)));

  api.post('/placement', async (c) => {
    const body = await readJson(c);
    if (!body.ok) return send(c, fail(400, 'bad_request', 'body is not JSON'));
    return send(c, await putPlacement(deps, body.value));
  });

  api.delete('/placement', async (c) =>
    send(c, await deletePlacement(deps, c.req.query('day')))
  );

  api.post('/placement/report', async (c) => {
    const body = await readJson(c);
    if (!body.ok) return send(c, fail(400, 'bad_request', 'body is not JSON'));
    return send(c, await reportPlacement(deps, body.value));
  });

  // A fixed "Thanks!" to the owner of a placed object that launched the player: only on their tap.
  api.post('/thanks', async (c) => {
    const body = await readJson(c);
    if (!body.ok) return send(c, fail(400, 'bad_request', 'body is not JSON'));
    return send(c, await thankPlacement(deps, body.value));
  });

  api.get('/builders', async (c) => {
    const day = c.req.query('day');
    return send(
      c,
      await builders(
        deps,
        day === undefined || day === ''
          ? postInfo(deps.context(), deps.now()).day
          : day
      )
    );
  });

  // Join and score flair: each only on the player's own tap on the result card (Devvit user action rules).
  api.post('/subscribe', async (c) => send(c, await subscribe(deps)));

  // Cosmetics: practice throws count for stars and unlocks; buy, wear, and the daily crown chest.
  const withBody =
    <T>(run: (body: unknown) => Promise<Reply<T>>) =>
    async (c: Context): Promise<Response> => {
      const body = await readJson(c);
      if (!body.ok)
        return send(c, fail(400, 'bad_request', 'body is not JSON'));
      return send(c, await run(body.value));
    };
  api.post(
    '/practice',
    withBody((b) => practice(deps, b))
  );
  api.post(
    '/wardrobe/buy',
    withBody((b) => buy(deps, b))
  );
  api.post(
    '/wardrobe/equip',
    withBody((b) => wear(deps, b))
  );
  api.post('/wardrobe/chest', async (c) => send(c, await chest(deps)));
  api.post('/flair', async (c) => send(c, await setScoreFlair(deps)));

  // Journeys from the client (@devvit/analytics/client/reddit posts here). Telemetry never fails a request.
  api.post('/telemetry/journey/app-ready', async (c) =>
    c.json(await clientAppReady(deps))
  );
  api.post('/telemetry/journey/start', async (c) =>
    c.json(await clientJourneyStart(deps))
  );
  api.post('/telemetry/journey/end', async (c) =>
    c.json(await clientJourneyEnd(deps))
  );

  // Client errors (2026-11-16): the game reports its own uncaught errors so they reach the server log.
  api.post('/client-error', async (c) => {
    const body = await readJson(c);
    const text = body.ok
      ? JSON.stringify(body.value).slice(0, 2000)
      : 'unreadable';
    console.error(`[client-error] ${text}`);
    return c.json({ ok: true });
  });

  return api;
}
