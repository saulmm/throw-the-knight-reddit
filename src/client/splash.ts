/**
 * Inline splash: the first screen in the Reddit feed. Plain DOM and one small
 * canvas. The picture paints from the post's day at once; the stats fill in
 * when GET /api/splash answers (1.5 s timeout, fallbacks otherwise).
 */
import { context, requestExpandedMode } from '@devvit/web/client';
import { avatarSrcOk, helmetCanvas } from './avatar';
import { fetchSplash, type SplashData } from './splash/api';
import { POINTS, SPRITES, type SpriteName } from './splash/atlas';
import { dailyLook, todayUtc } from './splash/daily';
import { Scene, atlasImageUrl, frameAt, type Box } from './splash/scene';
import { biomeIndex, biomeName } from '../shared/sim/zones';
import { dayTwist, twistChip, twistName, twistRule } from './twistArt';
import uiPng from '../../assets/sprites/gba/ui/ui.png?url';
import uiJson from '../../assets/sprites/gba/ui/ui.json';
import { group1, groupInt } from '../shared/format';

/** Attribution in the corner: the community the post lives in, from the Devvit context. */
function attribution(): string {
  const sub = (context as { subredditName?: string } | undefined)
    ?.subredditName;
  return typeof sub === 'string' && sub.length > 0
    ? `a daily game on r/${sub}`
    : 'a daily game on Reddit';
}
const ATLAS_W = 512;

const params = new URLSearchParams(location.search);
const $ = <T extends HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

const card = $<HTMLElement>('card');
const canvas = $<HTMLCanvasElement>('scene');
const logo = $<HTMLElement>('logo');
const spark = $<HTMLElement>('spark');
const day = $<HTMLElement>('day');
const dayNum = $<HTMLElement>('day-num');
const dayDate = $<HTMLElement>('day-date');
const by = $<HTMLElement>('by');
const tagline = $<HTMLElement>('tagline');
const tag = $<HTMLElement>('tag');
const dock = $<HTMLElement>('dock');
const challengeEl = $<HTMLElement>('challenge');
const play = $<HTMLButtonElement>('play');

/** The post's day: ?day= for review, then the post data, then today. */
function postDay(): string {
  const q = params.get('day');
  if (q !== null) return q;
  const pd = (context as { postData?: Record<string, unknown> } | undefined)
    ?.postData;
  const d = pd?.['day'];
  return typeof d === 'string' ? d : todayUtc();
}

/** A shared-throw post opens a replay, so its button says Play, not Throw (user, 2026-11-20). */
function isReplayPost(): boolean {
  if (params.get('kind') === 'replay') return true;
  const pd = (context as { postData?: Record<string, unknown> } | undefined)?.postData;
  return pd?.['kind'] === 'replay';
}
if (isReplayPost()) {
  const txt = play.querySelector<HTMLElement>('.play-txt');
  if (txt !== null) txt.textContent = 'Play!';
  play.setAttribute('aria-label', 'Play the replay');
}

const look = dailyLook(postDay());
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const scene = new Scene(canvas, look);
document.documentElement.dataset['zone'] = look.zone;
document.documentElement.dataset['daylight'] = look.daylight;
// For the capture scripts: the operator, the bombs, the extra, the cast, the time of day, the land, and the twist.
(window as unknown as { __splashComp?: string }).__splashComp = `${look.op} ${look.bombs} ${look.extra} ${look.flier}${look.beside !== null ? `+${look.beside}` : ''} ${look.daylight} ${look.zone} ${look.twist ?? '-'}`;

// ---------- today's one thing ----------

/** The zone marks of the ui sheet (art/ui/build.ts), one per biome, as the result card shows them. */
const UI_FRAMES = (
  uiJson as unknown as {
    frames: Record<string, { x: number; y: number; w: number; h: number }>;
  }
).frames;
let uiImage: HTMLImageElement | null = null;

/** Today's one thing (user, 2026-11-14: not all the lands): the day's twist, or else the featured land, as a small cream tag. */
const SHOW_LAND_TAG = false as boolean;

function renderTag(k: number): void {
  tag.replaceChildren();
  tag.hidden = false;
  const day = postDay();
  const tw = dayTwist(day);
  if (tw !== null) {
    // The rule under the name, as on the aim chip (review 6, R6-9: the card that decides the tap showed no rule).
    tag.append(twistChip(tw, 1, 'twist-chip', true, day));
    tag.setAttribute('aria-label', `Today's theme: ${twistName(tw, day)}. ${twistRule(tw, day)}`);
    return;
  }
  // No land tag (user, 2026-11-16: "don't show the village thing"); the backdrop already shows the day's land.
  tag.hidden = true;
  if (SHOW_LAND_TAG === false) return;
  const featured = look.zone;
  if (featured === undefined) return;
  tag.setAttribute('aria-label', `Today: ${biomeName(featured)}`);
  const f = UI_FRAMES[`zone-${biomeIndex(featured)}-0`];
  const name = document.createElement('span');
  name.textContent = biomeName(featured);
  if (f === undefined) {
    tag.append(name);
    return;
  }
  const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
  const cv = document.createElement('canvas');
  cv.width = f.w * k * dpr;
  cv.height = f.h * k * dpr;
  cv.style.width = `${f.w * k}px`;
  cv.style.height = `${f.h * k}px`;
  tag.append(cv, name);
  const paint = (img: HTMLImageElement): void => {
    const ctx = cv.getContext('2d');
    if (ctx === null) return;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, cv.width, cv.height);
  };
  uiImage ??= Object.assign(new Image(), { src: uiPng });
  const img = uiImage;
  if (img.complete && img.naturalWidth > 0) paint(img);
  else img.addEventListener('load', () => paint(img), { once: true });
}

// ---------- sprites in the DOM ----------

/** Sets an element's size and background to one atlas sprite at scale k. */
function sprite(el: HTMLElement, name: SpriteName, k: number): void {
  const [x, y, w, h] = SPRITES[name];
  el.style.width = `${w * k}px`;
  el.style.height = `${h * k}px`;
  el.style.backgroundImage = `url("${atlasImageUrl()}")`;
  el.style.backgroundSize = `${ATLAS_W * k}px auto`;
  el.style.backgroundPosition = `${-x * k}px ${-y * k}px`;
}

// ---------- the challenge ----------

const metres = (n: number): string =>
group1(n);
const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

type Challenge = { html: string; label: string; face?: string | null };

/** The one challenge line: beat the leader, hold the lead, or throw first. */
function challenge(data: SplashData | null): Challenge {
  const top = data?.top;
  if (top !== undefined) {
    const face = top.avatarUrl ?? null;
    if (data?.username !== undefined && top.name === `u/${data.username}`) {
      return {
        face,
        html: `You lead with <b>${metres(top.distance)} m</b>. Hold on!`,
        label: `You lead today with ${metres(top.distance)} metres`,
      };
    }
    return {
      face,
      html: `Beat <b>${esc(top.name)}</b> · <b>${metres(top.distance)} m</b>`,
      label: `Beat ${top.name}, today's leader, at ${metres(top.distance)} metres`,
    };
  }
  // Nobody threw today yet: yesterday's winner (a real player from the server) is the mark to beat.
  const y = data?.yesterday;
  if (y !== undefined && top === undefined) {
    return {
      face: y.avatarUrl ?? null,
      // Short enough for a 320 px card with a 20-letter name: whole metres, no verb (the label says it in full).
      html: `Yesterday: <b>${esc(y.name)}</b> · <b>${groupInt(Math.round(y.distance))} m</b>`,
      label: `Yesterday ${y.name} won with ${metres(y.distance)} metres. Throw first today`,
    };
  }
  if (data !== null && data.players === 0)
    return {
      html: 'Be the <b>first knight</b> today!',
      label: 'Nobody has played today yet',
    };
  return {
    html: '<b>5 throws</b> a day. How far can you go?',
    label: 'Five scored throws a day',
  };
}

/** The leader's face: the snoovatar in a round ink frame, or the knight's helmet when there is none or it fails. */
function face(url: string | null, size: number): HTMLElement {
  const box = document.createElement('i');
  box.className = 'face';
  box.setAttribute('aria-hidden', 'true');
  box.style.width = `${size}px`;
  box.style.height = `${size}px`;
  const helmet = (): void => {
    const cv = helmetCanvas(
      Math.max(1, Math.round((size * (window.devicePixelRatio || 1)) / 12))
    );
    cv.className = 'face-helmet';
    box.classList.add('face-none');
    box.replaceChildren(cv);
  };
  if (url === null || !avatarSrcOk(url)) {
    helmet();
    return box;
  }
  const img = document.createElement('img');
  img.alt = '';
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  // A full-body snoovatar shows its head; a headshot fills the disc.
  if (!/headshot/i.test(url)) img.classList.add('face-body');
  img.addEventListener('error', helmet, { once: true });
  img.src = url;
  box.append(img);
  return box;
}

let data: SplashData | null = null;

function renderChallenge(): void {
  const c = challenge(data);
  challengeEl.setAttribute('aria-label', c.label);
  const span = document.createElement('span');
  span.className = 'txt';
  span.innerHTML = c.html;
  challengeEl.classList.toggle('no-face', c.face === undefined);
  challengeEl.replaceChildren(
    ...(c.face !== undefined ? [face(c.face, 20), span] : [span])
  );
}

// ---------- layout ----------

const LOGO = SPRITES['logo'];
/** Rows of grass under the walking line in the ground strips: the dock sits on the soil below. */
const GRASS = 14;

/** A DOM box in internal scene px. */
function boxOf(el: HTMLElement, s: number): Box | null {
  const r = rectOf(el);
  if (r.width === 0 || r.height === 0) return null;
  return {
    x0: Math.floor(r.left / s),
    y0: Math.floor(r.top / s),
    x1: Math.ceil(r.right / s),
    y1: Math.ceil(r.bottom / s),
  };
}

/**
 * The card's zoom: a big viewport shows the feed-card layout (about 700 x 510) enlarged by a whole
 * factor, so a 1400 x 1020 window looks like the approved card on a 2x screen, not a sparse poster
 * with tiny text and controls.
 */
const CARD_W = 700;
const CARD_H = 510;
let zoom = 1;

/** An element's box in card px (undoes the zoom). */
function rectOf(el: HTMLElement): { left: number; top: number; right: number; bottom: number; width: number; height: number } {
  const r = el.getBoundingClientRect();
  const c = card.getBoundingClientRect();
  return {
    left: (r.left - c.left) / zoom,
    top: (r.top - c.top) / zoom,
    right: (r.right - c.left) / zoom,
    bottom: (r.bottom - c.top) / zoom,
    width: r.width / zoom,
    height: r.height / zoom,
  };
}

function layout(): void {
  const rw = Number(params.get('w'));
  const rh = Number(params.get('h'));
  const review = rw > 0 && rh > 0;
  if (review) document.documentElement.classList.add('review');
  const VW = review ? rw : window.innerWidth;
  const VH = review ? rh : window.innerHeight;
  zoom = Math.max(1, Math.floor(Math.min(VW / CARD_W, VH / CARD_H)));
  card.classList.toggle('zoomed', zoom > 1);
  if (review || zoom > 1) {
    card.style.width = `${Math.floor(VW / zoom)}px`;
    card.style.height = `${Math.floor(VH / zoom)}px`;
  } else {
    card.style.width = '';
    card.style.height = '';
  }
  card.style.transform = zoom > 1 ? `scale(${zoom})` : '';
  const W = card.clientWidth;
  const H = card.clientHeight;
  const s = Math.max(1, Math.floor(Math.min(W / 120, H / 150)));
  const wide = W >= 560;
  const compact = H < 400;
  card.classList.toggle('wide', wide);
  card.classList.toggle('compact', compact);
  document.documentElement.style.setProperty('--u', `${s}px`);

  // The title: big at the top left on wide cards, centred on tall phone cards, smaller on short cards.
  const logoK = wide
    ? Math.max(2, Math.min(s + 1, Math.floor((H * 0.25) / LOGO[3])))
    : compact
      ? Math.max(1, Math.min(s, Math.floor((W * 0.34) / LOGO[2])))
      : Math.max(1, Math.min(s, Math.floor((W * 0.55) / LOGO[2])));
  logoScale = logoK;
  sprite(logo, 'logo', logoK);
  const lw = LOGO[2] * logoK;
  const lh = LOGO[3] * logoK;
  const pad = compact ? 8 : 12;
  const centred = !wide && !compact;
  const logoX = centred ? Math.round((W - lw) / 2) : pad;
  const logoY = centred ? 10 : pad - 2;
  logo.style.left = `${logoX}px`;
  logo.style.top = `${logoY}px`;
  placeSpark();

  // The day: top right, or the top left corner beside a centred title.
  const dn = data?.dayNumber ?? look.dayNumber;
  dayNum.textContent = `Day ${dn}`;
  dayDate.textContent = data?.dateLabel ?? look.dateLabel;
  day.classList.toggle('right', !centred);
  day.style.top = `${pad}px`;
  day.style.left = centred ? `${pad - 2}px` : '';
  day.style.right = centred ? '' : `${pad}px`;

  // Today's twist or land: under the day on the right, or in the top right corner beside a centred title
  // (under the title when the corner is too narrow).
  renderTag(compact ? 1 : 2);
  const dayBox = rectOf(day);
  let below = logoY + lh;
  if (centred) {
    const gutter = (W - lw) / 2 - pad;
    if (tag.offsetWidth <= gutter - 2) {
      tag.style.left = '';
      tag.style.right = `${pad}px`;
      tag.style.top = `${pad}px`;
    } else {
      tag.style.right = '';
      tag.style.left = `${Math.round((W - tag.offsetWidth) / 2)}px`;
      tag.style.top = `${Math.round(below + 4)}px`;
      below += tag.offsetHeight + 4;
    }
  } else {
    tag.style.left = '';
    tag.style.right = `${pad}px`;
    tag.style.top = `${Math.round(dayBox.bottom + 6)}px`;
  }

  // The one-line description under the title: what the game is, at a glance in the feed (judge audit, JUDGE-1).
  // On every card where it fits beside the picture; the tableau keeps out of its box (keepOut below).
  tagline.hidden = false;
  const tw = tagline.offsetWidth;
  if (tw > W - 2 * pad) tagline.hidden = true;
  else {
    const tx = wide || centred ? logoX + Math.round((lw - tw) / 2) : logoX;
    tagline.style.left = `${Math.max(pad, Math.min(W - pad - tw, tx))}px`;
    tagline.style.top = `${below + (wide ? 8 : 5)}px`;
  }

  by.textContent = attribution();
  renderChallenge();

  const dockTop = rectOf(dock).top;
  // The scene's grain, as in the game's aim screen: about 2.2 CSS px per art pixel on a phone card and
  // about 1.5 on the wide feed card (fractional, drawn sharp-bilinear by the scene), never coarser.
  // A grain near a whole number snaps to it, so it draws with plain nearest neighbour.
  // A tall phone card has sky to spare: its tableau is one step larger (review 6, R6-9: characters about 16 px), and
  // larger again so the sky over the castle is at most about a fifth of the picture (review 7, R7-9: a third was empty).
  let px = Math.max(1, Math.min(s + 1, wide || compact ? W / 195 : W / 138, wide || compact ? H / 330 : H / 236));
  if (Math.abs(px - Math.round(px)) < 0.08) px = Math.round(px);
  const w = Math.ceil(W / px);
  const h = Math.ceil(H / px);
  canvas.style.width = `${w * px}px`;
  canvas.style.height = `${h * px}px`;
  const dpr = Math.max(1, window.devicePixelRatio || 1) * zoom;
  const keepOut = [logo, tagline, day, tag]
    .map((el) => boxOf(el, px))
    .filter((b): b is Box => b !== null);
  scene.setLayout({
    w,
    h,
    ground: Math.floor(dockTop / px) - (compact ? GRASS - 5 : GRASS),
    keepOut,
    scale: px * dpr,
  });
  if (reduced && scene.ready) scene.render(0, true);
}

/** The fuse spark: a 5 x 5 sprite centred on the fuse tip of the logo. */
function placeSpark(): void {
  sprite(spark, sparkFrame, logoScale);
  spark.style.left = `${(POINTS.logoSpark[0] - 2) * logoScale}px`;
  spark.style.top = `${(POINTS.logoSpark[1] - 3) * logoScale}px`;
}

let logoScale = 2;
let sparkFrame: SpriteName = 'spark-0';

// ---------- the loop ----------

let t0 = performance.now();
const tickNow = (): number =>
  Math.floor(((performance.now() - t0) * 60) / 1000);

/** One timing mark at the first full picture (docs/perf.md load3). */
let drawnMarked = false;
function markDrawn(): void {
  if (drawnMarked) return;
  drawnMarked = true;
  performance.mark('moe:splash-drawn');
}

function frame(): void {
  const t = tickNow();
  scene.render(t);
  markDrawn();
  const f = frameAt('spark', t);
  if (f !== sparkFrame) {
    sparkFrame = f;
    placeSpark();
  }
  if (scene.launching && t - launchTick > 120) scene.resetLaunch();
  if (document.hidden) running = false;
  else requestAnimationFrame(frame);
}

let running = false;
function start(): void {
  if (running || reduced || !scene.ready) return;
  running = true;
  requestAnimationFrame(frame);
}

let launchTick = 0;

play.addEventListener('click', (e) => {
  // The expanded game must open inside this trusted click handler, at once.
  requestExpandedMode(e, 'game');
  if (!reduced) {
    launchTick = tickNow();
    scene.launch(launchTick);
  }
});
// A short pressed look for taps too fast for :active to show.
play.addEventListener('pointerdown', () => play.classList.add('pressed'), {
  passive: true,
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave'])
  play.addEventListener(
    ev,
    () => setTimeout(() => play.classList.remove('pressed'), 90),
    { passive: true }
  );

layout();
addEventListener('resize', layout, { passive: true });

void scene.load().then(() => {
  layout();
  if (reduced) {
    scene.render(0, true);
    markDrawn();
  } else {
    t0 = performance.now();
    start();
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) start();
});

// Dev review only: ?data=empty|played|logged-out|slow goes to the local stub.
let query = '';
if (import.meta.env.DEV) {
  const q = new URLSearchParams({
    day: look.day,
    data: params.get('data') ?? 'played',
  });
  query = `?${q.toString()}`;
}
void fetchSplash(query).then((d) => {
  data = d;
  layout();
});
