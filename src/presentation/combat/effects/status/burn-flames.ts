import { elementLook, heroFx } from '#content/combat/hero-fx/catalog.ts';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import { sampleBurstLight } from '../burst-light.ts';

/**
 * The flames of a burn `hero` left, `ageSeconds` after it caught: the hero's own burn, or the
 * fire element's when the hero has none (a burn from fire laid over its attacks).
 */
export function sampleBurnFlames(hero: HeroId, ageSeconds: number, reducedMotion: boolean) {
  const style = heroFx(heroKit(hero)).burn ?? elementLook('fire').burn;
  if (!style || ageSeconds < 0) return;
  const tongues = style.tongues;
  return {
    ignition: sampleBurstLight(style.ignition, ageSeconds * authoredCombatHz, reducedMotion),
    ember: style.ember,
    flames: Array.from({ length: reducedMotion ? 1 : tongues.count }, (_, index) => {
      const offset = index / tongues.count;
      const phase = reducedMotion ? 0.5 : (ageSeconds / tongues.cycleSeconds + offset) % 1;
      const angle = 2 * Math.PI * (ageSeconds * tongues.turnsPerSecond + offset);
      const rise = Math.sin(Math.PI * phase);
      return {
        x: reducedMotion ? 0 : tongues.radius * Math.cos(angle),
        y: tongues.baseHeight + phase * tongues.lift,
        z: reducedMotion ? 0 : tongues.radius * Math.sin(angle),
        width: tongues.width[0] + (tongues.width[1] - tongues.width[0]) * rise,
        height: tongues.height[0] + (tongues.height[1] - tongues.height[0]) * rise,
        rotation: reducedMotion ? 0 : tongues.tilt * Math.sin(angle),
        opacity: tongues.opacity * (0.36 + 0.64 * rise),
      };
    }),
  };
}
