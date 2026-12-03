import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';

export function phaseAura(runner: CombatantView, now: number, reducedMotion: boolean) {
  if ((runner.heroView.phasedUntil ?? 0) <= now) return;
  const phaseAuraStyle = skillFx(`${runner.hero}:e`)?.phaseAura;
  if (!phaseAuraStyle) return;
  return {
    ...phaseAuraStyle,
    rotation: reducedMotion ? 0 : now * phaseAuraStyle.rotationPerTick,
  };
}
