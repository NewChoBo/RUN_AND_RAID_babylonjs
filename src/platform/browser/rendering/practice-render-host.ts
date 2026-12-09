import { practiceRenderers } from './battle-renderer.ts';
import { createFieldRenderHost } from './field-render-host.ts';
import { openPracticeRenderer } from './practice-renderer.ts';
import type { PracticeViewSource } from './practice-view.ts';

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
    () => practiceRenderers(source.hero, source.encounter),
    (renderer, canvas, lifetime, options, reduced) =>
      openPracticeRenderer(renderer, canvas, lifetime, source, options, reduced),
  );
}
