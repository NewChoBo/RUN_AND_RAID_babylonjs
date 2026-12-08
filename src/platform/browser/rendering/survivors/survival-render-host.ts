import { survivalRenderers } from '../battle-renderer.ts';
import { createFieldRenderHost } from '../field-render-host.ts';
import { openSurvivalRenderer } from './survival-renderer.ts';
import type { SurvivalViewSource } from './survival-view.ts';

export function createSurvivalRenderHost(
  surface: HTMLElement,
  signal: AbortSignal,
  source: SurvivalViewSource,
  label: string,
) {
  return createFieldRenderHost(
    surface,
    signal,
    label,
    () => survivalRenderers(source.hero, source.encounter),
    (renderer, canvas, lifetime, options, reduced) =>
      openSurvivalRenderer(renderer, canvas, lifetime, source, options, reduced),
  );
}
