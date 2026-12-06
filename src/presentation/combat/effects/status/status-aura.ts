import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import { attackArea } from '#game/combat/attack-rule.ts';
import type { CombatantView } from '#game/combat/combat-state.ts';
import { heroDefinition } from '#game/heroes/hero-catalog.ts';

/** The mist under a phased runner, as wide as the area its skill hits. */
export function phaseAura(runner: CombatantView, now: number, reducedMotion: boolean) {
  if ((runner.heroView.phasedUntil ?? 0) <= now) return;
  const phaseAuraStyle = skillFx(`${runner.hero}:e`)?.phaseAura;
  if (!phaseAuraStyle) return;
  const area = attackArea(heroDefinition(runner.hero).skills[2].attack);
  const radius = typeof area?.radius === 'number' ? area.radius : 0;
  return {
    ...phaseAuraStyle,
    diameter: phaseAuraStyle.diameterInRadii * radius,
    rotation: reducedMotion ? 0 : now * phaseAuraStyle.rotationPerTick,
  };
}
