import { loadRaidHeroes } from '#game/raid/heroes/hero-catalog.ts';
import { RaidMatch, type RaidHero } from '#game/raid/raid-match.ts';
import type { openRaidCourse } from '../../../platform/browser/babylon/raid/raid-course.ts';
import type { MatchLoadingRoster } from './match-loading-roster.ts';

type RaidCourse = Awaited<ReturnType<typeof openRaidCourse>>;

interface CoursePreparation {
  roster?: MatchLoadingRoster;
  trainingHero?: RaidHero;
  roundStartsAt: () => number | undefined;
  isCurrent: () => boolean;
  modelPrepared?: (slot: number, available: boolean) => void;
}

export function createRaidCourseLoader(
  canvas: HTMLCanvasElement,
  fpsLimit: () => number | null,
  onResize: () => void,
) {
  let course: RaidCourse | undefined;
  let loading: { controller: AbortController; ready: Promise<RaidCourse> } | undefined;

  function load() {
    if (loading && !loading.controller.signal.aborted) return loading.ready;
    const previous = loading?.ready;
    const controller = new AbortController();
    const { signal } = controller;
    const ready = (async () => {
      // A cancelled attempt must release the canvas before creating its replacement.
      await previous?.catch(() => undefined);
      const { openRaidCourse } =
        await import('../../../platform/browser/babylon/raid/raid-course.ts');
      signal.throwIfAborted();
      const arena = await openRaidCourse(canvas, fpsLimit(), onResize, signal);
      if (signal.aborted) {
        arena.dispose();
        signal.throwIfAborted();
      }
      course = arena;
      return arena;
    })().finally(() => {
      if (loading?.controller === controller) loading = undefined;
    });
    loading = { controller, ready };
    return ready;
  }

  async function prepare({
    roster,
    trainingHero,
    roundStartsAt,
    isCurrent,
    modelPrepared,
  }: CoursePreparation) {
    // Warm caches can settle in a microtask. Keep repeat-entry line-ups visible briefly.
    const showUntil = performance.now() + 850;
    let cutoff: number | undefined;
    try {
      const heroes =
        roster?.map((seat) => seat.hero) ??
        (trainingHero ? RaidMatch.trainingRoster(trainingHero) : []);
      const [arena] = await Promise.all([course ?? load(), loadRaidHeroes(heroes)]);
      if (!isCurrent()) return;
      if (trainingHero) await arena.prepareRunner(trainingHero);
      if (roster) {
        const models = Promise.all(
          roster.map(async (seat) => {
            const available = await arena.prepareRunner(seat.hero, seat.outfit?.id);
            modelPrepared?.(seat.slot, available);
          }),
        );
        // Leave the guest time to steer even when the room has already scheduled the start.
        const startsAt = roundStartsAt();
        const prepared =
          startsAt !== undefined
            ? Promise.race([
                models,
                new Promise<void>((resolve) => {
                  cutoff = window.setTimeout(
                    resolve,
                    Math.max(0, startsAt - performance.now() - 1000),
                  );
                }),
              ])
            : models;
        await Promise.all([
          prepared,
          new Promise<void>((resolve) =>
            window.setTimeout(resolve, Math.max(0, showUntil - performance.now())),
          ),
        ]);
      }
      return arena;
    } finally {
      window.clearTimeout(cutoff);
    }
  }

  return {
    get current() {
      return course;
    },
    require() {
      if (!course) throw new Error('Raid course is not ready');
      return course;
    },
    prepare,
    dispose() {
      course?.showAim(null);
      course?.dispose();
      course = undefined;
      loading?.controller.abort();
    },
  };
}
