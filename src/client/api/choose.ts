/**
 * The one place that decides which GameApi the game uses. Pure: the caller
 * passes the Devvit client context (`context` from '@devvit/web/client', which
 * is `globalThis.devvit?.context`: undefined outside a Reddit web view).
 *
 * - Inside Reddit (the context has a postId) and logged in: the HTTP client.
 * - Inside Reddit and logged out: the guest API. It reads the post's day, the
 *   frozen field, and the leaderboard from the server, and keeps the player's
 *   throws on the device. Nothing is stored on the server (CLAUDE.md, Reddit
 *   platform facts).
 * - Anywhere else (npm run dev:local, tests): the local fake.
 */
import type { GameApi, ReplayResponse } from '../../shared/api';
import { postLinkOf } from '../shareCard';
import { createApiClient } from './client';
import { createGuestApi } from './guest';
import { createLocalApi, type KeyValueStore } from './local';

/** The part of the Devvit client context this module reads. */
export type DevvitContextLike = {
  postId?: string | undefined;
  userId?: string | undefined;
  username?: string | undefined;
  postData?: unknown;
  subredditName?: string | undefined;
};

export type ApiMode = 'server' | 'guest' | 'local';

export type ApiChoice = {
  api: GameApi;
  mode: ApiMode;
  /** The game runs in a Reddit post. */
  inReddit: boolean;
  /** The player is logged in to Reddit; comment and share go to the server. */
  loggedIn: boolean;
  /** The post's day from its post data, when the post has one. A hint only: init has the truth. */
  postDay: string | undefined;
  /** The subreddit of the post, for "Join r/<name>"; absent outside Reddit. */
  subreddit?: string;
  /** The daily post's short link, for the Share card; absent outside Reddit and on a replay post. */
  postLink?: string;
};

export type ChooseOptions = {
  fetch?: typeof fetch;
  storage?: KeyValueStore;
  now?: () => Date;
  /** Local dev only: a shared throw for the local fake's replay(). */
  localReplay?: ReplayResponse;
};

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The day in Devvit post data written by this app ({ kind, day }). */
export function postDayOf(postData: unknown): string | undefined {
  if (typeof postData !== 'object' || postData === null) return undefined;
  const d = (postData as { day?: unknown }).day;
  return typeof d === 'string' && DAY_RE.test(d) ? d : undefined;
}

export function chooseApi(ctx: DevvitContextLike | undefined | null, opts: ChooseOptions = {}): ApiChoice {
  const choice = pickApi(ctx, opts);
  const sub = ctx?.subredditName;
  const withSub = typeof sub === 'string' && sub !== '' ? { ...choice, subreddit: sub } : choice;
  const kind = typeof ctx?.postData === 'object' && ctx.postData !== null ? (ctx.postData as { kind?: unknown }).kind : undefined;
  const link = choice.inReddit && kind !== 'replay' ? postLinkOf(ctx?.postId) : undefined;
  return link !== undefined ? { ...withSub, postLink: link } : withSub;
}

function pickApi(ctx: DevvitContextLike | undefined | null, opts: ChooseOptions): ApiChoice {
  const postDay = postDayOf(ctx?.postData);
  const inReddit = typeof ctx?.postId === 'string' && ctx.postId !== '';
  const localOpts = {
    ...(opts.storage !== undefined ? { storage: opts.storage } : {}),
    ...(opts.now !== undefined ? { now: opts.now } : {}),
    ...(postDay !== undefined ? { day: postDay } : {}),
  };
  if (!inReddit) {
    const api = createLocalApi({ ...localOpts, ...(opts.localReplay !== undefined ? { replay: opts.localReplay } : {}) });
    return { api, mode: 'local', inReddit: false, loggedIn: false, postDay };
  }
  const remote = createApiClient(opts.fetch !== undefined ? { fetch: opts.fetch } : {});
  const loggedIn = typeof ctx?.userId === 'string' && ctx.userId !== '';
  if (loggedIn) return { api: remote, mode: 'server', inReddit: true, loggedIn: true, postDay };
  return { api: createGuestApi(remote, localOpts), mode: 'guest', inReddit: true, loggedIn: false, postDay };
}
