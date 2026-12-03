import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import { skillKeys } from '#game/combat/skill-rule.ts';
import type { CombatAction } from '#game/combat/combat-state.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';

export function swordStroke(hero: HeroId, skill: CombatAction['skill'], empowered: boolean) {
  const profile = heroFx(hero);
  const stroke = skill === 'basic' ? undefined : profile?.skills?.[skillKeys[skill]]?.swordStroke;
  return stroke ?? (empowered ? profile?.empoweredStroke : undefined);
}
