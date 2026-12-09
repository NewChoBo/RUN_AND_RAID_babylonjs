import { actionLocked } from '../crowd-control.ts';
import type { CombatantView, Skill } from '../combat-state.ts';
import type { SkillInfo } from './skill-rule.ts';
import { isAirborne } from '../movement/air-timing.ts';

export const isSpinCancel = (runner: CombatantView, skill: Skill) =>
  runner.spin?.skill === skill && !!runner.spin.cancelCue;
/**
 * Whether `runner` may use `skill` now. `cooldownSlack` lets a cooldown with that many ticks left
 * count as ready, to buffer a press made just before it ends.
 */
export function canUseCombatSkill(
  runner: CombatantView,
  skill: Skill,
  rule: SkillInfo,
  cooldownSlack = 0,
) {
  if (runner.respawn || runner.silenced || runner.taunt || actionLocked(runner) || runner.leap)
    return false;
  if (runner.spin) return isSpinCancel(runner, skill);
  if (runner.dash)
    return runner.dash.skill === skill && rule.kind === 'pulse' && !!rule.recastDuringDash;
  const airborne = isAirborne(runner);
  if (rule.requiresJump) {
    if (!airborne) return false;
  } else if (airborne && rule.allowsAirCast !== true && !rule.allowsAirCast?.(runner)) {
    return false;
  }
  return (
    ((runner.cooldowns[skill] ?? 0) <= cooldownSlack ||
      (skill === 2 && !!runner.heroView.escapeTicks)) &&
    (!rule.available || rule.available(runner)) &&
    (skill !== 3 || rule.noRageCost || runner.rage >= 100 || !!runner.heroView.ultimateRecasts)
  );
}
