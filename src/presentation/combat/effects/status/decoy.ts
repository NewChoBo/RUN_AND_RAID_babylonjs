import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import { heroKit } from '#game/heroes/hero-id.ts';
import type {
  CombatantView,
  CombatPoint,
  CombatAreaImpact,
  Team,
} from '#game/combat/combat-state.ts';
import { fixedGroundPoint } from '../effect-space.ts';
import { fadeOut } from '@run-and-raid/engine-core/runtime/envelope.ts';

export function combatDecoyStyle(hero: CombatantView['hero']) {
  return heroFx(heroKit(hero)).decoy;
}

export function sampleCombatDecoy(
  runner: CombatantView,
  viewer: Team,
  now: number,
  roadTick: number,
  groundPointAfter: (
    point: CombatPoint,
    ticks: number,
    tickRate: number,
  ) => CombatPoint = fixedGroundPoint,
) {
  const decoy = runner.heroView.decoy;
  const style = combatDecoyStyle(runner.hero);
  if (!decoy || !style || now < decoy.tick || now >= decoy.until) return;
  const ally = runner.team === viewer;
  return {
    point: groundPointAfter(decoy, Math.max(0, roadTick - decoy.tick), runner.tickRate),
    facing: decoy.facing,
    poseSeconds: (now - decoy.tick) / runner.tickRate,
    hp: decoy.hp,
    maxHp: runner.stats.hp,
    ally,
    casterOpacity: ally ? style.allyOpacity : 1,
  };
}

export function sampleDecoyImpact(runner: CombatantView, impact: CombatAreaImpact, age: number) {
  const style = combatDecoyStyle(runner.hero);
  if (style?.skill !== impact.skill || age < 0 || age >= style.rim.seconds) return;
  const { flash, rim } = style;
  const progress = Math.min(1, age / flash.seconds);
  return {
    rim: { color: rim.color, opacity: fadeOut(age / rim.seconds) * rim.opacity },
    flash: {
      color: flash.color,
      opacity: fadeOut(progress) * flash.opacity,
      width: flash.width[0] + (flash.width[1] - flash.width[0]) * progress,
    },
  };
}
