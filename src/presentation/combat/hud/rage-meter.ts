import type { CombatantView, Skill } from '#game/combat/combat-state.ts';
import type { SkillInfo } from '#game/combat/skills/skill-rule.ts';

/**
 * The rage in percent a skill button shows filling toward its cast: the ultimate's, unless the
 * hero's ultimate spends no rage. `null` for every other skill.
 */
export function skillRageFill(
  combatant: Pick<CombatantView, 'rage'>,
  slot: Skill,
  rule: Pick<SkillInfo, 'noRageCost'>,
): number | null {
  return slot === 3 && !rule.noRageCost ? combatant.rage : null;
}
