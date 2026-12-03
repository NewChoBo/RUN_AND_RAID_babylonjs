import { placedTrapLightStyles } from '#content/combat/fx-palette.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import type { CombatPoint, Skill, Team } from '#game/combat/combat-state.ts';
import { skillKeys } from '#game/combat/skill-rule.ts';
import { heroKit, type HeroId } from '#game/heroes/hero-id.ts';

export function placedTrapLightStyle(hero: HeroId, skill: Skill) {
  const key = skillKeys[skill];
  return (
    placedTrapLightStyles[`${hero}:${key}`] ?? placedTrapLightStyles[`${heroKit(hero)}:${key}`]
  );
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
