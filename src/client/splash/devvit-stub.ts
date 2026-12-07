/**
 * Local stand-in for '@devvit/web/client' under `npm run dev:local`
 * (aliased in vite.local.config.ts). There is no Devvit host locally: the
 * context is empty and expanded mode only records the request for review.
 */
export const context: { postId?: string; userId?: string; postData?: Record<string, unknown>; username?: string; subredditName?: string } = (
  globalThis as { devvit?: { context?: Record<string, unknown> } }
).devvit?.context ?? {
  // A browser test can set globalThis.devvit.context before the page loads to preview the game as a Reddit post.
  subredditName: 'ThrowTheKnight',
};

declare global {
  interface Window {
    __splashExpanded?: { entry: string; trusted: boolean; at: number }[];
  }
}

export function requestExpandedMode(event: MouseEvent, entry: string): void {
  const log = (window.__splashExpanded ??= []);
  log.push({ entry, trusted: event.isTrusted, at: performance.now() });
  console.info(`[devvit stub] requestExpandedMode(${entry}), trusted=${event.isTrusted}`);
}

declare global {
  interface Window {
    __devvitCalls?: { call: string; arg?: string; at: number }[];
  }
}

function note(call: string, arg?: string): void {
  (window.__devvitCalls ??= []).push({ call, ...(arg !== undefined ? { arg } : {}), at: performance.now() });
  console.info(`[devvit stub] ${call}${arg !== undefined ? `(${arg})` : '()'}`);
}

/** The game's result card calls this for a logged-out player. */
export function showLoginPrompt(): void {
  note('showLoginPrompt');
}

export function navigateTo(url: string | { url: string }): void {
  note('navigateTo', typeof url === 'string' ? url : url.url);
}

/** The game reads this to tell a splash Launch (expanded) from a direct open; locally there is no host, so inline. */
export function getWebViewMode(): 'inline' | 'expanded' {
  return 'inline';
}
