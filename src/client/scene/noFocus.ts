/**
 * Makes a button that taps and clicks use but the keyboard never holds. The game's key handler leaves Space and
 * Enter to a focused button (flight.ts onKey), so a focused HUD chip would eat the key meant to lock the aim.
 * The button leaves the tab order, takes no focus from a mouse press, and gives focus up at once if it gets it.
 */
export function noKeyboardFocus(b: HTMLButtonElement): HTMLButtonElement {
  b.tabIndex = -1;
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('focus', () => b.blur());
  return b;
}

/** Whether the player last moved focus with Tab (true) or with a pointer press (false). */
let tabbed = false;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => (e.key === 'Tab' ? (tabbed = true) : undefined), true);
  window.addEventListener('pointerdown', () => (tabbed = false), true);
}

/**
 * Whether a focused button keeps this Space or Enter, for the game's key handler. Only a button the player reached
 * with Tab keeps it. A button that a mouse press left focused (the sound or motion button, a chip) gives its focus
 * up, and the key goes to the game: the first Space after the aim begins always locks the angle.
 */
export function buttonKeepsKey(e: KeyboardEvent): boolean {
  const t = e.target;
  if (!(t instanceof HTMLButtonElement) || (e.code !== 'Space' && e.code !== 'Enter')) return false;
  if (tabbed) return true;
  t.blur();
  return false;
}
