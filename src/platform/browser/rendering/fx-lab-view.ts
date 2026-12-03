import type { BurstLightStyle } from '#content/combat/fx-palette.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';

export interface FxLabMotion {
  readonly hero: HeroId;
  readonly clip: string;
}

export interface FxLabView {
  loadMotion(selection: FxLabMotion, signal: AbortSignal): Promise<number>;
  draw(style: BurstLightStyle, age: number, motionSeconds: number, atCaster: boolean): void;
  dispose(): void;
}

export async function openFxLabView(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
): Promise<FxLabView> {
  const { openFxLabView: openBabylonLab } = await import('../babylon/effects/fx-lab-view.ts');
  signal.throwIfAborted();
  return openBabylonLab(canvas, signal);
}
