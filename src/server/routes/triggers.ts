import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import type { TaskResponse } from '@devvit/web/server';
import { utcDay } from '../../shared/days';
import { pinFor, postRecap } from '../core/community';
import { ensureFrozen } from '../core/placements';
import { ensureDailyPost } from '../core/posts';
import type { Deps } from '../core/ports';

/** onAppInstall: the first daily post, so a new install has something to play. */
export function createTriggers(deps: Deps): Hono {
  const triggers = new Hono();

  triggers.post('/on-app-install', async (c) => {
    const ctx = deps.context();
    try {
      if (ctx.subredditName === undefined) throw new Error('no subreddit in context');
      const day = utcDay(deps.now());
      const r = await ensureDailyPost(deps, day, ctx.subredditName);
      deps.log.info(`install: daily post ${r.status}`);
      await pinFor(deps, day, r);
      return c.json<TriggerResponse>({}, 200);
    } catch (e) {
      deps.log.error('install: daily post failed', e);
      return c.json<TriggerResponse>({}, 400);
    }
  });

  /** onAppUpgrade: remove the old shared-throw replay posts once (the subreddit holds only daily posts). */
  triggers.post('/on-app-upgrade', async (c) => {
    const ctx = deps.context();
    try {
      if (ctx.subredditName === undefined) throw new Error('no subreddit in context');
      const n = await deps.reddit.removeReplayPosts(ctx.subredditName);
      deps.log.info(`upgrade: removed ${n} replay posts`);
    } catch (e) {
      deps.log.error('upgrade: removing replay posts failed', e);
    }
    return c.json<TriggerResponse>({}, 200);
  });

  return triggers;
}

/** Scheduler tasks (devvit.json `scheduler.tasks`). */
export function createScheduler(deps: Deps): Hono {
  const scheduler = new Hono();

  /** Cron shortly after 00:00 UTC: freeze the day's player objects, then the day's post. Safe to run twice. */
  scheduler.post('/daily-post', async (c) => {
    const ctx = deps.context();
    try {
      // The first init of the day freezes too; whichever comes first wins (ensureFrozen writes once). The crew's bombs
      // for a day nobody placed for are frozen with the post (ensureDailyPost).
      await ensureFrozen(deps, utcDay(deps.now()));
    } catch (e) {
      deps.log.error('scheduler: freezing placements failed', e);
    }
    try {
      if (ctx.subredditName === undefined) throw new Error('no subreddit in context');
      const day = utcDay(deps.now());
      const r = await ensureDailyPost(deps, day, ctx.subredditName);
      deps.log.info(`scheduler: daily post ${r.status}`);
      await pinFor(deps, day, r);
      return c.json<TaskResponse>({}, 200);
    } catch (e) {
      deps.log.error('scheduler: daily post failed', e);
      return c.json<TaskResponse>({}, 500);
    }
  });

  /** Cron shortly before 00:00 UTC: the app's recap comment on the day's post. Once per day; skipped when nobody played. */
  scheduler.post('/daily-recap', async (c) => {
    try {
      const r = await postRecap(deps, utcDay(deps.now()));
      deps.log.info(`scheduler: daily recap ${r}`);
      return c.json<TaskResponse>({}, 200);
    } catch (e) {
      deps.log.error('scheduler: daily recap failed', e);
      return c.json<TaskResponse>({}, 500);
    }
  });

  return scheduler;
}

