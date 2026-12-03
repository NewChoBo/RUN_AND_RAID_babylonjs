import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { Skill } from '#game/combat/combat-state.ts';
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
export function sampleAreaImpactRim(hero: HeroId, skill: Skill, ageSeconds: number) {
  const style = skillFx(`${hero}:${skillKeys[skill]}`);
  const rim = placedTrapLightStyle(hero, skill)?.impact ?? style?.airVolley?.rim;
  const seconds = rim?.seconds ?? defaultRim.seconds;
  if (ageSeconds < 0 || ageSeconds >= seconds) return;
  return {
    color: rim?.color ?? style?.groundPulse?.impactColor,
    opacity: (rim?.opacity ?? defaultRim.opacity) * (1 - ageSeconds / seconds),
  };
}
