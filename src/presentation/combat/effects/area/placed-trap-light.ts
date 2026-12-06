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
  runners: CombatView['runners'],
  localTeam: Team,
  roadTick: number,
  groundPointAfter: (point: CombatPoint, ticks: number) => CombatPoint,
) {
  for (const runner of runners) {
    if (runner.team !== localTeam || !runner.heroView.plantedTraps) continue;
    for (const trap of runner.heroView.plantedTraps) {
      const style = placedTrapLightStyle(runner.hero, trap.skill);
      if (!style) continue;
      yield {
        point: groundPointAfter(trap, Math.max(0, roadTick - trap.tick)),
        diameter: trap.radius * style.widthInRadii,
        style,
      };
    }
  }
}
