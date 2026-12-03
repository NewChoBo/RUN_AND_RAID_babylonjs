import { phaseAuraStyle } from '#content/combat/fx-palette.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';

export function phaseAura(runner: CombatantView, now: number, reducedMotion: boolean) {
  if ((runner.heroView.phasedUntil ?? 0) <= now) return;
  return {
    ...phaseAuraStyle,
    rotation: reducedMotion ? 0 : now * phaseAuraStyle.rotationPerTick,
  };
}
