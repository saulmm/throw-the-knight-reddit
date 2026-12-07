/**
 * Ask for BOOST when it would help, on every throw (gameplay review 1, G1-6). Presentation only; never changes the sim.
 *
 * In flight, falling low with a charge left, it checks a few times a second whether the throw as it stands reaches no
 * bomb soon (the runner's forecast) while one push now would (a copy of the live state stepped with a flap). Then a
 * short, small "BOOST!" pops by the button once. At most once per throw; never at the aim, on the first throws (their
 * own "TAP to BOOST!" hint shows then), in the ending (SAVE! takes over, finale.ts), in FRENZY, or on a ride. It stops
 * for the day once the player has boosted on their own NUDGE.selfStop times.
 *
 * Dev: `window.__nudge.state()`.
 */
import { forkSim } from './simFork';
import { step } from '../../shared/sim/sim';
import { TICKS_PER_SECOND } from '../../shared/sim/tuning';
import type { SimEvent } from '../../shared/sim/types';
import type { GameScene } from './GameScene';
import type { ThrowRunner } from './runner';
import { HINT_THROWS } from './shared';
import './boostNudge.css';

export const NUDGE = {
  /** Checks run only under this height over the ground (m), while falling. */
  below: 8,
  /** Seconds between checks. */
  every: 0.2,
  /** How far ahead (sim seconds) a push must reach a bomb, and the plain throw must not. */
  horizon: 2.5,
  /** Own boosts in a day after which the nudge stops for that day. */
  selfStop: 3,
  /** A push this soon (s) after a nudge counts as following it, not as the player's own. */
  follow: 2,
} as const;

/** Events that mean he reached something that sends him on. */
const HITS: ReadonlySet<SimEvent['type']> = new Set(['blast', 'jackpot', 'spring', 'rocketStart', 'cannonIn', 'padBounce', 'clusterPop', 'formStart']);

const KEY = 'moe:selfBoost';

let owner: ThrowRunner | null = null;
let shown = false;
let shownAt = -1e9;
let nextCheck = 0;
let checks = 0;
/** The slowest check so far (ms), for the dev hook. */
let worstMs = 0;
let selfDay = '';
let selfCount = 0;

function readSelf(day: string): number {
  if (selfDay === day) return selfCount;
  selfDay = day;
  selfCount = 0;
  try {
    const [d, n] = (localStorage.getItem(KEY) ?? '').split('|');
    if (d === day) selfCount = Number(n) || 0;
  } catch {
    // No storage: count on this page only.
  }
  return selfCount;
}

/** A push the player made: counts as their own unless it follows a nudge. */
export function nudgeOnPush(gs: GameScene): void {
  if (gs.demo !== null) return;
  if (shown && gs.time.now - shownAt < NUDGE.follow * 1000) return;
  const n = readSelf(gs.field.day) + 1;
  selfCount = n;
  try {
    localStorage.setItem(KEY, `${gs.field.day}|${n}`);
  } catch {
    // No storage: count on this page only.
  }
}

/** Whether the plain throw reaches a bomb within the horizon from now. */
function plainHits(runner: ThrowRunner, horizon: number): boolean {
  const now = runner.state.tick;
  return runner.forecast().events.some((e) => e.tick > now && e.tick <= now + horizon && HITS.has(e.type));
}

/** Whether one push now reaches a bomb within the horizon: a copy of the live state stepped ahead. */
function pushHits(runner: ThrowRunner, horizon: number): boolean {
  const c = forkSim(runner.state);
  step(c, { input: 'flap' });
  if (!c.events.some((e) => e.type === 'tap')) return false;
  for (let i = 0; i < horizon && !c.atRest; i++) {
    if (c.events.some((e) => HITS.has(e.type))) return true;
    step(c, { input: null });
  }
  return c.events.some((e) => HITS.has(e.type));
}

/** Each flight frame (GameScene): maybe check, maybe nudge. */
export function updateNudge(gs: GameScene, runner: ThrowRunner, dt: number): void {
  if (runner !== owner) {
    owner = runner;
    shown = false;
    nextCheck = 0;
  }
  const s = runner.state;
  if (shown || gs.demo !== null || gs.phase.kind !== 'flight' || gs.throwsSeen <= HINT_THROWS) return;
  if (s.charges <= 0 || s.frenzyLeft > 0 || s.ride > 0 || s.mount > 0 || s.atRest || gs.finale.active) return;
  if (readSelf(gs.field.day) >= NUDGE.selfStop) return;
  if (s.grounded || s.vy >= 0 || s.y - gs.groundH(s.x) > NUDGE.below) return;
  nextCheck -= dt;
  if (nextCheck > 0) return;
  nextCheck = NUDGE.every;
  checks++;
  const horizon = Math.round(NUDGE.horizon * TICKS_PER_SECOND);
  const t0 = performance.now();
  const help = !plainHits(runner, horizon) && pushHits(runner, horizon);
  worstMs = Math.max(worstMs, performance.now() - t0);
  if (!help) return;
  shown = true;
  shownAt = gs.time.now;
  gs.hud.nudgeBoost();
}

if (import.meta.env.DEV) {
  (window as unknown as { __nudge: unknown }).__nudge = {
    state: () => ({ shown, checks, worstMs, self: selfCount, day: selfDay }),
  };
}
