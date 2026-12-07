/**
 * Modules the first view never draws (docs/perf.md load2): the build puts each in its own chunk, so the main script
 * that the aim waits for is smaller. The scene asks for them in idle time after the first frame (prefetch), long
 * before a player can open them, and a caller uses get() first: once loaded, the module runs in the same frame as
 * before, so nothing shows later than it did. load() is the fallback for a tap that comes before the prefetch ends.
 */
export type Lazy<T> = {
  /** The module, or null while it is not loaded yet. */
  get(): T | null;
  /** Loads the module (once); a failed load can be tried again. */
  load(): Promise<T>;
};

export function lazy<T>(importer: () => Promise<T>): Lazy<T> {
  let mod: T | null = null;
  let pending: Promise<T> | null = null;
  return {
    get: () => mod,
    load: () =>
      (pending ??= importer().then(
        (m) => (mod = m),
        (e: unknown) => {
          pending = null;
          throw e;
        }
      )),
  };
}

/** Runs `use` with the module now if it is loaded, else once it loads (a failed load is ignored). */
export function withLazy<T>(l: Lazy<T>, use: (m: T) => void): void {
  const m = l.get();
  if (m !== null) use(m);
  else l.load().then(use, () => undefined);
}

/** Loads the modules one by one in idle time (after the first frame). */
export function prefetch(list: readonly Lazy<unknown>[]): void {
  const left = [...list];
  const next = (): void => {
    const l = left.shift();
    if (l === undefined) return;
    l.load().then(later, later);
  };
  const later = (): void => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(next, { timeout: 3000 });
    else setTimeout(next, 50);
  };
  later();
}
