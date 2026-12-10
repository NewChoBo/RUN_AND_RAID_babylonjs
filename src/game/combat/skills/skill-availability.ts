import { actionLocked } from '../crowd-control.ts';
import type { CombatantView, Skill } from '../combat-state.ts';
import type { SkillInfo } from './skill-rule.ts';
import { isAirborne } from '../movement/air-timing.ts';

/** A held leap can be cut short until its fall has begun. */
export const canCutEscapeShort = ({ heroView }: Pick<CombatantView, 'heroView'>) =>
  !!heroView.escapeTicks && heroView.escapeTicks > (heroView.escapeFallTicks ?? 0);

export const isSpinCancel = (combatant: CombatantView, skill: Skill) =>
  combatant.spin?.skill === skill && !!combatant.spin.cancelCue;
/**
 * Whether `combatant` may use `skill` now. `cooldownSlack` lets a cooldown with that many ticks left
 * count as ready, to buffer a press made just before it ends.
 */
export function canUseCombatSkill(
  combatant: CombatantView,
  skill: Skill,
  rule: SkillInfo,
  cooldownSlack = 0,
) {
  if (
    combatant.respawn ||
    combatant.silenced ||
    combatant.taunt ||
    actionLocked(combatant) ||
    combatant.leap
  )
    return false;
  if (combatant.spin) return isSpinCancel(combatant, skill);
  if (combatant.dash)
    return combatant.dash.skill === skill && rule.kind === 'pulse' && !!rule.recastDuringDash;
  const airborne = isAirborne(combatant);
  if (rule.requiresJump) {
    if (!airborne) return false;
  } else if (airborne && rule.allowsAirCast !== true && !rule.allowsAirCast?.(combatant)) {
    return false;
  }
  return (
    ((combatant.cooldowns[skill] ?? 0) <= cooldownSlack ||
      (skill === 2 && canCutEscapeShort(combatant))) &&
    (!rule.available || rule.available(combatant)) &&
    (skill !== 3 ||
      rule.noRageCost ||
      combatant.rage >= 100 ||
      !!combatant.heroView.ultimateRecasts)
  );
}
