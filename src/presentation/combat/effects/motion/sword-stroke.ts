import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import { defaultTrailRoughness } from '#content/combat/hero-fx/types.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import type { CombatAction } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';

/** How broken the strokes of a hero's weapon trail are. A renderer bakes its brush mask at this level. */
export function trailBrushRoughness(hero: HeroId) {
  return heroFx(hero)?.weaponTrail?.roughness ?? defaultTrailRoughness;
}

export function swordStroke(hero: HeroId, skill: CombatAction['skill'], empowered: boolean) {
  const profile = heroFx(hero);
  const stroke = skill === 'basic' ? undefined : profile?.skills?.[skillKeys[skill]]?.swordStroke;
  return stroke ?? (empowered ? profile?.empoweredStroke : undefined);
}
