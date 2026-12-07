/**
 * Capes: the cloth behind the knight. Every cape uses the baked knight's
 * cape quad for the pose (hang, flow, or flap), so it stays tied to the
 * shoulders in every frame. Patterns are painted in the quad's own (u, v)
 * space: u runs across the cloth from the free edge (0) to the body (1),
 * v runs from the shoulders (0) to the hem (1). A pattern recolours ramp
 * steps and keeps the light and shade of the plain cloth.
 */
import type { Img } from '../image';
import type { Ramp } from '../gba/style';
import { Rig } from './rig';
import { dot, invBilinear, layer, part, recolour, recolourTo, type Pt } from './parts';

export type Cape = { id: string; draw(rig: Rig): Img };

/** The four corners of the baked cape in this pose: shoulder back, shoulder front, hem front, hem back. */
export function capeQuad(rig: Rig): [Pt, Pt, Pt, Pt] {
  const mode = rig.pose.cape ?? 'hang';
  if (mode === 'hang') return [rig.R(8, 11.5), rig.R(14, 11.5), rig.R(13, 20.5), rig.R(3.5, 21)];
  if (mode === 'flow') return [rig.R(8.5, 11.5), rig.R(13.5, 12), rig.R(3, 19), rig.R(0.5, 13.5)];
  return [rig.R(8.5, 11.5), rig.R(13.5, 12), rig.R(5, 4.5), rig.R(0.5, 9)];
}

/** The quad as (u, v) per pixel: u from the free edge (0) to the body side (1), v from shoulders (0) to hem (1). */
export function capeUV(rig: Rig): (x: number, y: number) => [number, number] | null {
  // invBilinear's a-b is the shoulder line, a-d the free edge.
  const [a, b, c, d] = capeQuad(rig);
  return (x, y) => {
    const r = invBilinear([x + 0.5, y + 0.5], a, b, c, d);
    return r === null ? null : [r[0], r[1]];
  };
}

/** The plain cape mask: the baked knight's polygon. */
export function plainCape(rig: Rig, ramp: Ramp): Img {
  const [a, b, c, d] = capeQuad(rig);
  const cape = layer('cape', ramp, 1, 1).poly([a, b, c, d]);
  return part([cape]);
}

/**
 * The cloth of the cosmetic capes: the baked quad made larger, the free
 * edge half as far again out and the hem 35% lower, so a pattern has room
 * to read behind the body. (U, V) runs 0 to 1 over this larger cloth.
 */
export function clothUV(rig: Rig): (x: number, y: number) => [number, number] | null {
  const uv = capeUV(rig);
  return (x, y) => {
    const r = uv(x, y);
    return r === null ? null : [(r[0] + 0.5) / 1.5, r[1] / 1.35];
  };
}

/** A cape whose outline follows a predicate in cloth (U, V) space. */
export function shapedCape(rig: Rig, ramp: Ramp, inside: (u: number, v: number) => boolean): Img {
  const uv = clothUV(rig);
  const cape = layer('cape', ramp, 1, 1);
  for (let y = 0; y < cape.h; y++)
    for (let x = 0; x < cape.w; x++) {
      const r = uv(x, y);
      if (r !== null && inside(r[0], r[1])) cape.set(x, y);
    }
  return part([cape]);
}

/** Recolours where the pattern says so, from the cloth's ramp to another, keeping light and shade. */
function paint(img: Img, rig: Rig, from: Ramp, to: Ramp | ((s: number) => readonly [Ramp, number]), where: (u: number, v: number) => boolean, steps: readonly number[] = [1, 2, 3]): void {
  const uv = clothUV(rig);
  const test = (x: number, y: number): boolean => {
    const r = uv(x, y);
    return r !== null && where(r[0], r[1]);
  };
  if (typeof to === 'string') recolour(img, from, to, test, steps);
  else recolourTo(img, from, to, test, steps);
}

const inQuad = (u: number, v: number): boolean => u >= 0 && u <= 1 && v >= 0 && v <= 1;
/** White cloth: base to white, light to cream, shade to stone. */
const WHITE = (s: number): readonly [Ramp, number] => (s === 1 ? ['stone', 2] : s === 2 ? ['ink', 2] : ['ink', 3]);

const blue: Cape = { id: 'cape-blue', draw: (rig) => plainCape(rig, 'blue') };

/** Candy Stripe: red and white diagonal stripes, like a sweet. */
const candy: Cape = {
  id: 'cape-candy',
  draw(rig) {
    const img = shapedCape(rig, 'red', inQuad);
    paint(img, rig, 'red', WHITE, (u, v) => Math.floor((u + v) * 4) % 2 === 0);
    return img;
  },
};

/** Very Royal: deep purple with a gold hem and edge, a little too grand for him. */
const royal: Cape = {
  id: 'cape-royal',
  draw(rig) {
    const img = shapedCape(rig, 'purple', inQuad);
    paint(img, rig, 'purple', 'gold', (u, v) => u < 0.14 || v > 0.86, [0, 1, 2, 3]);
    // Ermine spots on the gold: three dark dots.
    paint(img, rig, 'gold', 'bomb', (u, v) => (v > 0.88 && Math.abs(((u * 4) % 1) - 0.5) < 0.12) || (u < 0.12 && Math.abs(((v * 4) % 1) - 0.5) < 0.1), [2]);
    return img;
  },
};

/** Beach Towel: a sky towel with two red bands and a fringe at the hem. */
const towel: Cape = {
  id: 'cape-towel',
  draw(rig) {
    const img = shapedCape(rig, 'sky', (u, v) => inQuad(u, v) && (v <= 0.86 || Math.floor(u * 8) % 2 === 0));
    paint(img, rig, 'sky', 'red', (_u, v) => (v > 0.2 && v < 0.34) || (v > 0.56 && v < 0.7));
    paint(img, rig, 'sky', 'blue', () => true, [1, 2, 3]);
    return img;
  },
};

/** Tablecloth: red and white checks, still creased from the drawer. */
const checks: Cape = {
  id: 'cape-checks',
  draw(rig) {
    const img = shapedCape(rig, 'red', inQuad);
    paint(img, rig, 'red', WHITE, (u, v) => (Math.floor(u * 4) + Math.floor(v * 4)) % 2 === 0);
    return img;
  },
};

/** Kite Tail: a string trailing from his neck with three fat bows tied on. */
const kite: Cape = {
  id: 'cape-kite',
  draw(rig) {
    const [a, b, c, d] = capeQuad(rig);
    // A point in cloth (U, V) space; the string runs past the hem.
    const at = (U: number, V: number): [number, number] => {
      const u = U * 1.5 - 0.5;
      const v = V * 1.35;
      return [
        a[0] + (b[0] - a[0]) * u + (d[0] - a[0]) * v + (a[0] - b[0] + c[0] - d[0]) * u * v,
        a[1] + (b[1] - a[1]) * u + (d[1] - a[1]) * v + (a[1] - b[1] + c[1] - d[1]) * u * v,
      ];
    };
    const wob = (V: number): number => 0.5 + Math.sin(V * 6 + rig.n) * 0.1;
    const string = layer('string', 'stone', 1, 0);
    let prev = at(wob(0), 0);
    for (let V = 0.08; V <= 1.4; V += 0.08) {
      const p = at(wob(V), V);
      string.capsule(prev[0], prev[1], p[0], p[1], 0.9);
      prev = p;
    }
    const bows = (['red', 'gold', 'purple'] as const).map((ramp, i) => {
      const V = 0.5 + i * 0.42;
      const [cx, cy] = at(wob(V), V);
      const [px, py] = at(wob(V) - 0.3, V);
      const len = Math.hypot(px - cx, py - cy) || 1;
      const nx = ((px - cx) / len) * 3.8;
      const ny = ((py - cy) / len) * 3.8;
      const k = 1.15;
      return layer(`bow${i}`, ramp, 2 + i, 1)
        .poly([[cx, cy], [cx + nx - ny * k, cy + ny + nx * k], [cx + nx + ny * k, cy + ny - nx * k]])
        .poly([[cx, cy], [cx - nx - ny * k, cy - ny + nx * k], [cx - nx + ny * k, cy - ny - nx * k]])
        .ellipse(cx, cy, 1.3, 1.3);
    });
    return part([string, ...bows]);
  },
};

/** Bat Wings: dark wings with a scalloped edge and three ribs. */
const bat: Cape = {
  id: 'cape-bat',
  draw(rig) {
    const img = shapedCape(rig, 'bomb', (u, v) => inQuad(u, v) && v <= 1 - 0.3 * Math.abs(Math.sin(Math.PI * 2 * u)));
    // Ribs: purple lines from the shoulder to each point of the scalloped edge.
    paint(img, rig, 'bomb', 'purple', (u, v) => v > 0.1 && [0.02, 0.5].some((k) => Math.abs(u - k) < 0.06), [2, 3]);
    return img;
  },
};

/** Big Leaf: one huge green leaf with a vein, worn like a cloak. */
const leaf: Cape = {
  id: 'cape-leaf',
  draw(rig) {
    const img = shapedCape(rig, 'leaf', (u, v) => v >= 0 && v <= 1 && Math.abs(u - 0.55) < 0.5 * Math.pow(Math.sin((Math.PI * (v + 0.1)) / 1.1), 0.7));
    // The vein: the shade tone down the middle.
    const uv = clothUV(rig);
    for (let y = 0; y < img.h; y++)
      for (let x = 0; x < img.w; x++) {
        const r = uv(x, y);
        if (r !== null && Math.abs(r[0] - 0.55) < 0.05 && r[1] > 0.08 && r[1] < 0.9 && img.opaque(x - 1, y) && img.opaque(x + 1, y) && img.opaque(x, y + 1) && img.opaque(x, y - 1)) dot(img, x, y, 'leaf', 1);
      }
    return img;
  },
};

/** Bunting: a cape of party flags, red, gold, and blue, with a zigzag hem. */
const bunting: Cape = {
  id: 'cape-bunting',
  draw(rig) {
    const img = shapedCape(rig, 'red', (u, v) => {
      if (u < 0 || u > 1 || v < 0) return false;
      const k = (u * 3) % 1;
      return v <= 0.55 + 0.45 * (1 - Math.abs(k * 2 - 1));
    });
    paint(img, rig, 'red', 'gold', (u) => u >= 1 / 3 && u < 2 / 3, [0, 1, 2, 3]);
    paint(img, rig, 'red', 'blue', (u) => u >= 2 / 3, [0, 1, 2, 3]);
    return img;
  },
};

export const CAPES: readonly Cape[] = [blue, candy, royal, towel, checks, kite, bat, leaf, bunting];
