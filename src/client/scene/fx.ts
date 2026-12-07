import type { SimEvent } from '../../shared/sim/types';
import { FX } from '../tuning';

export type Ring = {
  x: number;
  y: number;
  age: number;
  life: number;
  radius: number;
  color: number;
};

export type Burst = {
  x: number;
  y: number;
  age: number;
  life: number;
  radius: number;
};
export type Debris = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
};
export type Splat = { x: number; radius: number; seed: number };

function smoothstep(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/**
 * Presentation effects driven by simulation events. Everything here acts on
 * render time only: slow motion and hit-stop change how much simulation time
 * a frame advances, never the ticks themselves.
 */
export class Fx {
  reducedMotion: boolean;
  rings: Ring[] = [];
  bursts: Burst[] = [];
  debris: Debris[] = [];
  /** Ink marks on the ground. They stay for the whole day of throws. */
  splats: Splat[] = [];
  private flashAge = Infinity;
  private kickX = 0;
  private kickY = 0;
  /** The kick's target: the offset eases toward it over a few frames (never a one-frame jump) while it decays. */
  private kickTX = 0;
  private kickTY = 0;
  /** Cheap presentation-only random numbers. Never used by the simulation. */
  private seed = 1;
  private slowAge = Infinity;
  private slowCooldown = 0;
  private trauma = 0;
  /** Seconds of hit-stop left (real time). */
  private hitStop = 0;
  /** The time scale at the bottom of the current slow-down. */
  private slowFactor: number = FX.slowScale;
  /** Seconds left of the slowed time after a blast's hit-stop. */
  private postHit = 0;
  private clock = 0;
  /** Impact squash: displacement and velocity of a damped spring, 0 at rest. */
  private squash = 0;
  private squashVel = 0;
  private blastsThisThrow = 0;
  private slowLength: number = FX.slowDuration;
  private blastAge = Infinity;
  private lastBlastPower = 1;

  constructor(reducedMotion: boolean) {
    this.reducedMotion = reducedMotion;
  }

  reset(): void {
    this.rings = [];
    this.bursts = [];
    this.debris = [];
    this.flashAge = Infinity;
    this.kickX = 0;
    this.kickY = 0;
    this.kickTX = 0;
    this.kickTY = 0;
    this.slowAge = Infinity;
    this.slowCooldown = 0;
    this.trauma = 0;
    this.hitStop = 0;
    this.postHit = 0;
    this.squash = 0;
    this.squashVel = 0;
    this.blastsThisThrow = 0;
  }

  /** Starts a slow-motion pulse unless one ran very recently. */
  /** Freezes the simulation for this many seconds of real time (the launch's hit beat). */
  /** Whether a hit-stop holds the action now. */
  get held(): boolean {
    return this.hitStop > 0;
  }

  hold(seconds: number): void {
    if (this.reducedMotion) return;
    this.hitStop = Math.max(this.hitStop, seconds);
  }

  /** A kick of the camera in pixels per HUD unit (the launch's hammer hit pushes the view down). */
  kick(dx: number, dy: number): void {
    if (this.reducedMotion) return;
    this.kickTX += dx * 0.5;
    this.kickTY += dy * 0.5;
  }

  /**
   * For presentation modules: a gentle slow-down to `factor` for `ms`
   * milliseconds, eased in and out (it replaces any slow-down playing).
   */
  slowTo(factor: number, ms: number): void {
    if (this.reducedMotion) return;
    this.slowAge = 0;
    this.slowLength = ms / 1000;
    this.slowFactor = factor;
  }

  slowMotion(duration: number = FX.slowDuration): void {
    this.slowFactor = FX.slowScale;
    if (this.reducedMotion || this.slowCooldown > 0) return;
    this.slowAge = 0;
    this.slowLength = duration;
    this.slowCooldown = FX.slowCooldown;
  }

  /** Seconds since the last blast's hit-stop ended, for the snap (flash, stretch, speed lines, zoom punch). */
  sinceBlast(): number {
    return this.hitStop > 0 ? -1 : this.blastAge;
  }

  /** Strength of the last blast: 1 for a pot, more for kegs. */
  get blastPower(): number {
    return this.lastBlastPower;
  }

  shake(amount: number): void {
    if (this.reducedMotion) return;
    this.trauma = Math.min(FX.shakeMaxTrauma, this.trauma + amount);
  }

  private rand(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /**
   * The full blast: fireball, shock ring, debris, ink splat, kick, flash,
   * freeze. `dir` is the unit push direction (y up); the fireball, the
   * debris, and the kick lean along it.
   */
  private blast(x: number, y: number, chain: number, tier: number, color: number, dir: { x: number; y: number }, power: number): void {
    this.lastBlastPower = power;
    // Bigger with the combo, with keg power, and bigger again the farther into the journey.
    const grow = (1 + FX.blastChainGrowth * chain) * (1 + FX.tierGrowth * tier) * power;
    this.bursts.push({
      x: x + dir.x * FX.burstRadius * grow * FX.blastLean,
      y: y + dir.y * FX.burstRadius * grow * FX.blastLean,
      age: 0,
      life: FX.burstLife,
      radius: FX.burstRadius * grow,
    });
    this.ring(x, y, FX.blastRingRadius * grow, color);
    this.ring(x, y, FX.blastRingRadius * grow * 1.6, color, FX.ringLife * 1.5);
    const count = Math.round(FX.debrisCount * grow);
    for (let i = 0; i < count; i++) {
      // A fan around the push direction, so droplets fly the way the flier goes.
      const a = Math.atan2(dir.y, dir.x) + (this.rand() - 0.5) * FX.debrisSpread;
      const speed =
        (FX.debrisSpeedMin +
          (FX.debrisSpeedMax - FX.debrisSpeedMin) * this.rand()) *
        grow;
      this.debris.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        age: 0,
        life: FX.debrisLife * (0.6 + 0.4 * this.rand()),
        size: 0.18 + 0.32 * this.rand(),
      });
    }
    this.splats.push({
      x,
      radius: FX.splatRadius * grow,
      seed: this.rand(),
    });
    if (this.splats.length > FX.splatMax) this.splats.shift();
    this.shake(FX.shakePerBlast * (1 + FX.shakeChainGain * chain) * (1 + FX.tierShake * tier));
    this.impact(FX.squashBlast);
    // The snap: the flier sits squashed on the pot for a few frames, then the kick lets go.
    // Bigger bombs hold longer: power 1 (small) to 1.7 (giant) maps onto the blast hit-stop range.
    const size = Math.max(0, Math.min(1, (this.lastBlastPower - 1) / 0.7));
    // The first two blasts of a throw land heavier (feel pass): a longer freeze, scaled by the bomb's size, and a
    // stronger nudge along the push. Later blasts escalate through the combo instead.
    const early = this.blastsThisThrow < 2;
    const stop = FX.blastHitStopMin + (FX.blastHitStopMax - FX.blastHitStopMin) * size;
    this.hold(early ? Math.max(stop, FX.earlyBlastHitStop * (1 + 0.35 * size)) : stop);
    this.postHit = FX.postHitTime;
    this.blastAge = 0;
    if (!this.reducedMotion) {
      this.flashAge = 0;
      // The view is kicked along the push (screen y points down).
      const nudge = early ? FX.earlyBlastNudge : 1;
      this.kickTX = dir.x * FX.kickPixels * 0.5 * grow * nudge;
      this.kickTY = -dir.y * FX.kickPixels * 0.5 * grow * nudge;
    }
  }

  /** A squash kick on the knight (the cast's trait puffs). */
  squashKick(strength: number): void {
    this.impact(strength);
  }

  private impact(strength: number): void {
    this.squashVel -= strength;
  }

  private ring(
    x: number,
    y: number,
    radius: number,
    color: number,
    life: number = FX.ringLife
  ): void {
    this.rings.push({ x, y, age: 0, life, radius, color });
  }

  /** Reacts to the events of the ticks just simulated. */
  onEvents(
    events: readonly SimEvent[],
    colors: FxColors,
    pushDir: { x: number; y: number },
    powerOf: (object: number) => number = () => 1
  ): void {
    for (const e of events) {
      switch (e.type) {
        case 'blast':
          this.blast(e.x, e.y, e.combo - 1, e.tier, colors.blast, pushDir, powerOf(e.object));
          if (e.slam) this.hold(FX.slamHitStop);
          // An armed blast (a BOOST before it) shakes a little more, still within the low trauma cap.
          if (e.armed === true) this.shake(FX.shakePerBlast * FX.armedShake);
          // Slow motion on the first blast of a throw and on every combo of 3 or more.
          // Slow motion only on the first blast of a throw, short; combos get hit-stop and bigger effects instead.
          if (this.blastsThisThrow++ === 0) this.slowMotion(FX.firstBlastSlow);
          break;
        case 'bounce':
          this.hold(FX.bounceHitStop);
          this.ring(e.x, e.y, 3, colors.bounce);
          this.impact(FX.squashBounce);
          break;
        case 'stop':
          this.hold(FX.bounceHitStop * 1.5);
          this.ring(e.x, e.y, 3, colors.stop);
          this.impact(FX.squashBounce);
          break;
        case 'groundHit':
          this.ring(e.x, 0, 1.5, colors.dust, 0.3);
          this.impact(FX.squashGround);
          break;
        case 'lift':
          this.ring(e.x, e.y, 4, colors.lift);
          break;
        case 'jackpot':
          this.ring(e.x, e.y, 8, colors.jackpot, 0.8);
          this.hold(FX.goldenHitStop);
          this.shake(FX.shakeMaxTrauma);
          break;
        case 'tap':
          this.ring(e.x, e.y, 2.2, colors.tap, 0.35);
          break;
        case 'spring':
          // The knight squashes on the spring for a few frames, then it throws him; a ring on the ground.
          this.hold(FX.springHitStop);
          this.ring(e.x, e.y - 1.5, 4, colors.bounce, 0.45);
          break;
        case 'rocketEnd':
          // The burst: a freeze with the knight still in the fireball, so the blast is in frame before the view follows.
          if (e.burst) {
            this.hold(FX.burstHitStop);
            this.shake(FX.shakePerBlast);
          }
          break;
        case 'rocketStart':
          // The clamp onto the rocket: a short freeze and a jolt.
          this.hold(FX.grabHitStop);
          this.ring(e.x, e.y, 2.5, colors.tap, 0.3);
          break;
        case 'slow':
        case 'launch':
        case 'nearMiss':
        case 'rest':
          break;
      }
    }
  }

  /** Simulation seconds to advance for this frame's real seconds. */
  simSeconds(realDt: number): number {
    if (this.hitStop > 0) {
      this.hitStop -= realDt;
      return 0;
    }
    // Just after a blast's hit-stop time eases back in, from postHitScale to 1 on a smooth curve (no step).
    let scale = this.timeScale();
    if (this.postHit > 0 && !this.reducedMotion) {
      this.postHit -= realDt;
      const u = 1 - Math.max(0, this.postHit) / FX.postHitTime;
      scale *= FX.postHitScale + (1 - FX.postHitScale) * u * u * (3 - 2 * u);
    }
    return realDt * scale;
  }

  timeScale(): number {
    if (this.reducedMotion || this.slowAge >= this.slowLength) return 1;
    const t = this.slowAge;
    const env = Math.min(
      smoothstep(t / FX.slowEaseIn),
      smoothstep((this.slowLength - t) / FX.slowEaseOut)
    );
    return 1 - (1 - this.slowFactor) * env;
  }

  /** Advances effect clocks by real time. */
  update(realDt: number): void {
    this.clock += realDt;
    this.slowAge += realDt;
    this.slowCooldown = Math.max(0, this.slowCooldown - realDt);
    this.trauma = Math.max(0, this.trauma - FX.shakeDecay * realDt);
    // Damped spring: k = (2π/period)², c = 2ζ√k.
    const k = (2 * Math.PI) / FX.squashPeriod;
    const accel =
      -k * k * this.squash - 2 * FX.squashDamping * k * this.squashVel;
    this.squashVel += accel * realDt;
    this.squash += this.squashVel * realDt;
    this.flashAge += realDt;
    if (this.hitStop <= 0) this.blastAge += realDt;
    const kick = Math.exp(-FX.kickDecay * realDt);
    this.kickTX *= kick;
    this.kickTY *= kick;
    const ease = 1 - Math.exp(-40 * realDt);
    this.kickX += (this.kickTX - this.kickX) * ease;
    this.kickY += (this.kickTY - this.kickY) * ease;
    for (const b of this.bursts) b.age += realDt;
    this.bursts = this.bursts.filter((b) => b.age < b.life);
    // Debris runs on effect time scaled by slow motion, so droplets hang in the air with the flier.
    const dDt = realDt * this.timeScale();
    for (const d of this.debris) {
      d.age += dDt;
      d.vy -= FX.debrisGravity * dDt;
      d.x += d.vx * dDt;
      d.y += d.vy * dDt;
    }
    this.debris = this.debris.filter((d) => d.age < d.life && d.y > 0);
    for (const r of this.rings) r.age += realDt;
    this.rings = this.rings.filter((r) => r.age < r.life);
  }

  /** Screen shake offset in device pixels. Trauma squared keeps small shakes subtle. */
  shakeOffset(unit: number): { x: number; y: number } {
    const s = this.trauma * this.trauma * FX.shakeMaxPixels * unit;
    const t = this.clock * FX.shakeFrequency;
    return {
      x: s * Math.sin(t * 1.13 + 0.7) * Math.cos(t * 0.71) + this.kickX * unit,
      y: s * Math.sin(t * 0.93 + 2.1) * Math.cos(t * 1.31) + this.kickY * unit,
    };
  }

  /** Alpha of the whole-screen flash, 0 when none. */
  /** No full-screen flash: the calm-motion rule keeps the flash local to the blast. */
  screenFlash(): number {
    return 0;
  }

  /** Impact squash: positive flattens the flier, negative stretches it up. */
  impactSquash(): number {
    return Math.max(-0.35, Math.min(0.45, -this.squash));
  }
}

export type FxColors = {
  blast: number;
  bounce: number;
  stop: number;
  dust: number;
  lift: number;
  jackpot: number;
  tap: number;
};
