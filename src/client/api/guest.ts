/**
 * The API for a logged-out player inside Reddit. The player plays fully, but
 * nothing is stored on the server: their throws stay in the local fake. The
 * shared, read-only facts come from the server: the post's day, the day's
 * frozen player objects (so the field is the same as everyone's), the top
 * throws, and the replay of a shared-throw post. When the server does not
 * answer, the guest falls back to the local fake with no sample objects.
 */
import type { GameApi, InitResponse, LeaderboardResponse, PublicPlacement, ReplayResponse } from '../../shared/api';
import type { ThrowRecord } from '../../shared/sim/types';
import { ApiError } from './client';
import { createLocalApi, type LocalApiOptions } from './local';

export function createGuestApi(remote: GameApi, localOpts: LocalApiOptions = {}): GameApi & { throwsOf(day: string): ThrowRecord[] } {
  /** The frozen list of each day, as the server gave it; a day the server did not answer has none. */
  const frozen = new Map<string, readonly PublicPlacement[]>();
  /** The post's day: the post data's until init answers, then the server's. */
  let postDay = localOpts.day;
  const localFor = (day: string | undefined): ReturnType<typeof createLocalApi> =>
    createLocalApi({ ...localOpts, ...(day !== undefined ? { day } : {}), placementsOf: (d) => frozen.get(d) ?? [] });
  const local = localFor(postDay);
  const loggedOut = (what: string): Promise<never> => Promise.reject(new ApiError('http', `log in to ${what}`, 401, 'logged_out'));

  return {
    ...local,

    async init(): Promise<InitResponse> {
      const server = await remote.init();
      frozen.set(server.day, server.placements);
      postDay = server.day;
      // The local fake answers for the server's day: the player's own throws, best, streak, and missions on this device.
      const mine = await localFor(postDay).init();
      const out: InitResponse = {
        ...server,
        user: { loggedIn: false },
        throws: mine.throws,
        throwsLeft: mine.throwsLeft,
        best: mine.best,
        streak: mine.streak,
        missions: mine.missions,
        commented: false,
        shared: false,
      };
      delete out.rank;
      delete out.builder;
      delete out.subscribed;
      delete out.flairSet;
      if (mine.yesterdayBest !== undefined) out.yesterdayBest = mine.yesterdayBest;
      else delete out.yesterdayBest;
      if (mine.personalBest !== undefined) out.personalBest = mine.personalBest;
      else delete out.personalBest;
      return out;
    },

    // The local fake checks the record's day against the post's day and replays it on the server's field.
    submitThrow: (record) => localFor(postDay).submitThrow(record),

    async leaderboard(day?: string): Promise<LeaderboardResponse> {
      const board = await remote.leaderboard(day);
      if (board.placements !== undefined) frozen.set(board.day, board.placements);
      return board;
    },

    splash: () => remote.splash(),
    replay: async (): Promise<ReplayResponse> => {
      const r = await remote.replay();
      if (r.placements !== undefined) frozen.set(r.day, r.placements);
      return r;
    },
    comment: () => loggedOut('comment'),
    share: () => loggedOut('share'),
    placement: () => loggedOut('place objects'),
    place: () => loggedOut('place objects'),
    removePlacement: () => loggedOut('place objects'),
    report: () => loggedOut('report'),
    thank: () => loggedOut('say thanks'),
    subscribe: () => loggedOut('join'),
    setFlair: () => loggedOut('set flair'),
  };
}
