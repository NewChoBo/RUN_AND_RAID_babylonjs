import { stageRequirements } from '@run-and-raid/engine-core/runtime/stage-requirements.ts';
import { createFieldRenderHost } from './field-render-host.ts';
import { openPracticeStage, practiceStage, type PracticeViewSource } from './practice-renderer.ts';

/** Every practice field, map and encounter: the same stage on any renderer that can draw it. */
export function createPracticeRenderHost(
  surface: HTMLElement,
  signal: AbortSignal,
  source: PracticeViewSource,
  label: string,
) {
  return createFieldRenderHost(
    surface,
    signal,
    label,
    () => stageRequirements(practiceStage(source).spec),
    (driver, canvas, lifetime, options, reduced) =>
      openPracticeStage(driver, canvas, lifetime, source, options, reduced),
  );
}
