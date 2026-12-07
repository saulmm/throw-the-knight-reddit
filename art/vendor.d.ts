/** Minimal declarations for the untyped dependencies the art build uses. */

declare module 'opentype.js' {
  export type PathCommand =
    | { type: 'M' | 'L'; x: number; y: number }
    | { type: 'Q'; x1: number; y1: number; x: number; y: number }
    | {
        type: 'C';
        x1: number;
        y1: number;
        x2: number;
        y2: number;
        x: number;
        y: number;
      }
    | { type: 'Z' };
  export type Path = { commands: PathCommand[] };
  export type Font = {
    unitsPerEm: number;
    getPath(text: string, x: number, y: number, fontSize: number): Path;
    getAdvanceWidth(text: string, fontSize: number): number;
  };
  export function parse(buffer: ArrayBuffer): Font;
  const opentype: { parse(buffer: ArrayBuffer): Font };
  export default opentype;
}

declare module 'gifenc' {
  export type Palette = number[][];
  export type FrameOptions = {
    palette?: Palette;
    delay?: number;
    transparent?: boolean;
    transparentIndex?: number;
    repeat?: number;
  };
  export type Encoder = {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      options?: FrameOptions
    ): void;
    finish(): void;
    bytes(): Uint8Array;
  };
  export function GIFEncoder(): Encoder;
  const gifenc: { GIFEncoder(): Encoder };
  export default gifenc;
}
