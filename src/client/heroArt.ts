/**
 * The theme hero things that the game and the feed splash both draw (docs/themes.md), as procedural pixel art in art
 * pixels: the same picture at the same pixel density in both places. Each function plots rectangles through `Plot`
 * from the thing's anchor (x right, y down; the ground centre for a thing on the ground, the centre for a thing in the
 * air). Colours from the game palette, a dark coloured outline, light from the upper left. `t` is seconds (0 when
 * still), so a still picture is one clean frame.
 */

/** Plots one rectangle in art pixels from the anchor; colour 0xRRGGBB, alpha 0..1. */
export type Plot = (x: number, y: number, w: number, h: number, col: number, alpha?: number) => void;

/**
 * The ice ramp (Ice Day): a tall blue ice jump, `W` art px each side and `H` tall: a concave ski-jump curve from a low
 * snowy foot on the left up to a curled lip on the right, outlined in deep blue, with a bright rim, ice striations, a
 * shaded lower body and right face, and a glint that runs up the rim every 1.6 s. `foot(x)`: how far the ground under
 * column x lies below the anchor (art px), so the ramp stands on a slope with no gap.
 */
export function iceRampArt(plot: Plot, W: number, H: number, t: number, alpha = 1, foot: (x: number) => number = () => 0): void {
  const top = (x: number): number => {
    const f = (x + W) / (2 * W);
    const curve = H * (0.12 + 0.88 * f * f * f);
    // A lip that curls up over the last few pixels.
    const lip = x > W - 7 ? Math.min(4, (x - (W - 7)) * 0.7) : 0;
    return Math.max(3, Math.round(curve + lip));
  };
  for (let x = -W; x <= W; x++) {
    const h = top(x);
    const d = Math.max(0, Math.round(foot(x)));
    const edge = x === -W || x === W;
    // Outline: the top pixel and the two end columns, down to the ground.
    plot(x, -h - 1, 1, edge ? h + 1 + d : 1, 0x1d3a6a, alpha);
    if (edge) continue;
    plot(x, -h, 1, h + d, (x + W) % 7 === 0 ? 0x8ac6f5 : 0x99d4ff, alpha);
    // The lower body and the right face in shade.
    const low = Math.round(h * 0.28);
    plot(x, -low, 1, low + d, 0x5584e0, alpha);
    if (x > W - 6) plot(x, -h + 3, 1, h - 3 - low, 0x77aef0, alpha);
    // A bright rim, and snow on the low foot.
    plot(x, -h, 1, Math.min(2, h), 0xe6f8ff, alpha);
    if (x < -W * 0.4 && (x * 7) % 5 !== 0) plot(x, -h - 1, 1, 1, 0xffffff, alpha);
    // Diagonal shine streaks, in the upper part only.
    for (let y = 3; y < h * 0.6; y++) if ((x + y + 400) % 17 < 2) plot(x, -h + y, 1, 1, 0xffffff, 0.85 * alpha);
  }
  // A few deep cracks.
  for (const [cx, cy, len] of [[W * 0.1, 0.55, 5], [W * 0.45, 0.4, 7], [W * 0.75, 0.62, 5]] as const) {
    const x0 = Math.round(cx);
    const y0 = -Math.round(top(x0) * cy);
    for (let k = 0; k < len; k++) plot(x0 + (k >> 1), y0 + k, 1, 1, 0x3f6fc8, alpha);
  }
  // The glint: a white star running up the rim.
  if (t > 0) {
    const p = (t / 1.6) % 1;
    const x = Math.round(-W + 2 * W * p);
    const y = -top(x) - 1;
    plot(x - 1, y - 3, 2, 6, 0xffffff, alpha);
    plot(x - 3, y - 1, 6, 2, 0xffffff, alpha);
  }
}

/** A seeded 0..1 from two integers (the same picture each frame). */
function hash2(a: number, b: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * A GUST (Tail Wind Day), `R` art px across its middle ring: a soft blue haze, three turning rings of white wind dashes
 * with a blue underside, green and gold leaves turning in it, and a forward arrow of wind at the centre. The same
 * picture as the game's swirl (scene/heroes.ts drawGust), in plotted pixels.
 */
export function gustArt(plot: Plot, R: number, t: number, alpha = 1): void {
  // The haze: two soft ellipses, row by row.
  for (const [rx, ry, col, a] of [[R * 1.25, R * 0.8, 0x99d4ff, 0.22], [R * 0.7, R * 0.45, 0xe6f8ff, 0.25]] as const)
    for (let y = -Math.floor(ry); y <= Math.floor(ry); y++) {
      const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
      if (half > 0) plot(-half, y, 2 * half, 1, col, a * alpha);
    }
  for (let ring = 0; ring < 3; ring++) {
    const rr = R * (0.45 + ring * 0.25);
    const spin = t * (1.6 - ring * 0.3) * (ring % 2 === 0 ? 1 : 1.2);
    const n = 9 + ring * 4;
    for (let k = 0; k < n; k++) {
      if (k % 3 === 2) continue;
      const a = spin + (k / n) * Math.PI * 2;
      const x = Math.round(Math.cos(a) * rr * 1.25);
      const y = Math.round(Math.sin(a) * rr * 0.8);
      plot(x, y + 1, 3, 1, 0x3f6fc8, 0.85 * alpha);
      plot(x, y, 3, 1, 0xffffff, alpha);
    }
  }
  for (let k = 0; k < 6; k++) {
    const a = t * 2.1 + k * 0.9;
    const rr = R * (0.35 + 0.55 * hash2(k, 3));
    const x = Math.round(Math.cos(a) * rr * 1.2);
    const y = Math.round(Math.sin(a) * rr * 0.75);
    plot(x, y, 2, 2, k % 2 === 0 ? 0x6abe30 : 0xfac832, alpha);
    plot(x + 1, y + 2, 1, 1, 0x2f6a1e, alpha);
  }
  // The forward arrow.
  plot(-6, 1, 10, 1, 0x3f6fc8, alpha);
  plot(-6, 0, 10, 1, 0xffffff, alpha);
  for (let k = 1; k <= 3; k++) {
    plot(4 - k, -k, 1, 1, 0xffffff, alpha);
    plot(4 - k, k, 1, 1, 0xffffff, alpha);
  }
}

/** A filled disc of radius r at (cx, cy), row by row, with a 1 px outline when `ink` is given. */
function disc(plot: Plot, cx: number, cy: number, r: number, fill: (x: number, y: number) => number, ink: number | null, alpha: number): void {
  for (let y = -r; y <= r; y++) {
    const half = Math.round(Math.sqrt(Math.max(0, r * r - y * y)));
    for (let x = -half; x <= half; x++) {
      const out = ink !== null && (Math.abs(x) === half || y === -r || y === r || x * x + y * y > (r - 1) * (r - 1));
      plot(cx + x, cy + y, 1, 1, out ? (ink ?? 0) : fill(x, y), alpha);
    }
  }
}

/**
 * The GOLDEN GEM (Boost Day), `R` art px from the centre to each point: a big faceted gold gem in the boost gems'
 * shape (a crown on top, a point below), lit from the upper left, with four sparkle rays that turn slowly.
 */
export function goldenGemArt(plot: Plot, R: number, t: number, alpha = 1): void {
  const crown = Math.round(R * 0.45);
  // The rays first, behind the gem.
  const turn = Math.floor(t * 4) % 2;
  for (let k = 0; k < 4; k++) {
    const len = R + 4 + ((k + turn) % 2) * 3;
    const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][k] as [number, number];
    for (let s = R - 2; s < len; s++) plot(dx * s, dy * s, 1, 1, 0xfff58c, 0.7 * alpha);
  }
  for (let y = -crown; y <= R; y++) {
    // The crown widens to the girdle at y = 0, then the point narrows to the bottom.
    const half = y <= 0 ? Math.round(R * 0.7 + (R * 0.3 * (y + crown)) / Math.max(1, crown)) : Math.round(R * (1 - y / R));
    for (let x = -half; x <= half; x++) {
      const edge = Math.abs(x) >= half || y === -crown || y === R;
      const lit = x + y * 0.8;
      // Facets: the table on top, darker side cuts, a bright upper-left face.
      const col = edge ? 0x7a4a12 : y < 0 ? (Math.abs(x) < R * 0.35 ? 0xfff58c : x < 0 ? 0xffe14d : 0xfac832) : lit < -R * 0.3 ? 0xffe14d : (x + 400) % 6 < 3 ? 0xfac832 : 0xd9952a;
      plot(x, y, 1, 1, col, alpha);
    }
  }
  // The girdle line and a white glint.
  plot(-R + 2, 0, 2 * R - 3, 1, 0xd9952a, alpha);
  plot(-Math.round(R * 0.45), -crown + 2, 2, 2, 0xffffff, alpha);
  plot(-Math.round(R * 0.55), Math.round(R * 0.2), 1, 3, 0xffffff, 0.8 * alpha);
}

/**
 * The BALLOON BUNCH (Balloon Day), about `R` art px across: three balloons (red, gold, blue) on strings tied to one
 * black bomb with a lit fuse, bobbing gently. The anchor is the bunch's middle.
 */
export function balloonBunchArt(plot: Plot, R: number, t: number, alpha = 1, popped = 0): void {
  const b = Math.max(4, Math.round(R * 0.42));
  const bob = Math.round(Math.sin(t * 1.6));
  const knot = { x: 0, y: Math.round(R * 0.55) };
  const balloons: [number, number, number, number, number][] = [
    [-Math.round(b * 1.2), -Math.round(b * 0.6), 0xe8463c, 0xff8f8f, 0x7a1f12],
    [Math.round(b * 1.2), -Math.round(b * 0.5), 0x5584e0, 0x99d4ff, 0x1d3a6a],
    [0, -Math.round(b * 1.3), 0xfac832, 0xfff58c, 0x7a4a12],
  ];
  balloons.forEach(([bx, by, body, light, ink], i) => {
    if (i < popped) return;
    const cy = by + bob * (i === 2 ? 1 : -1);
    // The string down to the knot.
    const n = Math.max(1, knot.y - (cy + b));
    for (let k = 0; k <= n; k++) plot(Math.round(bx + ((knot.x - bx) * k) / n), cy + b + k, 1, 1, 0x4a4560, alpha);
    disc(plot, bx, cy, b, (x, y) => (x + y < -b * 0.6 ? light : body), ink, alpha);
    plot(bx - Math.round(b * 0.45), cy - Math.round(b * 0.5), 2, 2, 0xffffff, alpha);
    plot(bx - 1, cy + b + 1, 3, 1, ink, alpha);
  });
  // The bomb under the knot, with a fuse spark.
  const r = Math.max(3, Math.round(b * 0.8));
  disc(plot, 0, knot.y + r + 1, r, (x, y) => (x + y < -r * 0.7 ? 0x6a6680 : 0x363247), 0x1b192e, alpha);
  plot(-Math.round(r * 0.4), knot.y + Math.round(r * 0.5), 2, 1, 0xafb7c7, alpha);
  plot(0, knot.y - 1, 1, 2, 0x804394, alpha);
  if (Math.floor(t * 8) % 2 === 0 || t === 0) plot(-1, knot.y - 3, 3, 2, 0xfa8a1a, alpha);
}

/**
 * The BIG ROCKET (Rocket Day), `L` art px long: a red rocket lying along the push (pointing forward and a little up),
 * with a cream nose, white bands, blue fins and a porthole, and a flickering flame behind. The anchor is its middle.
 */
export function bigRocketArt(plot: Plot, L: number, t: number, alpha = 1, firing = false): void {
  const half = Math.round(L / 2);
  const H = Math.max(4, Math.round(L * 0.16));
  // Leaning up by one pixel every `lean` columns.
  const lean = 5;
  const yAt = (x: number): number => -Math.round((x + half) / lean) + Math.round(half / lean);
  for (let x = -half; x <= half; x++) {
    const nose = x > half - H * 2;
    const h = nose ? Math.max(1, Math.round(H * Math.sqrt(Math.max(0, (half - x) / (H * 2))))) : H;
    const y0 = yAt(x);
    plot(x, y0 - h - 1, 1, 2 * h + 2, 0x4a1020, alpha);
    for (let y = -h; y <= h; y++) {
      const col = nose ? (y < 0 ? 0xfffae6 : 0xe6c8a8) : (x + half) % 9 < 2 ? 0xfffae6 : y < -h / 3 ? 0xff7a7a : y > h / 3 ? 0xb02a30 : 0xe8463c;
      plot(x, y0 + y, 1, 1, col, alpha);
    }
  }
  // The porthole.
  const px = Math.round(half * 0.25);
  disc(plot, px, yAt(px), Math.max(2, Math.round(H * 0.55)), (x, y) => (x + y < 0 ? 0xe6f8ff : 0x5584e0), 0x1d3a6a, alpha);
  // Fins at the tail, top and bottom.
  for (let k = 0; k < H; k++) {
    plot(-half + k, yAt(-half + k) - H - 1 - (H - k), 1, H - k, 0x3f6fc8, alpha);
    plot(-half + k, yAt(-half + k) + H + 2, 1, H - k, 0x3f6fc8, alpha);
  }
  // The flame: longer when it fires.
  const f = (firing ? 2 : 1) * (Math.floor(t * 12) % 2 === 0 ? 1 : 0.75);
  const fl = Math.round(H * 2.2 * f);
  for (let k = 1; k <= fl; k++) {
    const w = Math.max(1, Math.round(H * 0.8 * (1 - k / (fl + 1))));
    plot(-half - k, yAt(-half) - w, 1, 2 * w + 1, k < fl * 0.4 ? 0xfff58c : k < fl * 0.75 ? 0xfac832 : 0xfa8a1a, alpha);
  }
}

/**
 * The TOWER CANNON (Cannon Day), `W` art px each side and `H` tall: a wooden siege tower of posts and cross braces with
 * a platform on top, and a big black cannon on it pointing forward and up, with a smoke puff after a shot. The anchor
 * is the ground centre.
 */
export function cannonTowerArt(plot: Plot, W: number, H: number, t: number, alpha = 1, fired = 0): void {
  const deck = H - Math.round(W * 0.9);
  // Two posts with a dark outline, planks between, X braces.
  const post = Math.max(2, Math.round(W * 0.18));
  for (const sx of [-W + post, W - post]) {
    plot(sx - post - 1, -deck, 2 * post + 2, deck, 0x4a2a1a, alpha);
    plot(sx - post, -deck, 2 * post, deck, 0xc8853a, alpha);
    plot(sx, -deck, post, deck, 0x9a5a28, alpha);
  }
  for (let y = 8; y < deck - 2; y += 14) plot(-W + post, -y, 2 * (W - post), 2, 0x7a4a22, alpha);
  for (let y = 4; y < deck - 10; y += 14) {
    const span = 2 * (W - 2 * post);
    for (let k = 0; k <= span; k++) {
      const yy = Math.round((k * 12) / span);
      plot(-W + 2 * post + k, -y - yy - 2, 1, 2, 0x9a5a28, alpha);
      plot(-W + 2 * post + k, -y - 12 + yy - 2, 1, 2, 0x9a5a28, alpha);
    }
  }
  // The platform.
  plot(-W - 2, -deck - 3, 2 * W + 4, 4, 0x4a2a1a, alpha);
  plot(-W - 1, -deck - 2, 2 * W + 2, 2, 0xe0a050, alpha);
  // The cannon: a black barrel rising forward at about 30 degrees, on a red carriage with a wheel.
  const r = Math.max(4, Math.round(W * 0.42));
  const len = Math.round(W * 1.5);
  for (let k = 0; k < len; k++) {
    const x = -Math.round(W * 0.35) + k;
    const y = -deck - r - 2 - Math.round(k * 0.55);
    plot(x, y - r, 1, 2 * r, 0x1b192e, alpha);
    plot(x, y - r + 1, 1, 2 * r - 2, k > len - 3 ? 0x1b192e : 0x363247, alpha);
    plot(x, y - r + 2, 1, 2, 0x6a6680, alpha);
  }
  disc(plot, -Math.round(W * 0.15), -deck - r, r, (x, y) => (x + y < 0 ? 0xe8463c : 0xb02a30), 0x4a1020, alpha);
  disc(plot, -Math.round(W * 0.15), -deck - r, Math.max(1, Math.round(r * 0.35)), () => 0xfac832, null, alpha);
  // A gold band at the muzzle.
  const mx = -Math.round(W * 0.35) + len - 4;
  plot(mx, -deck - r - 2 - Math.round((len - 4) * 0.55) - r, 2, 2 * r, 0xfac832, alpha);
  // The smoke after a shot, drifting up and fading.
  if (fired > 0 && fired < 1) {
    const sx = mx + 6 + Math.round(fired * 10);
    const sy = -deck - r - Math.round(len * 0.55) - 6 - Math.round(fired * 8);
    disc(plot, sx, sy, Math.round(r * (1 + fired)), () => 0xfffae6, null, 0.8 * (1 - fired) * alpha);
  }
  void t;
}

/**
 * The BELL TOWER (Bell Day), `W` art px each side and `H` tall: a stone tower with a red pointed roof and an open
 * arch near the top where a big gold bell hangs; on a ring it swings (`swing` -1..1) and gold ring lines spread.
 * The anchor is the ground centre.
 */
export function bellTowerArt(plot: Plot, W: number, H: number, t: number, alpha = 1, swing = 0, ring = 0): void {
  const roof = Math.round(W * 1.4);
  const body = H - roof;
  // The stone shaft: outline, light stones on the left, shade on the right, mortar lines.
  plot(-W - 1, -body, 2 * W + 2, body, 0x363247, alpha);
  plot(-W, -body + 1, 2 * W, body - 1, 0xd9d4c8, alpha);
  plot(Math.round(W * 0.35), -body + 1, Math.round(W * 0.65), body - 1, 0xafa9b8, alpha);
  for (let y = 6; y < body; y += 6) plot(-W, -y, 2 * W, 1, 0x847e98, alpha);
  for (let y = 6; y < body; y += 6) for (let x = -W + ((y / 6) % 2 === 0 ? 3 : 7); x < W; x += 9) plot(x, -y, 1, 6, 0x847e98, alpha);
  // The arch: a dark opening with a round top.
  const aw = Math.round(W * 0.62);
  const ah = Math.round(W * 1.5);
  const ay = -body + 4;
  for (let y = 0; y < ah; y++) {
    const half = y < aw ? Math.round(Math.sqrt(Math.max(0, aw * aw - (aw - y) * (aw - y)))) : aw;
    plot(-half - 1, ay + y, 2 * half + 2, 1, 0x363247, alpha);
    plot(-half, ay + y, 2 * half, 1, 0x2a2440, alpha);
  }
  // The bell, swinging from the arch's top.
  const br = Math.max(3, Math.round(aw * 0.75));
  const bx = Math.round(swing * aw * 0.35);
  const by = ay + Math.round(ah * 0.3);
  plot(-1, ay + 2, 2, by - ay - 2, 0x4a4560, alpha);
  for (let y = 0; y <= br * 1.4; y++) {
    const half = Math.round(br * 0.55 + (br * 0.45 * y) / (br * 1.4));
    plot(bx - half - 1, by + y, 2 * half + 2, 1, 0x7a4a12, alpha);
    plot(bx - half, by + y, 2 * half, 1, y < 2 ? 0xfff58c : bx - half + 1 < bx - half * 0.3 ? 0xfac832 : 0xfac832, alpha);
    plot(bx - half, by + y, Math.max(1, Math.round(half * 0.6)), 1, 0xffe14d, alpha);
  }
  plot(bx - br - 1, by + Math.round(br * 1.4), 2 * br + 2, 2, 0x7a4a12, alpha);
  plot(bx - 1, by + Math.round(br * 1.4) + 2, 2, 2, 0x7a4a12, alpha);
  // The roof: a red spire with a light left face and a gold flag tip.
  for (let y = 0; y < roof; y++) {
    const half = Math.round(((W + 2) * (roof - y)) / roof);
    plot(-half - 1, -body - y - 1, 2 * half + 2, 1, 0x4a1020, alpha);
    plot(-half, -body - y - 1, half, 1, 0xff7a7a, alpha);
    plot(0, -body - y - 1, half, 1, 0xe8463c, alpha);
  }
  plot(0, -body - roof - 5, 1, 5, 0x4a4560, alpha);
  plot(1, -body - roof - 5, 4, 2, 0xfac832, alpha);
  // Ring lines spreading from the bell after a ring.
  if (ring > 0 && ring < 1) {
    const rr = Math.round(br + 4 + ring * W * 1.6);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      plot(Math.round(bx + Math.cos(a) * rr), Math.round(by + br * 0.7 + Math.sin(a) * rr * 0.7), 2, 2, 0xfff58c, (1 - ring) * alpha);
    }
  }
  void t;
}

/**
 * The lava geyser (Lava Day), the same outline as the sim's heroSolid (lavaGeyser): a dark basalt cone 3 m tall, `W` art
 * px each side at its foot, a fountain of lava half as wide rising out of it to `H`, and a splashing crown at the top.
 * Hot colours run up the jet (yellow core, orange, red rim), bright bubbles turn in the crown, droplets fall off its
 * sides. `burst` 0..1 (after the hit): the jet flares brighter and the crown throws more drops.
 */
export function lavaGeyserArt(plot: Plot, W: number, H: number, t: number, alpha = 1, burst = 0): void {
  const cone = 24;
  const jet = Math.round(W * 0.5);
  const crownY = H - 12;
  const crownRx = Math.round(W * 0.85);
  const crownRy = 12;
  // The jet: rows from the cone's top to the crown's middle, the core flowing up.
  for (let y = cone - 2; y <= crownY; y++) {
    const wob = Math.round(Math.sin(y * 0.35 - t * 9) * 1);
    const l = -jet + wob;
    plot(l - 1, -y, 1, 1, 0x731d48, alpha);
    plot(l, -y, 2 * jet, 1, 0xcc1f3c, alpha);
    plot(l + 1, -y, 2 * jet - 2, 1, 0xfa5119, alpha);
    const core = Math.max(1, Math.round(jet * 0.45));
    plot(-core + wob, -y, 2 * core, 1, (y + Math.floor(t * 30)) % 9 < 3 ? 0xfff9b2 : 0xffb726, alpha);
    plot(l + 2 * jet, -y, 1, 1, 0x731d48, alpha);
  }
  // The crown: a squashed ball of lava, outlined, lit on its upper left, with turning bubbles.
  for (let dy = -crownRy; dy <= crownRy; dy++) {
    const half = Math.round(crownRx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (crownRy * crownRy))));
    if (half <= 0) continue;
    const y = -(crownY - dy);
    plot(-half - 1, y, 2 * half + 2, 1, 0x731d48, alpha);
    plot(-half, y, 2 * half, 1, dy > crownRy * 0.4 ? 0xfa5119 : dy > -crownRy * 0.3 ? 0xffb726 : 0xcc1f3c, alpha);
    if (dy < -crownRy * 0.3 && dy > -crownRy + 2) plot(-half + 2, y, Math.max(1, Math.round(half * 0.6)), 1, 0xfff9b2, alpha);
  }
  for (let k = 0; k < 5; k++) {
    const a = t * 2.2 + k * 1.26;
    const bx = Math.round(Math.cos(a) * crownRx * 0.6);
    const by = Math.round(Math.sin(a) * crownRy * 0.5);
    plot(bx - 1, -(crownY + by) - 1, 3, 3, 0xfff9b2, alpha);
  }
  // Droplets: arcs off both sides of the crown, falling.
  const drops = 6 + Math.round(burst * 8);
  for (let k = 0; k < drops; k++) {
    const p = (t * (0.9 + (k % 3) * 0.2) + k * 0.37) % 1;
    const side = k % 2 === 0 ? 1 : -1;
    const dx = side * (crownRx + p * (10 + (k % 4) * 3 + burst * 12));
    const dy = crownY + 6 - p * p * 60 + p * 14;
    if (dy < cone) continue;
    plot(Math.round(dx), -Math.round(dy), 2, 2, k % 3 === 0 ? 0xfff9b2 : 0xfa5119, alpha * (1 - p * 0.5));
  }
  // The cone: dark basalt, narrowing from W at the foot to 0.45 W at its top, lit on the left, glowing cracks.
  for (let y = 0; y < cone; y++) {
    const half = Math.round(W * (1 - (0.55 * y) / cone));
    plot(-half - 1, -y - 1, 1, 1, 0x1b192e, alpha);
    plot(half, -y - 1, 1, 1, 0x1b192e, alpha);
    plot(-half, -y - 1, 2 * half, 1, 0x504b6b, alpha);
    plot(-half, -y - 1, Math.max(1, Math.round(half * 0.5)), 1, 0x7a7d99, alpha);
    plot(Math.round(half * 0.4), -y - 1, Math.round(half * 0.6), 1, 0x363247, alpha);
  }
  plot(-Math.round(W * 0.45) - 1, -cone - 1, 2 * Math.round(W * 0.45) + 2, 1, 0x1b192e, alpha);
  for (const [cx, cy, len] of [[-W * 0.4, 6, 6], [W * 0.25, 10, 7], [-W * 0.1, 16, 5]] as const)
    for (let k = 0; k < len; k++) plot(Math.round(cx) + (k >> 1), -Math.round(cy) - k, 1, 1, burst > 0 || (k + Math.floor(t * 4)) % 5 !== 0 ? 0xfa5119 : 0xffb726, alpha);
}

/**
 * The king's crown (King's Day), centred on its anchor, `R` art px from the middle to each side: a gold band with
 * gems, five points with pearl tips, red velvet inside, a dark gold outline, lit from the upper left. A glint runs
 * along the band every 1.8 s.
 */
export function crownArt(plot: Plot, R: number, t: number, alpha = 1): void {
  const W = R;
  const bandTop = Math.round(R * 0.15);
  const bandBot = Math.round(R * 0.6);
  const valley = Math.round(R * 0.2);
  const peakMid = Math.round(R * 0.95);
  const peakSide = Math.round(R * 0.75);
  const s = W / 2;
  // The velvet cap behind the points: a red dome over the band.
  for (let x = -W + 3; x <= W - 3; x++) {
    const f = x / (W - 2);
    const h = Math.round(R * 0.62 * Math.sqrt(Math.max(0, 1 - f * f)));
    plot(x, -bandTop - h, 1, h, x < 0 ? 0xc0303a : 0x943b1e, alpha);
  }
  // The points: triangles rising from the band to five peaks (both ends, halfway, and the middle).
  const height = (x: number): number => {
    const k = Math.round((x + W) / s);
    const px = -W + k * s;
    const peak = k === 2 ? peakMid : peakSide;
    const d = Math.min(1, Math.abs(x - px) / (s * 0.55));
    return Math.round(valley + (peak - valley) * (1 - d));
  };
  for (let x = -W; x <= W; x++) {
    const top = height(x);
    if (top <= valley) continue;
    plot(x, -top - 1, 1, 1, 0x5a3a12, alpha);
    plot(x, -top, 1, top - bandTop, x < -W * 0.3 ? 0xfff58c : x < W * 0.35 ? 0xfac832 : 0xd08a1a, alpha);
  }
  // Pearls on the five tips.
  for (let k = 0; k <= 4; k++) {
    const px = Math.round(-W + k * s);
    const py = -(k === 2 ? peakMid : peakSide) - 3;
    plot(px - 2, py - 1, 4, 4, 0x5a3a12, alpha);
    plot(px - 1, py - 2, 2, 6, 0x5a3a12, alpha);
    plot(px - 1, py, 2, 2, 0xfffae6, alpha);
    plot(px - 1, py - 1, 1, 1, 0xffffff, alpha);
  }
  // The band: outlined, gold with a light top row and a shaded bottom row.
  // Rows from the band's top (-bandTop + 2 up) down to its bottom (bandBot): y grows down.
  const yTop = -bandTop + 1;
  const yBot = bandBot;
  plot(-W - 1, yTop - 1, 2 * W + 3, yBot - yTop + 3, 0x5a3a12, alpha);
  plot(-W, yTop, 2 * W + 1, yBot - yTop + 1, 0xfac832, alpha);
  plot(-W, yTop, 2 * W + 1, 2, 0xfff58c, alpha);
  plot(-W, yBot - 1, 2 * W + 1, 2, 0xd08a1a, alpha);
  plot(Math.round(W * 0.4), yTop + 2, Math.round(W * 0.6) + 1, yBot - yTop - 3, 0xe0a82a, alpha);
  // Gems: a red, a blue, a red; each a small outlined diamond with a white glint.
  const gy = Math.round((yTop + yBot) / 2);
  for (const [gx, col] of [[-W * 0.55, 0xe8463c], [0, 0x5584e0], [W * 0.55, 0xe8463c]] as const) {
    const cx = Math.round(gx);
    plot(cx - 3, gy - 1, 7, 3, 0x5a3a12, alpha);
    plot(cx - 2, gy - 2, 5, 5, 0x5a3a12, alpha);
    plot(cx - 2, gy - 1, 5, 3, col, alpha);
    plot(cx - 1, gy - 2, 3, 5, col, alpha);
    plot(cx - 1, gy - 1, 1, 1, 0xffffff, alpha);
  }
  // The glint along the band.
  if (t > 0) {
    const p = (t / 1.8) % 1;
    const x = Math.round(-W + 2 * W * p);
    plot(x, yTop - 3, 1, 7, 0xffffff, alpha);
    plot(x - 3, yTop, 7, 1, 0xffffff, alpha);
  }
}

/**
 * A shooting star (Star Shower), centred on its anchor, `R` art px to its points: a plump five-pointed gold star with a
 * happy face (big eyes, rosy cheeks), outlined in dark gold and lit from the upper left, and a three-colour trail that
 * streams up and back to the left behind it, with twinkles. `t` turns the twinkles; `alpha` fades it.
 */
export function shootingStarArt(plot: Plot, R: number, t: number, alpha = 1): void {
  // The trail: three bands up and back at 35 degrees (cream, pink, sky), tapering, under the star.
  const L = R * 3.2;
  for (let i = 0; i < L; i++) {
    const f = i / L;
    const w = Math.max(1, Math.round(R * 0.55 * (1 - f)));
    const x = Math.round(-R * 0.4 - i);
    const y = Math.round(-R * 0.25 - i * 0.7);
    const a = alpha * (1 - f * 0.85);
    plot(x, y - w, 1, w * 2 + 1, 0x99d4ff, a * 0.8);
    plot(x, y - Math.round(w * 0.6), 1, Math.round(w * 1.2) + 1, 0xf5b0e4, a);
    plot(x, y - Math.round(w * 0.25), 1, Math.round(w * 0.5) + 1, 0xfffae6, a);
  }
  for (let k = 0; k < 6; k++) {
    const p = (t * 0.7 + k * 0.17) % 1;
    const x = Math.round(-R * 0.8 - p * L);
    const y = Math.round(-R * 0.5 - p * L * 0.7 + ((k * 7) % 5) - 2 + (k % 2 === 0 ? -R * 0.4 : R * 0.3));
    if ((k + Math.floor(t * 5)) % 3 === 0) continue;
    plot(x - 1, y, 3, 1, 0xffffff, alpha);
    plot(x, y - 1, 1, 3, 0xffffff, alpha);
  }
  // The star: inside when the distance is under the five-point radius at that angle (point up).
  const inner = R * 0.5;
  const rAt = (a: number): number => {
    const seg = (2 * Math.PI) / 5;
    let u = (a + Math.PI / 2) % seg;
    if (u < 0) u += seg;
    const f = Math.abs(u / seg - 0.5) * 2;
    return inner + (R - inner) * f * f * (3 - 2 * f);
  };
  for (let y = -R - 1; y <= R + 1; y++)
    for (let x = -R - 1; x <= R + 1; x++) {
      const d = Math.hypot(x, y);
      const lim = rAt(Math.atan2(y, x));
      if (d > lim + 1) continue;
      if (d > lim) {
        plot(x, y, 1, 1, 0x7a4a12, alpha);
        continue;
      }
      const lit = (x + y) / R;
      plot(x, y, 1, 1, lit < -0.45 ? 0xfffae6 : lit < -0.1 ? 0xfff58c : lit < 0.45 ? 0xfac832 : 0xe09a2a, alpha);
    }
  // The face: two tall eyes with a white shine, rosy cheeks and a small smile.
  const e = Math.max(1, Math.round(R * 0.12));
  for (const sx of [-1, 1]) {
    const ex = Math.round(sx * R * 0.22) - (sx < 0 ? e : 0);
    plot(ex, -Math.round(R * 0.12), e + 1, e * 2 + 1, 0x1b192e, alpha);
    plot(ex, -Math.round(R * 0.12), 1, 1, 0xffffff, alpha);
    plot(Math.round(sx * R * 0.4) - 1, Math.round(R * 0.12), 3, 2, 0xff8fb4, alpha);
  }
  plot(-2, Math.round(R * 0.22), 5, 1, 0x7a4a12, alpha);
  plot(-3, Math.round(R * 0.22) - 1, 1, 1, 0x7a4a12, alpha);
  plot(3, Math.round(R * 0.22) - 1, 1, 1, 0x7a4a12, alpha);
}

/**
 * The firework crate (Firework Night), the same outline as the sim's heroSolid: a wooden crate `W` art px each side and
 * 3 m tall, and three big rockets standing up out of it side by side (FIREWORK_RACK: red, blue, gold, striped, with cones),
 * the middle one `H` tall. A lit fuse fizzes at the middle rocket's tip. `burst` 0..1 (after the hit): the rockets have gone
 * and sparks fly from the empty crate; below 0: the empty crate alone.
 */
export function fireworkCrateArt(plot: Plot, W: number, H: number, crateH: number, rack: readonly { x: number; hw: number; top: number }[], t: number, alpha = 1, burst = 0): void {
  const cols = [
    [0xe8463c, 0x943b1e, 0xff8f8f],
    [0x5584e0, 0x2c3f8a, 0x99d4ff],
    [0xfac832, 0xb0701a, 0xfff58c],
  ] as const;
  if (burst === 0)
    rack.forEach((r, i) => {
      const [body, shade, lite] = cols[i % 3] ?? cols[0];
      const cx = Math.round(r.x * W);
      const hw = Math.max(2, Math.round(r.hw * W));
      const top = Math.round(r.top * H);
      const cone = Math.round(hw * 1.6);
      // The tube: outlined, striped with cream bands, lit on the left.
      plot(cx - hw - 1, -top + cone - 1, 2 * hw + 2, top - cone + 1, 0x3b1f1a, alpha);
      for (let y = crateH; y < top - cone; y++) {
        const band = Math.floor(y / 6) % 2 === 0;
        plot(cx - hw, -y - 1, 2 * hw, 1, band ? body : 0xfffae6, alpha);
        plot(cx - hw, -y - 1, 1, 1, band ? lite : 0xffffff, alpha);
        plot(cx + hw - Math.max(1, Math.round(hw * 0.5)), -y - 1, Math.max(1, Math.round(hw * 0.5)), 1, band ? shade : 0xd9cdb8, alpha);
      }
      // The cone tip.
      for (let k = 0; k < cone; k++) {
        const half = Math.max(0, Math.round(hw * (1 - k / cone)));
        plot(cx - half - 1, -(top - cone + k) - 1, 2 * half + 2, 1, 0x3b1f1a, alpha);
        if (half > 0) plot(cx - half, -(top - cone + k) - 1, 2 * half, 1, k < cone * 0.5 ? shade : body, alpha);
      }
      // The middle rocket's lit fuse: a short wick and a fizzing spark.
      if (i === 1) {
        plot(cx, -top - 4, 1, 4, 0x3b1f1a, alpha);
        const on = Math.floor(t * 12) % 2 === 0;
        plot(cx - 1, -top - 6, 3, 3, on ? 0xfff58c : 0xfa8a1a, alpha);
        if (on) {
          plot(cx - 3, -top - 7, 1, 1, 0xffffff, alpha);
          plot(cx + 3, -top - 8, 1, 1, 0xfff58c, alpha);
        }
      }
    });
  else if (burst > 0)
    for (let k = 0; k < 10; k++) {
      const p = (burst + k * 0.13) % 1;
      const side = k % 2 === 0 ? 1 : -1;
      const c = cols[k % 3]?.[2] ?? 0xffffff;
      plot(Math.round(side * (4 + p * 30 * (0.5 + (k % 4) * 0.2))), -Math.round(crateH + 6 + p * 40 - p * p * 30), 2, 2, c, alpha * (1 - p));
    }
  // The crate: planks with dark seams, a darker rim, nails, and a gold star stencilled on its front.
  plot(-W - 1, -crateH - 1, 2 * W + 2, crateH + 1, 0x3b1f1a, alpha);
  for (let y = 0; y < crateH; y++) {
    const seam = y % 8 === 7;
    plot(-W, -y - 1, 2 * W, 1, seam ? 0x6a3a2a : y % 8 < 2 ? 0xd08a5a : 0xb86f50, alpha);
    plot(W - Math.round(W * 0.35), -y - 1, Math.round(W * 0.35), 1, seam ? 0x5a2e22 : 0x8a4836, alpha);
  }
  plot(-W, -crateH, 2 * W, 2, 0x8a4836, alpha);
  for (const nx of [-W + 2, W - 3]) for (const ny of [3, crateH - 4]) plot(nx, -ny, 1, 1, 0x3b1f1a, alpha);
  const sy = -Math.round(crateH / 2);
  plot(-1, sy - 4, 3, 9, 0xfac832, alpha);
  plot(-4, sy - 1, 9, 3, 0xfac832, alpha);
  plot(-2, sy - 2, 5, 5, 0xfac832, alpha);
  plot(0, sy - 1, 1, 1, 0xfff58c, alpha);
}

/**
 * The giant spring (Spring Day), the same outline as the sim's heroSolid: an iron base plate `W` art px each side, a
 * steel coil 0.62 W wide each side rising to `H`, and a wide red pad on top with a cream rim. `squash` 0..1 (after the
 * hit): the coil compresses and springs back.
 */
export function giantSpringArt(plot: Plot, W: number, H: number, t: number, alpha = 1, squash = 0): void {
  const base = 6;
  const pad = 10;
  const top = Math.round(H * (1 - 0.3 * squash) + Math.sin(t * 2.4) * 0.6);
  const cw = Math.round(W * 0.62);
  // The coil: stacked steel rings from the base to under the pad. Each ring's back arc (upper) is thin and dark, its
  // front arc (lower) a thick bright wire with a dark outline under it, so the stack reads as one coil.
  const coilBot = base;
  const coilTop = top - pad;
  const loops = 7;
  const pitch = (coilTop - coilBot) / loops;
  const ry = Math.max(2, Math.round(pitch * 0.42));
  plot(-1, -coilTop, 2, coilTop - coilBot, 0x363247, alpha * 0.6);
  for (let k = 0; k < loops; k++) {
    const cy = coilBot + (k + 0.5) * pitch;
    for (let x = -cw; x <= cw; x++) {
      const f = x / cw;
      const e = Math.round(ry * Math.sqrt(Math.max(0, 1 - f * f)));
      // The back arc.
      plot(x, -Math.round(cy + e) - 1, 1, 1, 0x504b6b, alpha);
      // The front arc: outline under, wire, highlight on its upper left.
      const y = -Math.round(cy - e) - 1;
      plot(x, y + 1, 1, 2, 0x1b192e, alpha);
      plot(x, y - 1, 1, 2, x < -cw * 0.2 ? 0xffffff : x < cw * 0.5 ? 0xafb7c7 : 0x7a7d99, alpha);
      plot(x, y - 2, 1, 1, 0x1b192e, alpha);
    }
    // The ring's ends: round turns, outlined.
    plot(-cw - 1, -Math.round(cy) - 2, 2, 3, 0x1b192e, alpha);
    plot(cw - 1, -Math.round(cy) - 2, 2, 3, 0x1b192e, alpha);
  }
  // The base plate: dark iron, outlined, with two bolts.
  plot(-W - 1, -base - 1, 2 * W + 2, base + 1, 0x1b192e, alpha);
  plot(-W, -base, 2 * W, base, 0x504b6b, alpha);
  plot(-W, -base, 2 * W, 1, 0x7a7d99, alpha);
  plot(-W + 3, -3, 2, 2, 0xafb7c7, alpha);
  plot(W - 5, -3, 2, 2, 0xafb7c7, alpha);
  // The pad: a rounded red cushion with a cream rim on top and a dark underside.
  for (let y = 0; y < pad; y++) {
    const inset = y === 0 || y === pad - 1 ? 2 : y === 1 || y === pad - 2 ? 1 : 0;
    const row = -(top - pad + y) - 1;
    plot(-W - 1 + inset, row, 2 * W + 2 - 2 * inset, 1, 0x5a1030, alpha);
    if (y === 0 || y === pad - 1) continue;
    const col = y < 3 ? 0x943b1e : y > pad - 4 ? 0xff8f8f : 0xe8463c;
    plot(-W + inset, row, 2 * W - 2 * inset, 1, col, alpha);
    if (y >= pad - 3) plot(-W + inset + 2, row, Math.round(W * 0.7), 1, 0xfffae6, alpha);
  }
  // A glint on the pad every 1.5 s.
  if (t > 0 && (t / 1.5) % 1 < 0.25) {
    const x = Math.round(-W * 0.5 + W * ((t / 1.5) % 1) * 4);
    plot(x, -top - 2, 1, 4, 0xffffff, alpha);
    plot(x - 1, -top - 1, 3, 1, 0xffffff, alpha);
  }
}
