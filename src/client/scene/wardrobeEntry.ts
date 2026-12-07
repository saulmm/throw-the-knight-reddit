/**
 * The wardrobe's entry points without the wardrobe itself (docs/perf.md load2): the wardrobe and the cosmetic art
 * (about 200 KB of atlas data) load on first use, or in idle time while WARDROBE_ON (lazyModules.ts). The wardrobe
 * is off for now, so they never load.
 */
import type { GameScene } from './GameScene';
import { withLazy } from '../lazy';
import { wardrobeModule } from './lazyModules';

/** A coat hanger typed by hand, for the wardrobe button. */
export const HANGER = ['....##....', '...#..#...', '......#...', '.....#....', '....##....', '...#..#...', '..#....#..', '.#......#.', '##########'];

let scene: GameScene | null = null;

export function installWardrobe(gs: GameScene): void {
  scene = gs;
}

export function openWardrobe(): void {
  const gs = scene;
  if (gs === null) return;
  withLazy(wardrobeModule, (m) => {
    m.installWardrobe(gs);
    m.openWardrobe();
  });
}
