import { CAMERA } from '../tuning';

export type CameraTarget = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** The furthest zoom for this target as a share of zoom 1.0 (a creature ride keeps the pair large). */
  floor?: number;
  /** Visible width and height in metres for this target, instead of the speed rule (the close aim view). */
  width?: number;
  height?: number;
  /** The ground line's screen fraction for this target; CAMERA.groundScreenY when absent. */
  groundFrac?: number;
  /** A sky bomb is near above: the tall-phone top band is lifted, so the view can rise toward it (sky.ts skyLookY). */
  lookUp?: boolean;
  /** The climb of every throw (its first seconds, rising): the view holds close (CAMERA.climbZoomFloor). */
  climb?: boolean;
  /** A fixed scale in pixels per metre instead of the width and height rules (the aim view). */
  scale?: number;
  /** The ground height under the target (m): the lift's floor, so hills and dips stay in frame. 0 when absent. */
  ground?: number;
  /** The knight's sprite half width in pixels: the look-ahead never pushes him past CAMERA.sideSafe of the width. */
  halfWidthPx?: number;
  /** The knight's own position when the target is elsewhere (the blast hold): the safe-area limits guard him. */
  kx?: number;
  ky?: number;
  /**
   * The follow lead's weight, 0..1: the flight keeps him at CAMERA.followSlow of the width from the left when slow
   * and CAMERA.followFast when fast (more room ahead). Absent, the old look-ahead (vx times leadSeconds) applies.
   */
  lead?: number;
  /** A faster cap on the zoom rate (log scale per second) for a short close-up (the record, the "almost!" ending). */
  zoomRateMax?: number;
  /**
   * Keep the lead (and the smoothed speed it reads) as they are: the landed view, so his screen share does not ease
   * from the flight's to the slow one behind the end card (it read as a drift).
   */
  holdLead?: boolean;
  /**
   * The knight's screen share from the left, overriding the lead (a share right of the anchor is a negative lead):
   * a form with a long trail (the rocket, the comet ride) sits further right, so the trail reads behind him. The lead
   * eases toward it at its own rate.
   */
  leadShare?: number;
  /**
   * The share of the height kept free above the knight, instead of CAMERA.topMargin and topMin: the landed view
   * over the end card sets a smaller one, so the ground line can sit above the card (those rules pushed it down).
   */
  topRoom?: number | undefined;
  /**
   * The flight follow allows the ground camera (CAMERA.groundCam*): low and slow, the view closes in and the ground
   * line rises. Its weight eases with the smoothed speed and his height, so it blends in and out with no step.
   */
  groundCam?: boolean;
};

/** Smoothstep of t clamped to 0..1. */
function smooth(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * One step of a critically damped spring with a velocity feed-forward (so a
 * steadily moving target is followed with no lag) and a cap on acceleration
 * (so a sudden change of the target never jerks the view). Substeps keep it
 * stable and the same at 60 Hz and 120 Hz.
 */
function springStep(p: { x: number; v: number }, target: number, targetVel: number, omega: number, maxAccel: number, dt: number, targetAcc = 0): void {
  const n = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    // The target is where it is at the end of the frame: substep i (at (i + 1) h) sees it that much earlier. (It used
    // to be read as the frame's start, which put the view up to one frame of travel ahead: 1 to 2 m at flight speed.)
    // targetAcc feeds the target's acceleration forward too: without it a slowing flier (drag) left the view about
    // a / omega^2 (near 1 m) ahead of its target.
    let a = omega * omega * (target + targetVel * (h * (i + 1) - dt) - p.x) + 2 * omega * (targetVel - p.v) + targetAcc;
    if (a > maxAccel) a = maxAccel;
    else if (a < -maxAccel) a = -maxAccel;
    p.v += a * h;
    p.x += p.v * h;
  }
}

/**
 * World-to-screen transform in device pixels. World units are metres with
 * y up. Position, raise, and zoom each follow a critically damped spring with
 * capped acceleration (the zoom also a capped rate), so every change of the
 * view is a smooth curve: no cut, no jerk, the same at 60 Hz and 120 Hz.
 */
export class Camera {
  /** World x shown at the anchor column. */
  x = 0;
  /** Pixels per metre. */
  /** Pixels per metre from the follow, before the zoom punch. */
  private base = 1;
  /** A short zoom-out punch after a blast: 1 at rest, below 1 while it plays. */
  punch = 1;
  /** A closer view during a rocket ride: above 1 moves in, never past the closest zoom. Eased by the scene. */
  close = 1;

  /** Pixels per metre on screen now. */
  get scale(): number {
    return Math.min(this.maxScale, this.base * this.close) * this.punch;
  }
  /** Fixed zoom for reduced motion. */
  fixedZoom = false;
  /** Extra width share, set from the zone tier at the flier: far zones show more. */
  widen = 1;
  private width = 1;
  private height = 1;
  /** The closest and furthest zoom in pixels per metre. */
  private maxScale = Infinity;
  private minScale = 0;
  /** Screen fraction of the ground line: lower on the aim and ground phases, eased between them. */
  private groundFrac: number = CAMERA.groundScreenY;
  /** A tall phone (height over 1.4 widths) is zoomed by its width, so it has spare height: the flight's ground line sits
   * lower and a high flier higher (review 3: the knight at about 40% of the height, the ground in view more often). */
  private get tall(): boolean {
    return this.height / Math.max(1, this.width) > 1.4;
  }
  private get flightGround(): number {
    return this.tall ? CAMERA.tallFlightGround : CAMERA.groundScreenY;
  }
  private topMin(t: CameraTarget): number {
    if (t.topRoom !== undefined) return t.topRoom;
    return this.tall && t.lookUp !== true ? CAMERA.tallTopMin : CAMERA.topMin;
  }
  private topMargin(t: CameraTarget): number {
    if (t.topRoom !== undefined) return t.topRoom;
    return this.tall ? CAMERA.tallTopMargin : CAMERA.topMargin;
  }
  /** The ground camera's eased weight, 0..1 (CameraTarget.groundCam). */
  private gw = 0;
  /** Metres the view is raised to keep a high flier inside it (the ground line drops); eased. */
  private lift = 0;
  /** Smoothed look-ahead in metres and smoothed speed for the zoom. */
  private lead = 0;
  private speed = 0;
  /** Spring states: horizontal position, raise, and log zoom, each with a velocity. */
  private xs = { x: 0, v: 0 };
  private ls = { x: 0, v: 0 };
  private zs = { x: 0, v: 0 };
  /** Last targets, for the feed-forward velocities (smoothed). */
  private lastTx: number | null = null;
  private lastTl: number | null = null;
  private tvx = 0;
  private tvl = 0;
  /** The knight's own on-screen velocity (m per real second), lightly smoothed: the hard limit hands the view back at it. */
  private lastK: { x: number; y: number } | null = null;
  private kvx = 0;
  /** ...and its acceleration, smoothed (the spring's acceleration feed-forward). */
  private kax = 0;
  private kvy = 0;

  resize(width: number, height: number, maxScale: number, minScale: number): void {
    this.width = width;
    this.height = height;
    this.maxScale = maxScale;
    this.minScale = minScale;
  }

  private targetScale(t: CameraTarget): number {
    const clamp = (v: number): number => Math.max(this.minScale, Math.min(this.maxScale, v));
    if (t.scale !== undefined) return clamp(t.scale);
    if (this.fixedZoom) return clamp(this.width / CAMERA.reducedVisibleWidth);
    const speed = this.speed;
    const visibleHeight = t.height ?? Math.max(
      CAMERA.minVisibleHeight,
      t.y * CAMERA.heightMargin + 4
    );
    // Rising high in open sky (review 4: a small flier in a mostly empty sky), the view stays a little closer.
    const rise = t.width === undefined && t.climb !== true ? smooth((t.vy - 2) / 10) * smooth((t.y - (t.ground ?? 0) - 8) / 12) : 0;
    const visibleWidth = t.width ?? Math.max(CAMERA.minVisibleWidth, speed * CAMERA.speedWidthSeconds) * this.widen;
    // The scale comes from the height: a phone-shaped width is the reference, and a wider screen shows more field.
    // A wide screen (review 4: a 20 px flier at 1440x900) takes a wider reference, so it frames closer, never past zoom 1.0.
    const wide = this.wideK();
    const refWidth = Math.min(this.width, this.height * (CAMERA.referenceAspect + (CAMERA.wideReferenceAspect - CAMERA.referenceAspect) * wide));
    // Height alone never zooms out past heightZoomFloor of the closest zoom: the view rises instead and the knight stays big.
    const floor = CAMERA.heightZoomFloor + (CAMERA.wideZoomFloor - CAMERA.heightZoomFloor) * wide;
    const byHeight = Math.max((this.height * this.groundFrac) / visibleHeight, this.maxScale * floor);
    // Rising, neither rule takes him past riseZoomFloor: he stays a little larger in the sky (eased in and out by rise).
    const riseFloor = this.maxScale * (CAMERA.heightZoomFloor + (CAMERA.riseZoomFloor - CAMERA.heightZoomFloor) * rise);
    // A wide screen has the width to spare: in normal flight its floor holds against speed too, so the knight stays
    // at least about 6% of the height (review 4 item 5); the safe-area limits still keep a fast flier in view.
    const wideFloor = t.width === undefined ? this.maxScale * floor * wide : 0;
    // The climb of every throw (review 5 defect 1: a 16 px knight in empty sky for 3 to 6 s): the view holds close,
    // climbZoomFloor of zoom 1.0, while he rises in the first seconds; the zoom spring eases in and out of it.
    const climbFloor = t.climb === true ? this.maxScale * CAMERA.climbZoomFloor : 0;
    // The ground camera: low and slow he stays large, the zoom eased in by its weight (zoom 1.0 at a crawl).
    const [zs0, zs1] = CAMERA.groundCamZoomSpeeds;
    const gz = CAMERA.groundCamZoom[0] + (CAMERA.groundCamZoom[1] - CAMERA.groundCamZoom[0]) * smooth((zs1 - speed) / (zs1 - zs0));
    const groundFloor = t.groundCam === true ? this.minScale + (this.maxScale * gz - this.minScale) * this.gw : 0;
    return clamp(Math.max(Math.min(byHeight, refWidth / visibleWidth), rise > 0 ? riseFloor : 0, wideFloor, climbFloor, groundFloor, this.maxScale * (t.floor ?? 0)));
  }

  /** The ground camera's wanted weight for this target: 1 low and slow, 0 high or fast (smoothed speed). */
  private groundWant(t: CameraTarget): number {
    if (t.groundCam !== true || this.fixedZoom) return 0;
    const [v0, v1] = CAMERA.groundCamSpeeds;
    const [h0, h1] = CAMERA.groundCamHeights;
    const h = (t.ky ?? t.y) - (t.ground ?? 0);
    return smooth((v1 - this.speed) / (v1 - v0)) * smooth((h1 - h) / (h1 - h0));
  }

  /** The ground line's screen fraction when the target sets none: the flight's, eased toward the ground camera's. */
  private defaultGround(): number {
    return this.flightGround + (CAMERA.groundCamFrac - this.flightGround) * this.gw;
  }

  /** 0 on a phone-shaped or square screen, 1 on a landscape desktop (aspect CAMERA.wideAspect and wider). */
  private wideK(): number {
    return smooth((this.width / Math.max(1, this.height) - 1) / (CAMERA.wideAspect - 1));
  }

  private targetLead(t: CameraTarget): number {
    // The lead moves the knight left of the anchor; it stops where his sprite would cross CAMERA.sideSafe of the width.
    const room = (this.width * (CAMERA.anchorScreenX - CAMERA.sideSafe) - (t.halfWidthPx ?? 0)) / Math.max(1e-6, this.scale);
    const max = Math.max(0, Math.min(CAMERA.maxLead, room));
    if (t.leadShare !== undefined) return ((CAMERA.anchorScreenX - t.leadShare) * this.width) / Math.max(1e-6, this.scale);
    const old = Math.max(-max, Math.min(max, t.vx * CAMERA.leadSeconds));
    const w = t.lead ?? 0;
    if (w <= 0) return old;
    // The follow: his screen share eases from followSlow to followFast as the smoothed speed rises (a negative lead
    // puts him right of the anchor), mirrored when he travels backward.
    const fast = smooth((this.speed - CAMERA.followSpeeds[0]) / (CAMERA.followSpeeds[1] - CAMERA.followSpeeds[0]));
    const share = CAMERA.followSlow + (CAMERA.followFast - CAMERA.followSlow) * fast;
    const follow = ((t.vx < -2 ? share - (1 - CAMERA.anchorScreenX) : CAMERA.anchorScreenX - share) * this.width) / Math.max(1e-6, this.scale);
    return old + (follow - old) * Math.min(1, w);
  }

  /** Jumps to the target with no smoothing. */
  snap(t: CameraTarget): void {
    this.speed = Math.sqrt(t.vx * t.vx + t.vy * t.vy);
    this.gw = this.groundWant(t);
    this.groundFrac = t.groundFrac ?? this.defaultGround();
    this.base = this.targetScale(t);
    // The lead after the scale: the follow lead is a share of the width in metres at this scale.
    this.lead = this.targetLead(t);
    this.x = t.x + this.lead;
    this.lift = this.targetLift(t, this.base);
    this.xs = { x: this.x, v: 0 };
    this.ls = { x: this.lift, v: 0 };
    this.zs = { x: Math.log(this.base), v: 0 };
    this.lastTx = null;
    this.lastTl = null;
    this.tvx = 0;
    this.tvl = 0;
    this.lastK = null;
    this.kvx = 0;
    this.kvy = 0;
    this.kax = 0;
  }

  /**
   * The lift that keeps a high flier in the middle band (CAMERA.topMargin
   * from the top). Falling, it follows where he will be fallLead seconds on,
   * so the ground near the landing comes into view before he touches it.
   */
  private targetLift(t: CameraTarget, scale: number): number {
    const g = t.ground ?? 0;
    const room = (this.height * (this.groundFrac - this.topMargin(t))) / scale;
    // Rising, it leads upward a little too, so a steep launch never outruns the view.
    const target = t.vy < 0 ? Math.min(t.y, Math.max(g, t.y + t.vy * CAMERA.fallLead)) : t.y + t.vy * CAMERA.riseLead;
    // Never so low that he leaves the top: he stays at least CAMERA.topMin of the height below the top edge.
    const keep = t.y - (this.height * (this.groundFrac - this.topMin(t))) / scale;
    // The ground under him is the baseline: over a dip the view sinks with it.
    return Math.min(Math.max(g, target - room, keep), Math.max(this.liftCap(t, scale), keep));
  }

  /** The highest lift that keeps him at least CAMERA.bottomMin of the height above the bottom edge. */
  private liftCap(t: CameraTarget, scale: number): number {
    return t.y + (this.height * (1 - CAMERA.bottomMin - this.groundFrac)) / scale;
  }

  /**
   * Follows in render time. The lead and the speed have their own slower
   * smoothing, and the zoom eases in log space, so zooming in and out feel
   * the same and a bounce or a blast never makes the view jump.
   */
  update(dt: number, t: CameraTarget): void {
    if (dt <= 0) return;
    const k = (rate: number): number => 1 - Math.exp(-rate * dt);
    if (t.holdLead !== true) {
      const speed = Math.sqrt(t.vx * t.vx + t.vy * t.vy);
      this.speed += (speed - this.speed) * k(CAMERA.speedRate);
      this.lead += (this.targetLead(t) - this.lead) * k(CAMERA.leadRate);
    }
    // The ground camera's weight eases toward what the target wants (it reads the smoothed speed above).
    this.gw += (this.groundWant(t) - this.gw) * k(CAMERA.groundCamRate);
    this.groundFrac += ((t.groundFrac ?? this.defaultGround()) - this.groundFrac) * k(CAMERA.zoomRate * (t.holdLead === true ? CAMERA.landedSettle : 1));
    // The knight's own on-screen velocity (a follow target has a sprite width; kx when the target is elsewhere).
    if (t.halfWidthPx !== undefined) {
      const kx = t.kx ?? t.x;
      const ky = t.ky ?? t.y;
      if (this.lastK !== null) {
        const before = this.kvx;
        this.kvx += ((kx - this.lastK.x) / dt - this.kvx) * k(60);
        // Capped, so a blast's kick is not fed forward as a huge pull: the spring's own cap keeps it smooth.
        this.kax += (Math.max(-200, Math.min(200, (this.kvx - before) / dt)) - this.kax) * k(10);
        this.kvy += ((ky - this.lastK.y) / dt - this.kvy) * k(60);
      }
      this.lastK = { x: kx, y: ky };
    } else {
      this.lastK = null;
      this.kax = 0;
    }
    // Horizontal: the target and its smoothed velocity, followed by the spring.
    let tx = t.x + this.lead;
    // The safe area is first a limit on the target (a margin inside the hard limit), so the spring steers away from the
    // edge smoothly; the hard limit below only bites when even that is not enough.
    if (t.halfWidthPx !== undefined) {
      const s0 = this.scale;
      const W = this.width;
      const m = CAMERA.sideSafe + CAMERA.softMargin;
      const kx = t.kx ?? t.x;
      const lo = kx + (W * CAMERA.anchorScreenX - W * (1 - m) + t.halfWidthPx) / s0;
      const hi = kx + (W * CAMERA.anchorScreenX - W * m - t.halfWidthPx) / s0;
      tx = Math.max(lo, Math.min(hi, tx));
    }
    if (this.lastTx !== null) this.tvx += ((tx - this.lastTx) / dt - this.tvx) * k(CAMERA.feedRate);
    this.lastTx = tx;
    // A close-up (zoomRateMax set) may also pan faster, so the knight reaches the centre in time.
    const panBoost = t.zoomRateMax !== undefined ? 2.5 : 1;
    // Following the knight himself, the spring feeds forward his own velocity: the target's smoothed velocity lags a
    // slowing flight, and the view then ran up to 2 m ahead of its target (him near the left limit).
    const feed = t.kx === undefined && t.halfWidthPx !== undefined ? this.kvx : this.tvx;
    springStep(this.xs, tx, feed, CAMERA.springX * Math.sqrt(panBoost), CAMERA.maxAccelX * panBoost, dt, feed === this.kvx ? this.kax : 0);
    this.x = this.xs.x;
    // Zoom in log space, with a capped rate: a change of zoom always takes its time.
    const zt = Math.log(this.targetScale(t));
    const rateCap = t.zoomRateMax ?? CAMERA.maxZoomRate;
    // The landed view (holdLead) settles its zoom and height faster, so it is still by the time the end card is in.
    const settle = t.holdLead === true ? CAMERA.landedSettle : 1;
    springStep(this.zs, zt, 0, CAMERA.springZoom * (rateCap > CAMERA.maxZoomRate ? 1.6 : 1) * settle, CAMERA.maxZoomAccel * (rateCap / CAMERA.maxZoomRate) * settle * settle, dt);
    if (this.zs.v > rateCap) this.zs.v = rateCap;
    else if (this.zs.v < -rateCap) this.zs.v = -rateCap;
    this.base = Math.exp(this.zs.x);
    // Vertical: a softer spring than the horizontal one, so falls and bounces never yank the view.
    const tl = this.targetLift(t, this.base);
    if (this.lastTl !== null) this.tvl += ((tl - this.lastTl) / dt - this.tvl) * k(CAMERA.feedRateY);
    this.lastTl = tl;
    springStep(this.ls, tl, this.tvl, CAMERA.springY * settle, CAMERA.maxAccelY * settle * settle, dt);
    this.lift = this.ls.x;
    // Hard limits after the easing: a follow target (one with a sprite width) never leaves the safe area,
    // even when he outruns the smooth follow (the launch, a blast, a dive).
    if (t.halfWidthPx !== undefined) {
      const s = this.scale;
      const W = this.width;
      const half = t.halfWidthPx;
      const kx = t.kx ?? t.x;
      const ky = t.ky ?? t.y;
      const xMin = kx + (W * CAMERA.anchorScreenX - W * (1 - CAMERA.sideSafe) + half) / s;
      const xMax = kx + (W * CAMERA.anchorScreenX - W * CAMERA.sideSafe - half) / s;
      const cx = Math.max(xMin, Math.min(xMax, this.x));
      const keep = ky - (this.height * (this.groundFrac - this.topMin(t))) / s;
      const cl = Math.max(keep, Math.min(this.liftCap({ ...t, y: ky }, s), this.lift));
      // A limit that bites also takes the spring's velocity toward the knight's, so the hand-back is smooth.
      // His measured on-screen velocity, not t.vx: the sim runs under a time scale (FLIGHT_PACE 1.3 and more), so the
      // sim velocity left the view behind and pinned him at the limit; the target's velocity (tvx) lags a slowing
      // flight and pinned him at the other limit. At his own speed the spring then eases back to its target.
      if (cx !== this.x) {
        this.xs.x = cx;
        this.xs.v = this.kvx;
        this.x = cx;
      }
      if (cl !== this.lift) {
        this.ls.x = cl;
        this.ls.v = this.kvy;
        this.lift = cl;
      }
    }
  }

  sx(x: number): number {
    return (x - this.x) * this.scale + this.width * CAMERA.anchorScreenX;
  }

  sy(y: number): number {
    return this.height * this.groundFrac - (y - this.lift) * this.scale;
  }

  /** The view's raise in metres (for the DEV camera log). */
  liftNow(): number {
    return this.lift;
  }

  /** World x range on screen. */
  visibleX(): [number, number] {
    const left = this.x - (this.width * CAMERA.anchorScreenX) / this.scale;
    return [left, left + this.width / this.scale];
  }
}
