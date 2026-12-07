// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buttonKeepsKey, noKeyboardFocus } from './noFocus';

describe('noKeyboardFocus', () => {
  it('never holds focus, so Space and Enter reach the game', () => {
    const b = noKeyboardFocus(document.createElement('button'));
    document.body.append(b);
    expect(b.tabIndex).toBe(-1);
    b.focus();
    expect(document.activeElement).not.toBe(b);
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    b.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    b.remove();
  });

  it('still takes a click', () => {
    const b = noKeyboardFocus(document.createElement('button'));
    document.body.append(b);
    let clicks = 0;
    b.addEventListener('click', () => clicks++);
    b.click();
    expect(clicks).toBe(1);
    expect(document.activeElement).not.toBe(b);
    b.remove();
  });
});

describe('buttonKeepsKey', () => {
  const key = (code: string, target: EventTarget): KeyboardEvent => {
    const e = new KeyboardEvent('keydown', { code, key: code === 'Space' ? ' ' : code, bubbles: true, cancelable: true });
    Object.defineProperty(e, 'target', { value: target });
    return e;
  };

  it('gives Space and Enter to the game from a button a mouse press left focused, and blurs it', () => {
    const b = document.createElement('button');
    document.body.append(b);
    window.dispatchEvent(new Event('pointerdown'));
    b.focus();
    expect(document.activeElement).toBe(b);
    expect(buttonKeepsKey(key('Space', b))).toBe(false);
    expect(document.activeElement).not.toBe(b);
    b.focus();
    expect(buttonKeepsKey(key('Enter', b))).toBe(false);
    b.remove();
  });

  it('lets a button reached with Tab keep Space and Enter', () => {
    const b = document.createElement('button');
    document.body.append(b);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    b.focus();
    expect(buttonKeepsKey(key('Space', b))).toBe(true);
    expect(document.activeElement).toBe(b);
    window.dispatchEvent(new Event('pointerdown'));
    expect(buttonKeepsKey(key('Space', b))).toBe(false);
    b.remove();
  });

  it('never claims other keys or non-button targets', () => {
    const b = document.createElement('button');
    expect(buttonKeepsKey(key('ArrowUp', b))).toBe(false);
    expect(buttonKeepsKey(key('Space', document.body))).toBe(false);
  });
});
