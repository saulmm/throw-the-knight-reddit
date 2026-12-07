/**
 * Number formatting without Intl (perf, 2026-11-18): the first `toLocaleString('en-US')` built an Intl formatter and
 * cost about 19 ms at 4x CPU when the end card opened, and the HUD called it every frame. Same output for en-US.
 */

/** A whole number with thousands commas: 1204 → "1,204". Truncates toward zero. */
export function groupInt(n: number): string {
  const s = Math.trunc(Math.abs(n)).toString();
  return (n < 0 && Math.trunc(n) !== 0 ? '-' : '') + s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** One decimal with thousands commas, rounded: 1204.56 → "1,204.6". */
export function group1(n: number): string {
  const r = Math.round(Math.abs(n) * 10);
  const whole = Math.floor(r / 10);
  return (n < 0 && r !== 0 ? '-' : '') + groupInt(whole) + '.' + String(r % 10);
}
