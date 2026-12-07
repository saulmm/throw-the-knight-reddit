/**
 * Bakes the store and community art for Throw the Knight.
 *
 * Run: npx tsx art/marketing/build.ts [name ...]
 * With no name it bakes everything. Output goes to assets/marketing/ and
 * review views (full size, 25 %, greyscale) to docs/marketing/.
 * It reads the game's sheets and zone art; it never writes there.
 */
import { Img, grey, shrink } from './lib';
import { launchStill, FEAT_W, FEAT_H } from './featuring';
import { iconArt, ICON } from './icon';
import { banner } from './banner';
import { tileArt } from './tile';
import { howTo, todaysField, hallOfFame } from './community';
import { featuringFrames, totalTicks } from './anim';
import { writeGif } from '../gif';
import { statSync } from 'node:fs';
import { hex } from './lib';

const OUT = 'assets/marketing';
const DOCS = 'docs/marketing';

/** Enlarges by k with nearest neighbour and crops to the exact target, centred unless an offset is given. */
export function deliver(src: Img, k: number, w: number, h: number, ox?: number, oy?: number): Img {
  const big = src.scaled(k);
  if (big.w < w || big.h < h) throw new Error(`source ${src.w}x${src.h} x${k} is smaller than ${w}x${h}`);
  const x0 = ox ?? Math.floor((big.w - w) / 2);
  const y0 = oy ?? Math.floor((big.h - h) / 2);
  const out = new Img(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((y + y0) * big.w + x + x0) * 4;
      for (let c = 0; c < 4; c++) out.data[(y * w + x) * 4 + c] = big.data[i + c] ?? 0;
    }
  return out;
}

function opaqueCheck(name: string, img: Img): void {
  for (let i = 3; i < img.data.length; i += 4)
    if (img.data[i] !== 255) throw new Error(`${name}: transparent pixel at ${(i - 3) / 4}`);
}

function save(name: string, img: Img): void {
  opaqueCheck(name, img);
  img.save(`${OUT}/${name}`);
}

/** Review views: 25 % and greyscale at 25 %. */
function review(name: string, img: Img): void {
  const small = shrink(img, 4);
  small.save(`${DOCS}/${name.replace('.png', '')}-25.png`);
  grey(small).save(`${DOCS}/${name.replace('.png', '')}-grey.png`);
}

/** A review strip for small icons: native x8, the 48 px view (area average) x4, and its greyscale. */
function iconReview(name: string, art: Img): void {
  const at48 = shrink(art.scaled(3), 2);
  const strip = new Img(art.w * 8 + 48 * 4 * 2 + 32, Math.max(art.h * 8, 48 * 4));
  strip.fill(hex('#2a2840'));
  strip.blit(art.scaled(8), 0, 0);
  strip.blit(at48.scaled(4), art.w * 8 + 16, 0);
  strip.blit(grey(at48).scaled(4), art.w * 8 + 32 + 48 * 4, 0);
  strip.save(`${DOCS}/${name}-review.png`);
  at48.save(`${DOCS}/${name}-48.png`);
}

const jobs: Record<string, () => void> = {
  icon: () => {
    const art = iconArt();
    for (const s of [1024, 512, 256]) save(`app-icon-${s}.png`, art.scaled(s / ICON));
    iconReview('app-icon', art);
    // The subreddit icon: the same art; it keeps inside the round crop (checked in iconArt).
    save('subreddit-icon-256.png', art.scaled(256 / ICON));
  },
  banners: () => {
    // Desktop: 640 x 128 native, x3.
    const d = banner({ w: 640, h: 128, gy: 104, knightAt: [0.7, 46], arcTop: -6 });
    const dd = d.scaled(3);
    save('banner-desktop-1920x384.png', dd);
    review('banner-desktop-1920x384.png', dd);
    // Mobile: 400 x 120 native, x4.
    const m = banner({ w: 400, h: 120, gy: 98, knightAt: [0.66, 40], arcTop: -4 });
    const mm = m.scaled(4);
    save('banner-mobile-1600x480.png', mm);
    review('banner-mobile-1600x480.png', mm);
    // Old Reddit: 550 x 100 native, x2.
    const o = banner({ w: 550, h: 100, gy: 80, knightAt: [0.7, 34], arcTop: -8 });
    const oo = o.scaled(2);
    save('banner-old-reddit-1100x200.png', oo);
    review('banner-old-reddit-1100x200.png', oo);
  },
  featuring: () => {
    const still = launchStill({ w: FEAT_W, h: FEAT_H });
    const a = deliver(still, 8, 1920, 1080);
    save('featuring-1920x1080.png', a);
    review('featuring-1920x1080.png', a);
    // 1200 x 675: x5 of the same scene, 240 x 135 exactly.
    save('featuring-1200x675.png', deliver(still, 5, 1200, 675));
    still.scaled(3).save(`${DOCS}/featuring-native-x2.png`);
    // The fallback is the same still: the strongest single frame.
    save('fallback-1920x1080.png', a);
  },
  tile: () => {
    const sq = tileArt(100, 100);
    const a = sq.scaled(12);
    save('tile-1200x1200.png', a);
    review('tile-1200x1200.png', a);
    save('tile-600x600.png', sq.scaled(6));
    const wide = tileArt(160, 90).scaled(8);
    save('tile-1280x720.png', wide);
    review('tile-1280x720.png', wide);
  },
  community: () => {
    for (const [name, art] of [['post-how-to-1080.png', howTo()], ['post-todays-field-1080.png', todaysField()], ['post-hall-of-fame-1080.png', hallOfFame()]] as const) {
      const big = art.scaled(6);
      save(name, big);
      review(name, big);
    }
  },
  gif: () => {
    const fr = featuringFrames();
    const path = `${OUT}/featuring.gif`;
    writeGif(path, fr.map((f) => f.img), fr.map((f) => f.hold), 4, hex('#77aee6'));
    const kb = Math.round(statSync(path).size / 1024);
    console.log(`featuring.gif: ${fr.length} frames, ${(totalTicks(fr) / 60).toFixed(2)} s, ${kb} KB`);
    if (kb > 8000) throw new Error('featuring.gif is over 8 MB');
    // Contact sheet of every frame at 1x, for review.
    const cols = 6;
    const sheet = new Img(cols * 242, Math.ceil(fr.length / cols) * 137);
    fr.forEach((f, i) => sheet.blit(f.img, (i % cols) * 242, Math.floor(i / cols) * 137));
    sheet.save(`${DOCS}/featuring-gif-frames.png`);
  },
};

const want = process.argv.slice(2);
for (const [name, job] of Object.entries(jobs)) {
  if (want.length > 0 && !want.includes(name)) continue;
  job();
  console.log(`baked ${name}`);
}
