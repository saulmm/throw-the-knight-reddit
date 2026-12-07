/**
 * The real platform behind the ports: Devvit's redis, reddit, context and
 * Journeys telemetry. Each Reddit call sits in one small function so that a
 * call that behaves differently on real Reddit is fixed in one place.
 * docs/server.md lists which of these are not verified against real Reddit.
 */
import { telemetry } from '@devvit/analytics/server/reddit';
import { context, reddit, redis } from '@devvit/web/server';
import type { Deps, RedditPort, RequestContext, TelemetryPort } from './ports';

type T3 = `t3_${string}`;

function asT3(id: string): T3 {
  if (!id.startsWith('t3_')) throw new Error(`not a post id: ${id}`);
  return id as T3;
}

export const devvitReddit: RedditPort = {
  async submitDailyPost({ subredditName, title, postData, fallback }) {
    const post = await reddit.submitCustomPost({ subredditName, title, postData, entry: 'default', textFallback: { text: fallback } });
    return { id: post.id, url: post.url };
  },

  /**
   * Not verified: runAs 'USER' needs `permissions.reddit.asUser: ["SUBMIT_COMMENT"]` and Reddit's approval.
   * The Devvit rules ask score comments to be replies to one stickied comment, so the call replies to the
   * app's pinned comment when there is one.
   */
  async submitUserComment({ postId, text, replyTo }) {
    const id = replyTo !== undefined && replyTo.startsWith('t1_') ? (replyTo as `t1_${string}`) : asT3(postId);
    const c = await reddit.submitComment({ id, text, runAs: 'USER' });
    return { id: c.id };
  },

  /** Verified from the types and docs only: submitComment runs as the app by default; Comment.distinguish(true) pins it (needs mod rights). */
  async submitAppComment({ postId, text, sticky }) {
    const c = await reddit.submitComment({ id: asT3(postId), text, runAs: 'APP' });
    if (sticky) {
      try {
        await c.distinguish(true);
      } catch (e) {
        console.info('app comment not pinned', e);
      }
    }
    return { id: c.id };
  },

  /** From the types and the docs FAQ: reddit.getSnoovatarUrl(username). */
  async snoovatarUrl(username) {
    return reddit.getSnoovatarUrl(username);
  },

  /**
   * Not verified against real Reddit: subscribeToCurrentSubreddit runs as the user when
   * `permissions.reddit.asUser` has SUBSCRIBE_TO_SUBREDDIT and the app is approved. In playtest it runs as the app account.
   */
  async subscribeUser() {
    await reddit.subscribeToCurrentSubreddit();
  },

  /** Not verified: a post in the user's name needs userGeneratedContent (RedditClient.submitCustomPost docs). */
  async submitReplayPost({ subredditName, title, postData, fallback }) {
    const post = await reddit.submitCustomPost({
      subredditName,
      title,
      postData,
      entry: 'default',
      runAs: 'USER',
      userGeneratedContent: { text: title },
      textFallback: { text: fallback },
    });
    return { id: post.id, url: post.url };
  },

  /**
   * The subreddit holds only daily posts (user, 2026-11-23): remove the old shared-throw posts. A replay post has the
   * fixed title "... Watch it, then beat it!" and post data kind 'replay'; both must match. Not verified on real Reddit:
   * the app account needs moderator rights to remove a post a player made.
   */
  async removeReplayPosts(subredditName) {
    const posts = await reddit.getNewPosts({ subredditName, limit: 1000, pageSize: 100 }).all();
    let n = 0;
    for (const p of posts) {
      if (!p.title.endsWith('Watch it, then beat it!')) continue;
      const pd = await p.getPostData().catch(() => undefined);
      if ((pd as { kind?: unknown } | undefined)?.kind !== 'replay') continue;
      await p.remove();
      n++;
    }
    return n;
  },

  /** Not verified: the app account probably needs moderator rights with flair permission in the subreddit. */
  async setUserFlair({ subredditName, username, text }) {
    await reddit.setUserFlair({ subredditName, username, text });
  },

  async userIdByName(username) {
    const user = await reddit.getUserByUsername(username);
    return user?.id;
  },
};

let deniedLogged = false;

/** A denied receipt (app not allowlisted yet, playtest) is expected; log it once, quietly. */
function noteReceipt(receipt: { status: string; message: string }): void {
  if (receipt.status === 'JOURNEY_RECEIPT_VALID') return;
  if (!deniedLogged) {
    deniedLogged = true;
    console.info(`journeys: ${receipt.status}: ${receipt.message}`);
  }
}

export const devvitTelemetry: TelemetryPort = {
  async startJourney() {
    try {
      const r = await telemetry.startJourney();
      noteReceipt(r.receipt);
      return r.journeyId === '' ? null : r.journeyId;
    } catch (e) {
      console.info('journeys: start failed', e);
      return null;
    }
  },
  async progress(journeyId, progress, action) {
    try {
      noteReceipt((await telemetry.journeyProgress({ journeyId, progress, action })).receipt);
    } catch (e) {
      console.info('journeys: progress failed', e);
    }
  },
  async end(journeyId, score) {
    try {
      noteReceipt((await telemetry.endJourney({ journeyId, complete: true, game: { win: true, score } })).receipt);
    } catch (e) {
      console.info('journeys: end failed', e);
    }
  },
  async appReady() {
    try {
      noteReceipt((await telemetry.appReady()).receipt);
    } catch (e) {
      console.info('journeys: app ready failed', e);
    }
  },
};

function devvitContext(): RequestContext {
  return {
    userId: context.userId,
    username: context.username,
    postId: context.postId,
    postData: context.postData,
    subredditName: context.subredditName,
  };
}

export function devvitDeps(): Deps {
  return {
    redis,
    reddit: devvitReddit,
    telemetry: devvitTelemetry,
    context: devvitContext,
    now: () => new Date(),
    log: console,
  };
}
