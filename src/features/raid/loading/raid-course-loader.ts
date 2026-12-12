import { loadHeroes } from '#game/heroes/hero-catalog.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { RaidMatch } from '#game/raid/raid-match.ts';
import { raidEngine } from '../../../platform/browser/rendering/raid/raid-engine.ts';
import type { RaidStage } from '../../../platform/browser/rendering/raid/raid-stage.ts';
import { battleRenderer } from '../../../platform/browser/device/battle-settings.ts';
import type { MatchLoadingRoster } from './match-loading-roster.ts';
import {
  createLoadingProgress,
  type LoadingProgress,
  type LoadingStep,
} from './loading-progress.ts';

interface CoursePreparation {
  roster?: MatchLoadingRoster;
  trainingHero?: HeroId;
  roundStartsAt: () => number | undefined;
  isCurrent: () => boolean;
  modelPrepared?: (slot: number, available: boolean) => void;
  /** How far the entry has loaded, for the loading screen. */
  progress?: (progress: LoadingProgress) => void;
  /** Load the sounds of these heroes. The match starts once they have loaded. */
  prepareSounds?: (heroes: readonly HeroId[]) => Promise<void>;
}

/**
 * Loads the raid course onto a canvas and prepares each match on it. `engine` picks how the
 * course opens on a renderer; tests pass their own.
 */
export function createRaidCourseLoader(
  canvas: HTMLCanvasElement,
  onResize: () => void,
  { engine = raidEngine }: { engine?: typeof raidEngine } = {},
) {
  let course: RaidStage | undefined;
  let loading: { controller: AbortController; ready: Promise<RaidStage> } | undefined;

  function load() {
    if (loading && !loading.controller.signal.aborted) return loading.ready;
    const previous = loading?.ready;
    const controller = new AbortController();
    const { signal } = controller;
    const ready = (async () => {
      // A cancelled attempt must release the canvas before creating its replacement.
      await previous?.catch(() => undefined);
      signal.throwIfAborted();
      const { renderer, openRaidStage } = await engine(battleRenderer());
      signal.throwIfAborted();
      // The input canvas keeps focus and pointer capture. Each renderer owns its graphics context.
      const surface = canvas.ownerDocument.createElement('canvas');
      surface.className = 'raid-render-surface';
      surface.dataset.renderer = renderer;
      surface.setAttribute('aria-hidden', 'true');
      canvas.before(surface);
      let arena: RaidStage;
      try {
        arena = await openRaidStage(surface, onResize, signal);
      } catch (error) {
        surface.remove();
        throw error;
      }
      if (signal.aborted) {
        arena.dispose();
        surface.remove();
        signal.throwIfAborted();
      }
      course = {
        ...arena,
        showAim(aim) {
          canvas.classList.toggle(
            'raid-placement-aim',
            aim?.kind === 'field' || aim?.kind === 'leap',
          );
          arena.showAim(aim);
        },
        dispose() {
          canvas.classList.remove('raid-placement-aim');
          arena.dispose();
          surface.remove();
        },
      };
      return course;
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
    prepareSounds,
    progress,
  }: CoursePreparation) {
    // Warm caches can settle in a microtask. Keep repeat-entry line-ups visible briefly.
    const showUntil = performance.now() + 850;
    let cutoff: number | undefined;
    try {
      const heroes =
        roster?.map((seat) => seat.hero) ??
        (trainingHero ? RaidMatch.trainingRoster(trainingHero) : []);
      const steps =
        progress && createLoadingProgress(roster?.length ?? (trainingHero ? 1 : 0), progress);
      steps?.start();
      const track = <T>(step: LoadingStep, work: T) => (steps ? steps.track(step, work) : work);
      const sounds = track('sounds', prepareSounds?.(heroes));
      const [arena] = await Promise.all([
        track('arena', course ?? load()),
        track('rules', loadHeroes(heroes)),
      ]);
      if (!isCurrent()) return;
      if (trainingHero) {
        await arena.prepareRunner(trainingHero);
        // Every await below can outlive the attempt: a cancelled one touches nothing more.
        if (!isCurrent()) return;
        steps?.runnerReady();
        await Promise.all([
          track('effects', arena.warmMatch(heroes.map((hero) => ({ hero })))),
          sounds,
        ]);
      }
      if (roster) {
        // Effects make ready after the models, so the stage compiles the models' materials too.
        const models = Promise.all(
          roster.map(async (seat) => {
            const available = await arena.prepareRunner(seat.hero, seat.outfit?.id);
            if (!isCurrent()) return;
            modelPrepared?.(seat.slot, available);
            steps?.runnerReady();
          }),
        ).then(() =>
          // A cancelled attempt has disposed the arena: nothing is left to warm.
          !isCurrent()
            ? undefined
            : Promise.all([
                track(
                  'effects',
                  arena.warmMatch(roster.map(({ hero, outfit }) => ({ hero, outfit: outfit?.id }))),
                ),
                sounds,
              ]),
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
      if (!isCurrent()) return;
      steps?.complete();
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
