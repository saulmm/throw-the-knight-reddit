/**
 * The scene's side of the API session (api/session.ts): the start state from
 * init, the scored throws sent after they land with the server's numbers as
 * the truth, the other players' flags, and the quiet notes. The scene never
 * calls fetch or the API itself.
 */
import { sameRecord } from '../../shared/api';
import { dayNumber } from '../../shared/days';
import type { ThrowRecord } from '../../shared/sim/types';
import { WARDROBE_ON, type WardrobeView } from '../../shared/wardrobe';
import { serverTruth, type GameSession, type OtherFlag, type SceneStart, type SubmitOutcome } from '../api/session';
import { storeBest } from './shared';
import type { GameScene } from './GameScene';

/** What the scene knows from the API beyond its own replay. */
export type NetState = {
  start: SceneStart | null;
  rank: number | null;
  players: number;
  streak: number;
  /** Other players' best throws, for flags with name tags. */
  others: OtherFlag[];
  /** Yesterday's top three, for faded "yesterday" signs while today is quiet (signs.ts). */
  ghosts: OtherFlag[];
  /** Name tag by placed object id. */
  nameTags: Map<string, string>;
  builder: SceneStart['builder'];
  /** The session gives these; false until init answers. */
  commented: boolean;
  shared: boolean;
  /** Joined the subreddit from the game; hides the Join button. */
  subscribed: boolean;
  /** Set the score flair before: the link says "Update my flair". */
  flairSet: boolean;
  shapedBy: SceneStart['shapedBy'];
  /** The player's cosmetics as the API last gave them (null before init answers). */
  wardrobe: WardrobeView | null;
  /** Items unlocked since the wardrobe was last opened: the "new!" badge. */
  unseen: string[];
  /** Items the last throw unlocked: the result card's toast. */
  lastUnlocked: string[];
};

export function emptyNet(): NetState {
  return { start: null, rank: null, players: 0, streak: 0, others: [], ghosts: [], nameTags: new Map(), builder: null, commented: false, shared: false, subscribed: false, flairSet: false, shapedBy: null, wardrobe: null, unseen: [], lastUnlocked: [] };
}

let session: GameSession | null = null;
let ready: Promise<SceneStart> | null = null;

/** game.ts hands over the session and its start, begun before Phaser boots so init runs while the art loads. */
export function provideSession(s: GameSession, start: Promise<SceneStart>): void {
  session = s;
  ready = start;
}

export function gameSession(): GameSession | null {
  return session;
}

/** The day's number as the post title shows it: the server's count (from its stored first day), else the shared rule. */
export function dayNo(gs: GameScene, day: string): number {
  const init = gs.net.start?.init;
  return init !== undefined && init.day === day ? init.dayNumber : dayNumber(day);
}

export function sessionStart(): Promise<SceneStart> | null {
  return ready;
}

export function netFromStart(start: SceneStart): NetState {
  return {
    start,
    // A rank means something only among all players: the local fake's "1 of 1" is not shown.
    rank: start.source === 'server' ? start.rank : null,
    players: start.players,
    streak: start.streak,
    others: [],
    ghosts: [],
    nameTags: start.nameTags,
    builder: start.builder,
    commented: start.init.commented,
    shared: start.init.shared,
    subscribed: start.subscribed,
    flairSet: start.flairSet,
    shapedBy: start.shapedBy,
    wardrobe: start.init.wardrobe ?? null,
    unseen: [],
    lastUnlocked: [],
  };
}

/** A small note at the top that fades: a refused throw, no connection. Never a dialog. */
export function quietNote(text: string): void {
  const root = document.getElementById('hud');
  if (root === null) return;
  root.querySelector('.net-note')?.remove();
  const n = document.createElement('div');
  n.className = 'net-note';
  n.textContent = text;
  root.append(n);
  setTimeout(() => n.classList.add('net-out'), 3200);
  setTimeout(() => n.remove(), 3700);
}

/** Applies one answer to the scene. Late answers (after a reset) find no throw and change nothing. */
export function applyOutcome(gs: GameScene, record: ThrowRecord, out: SubmitOutcome): void {
  if (out.kind !== 'ok') {
    quietNote(out.note);
    return;
  }
  const r = out.response;
  const i = gs.day.scored.findIndex((t) => sameRecord(t.record, record));
  if (i >= 0) {
    const local = gs.distances[i];
    if (local !== undefined) {
      const truth = serverTruth(local, r);
      if (truth.mismatch) {
        if (import.meta.env.DEV) console.warn(`server distance ${truth.distance} m differs from the local replay ${local} m`);
        gs.distances[i] = truth.distance;
      }
    }
  }
  gs.net.players = r.players;
  gs.net.streak = r.streak;
  takeWardrobe(gs, r.wardrobe, r.unlocked);
  if (out.server) gs.net.rank = r.rank;
  storeBest(gs.field.day, r.best);
  for (const m of r.missions.missions) if (m.done) gs.missionDone.add(m.kind);
  if (r.missions.crown && !gs.day.crowned) {
    gs.day.crowned = true;
    gs.day.save();
  }
  gs.bus.emit('netResult', { rank: out.server ? r.rank : null, players: r.players, streak: r.streak, isNewBest: r.isNewBest, best: r.best });
  if (out.server) void refreshFlags(gs);
}

/** A wardrobe answer: keep the state, collect what it unlocked (the badge and the result card's toast). */
export function takeWardrobe(gs: GameScene, w: WardrobeView | undefined, unlocked: readonly string[] | undefined): void {
  if (w !== undefined) gs.net.wardrobe = w;
  if (unlocked === undefined || unlocked.length === 0) return;
  gs.net.lastUnlocked = [...gs.net.lastUnlocked, ...unlocked];
  gs.net.unseen = [...new Set([...gs.net.unseen, ...unlocked])];
  gs.bus.emit('unlocked', { ids: [...unlocked] });
}

/** Counts a practice throw for the wardrobe (stars and totals); demos never go. */
export function sendPractice(gs: GameScene, record: ThrowRecord): void {
  const s = session;
  if (s === null || gs.demo !== null || !WARDROBE_ON) return;
  void s.practice(record).then((r) => {
    if (r !== null) takeWardrobe(gs, r.wardrobe, r.unlocked);
  });
}

/** Sends a scored throw after it lands; practice and demos never go. */
export function sendScored(gs: GameScene, record: ThrowRecord): void {
  const s = session;
  if (s === null || gs.demo !== null) return;
  // In a task of its own, off the stop frame (perf3: the local stand-in server replays the throw in the page).
  window.setTimeout(() => void s.submit(record).then((out) => applyOutcome(gs, record, out)), 0);
}

/** Sends, in order, the day's records that the server lacks (a lost answer, play before a login). */
export async function sendPending(gs: GameScene, records: readonly ThrowRecord[]): Promise<void> {
  const s = session;
  if (s === null) return;
  for (const r of records) applyOutcome(gs, r, await s.submit(r));
}

/** The other players' flags: once after init and after each scored throw. */
export async function refreshFlags(gs: GameScene): Promise<void> {
  const s = session;
  if (s === null || gs.demo !== null) return;
  // Local review only: ?flags=sample shows other players' signs (signs.ts): the top 3 with the close pair of ranks 2
  // and 3, two near the catapult for the aim screen, a long name, and pictures next to helmets.
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('flags') === 'sample') {
    gs.net.others = [
      { name: 'sample_carla', distance: 412.6, flier: 'heavy', rank: 1, avatarUrl: '/snoo.png' },
      { name: 'sample_dan', distance: 286.2, flier: 'light', rank: 2 },
      { name: 'eve_throws', distance: 283.9, flier: 'heavy', rank: 3, avatarUrl: '/snoo.png' },
      { name: 'Hal_of_the_North_77', distance: 140.4, flier: 'light', rank: 8 },
      { name: 'gus', distance: 152.1, flier: 'heavy', rank: 9, avatarUrl: '/snoo.png' },
      { name: 'sample_fox', distance: 64.3, flier: 'light', rank: 11 },
      { name: 'ivy_k', distance: 12.4, flier: 'heavy', rank: 14, avatarUrl: '/snoo.png' },
    ];
    return;
  }
  gs.net.others = await s.flags();
  // Yesterday's top three, asked once per page: they do not change today.
  ghostsAsk ??= s.yesterdayTop(gs.field.day);
  gs.net.ghosts = await ghostsAsk;
}

let ghostsAsk: Promise<OtherFlag[]> | null = null;
