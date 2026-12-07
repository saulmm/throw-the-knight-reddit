/**
 * The scene's on-demand modules (lazy.ts; docs/perf.md load2), asked for in idle time after the first frame
 * (GameScene, prefetchLater): How to play, and the wardrobe with the cosmetic art.
 */
import { lazy, prefetch } from '../lazy';
import { WARDROBE_ON } from '../../shared/wardrobe';

export const howToModule = lazy(() => import('./startHowTo'));
export const wardrobeModule = lazy(() => import('./wardrobe'));
export const composeModule = lazy(() => import('../cosmetics/compose'));

/** After the first frame: How to play; the wardrobe only while it is on (WARDROBE_ON). */
export function prefetchLater(): void {
  prefetch([howToModule, ...(WARDROBE_ON ? [wardrobeModule, composeModule] : [])]);
}
