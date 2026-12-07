import {
  canPush,
  createState,
  distanceOf,
  maxHeightOf,
  simulate,
  step,
  type SimState,
} from '../../shared/sim/sim';
import { forkSim } from './simFork';
import type { Crater } from '../../shared/sim/terrain';
import { DT, MAX_INPUTS } from '../../shared/sim/tuning';
import type {
  Field,
  InputKind,
  SimEvent,
  ThrowInput,
  SimResult,
  ThrowRecord,
} from '../../shared/sim/types';

/**
 * Runs one throw of the shared simulation at a fixed step, fed by real
 * frame time. The client has no physics of its own: it only reads the
 * simulation state and interpolates between the last two ticks.
 */
/** The look-ahead's time per frame (ms) and its least ticks per frame (ThrowRunner.pumpForecast). */
const FORECAST_SLICE_MS = 2.5;
const FORECAST_MIN_TICKS = 24;

/** A re-run of a throw stepped in slices: pump(ms) steps for about `ms` and gives the distance once at rest, else null. */
export type Resim = { pump(ms: number): number | null };

export class ThrowRunner {
  readonly state: SimState;
  private record: ThrowRecord;
  private acc = 0;
  private prevX: number;
  private prevY: number;
  private eventCursor = 0;
  private forecastCache: SimResult | null = null;
  /** The look-ahead in progress: a fork of the live state stepped a slice per frame (pumpForecast); null when done. */
  private ahead: SimState | null = null;
  /** The live events when the look-ahead forked (later live events are in the fork's own events). */
  private aheadFrom = 0;

  private readonly startCraters: readonly Crater[];

  /** Inputs to replay at their ticks (a demo or a ghost); a live throw has none. */
  private readonly replay: readonly ThrowInput[];
  private replayCursor = 0;

  /** `craters` are the holes earlier throws of the day left in the ground; `replay` plays stored inputs. */
  constructor(record: ThrowRecord, field: Field, craters: readonly Crater[] = [], replay: readonly ThrowInput[] = []) {
    this.replay = replay;
    if (record.inputs.length !== 0)
      throw new Error('a new throw starts with no inputs');
    this.record = { ...record, inputs: [] };
    this.startCraters = craters;
    this.state = createState(this.record, field, craters);
    this.prevX = this.state.x;
    this.prevY = this.state.y;
  }

  get done(): boolean {
    return this.state.atRest;
  }

  /** The record as the server will receive it. */
  get finalRecord(): ThrowRecord {
    return { ...this.record, inputs: this.record.inputs.slice() };
  }

  /**
   * The same throw with its inputs removed (the end card's "Your boosts" line): one extra simulation, stepped in slices
   * (resim), never in one task.
   */
  untapped(): Resim {
    return this.resim([]);
  }

  /**
   * The same throw without its input `i` (the end card's "Best boost" line, REVIEW-13 #3), stepped in slices. The later
   * inputs stay at their ticks; one that no longer acts there does nothing, as in the server's replay.
   */
  without(i: number): Resim {
    return this.resim(this.record.inputs.filter((_, k) => k !== i));
  }

  /**
   * This throw re-run with other inputs, the same loop as simulate(), stepped a slice per call (perf11: in one go each
   * run of a 1.5 km throw was 20 to 36 ms at 4x CPU, and up to 25 ran after a stop).
   */
  private resim(inputs: readonly ThrowInput[]): Resim {
    const rec: ThrowRecord = { ...this.record, inputs: inputs.slice() };
    const field = this.state.field;
    const craters = this.startCraters;
    let st: SimState | null = null;
    let cursor = 0;
    return {
      pump(ms: number): number | null {
        const t0 = performance.now();
        st ??= createState(rec, field, craters);
        for (let n = 1; !st.atRest; n++) {
          const next = rec.inputs[cursor];
          const input = next !== undefined && next.tick === st.tick + 1 ? next.kind : null;
          if (input !== null) cursor++;
          step(st, { input });
          if (n % 32 === 0 && performance.now() - t0 > ms) return null;
        }
        return distanceOf(st);
      },
    };
  }

  /** The indices of the record's BOOST inputs (flaps). */
  boostIndices(): number[] {
    const out: number[] = [];
    this.record.inputs.forEach((x, k) => {
      if (x.kind === 'flap') out.push(k);
    });
    return out;
  }

  /** Whether the throw used BOOST at all (any input that acted). */
  get tapped(): boolean {
    return this.record.inputs.some((i) => i.kind === 'flap');
  }

  /** The input booked for the next tick, if any. */
  private pending: InputKind | null = null;

  /**
   * Books an input for the next tick. The record keeps it only if it acts
   * there (a flap needs a charge, in the air or as a hop while he still
   * slides, or a rocket to jump off, or the dragon's dash; a dive start the air; a dive end a dive),
   * so the server's replay always agrees. Returns whether the input can act now.
   */
  request(kind: InputKind): boolean {
    const s = this.state;
    if (s.atRest || this.record.inputs.length >= MAX_INPUTS) return false;
    // On the dragon (dragonRide.ts) BOOST is its one free dash (a dive, from an old record, does nothing).
    const ok = s.mount > 0 ? kind === 'flap' && !s.dashUsed : kind === 'flap' ? s.ride > 0 || canPush(s) : kind === 'diveStart' ? !s.grounded && !s.diving : s.diving;
    if (!ok) return false;
    this.pending = kind;
    return true;
  }

  /** One tick: the replay's input booked for it (or the player's), kept in the record only if it acted. */
  private tick(): void {
    this.prevX = this.state.x;
    this.prevY = this.state.y;
    const next = this.replay[this.replayCursor];
    if (next !== undefined && next.tick === this.state.tick + 1) {
      this.pending = next.kind;
      this.replayCursor++;
    }
    const input = this.pending;
    this.pending = null;
    const before = this.state.events.length;
    step(this.state, { input });
    if (input !== null) {
      // Keep the input only if it acted in this tick.
      const type = input === 'flap' ? 'tap' : input;
      if (this.state.events.slice(before).some((e) => e.type === type)) {
        this.record.inputs.push({ tick: this.state.tick, kind: input });
        this.forecastCache = null;
        this.ahead = null;
      }
    }
  }

  /**
   * Watch mode's Skip (replayUi.ts): the rest of the throw at once, with the replay's inputs at their ticks, so the
   * stop and the distance are the real ones. The skipped ticks' events are not handed out (no effects, no sounds).
   */
  finishNow(): void {
    this.pending = null;
    while (!this.state.atRest) this.tick();
    this.acc = 0;
    this.eventCursor = this.state.events.length;
    this.forecastCache = null;
    this.ahead = null;
  }

  /**
   * Advances by `simSeconds` of simulation time (real time multiplied by the
   * time scale) and returns the events of the new ticks.
   */
  advance(simSeconds: number): SimEvent[] {
    this.acc += simSeconds;
    while (this.acc >= DT && !this.state.atRest) {
      this.acc -= DT;
      this.tick();
    }
    if (this.state.atRest) this.acc = 0;
    const fresh = this.state.events.slice(this.eventCursor);
    this.eventCursor = this.state.events.length;
    return fresh;
  }

  /**
   * The whole throw replayed ahead of time with the inputs given so far. The
   * presentation layer reads it to start effects before an event happens,
   * such as slow motion before a near miss. Until the look-ahead is done (forecastDone) it holds the events found so
   * far, the near future first, and its distance and ticks are where the look-ahead has got to.
   */
  forecast(): SimResult {
    if (this.forecastCache !== null && this.ahead === null) return this.forecastCache;
    this.pumpForecast();
    return this.forecastCache!;
  }

  /** Whether forecast() holds the whole rest of the throw (its distance and rest are final). */
  forecastDone(): boolean {
    return this.forecastCache !== null && this.ahead === null;
  }

  /** The last frame the look-ahead was stepped (performance.now()), so several readers in one frame share one slice. */
  private pumpedAt = -1;

  /**
   * Steps the look-ahead for at most FORECAST_SLICE_MS of this frame (at least FORECAST_MIN_TICKS ticks): the rest of
   * the throw from a copy of the live state, with no more inputs, the same result as replaying the record from its
   * first tick (the sim is deterministic). In one go it was the throw's longest task: up to 59 ms at 4x CPU at the
   * release and after each push (perf3). Each frame's slice runs far ahead of the live throw (about 100 ticks per
   * frame against 2), so the near events are known at once and the whole throw within a few tenths of a second.
   */
  pumpForecast(): void {
    if (this.forecastCache !== null && this.ahead === null) return;
    const now = performance.now();
    if (this.forecastCache !== null && now - this.pumpedAt < 4) return;
    this.pumpedAt = now;
    if (this.ahead === null) {
      this.ahead = forkSim(this.state);
      this.aheadFrom = this.state.events.length;
    }
    const f = this.ahead;
    for (let n = 0; !f.atRest; n++) {
      step(f, { input: null });
      if (n >= FORECAST_MIN_TICKS && n % 8 === 0 && performance.now() - now > FORECAST_SLICE_MS) break;
    }
    // Events of the same tick keep their step order (a stable sort), as in simulate().
    const events = [...this.state.events.slice(0, this.aheadFrom), ...f.events].sort((a, b) => a.tick - b.tick);
    this.forecastCache = { distance: distanceOf(f), ticks: f.tick, events, craters: f.craters, maxHeight: maxHeightOf(f) };
    if (f.atRest) this.ahead = null;
  }

  /** Flier position between the last two ticks. */
  position(): { x: number; y: number } {
    if (this.state.atRest) return { x: this.state.x, y: this.state.y };
    const a = this.acc / DT;
    return {
      x: this.prevX + (this.state.x - this.prevX) * a,
      y: this.prevY + (this.state.y - this.prevY) * a,
    };
  }

  /** Set by the dev capture hook __moe.setMotion: the throw was moved, so no replay can match it. */
  moved = false;

  /** Final distance. In dev builds it is checked against a full replay, as the server will do. */
  distance(): number {
    if (!this.state.atRest)
      throw new Error('distance asked before the throw came to rest');
    const d = distanceOf(this.state);
    if (import.meta.env.DEV && !this.moved) {
      const replay = simulate(this.record, this.state.field, this.startCraters).distance;
      if (replay !== d) {
        throw new Error(
          `client distance ${d} differs from replay ${replay} for ${JSON.stringify(this.record)}`
        );
      }
    }
    return d;
  }
}
