import { mkdirSync, writeFileSync } from 'node:fs';
import { Img } from '../image';

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

const PAD = 2;

/**
 * Writes one sheet: a PNG at 1x (the game enlarges it with nearest neighbour)
 * and a JSON with frame rectangles, animations with holds (60 Hz ticks), and
 * free-form points such as anchors.
 */
export function writeGbaSheet(name: string, sets: readonly FrameSet[], points: Record<string, unknown> = {}, dir = 'assets/sprites/gba'): void {
  const w = Math.max(...sets.map((s) => s.frames.reduce((a, f) => a + f.w + PAD, PAD)));
  const h = sets.reduce((a, s) => a + Math.max(...s.frames.map((f) => f.h)) + PAD, PAD);
  const sheet = new Img(w, h);
  const frames: Record<string, { x: number; y: number; w: number; h: number }> = {};
  const anims: Record<string, { frames: string[]; holds: number[] }> = {};
  let y = PAD;
  for (const s of sets) {
    if (s.holds.length !== s.frames.length) throw new Error(`${name}/${s.name}: ${s.holds.length} holds for ${s.frames.length} frames`);
    let x = PAD;
    const keys: string[] = [];
    s.frames.forEach((f, i) => {
      sheet.blit(f, x, y);
      const key = `${s.name}-${i}`;
      frames[key] = { x, y, w: f.w, h: f.h };
      keys.push(key);
      x += f.w + PAD;
    });
    anims[s.name] = { frames: keys, holds: s.holds };
    y += Math.max(...s.frames.map((f) => f.h)) + PAD;
  }
  mkdirSync(dir, { recursive: true });
  sheet.save(`${dir}/${name}.png`);
  writeFileSync(`${dir}/${name}.json`, JSON.stringify({ image: `${name}.png`, frames, anims, points }, null, 1) + '\n');
}
