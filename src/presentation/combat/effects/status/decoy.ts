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
  combatant: CombatantView,
  viewer: Team,
  now: number,
  groundTick: number,
  groundPointAfter: (
    point: CombatPoint,
    ticks: number,
    tickRate: number,
  ) => CombatPoint = fixedGroundPoint,
) {
  const decoy = combatant.heroView.decoy;
  const style = combatDecoyStyle(combatant.hero);
  if (!decoy || !style || now < decoy.tick || now >= decoy.until) return;
  const ally = combatant.team === viewer;
  return {
    point: groundPointAfter(decoy, Math.max(0, groundTick - decoy.tick), combatant.tickRate),
    facing: decoy.facing,
    poseSeconds: (now - decoy.tick) / combatant.tickRate,
    hp: decoy.hp,
    maxHp: combatant.stats.hp,
    ally,
    casterOpacity: ally ? style.allyOpacity : 1,
  };
}

export function sampleDecoyImpact(combatant: CombatantView, impact: CombatAreaImpact, age: number) {
  const style = combatDecoyStyle(combatant.hero);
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
