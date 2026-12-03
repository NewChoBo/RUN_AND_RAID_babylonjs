import type { BurstLightStyle } from '#content/combat/hero-fx/types.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import type { Skill } from '#game/combat/combat-state.ts';

const strikeClips: Readonly<Partial<Record<string, Skill | 'basic'>>> = {
  basic: 'basic',
  pulse: 0,
  bolt: 1,
  field: 2,
  fury: 3,
};
export const fxLabSkill = (clip: string) => strikeClips[clip];

export interface FxLabMotion {
  readonly hero: HeroId;
  readonly clip: string;
}

export interface FxLabView {
  loadMotion(selection: FxLabMotion, signal: AbortSignal): Promise<number>;
  draw(
    style: BurstLightStyle,
    age: number,
    motionSeconds: number,
    atCaster: boolean,
    showImpact: boolean,
  ): void;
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
