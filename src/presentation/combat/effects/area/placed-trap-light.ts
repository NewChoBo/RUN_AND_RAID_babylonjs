import { skillFx } from '#content/combat/hero-fx/catalog.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatPoint, Skill, Team } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skills/skill-rule.ts';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';

export function placedTrapLightStyle(hero: HeroId, skill: Skill) {
  const key = skillKeys[skill];
  return skillFx(`${hero}:${key}`)?.trap ?? skillFx(`${heroKit(hero)}:${key}`)?.trap;
}

export function* visiblePlacedTrapLights(
  combatants: CombatView['combatants'],
  localTeam: Team,
  groundTick: number,
  groundPointAfter: (point: CombatPoint, ticks: number) => CombatPoint,
) {
  for (const combatant of combatants) {
    if (combatant.team !== localTeam || !combatant.heroView.plantedTraps) continue;
    for (const trap of combatant.heroView.plantedTraps) {
      const style = placedTrapLightStyle(combatant.hero, trap.skill);
      if (!style) continue;
      yield {
        point: groundPointAfter(trap, Math.max(0, groundTick - trap.tick)),
        diameter: trap.radius * style.widthInRadii,
        style,
      };
    }
  }
}
