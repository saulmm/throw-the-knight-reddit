/**
 * What the game logic needs from the platform. Production passes Devvit's
 * redis, reddit, telemetry and context (platform.ts); tests pass fakes. The
 * Redis port is the subset of Devvit's RedisClient that the server uses:
 * strings, hashes, sorted sets, bitfields and WATCH/MULTI transactions.
 * No lists, no sets, no hMGet.
 */

export type ZMember = { member: string; score: number };

export type ZRangeOptions = {
  reverse?: boolean;
  by: 'score' | 'lex' | 'rank';
  limit?: { offset: number; count: number };
};

export interface RedisTx {
  multi(): Promise<void>;
  exec(): Promise<unknown[] | null>;
  discard(): Promise<void>;
  unwatch(): Promise<unknown>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<unknown>;
  zAdd(key: string, ...members: ZMember[]): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export interface RedisPort {
  get(key: string): Promise<string | undefined>;
  getBuffer(key: string): Promise<Buffer | undefined>;
  set(key: string, value: string): Promise<string>;
  del(...keys: string[]): Promise<void>;
  expire(key: string, seconds: number): Promise<void>;
  incrBy(key: string, value: number): Promise<number>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<number>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hDel(key: string, fields: string[]): Promise<number>;
  hKeys(key: string): Promise<string[]>;
  hIncrBy(key: string, field: string, value: number): Promise<number>;
  zAdd(key: string, ...members: ZMember[]): Promise<number>;
  zRem(key: string, members: string[]): Promise<number>;
  zScore(key: string, member: string): Promise<number | undefined>;
  zRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  zRange(key: string, start: number | string, stop: number | string, options?: ZRangeOptions): Promise<ZMember[]>;
  bitfield(key: string, ...cmds: ['set', 'u1', number, number]): Promise<number[]>;
  watch(...keys: string[]): Promise<RedisTx>;
}

/** The Reddit calls, each behind one small function in platform.ts. */
export interface RedditPort {
  /** A daily post by the app account, opening the inline splash. */
  submitDailyPost(opts: { subredditName: string; title: string; postData: Record<string, string>; fallback: string }): Promise<{ id: string; url: string }>;
  /** A comment in the player's name on a post, or a reply to `replyTo` (a t1_ comment ID, the app's pinned comment). */
  submitUserComment(opts: { postId: string; text: string; replyTo?: string }): Promise<{ id: string }>;
  /** A comment by the app account on a post; `sticky` also pins it to the top. */
  submitAppComment(opts: { postId: string; text: string; sticky: boolean }): Promise<{ id: string }>;
  /** The snoovatar image URL of a username; undefined when the user has none. */
  snoovatarUrl(username: string): Promise<string | undefined>;
  /** Subscribes the calling user to the current subreddit. */
  subscribeUser(): Promise<void>;
  /** A replay post in the player's name. */
  submitReplayPost(opts: {
    subredditName: string;
    title: string;
    postData: Record<string, string | number>;
    fallback: string;
  }): Promise<{ id: string; url: string }>;
  setUserFlair(opts: { subredditName: string; username: string; text: string }): Promise<void>;
  /** Removes (as moderator) every shared-throw replay post in the subreddit; returns how many it removed. */
  removeReplayPosts(subredditName: string): Promise<number>;
  /** The t2_ id of a username, for the moderator delete form. */
  userIdByName(username: string): Promise<string | undefined>;
}

/** Devvit Journeys from the server. Never throws; a denied receipt is logged quietly. */
export interface TelemetryPort {
  startJourney(): Promise<string | null>;
  progress(journeyId: string, progress: number, action: string): Promise<void>;
  end(journeyId: string, score: number): Promise<void>;
  /** App.Ready from the client's first interactive frame (POST /api/telemetry/journey/app-ready). */
  appReady(): Promise<void>;
}

/** The per-request context: who calls and from which post. */
export type RequestContext = {
  userId?: string | undefined;
  username?: string | undefined;
  postId?: string | undefined;
  postData?: unknown;
  subredditName?: string | undefined;
};

export type Logger = {
  info(msg: string, ...rest: unknown[]): void;
  warn(msg: string, ...rest: unknown[]): void;
  error(msg: string, ...rest: unknown[]): void;
};

export type Deps = {
  redis: RedisPort;
  reddit: RedditPort;
  telemetry: TelemetryPort;
  context(): RequestContext;
  now(): Date;
  log: Logger;
};
