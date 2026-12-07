/**
 * Players shape tomorrow: the start screen's counter line, "Your bomb
 * launched 312 knights", when the player's object is on today's field.
 * Kept apart from place.ts so the start screen does not load the placement
 * screen's art.
 */
import { launchLine } from '../placeRules';
import type { GameScene } from './GameScene';
import { uiIcon } from './uiArt';
import './place.css';

export function builderBadge(gs: GameScene): HTMLDivElement | null {
  const n = gs.net.builder?.today ?? null;
  if (n === null) return null;
  const d = document.createElement('div');
  d.className = 'st-builder';
  const span = document.createElement('span');
  span.textContent = launchLine(n, 'today', gs.net.builder?.todayThanks ?? 0);
  d.append(uiIcon('bomb', 2, 0, 'ui-art'), span);
  return d;
}
