/**
 * Device pixels per CSS pixel for the game canvas, capped at 2: a 3x phone
 * draws at 2x and the browser scales up, which keeps the frame time down.
 */
export function renderDpr(): number {
  return Math.min(window.devicePixelRatio || 1, 2);
}
