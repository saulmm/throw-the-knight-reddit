/**
 * Automatic checks on the baked handheld sheets (assets/sprites/gba/*.json):
 * - every pixel is a palette colour (art/gba/style.ts), none is pure black;
 * - visible colours per frame: more than 15 (one GBA sub-palette) is a
 *   warning, more than 24 (two sub-palettes, a large sprite) an error, or
 *   more than 40 for props bigger than 64 x 64 (a background on the handheld);
 * - compatibility with the sheets on `main`, which the game reads: each
 *   animation that existed there keeps its name, frame count, and frame
 *   sizes, and each point keeps its value. New animations are allowed.
 * Run: npx tsx art/gba/checks.ts   (also run at the end of art/gba/build.ts)
 */
import { readdirSync } from 'node:fs';
import { paletteHex } from './style';
import { cutFrame, loadSheet } from './look';
import { mainSheet } from './polish';

/**
 * Animations whose length the game reads from the atlas (it plays them by
 * time with GbaArt.frame), so they may grow. Every other animation keeps
 * its frame count: the game picks frames by index. The digit sheets may
 * grow only at the end (new glyphs appended to `chars`).
 */
const MAY_GROW = new Set(['balloon/idle', 'castle/idle', 'castle/cheer', 'bomb-small/idle', 'bomb-big/idle', 'bomb-giant/idle', 'bomb-golden/idle', 'bomb-rocket/idle', 'digits/small', 'digits/large', 'digits-fine/fine']);

/** Sheets whose animations the cosmetics atlases mirror frame for frame: no new frames at all. */
const FROZEN = new Set(['knight-balanced', 'knight-heavy', 'knight-light', 'monk', 'launcher']);

export function checkGba(dir = 'assets/sprites/gba', warnings: string[] = []): string[] {
  const errors: string[] = [];
  const palette = new Set(paletteHex().map((h) => h.toLowerCase()));
  const names = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -5));
  for (const name of names) {
    const s = loadSheet(name, dir);
    const old = mainSheet(name);
    // A sheet not redrawn in this pass only warns about its colour count.
    const touched = old === null || Buffer.compare(Buffer.from(old.img.data), Buffer.from(s.img.data)) !== 0;
    for (const key of Object.keys(s.json.frames)) {
      const f = cutFrame(s, key);
      const colours = new Set<string>();
      for (let i = 0; i < f.data.length; i += 4) {
        if ((f.data[i + 3] ?? 0) === 0) continue;
        const hx = `#${[f.data[i], f.data[i + 1], f.data[i + 2]].map((c) => (c ?? 0).toString(16).padStart(2, '0')).join('')}`;
        colours.add(hx);
        if (hx === '#000000') errors.push(`${name}/${key}: pure black`);
      }
      for (const c of colours) if (!palette.has(c)) errors.push(`${name}/${key}: ${c} is not in the palette`);
      // A large prop (over 64 x 64, the castle) is a background on the handheld, with several palettes.
      const max = f.w * f.h > 64 * 64 ? 40 : 24;
      if (colours.size > max && touched) errors.push(`${name}/${key}: ${colours.size} colours (at most ${max})`);
      else if (colours.size > 15) warnings.push(`${name}/${key}: ${colours.size} colours`);
    }
    if (old === null) continue;
    for (const [anim, a] of Object.entries(old.json.anims)) {
      const now = s.json.anims[anim];
      if (now === undefined) {
        errors.push(`${name}: animation ${anim} is gone`);
        continue;
      }
      if (now.frames.length !== a.frames.length && !(MAY_GROW.has(`${name}/${anim}`) && now.frames.length > a.frames.length)) errors.push(`${name}/${anim}: ${now.frames.length} frames, ${a.frames.length} on main`);
      a.frames.forEach((k, i) => {
        const o = old.json.frames[k];
        const n = s.json.frames[now.frames[i] ?? ''];
        if (o !== undefined && n !== undefined && (o.w !== n.w || o.h !== n.h)) errors.push(`${name}/${k}: ${n.w}x${n.h}, ${o.w}x${o.h} on main`);
      });
    }
    if (FROZEN.has(name)) for (const anim of Object.keys(s.json.anims)) if (old.json.anims[anim] === undefined) errors.push(`${name}: new animation ${anim} (this sheet is mirrored by the cosmetics; use a companion sheet)`);
    for (const [k, v] of Object.entries(old.json.points)) {
      // The digit sheets may append glyphs (the game finds each glyph by its place in `chars`); none may move.
      const appended = k === 'chars' && typeof v === 'string' && String(s.json.points[k] ?? '').startsWith(v);
      if (!POINTS_MAY_MOVE.has(name) && !appended && JSON.stringify(s.json.points[k]) !== JSON.stringify(v)) errors.push(`${name}: point ${k} changed`);
    }
  }
  return errors;
}

/** Sheets whose points may move against main on this branch: the code reads them per frame (the goat's jump frames; the worm and whale redrawn in the ground). */
const POINTS_MAY_MOVE: ReadonlySet<string> = new Set(['ride-goat', 'ride-worm', 'ride-whale']);

const isMain = process.argv[1]?.endsWith('checks.ts') === true;
if (isMain) {
  const warnings: string[] = [];
  const errors = checkGba('assets/sprites/gba', warnings);
  const bySheet = new Map<string, number>();
  for (const w of warnings) bySheet.set(w.split('/')[0] ?? '', (bySheet.get(w.split('/')[0] ?? '') ?? 0) + 1);
  for (const [k, n] of bySheet) console.warn(`warning: ${k}: ${n} frames over 15 colours`);
  for (const e of errors) console.error(e);
  console.log(errors.length === 0 ? 'gba checks: ok' : `gba checks: ${errors.length} failures`);
  if (errors.length > 0) process.exit(1);
}
