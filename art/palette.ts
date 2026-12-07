import { RAMPS, type MaterialName } from './config';

export type RGB = readonly [number, number, number];

function hexToRgb(hex: string): RGB {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const MATERIALS = Object.keys(RAMPS).filter(
  (k): k is MaterialName => k in RAMPS
);

/** Sprites refer to a ramp and a step, never to a colour value. */
export const PALETTE = new Map<MaterialName, RGB[]>(
  MATERIALS.map((m) => [m, RAMPS[m].map(hexToRgb)])
);

function ramp(m: MaterialName): RGB[] {
  const r = PALETTE.get(m);
  if (r === undefined) throw new Error(`no ramp for ${m}`);
  return r;
}

export function rampLength(m: MaterialName): number {
  return ramp(m).length;
}

/** Colour of tone i of a material, clamped into the ramp. */
export function colour(m: MaterialName, tone: number): RGB {
  const r = ramp(m);
  const c = r[Math.max(0, Math.min(r.length - 1, tone))];
  if (c === undefined) throw new Error(`empty ramp ${m}`);
  return c;
}

/** Every distinct palette colour as a 24-bit integer, for membership checks. */
export function paletteSet(): Set<number> {
  const out = new Set<number>();
  for (const r of PALETTE.values())
    for (const [a, b, c] of r) out.add((a << 16) | (b << 8) | c);
  return out;
}
