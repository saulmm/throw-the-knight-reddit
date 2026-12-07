import type Phaser from 'phaser';
import { type GbaArt } from './art';

export type DigitSize = 'small' | 'large' | 'fine';

/**
 * Draws numbers with the hand-typed digit sheet: one pooled image per glyph.
 * Call begin() once per frame, draw() for each number, and end() to hide the
 * images that this frame did not use.
 */
export class Digits {
  private readonly pool: Phaser.GameObjects.Image[] = [];
  private used = 0;
  private readonly chars: string;
  /** Glyphs overlap by their outline width (1 px on the pixel digits, 2 on the fine ones). */
  private readonly overlap: number;

  /** `sheet` is `digits` (sizes small and large) or `digits-fine` (size fine, drawn at half the HUD texel). */
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: GbaArt,
    private readonly depth: number,
    private readonly sheetName = 'digits'
  ) {
    const pts = art.sheet(sheetName).points;
    const c = pts.chars;
    if (typeof c !== 'string') throw new Error(`${sheetName} has no chars point`);
    this.chars = c;
    this.overlap = typeof pts.outline === 'number' ? pts.outline : 1;
  }

  begin(): void {
    this.used = 0;
  }

  end(): void {
    for (let i = this.used; i < this.pool.length; i++) this.pool[i]?.setVisible(false);
  }

  /** Width in device pixels of `text` drawn at `texel` device pixels per glyph pixel. */
  width(text: string, size: DigitSize, texel: number): number {
    let w = 0;
    for (const ch of text) w += this.art.size(this.sheetName, this.key(ch, size)).w - this.overlap;
    return (w + this.overlap) * texel;
  }

  /**
   * Draws `text` centred on x with its bottom on y. Glyphs overlap by their
   * 1 px outline. `scale` grows the whole number about its centre (the pop).
   */
  /** `tint` multiplies the glyph colours (for fire digits); omit it for the plain cream. */
  /** The glyph height at a texel size. */
  height(size: DigitSize, texel: number): number {
    return this.art.size(this.sheetName, this.key('0', size)).h * texel;
  }

  draw(text: string, x: number, y: number, size: DigitSize, texel: number, scale = 1, depth = this.depth, tint?: number, alpha = 1): void {
    const t = texel * scale;
    let gx = x - this.width(text, size, t) / 2;
    for (const ch of text) {
      const key = this.key(ch, size);
      let img = this.pool[this.used];
      if (img === undefined) {
        img = this.scene.add.image(0, 0, this.art.texture(this.sheetName), key).setOrigin(0, 1);
        this.pool.push(img);
      }
      this.used++;
      img.setTexture(this.art.texture(this.sheetName), key).setScale(t / this.art.upscaleOf(this.sheetName)).setPosition(Math.round(gx), Math.round(y)).setDepth(depth).setVisible(true).setAlpha(alpha);
      if (tint === undefined) img.clearTint();
      else img.setTint(tint);
      gx += (this.art.size(this.sheetName, key).w - this.overlap) * t;
    }
  }

  private key(ch: string, size: DigitSize): string {
    const i = this.chars.indexOf(ch);
    if (i < 0) throw new Error(`no digit glyph for '${ch}'`);
    return this.art.index(this.sheetName, size, i);
  }
}
