/**
 * Key events that one screen has used, so that no other handler acts on them too. The start screen claims the
 * Space or Enter that starts the game; the scene's key handler then skips it, so the same key never also locks
 * the angle (with reduced motion the aim is live at once, and the press used to start the game locked it as well).
 * This does not rest on stopImmediatePropagation and the order in which the listeners were added.
 */
const claimed = new WeakSet<Event>();

/** Marks a key event as used. */
export function claimKey(e: Event): void {
  claimed.add(e);
}

/** Whether a screen used this key event already. */
export function keyClaimed(e: Event): boolean {
  return claimed.has(e);
}
