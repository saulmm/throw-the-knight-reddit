import { writeFileSync, mkdirSync } from 'node:fs';
import { CONTACT, FPS } from './config';
import { Img, hex } from './image';
import type { RGB } from './palette';

/**
 * An animation. `holds` gives ticks of a 60 Hz clock per frame, for unequal
 * holds; without it the frames play at `fps`. `effect` marks effect and
 * background sheets, which may use more colours than a character.
 */
export type Anim = {
  name: string;
  frames: Img[];
  fps?: number;
  holds?: readonly number[];
  effect?: boolean;
};

/**
 * Temporal pass (research section 3, step 8): a pixel that changes from the
 * previous frame while none of its neighbours change is a pop, not motion,
 * so it keeps the previous frame's pixel. Frames must share one size.
 */
export function stabilise(frames: readonly Img[]): Img[] {
  const out: Img[] = [];
  for (const [i, f] of frames.entries()) {
    const prev = out[i - 1];
    if (prev === undefined || prev.w !== f.w || prev.h !== f.h) {
      out.push(f);
      continue;
    }
    const next = new Img(f.w, f.h);
    next.data.set(f.data);
    const differs = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= f.w || y >= f.h) return false;
      const k = (y * f.w + x) * 4;
      for (let c = 0; c < 4; c++)
        if (f.data[k + c] !== prev.data[k + c]) return true;
      return false;
    };
    for (let y = 0; y < f.h; y++) {
      for (let x = 0; x < f.w; x++) {
        if (!differs(x, y)) continue;
        let alone = true;
        for (let dy = -1; dy <= 1 && alone; dy++)
          for (let dx = -1; dx <= 1; dx++)
            if ((dx !== 0 || dy !== 0) && differs(x + dx, y + dy))
              alone = false;
        if (!alone) continue;
        const k = (y * f.w + x) * 4;
        for (let c = 0; c < 4; c++) next.data[k + c] = prev.data[k + c] ?? 0;
      }
    }
    out.push(next);
  }
  return out;
}

type FrameRect = { x: number; y: number; w: number; h: number };

/** Packs animations into one sheet, one row per animation, with a JSON atlas. Frames are padded by 2 px (research section 7). */
const PAD = 2;

export function writeSheet(
  name: string,
  anims: readonly Anim[],
  dir = 'assets/sprites'
): void {
  const w = Math.max(
    ...anims.map((a) => a.frames.reduce((s, f) => s + f.w + PAD, PAD))
  );
  const h = anims.reduce(
    (s, a) => s + Math.max(...a.frames.map((f) => f.h)) + PAD,
    PAD
  );
  const sheet = new Img(w, h);
  const frames: Record<string, FrameRect> = {};
  const animations: Record<string, { frames: string[]; holds: number[] }> = {};
  let y = PAD;
  for (const a of anims) {
    let x = PAD;
    const names: string[] = [];
    a.frames.forEach((f, i) => {
      sheet.blit(f, x, y);
      const key = `${a.name}-${i}`;
      frames[key] = { x, y, w: f.w, h: f.h };
      names.push(key);
      x += f.w + PAD;
    });
    const ticks = Math.round(60 / (a.fps ?? FPS));
    animations[a.name] = {
      frames: names,
      holds: a.frames.map((_, i) => a.holds?.[i] ?? ticks),
    };
    y += Math.max(...a.frames.map((f) => f.h)) + PAD;
  }
  mkdirSync(dir, { recursive: true });
  sheet.save(`${dir}/${name}.png`);
  writeFileSync(
    `${dir}/${name}.json`,
    JSON.stringify({ image: `${name}.png`, frames, animations }, null, 2) + '\n'
  );
}

/**
 * Review sheet: every frame enlarged with nearest neighbour, one row per
 * animation, on a mid grey and on the game background colour.
 */
export function writeContact(
  name: string,
  anims: readonly Anim[],
  background: RGB,
  dir = 'docs/pixel'
): void {
  const gap: number = CONTACT.gap;
  const rowW = Math.max(
    ...anims.map((a) => a.frames.reduce((s, f) => s + f.w + gap, gap))
  );
  const rowsH = anims.reduce(
    (s, a) => s + Math.max(...a.frames.map((f) => f.h)) + gap,
    gap
  );
  const sheet = new Img(rowW * 2 + gap, rowsH);
  sheet.fill(hex('#3a3a3a'));
  for (const [i, bg] of [hex(CONTACT.grey), background].entries()) {
    const ox = i * (rowW + gap);
    let y = gap;
    for (const a of anims) {
      let x = ox + gap;
      const rh = Math.max(...a.frames.map((f) => f.h));
      for (const f of a.frames) {
        for (let yy = 0; yy < rh; yy++)
          for (let xx = 0; xx < f.w; xx++) sheet.set(x + xx, y + yy, bg);
        sheet.blit(f, x, y);
        x += f.w + gap;
      }
      y += rh + gap;
    }
  }
  sheet.scaled(CONTACT.scale).save(`${dir}/${name}.png`);
}
