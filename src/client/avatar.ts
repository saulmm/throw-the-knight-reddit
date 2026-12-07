/**
 * Players' faces next to their names: the Reddit snoovatar, small and round
 * in a dark pixel frame, or the knight's helmet when there is no picture or it
 * does not load. Shared by the splash (plain DOM) and the game's name tags
 * (a canvas that becomes a Phaser texture). No Phaser import here: the splash
 * must stay small.
 */

/** The disc is this many art pixels across: a 1 px ink ring around a 10 px picture. */
export const AVATAR_PX = 12;

const INK = '#1b192e';
const SKY = '#afe3fa';

/** The disc, row by row; X is inside (ring or picture). */
const DISC = [
  '....XXXX....',
  '..XXXXXXXX..',
  '.XXXXXXXXXX.',
  '.XXXXXXXXXX.',
  'XXXXXXXXXXXX',
  'XXXXXXXXXXXX',
  'XXXXXXXXXXXX',
  'XXXXXXXXXXXX',
  '.XXXXXXXXXX.',
  '.XXXXXXXXXX.',
  '..XXXXXXXX..',
  '....XXXX....',
];

/** The knight's helmet, typed by hand, light from the upper left. Placed at (2, 2) in the disc. */
const HELMET = [
  '....Rr..', // plume
  '...RRr..',
  '.OOOOOO.',
  'OLLBBBSO',
  'OLBBBBSO',
  'OKKKKKKO', // visor slit
  'OBBSBSSO',
  'OSSSSSSO',
  '.OOOOOO.',
];
const HELMET_COLOURS: Record<string, string> = {
  O: '#3f3f61',
  S: '#6f7894',
  B: '#adbdcc',
  L: '#f0f7fa',
  K: INK,
  R: '#eb493b',
  r: '#b2243c',
};

const inside = (x: number, y: number): boolean => DISC[y]?.[x] === 'X';
const onRing = (x: number, y: number): boolean => inside(x, y) && (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1));

/** Cuts the art canvas to the disc and draws the ink ring. */
function frameDisc(ctx: CanvasRenderingContext2D): void {
  for (let y = 0; y < AVATAR_PX; y++) {
    for (let x = 0; x < AVATAR_PX; x++) {
      if (!inside(x, y)) ctx.clearRect(x, y, 1, 1);
      else if (onRing(x, y)) {
        ctx.fillStyle = INK;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
}

function artCanvas(): { cv: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const cv = document.createElement('canvas');
  cv.width = AVATAR_PX;
  cv.height = AVATAR_PX;
  const ctx = cv.getContext('2d');
  return ctx === null ? null : { cv, ctx };
}

/** The art canvas enlarged `k` times with nearest neighbour. */
function enlarge(src: HTMLCanvasElement, k: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = AVATAR_PX * k;
  out.height = AVATAR_PX * k;
  const ctx = out.getContext('2d');
  if (ctx !== null) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 0, 0, out.width, out.height);
  }
  return out;
}

/** The helmet in the round frame, `k` device pixels per art pixel. */
export function helmetCanvas(k: number): HTMLCanvasElement {
  const a = artCanvas();
  if (a === null) return document.createElement('canvas');
  const { cv, ctx } = a;
  ctx.fillStyle = SKY;
  ctx.fillRect(0, 0, AVATAR_PX, AVATAR_PX);
  HELMET.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = HELMET_COLOURS[row[x] ?? '.'];
      if (c === undefined) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x + 2, y + 2, 1, 1);
    }
  });
  frameDisc(ctx);
  return enlarge(cv, k);
}

/**
 * A hand-typed 12 x 12 portrait in the round frame (the catapult crew's faces, shared/crew.ts): one character per
 * texel, '.' the background colour, the rest from `colours`; `k` device pixels per art pixel.
 */
export function portraitCanvas(rows: readonly string[], colours: Readonly<Record<string, string>>, background: string, k: number): HTMLCanvasElement {
  const a = artCanvas();
  if (a === null) return document.createElement('canvas');
  const { cv, ctx } = a;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, AVATAR_PX, AVATAR_PX);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = colours[row[x] ?? '.'];
      if (c === undefined) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  frameDisc(ctx);
  return enlarge(cv, k);
}

/** Reddit's image hosts (the server keeps only these), or a same-origin path for local review. */
export function avatarSrcOk(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > 1024) return false;
  if (/^\/(?!\/)[\w./-]+$/.test(url)) return true;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    return u.protocol === 'https:' && ['redd.it', 'redditmedia.com', 'redditstatic.com', 'reddit.com'].some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/**
 * Not verified on Reddit: a full-body snoovatar has the head in its upper
 * middle, so the picture is a square from there. A headshot URL is used whole.
 */
export function headCrop(url: string, w: number, h: number): { sx: number; sy: number; side: number } {
  if (/headshot/i.test(url) || Math.abs(w - h) < 2) {
    const side = Math.min(w, h);
    return { sx: (w - side) / 2, sy: (h - side) / 2, side };
  }
  const side = Math.min(w, h) * 0.6;
  return { sx: (w - side) / 2, sy: h * 0.04, side };
}

/**
 * The snoovatar as pixel art: the head scaled to the 10 px disc, the ink ring
 * round it, enlarged `k` times. Resolves null when the URL is not allowed, the
 * image fails, or the host sends no CORS header (the canvas would be tainted).
 */
export function pixelAvatar(url: string, k: number): Promise<HTMLCanvasElement | null> {
  if (!avatarSrcOk(url)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onerror = () => resolve(null);
    img.onload = () => {
      try {
        const a = artCanvas();
        if (a === null || img.naturalWidth === 0) return resolve(null);
        const { cv, ctx } = a;
        ctx.fillStyle = SKY;
        ctx.fillRect(0, 0, AVATAR_PX, AVATAR_PX);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const c = headCrop(url, img.naturalWidth, img.naturalHeight);
        ctx.drawImage(img, c.sx, c.sy, c.side, c.side, 1, 1, AVATAR_PX - 2, AVATAR_PX - 2);
        frameDisc(ctx);
        // Throws here when the image tainted the canvas.
        ctx.getImageData(0, 0, 1, 1);
        resolve(enlarge(cv, k));
      } catch {
        resolve(null);
      }
    };
    img.src = url;
  });
}
