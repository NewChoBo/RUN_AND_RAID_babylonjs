/**
 * How often and for how long a stage drawn on the fallback renderer looks again for the renderer
 * the player chose. A desktop host that is still starting (loading its map, compiling shaders)
 * comes up within a few minutes.
 */
const rendererWatch = { every: 3000, within: 180_000 };

/** Time as the watch reads it. Tests pass their own. */
export interface WatchClock {
  now(): number;
  /** Resolves after `ms`, or as soon as `signal` aborts. */
  sleep(ms: number, signal: AbortSignal): Promise<void>;
}

const pageClock: WatchClock = {
  now: () => performance.now(),
  sleep: (ms, signal) =>
    new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      signal.addEventListener('abort', done, { once: true });
    }),
};

/**
 * Ask `available` again every `every` ms until it answers yes. Resolves to true then, and to false
 * when `within` ms pass first or `signal` aborts. A question that throws counts as no.
 */
export async function whenAvailable(
  available: () => Promise<boolean>,
  signal: AbortSignal,
  { every, within } = rendererWatch,
  clock: WatchClock = pageClock,
) {
  const end = clock.now() + within;
  while (!signal.aborted && clock.now() + every <= end) {
    await clock.sleep(every, signal);
    if (signal.aborted) return false;
    const yes = await available().catch(() => false);
    if (signal.aborted) return false;
    if (yes) return true;
  }
  return false;
}
