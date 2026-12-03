import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatAreaImpact } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skill-rule.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { placedTrapLightStyle } from './placed-trap-light.ts';

/** Default rim of a recorded area hit when the skill does not style its own. */
const defaultRim = { opacity: 0.65, seconds: 0.3 } as const;

/**
 * The rim drawn on the ground where an area hit was recorded. It marks the real hit circle;
 * its colour, strength and duration come from the skill's own FX module when it has one.
 * Returns undefined once the rim has faded.
 */
export function sampleAreaImpactRim(
  hero: HeroId,
  { skill, radius }: Pick<CombatAreaImpact, 'skill' | 'radius'>,
  ageSeconds: number,
) {
  const style = skillFx(`${hero}:${skillKeys[skill]}`);
  const flames = style?.areaFlames;
  const rim =
    placedTrapLightStyle(hero, skill)?.impact ??
    style?.areaImpactRim ??
    style?.airVolley?.rim ??
    // A splash with flames keeps its rim for exactly as long as the flames burn.
    (flames && { ...flames.rim, seconds: flames.seconds });
  const seconds = rim?.seconds ?? defaultRim.seconds;
  if (ageSeconds < 0 || ageSeconds >= seconds) return;
  return {
    radius,
    color: rim?.color ?? style?.groundPulse?.impactColor,
    opacity: (rim?.opacity ?? defaultRim.opacity) * (1 - ageSeconds / seconds),
  };
}
