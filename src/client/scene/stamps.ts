import type * as Phaser from 'phaser';
import { UPSCALE } from '../gba/art';
import { bakeTexture } from '../gba/bake';

/**
 * Small hand-typed pixel shapes (HUD marks, the combo meter's bombs, the halo, star icons) drawn as images of a
 * texture baked once per shape and colour set, instead of one Graphics rectangle per pixel every frame (about 2500
 * rectangles per frame at an x12 combo, docs/perf.md). Each stamp sits just above the Graphics it stood for, so it
 * keeps that layer's place in the drawing order.
 *
 * The scene calls begin() at the start of each drawn frame (never on a paused frame, so the stamps of the last
 * drawn frame stay); just before the frame renders, the images not used this frame are hidden.
 */
export class Stamps {
  private readonly scene: Phaser.Scene;
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private used = 0;
  private drawing = false;
  /** Texture keys by shape (the rows array) and colour signature. */
  private readonly keys = new Map<readonly string[], Map<string, string>>();
  private next = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    // After every update listener (the presentation modules draw on POST_UPDATE), before the frame is drawn.
    scene.events.on('prerender', () => {
      if (!this.drawing) return;
      this.drawing = false;
      for (let i = this.used; i < this.pool.length; i++) this.pool[i]?.setVisible(false);
    });
  }

  begin(): void {
    this.drawing = true;
    this.used = 0;
  }

  /**
   * Draws `rows` (one character per texel, '.' empty) with its top-left texel at x, y, each texel k pixels, in the
   * colours of `colour` (null leaves a texel empty), at `alpha`, just above Graphics `layer`. `variant` names the
   * colour set: the same shape and variant always mean the same colours.
   */
  draw(layer: Phaser.GameObjects.Graphics, rows: readonly string[], variant: string, colour: (ch: string) => number | null, x: number, y: number, k: number, alpha = 1): void {
    if (!this.drawing || alpha <= 0) return;
    const key = this.texture(rows, variant, colour);
    let img = this.pool[this.used];
    if (img === undefined) {
      img = this.scene.add.image(0, 0, key).setOrigin(0, 0);
      this.pool.push(img);
    }
    this.used++;
    img
      .setTexture(key)
      .setVisible(layer.visible)
      .setDepth(layer.depth + 0.0001)
      .setScrollFactor(layer.scrollFactorX, layer.scrollFactorY)
      .setPosition(Math.round(x), Math.round(y))
      .setScale(k / UPSCALE)
      .setAlpha(alpha * layer.alpha);
  }

  private texture(rows: readonly string[], variant: string, colour: (ch: string) => number | null): string {
    let byVariant = this.keys.get(rows);
    if (byVariant === undefined) {
      byVariant = new Map();
      this.keys.set(rows, byVariant);
    }
    const have = byVariant.get(variant);
    if (have !== undefined) return have;
    const key = `stamp:${this.next++}:${variant}`;
    const w = rows.reduce((m, r) => Math.max(m, r.length), 0);
    bakeTexture(this.scene, key, Math.max(1, w) * UPSCALE, Math.max(1, rows.length) * UPSCALE, (ctx) => {
      rows.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx++) {
          const ch = row[rx] ?? '.';
          if (ch === '.') continue;
          const c = colour(ch);
          if (c === null) continue;
          ctx.fillStyle = `#${c.toString(16).padStart(6, '0')}`;
          ctx.fillRect(rx * UPSCALE, ry * UPSCALE, UPSCALE, UPSCALE);
        }
      });
    });
    byVariant.set(variant, key);
    return key;
  }
}
