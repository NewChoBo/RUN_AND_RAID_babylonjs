import { t } from '#content/locales/locale.ts';
import { canCutEscapeShort, isSpinCancel } from '#game/combat/skills/skill-availability.ts';
import { canUseHeroSkill, heroSkillAimKind, heroSkill } from '#game/heroes/hero-catalog.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { CombatantView, Skill } from '#game/combat/combat-state.ts';
import { canPressSkill } from '#presentation/combat/aim/drag-aim.ts';
import { skillRageFill } from '#presentation/combat/hud/rage-meter.ts';
import { formatSkillCooldown, skillCooldownDegrees } from '../../../ui/skill-cooldown.ts';

export function raidSkillIndicator(runner: CombatantView, slot: Skill) {
  const rule = heroSkill(runner.hero, slot);
  const cancelActive =
    (runner.dash?.skill === slot && rule.kind === 'pulse' && !!rule.recastDuringDash) ||
    isSpinCancel(runner, slot);
  const land = slot === 2 && canCutEscapeShort(runner);
  const ticks = cancelActive || land ? 0 : runner.cooldowns[slot]!;
  const degrees = skillCooldownDegrees(ticks, runner.cooldownDurations[slot]!);
  const rage = skillRageFill(runner, slot, rule);
  const usesRage = rage !== null;
  let value = formatSkillCooldown(ticks, RAID_HZ);
  if (!ticks) {
    if (usesRage && runner.heroView.ultimateRecasts)
      value = t('raid', 'bladeCharges', { count: runner.heroView.ultimateRecasts });
    else if (slot === 0 && runner.heroView.slashes) value = 4 - runner.heroView.slashes + '/4';
  }
  return {
    kind: heroSkillAimKind(runner.hero, slot),
    ready: canUseHeroSkill(runner, slot),
    /** Whether a press is taken: ready, or cooling so briefly that the match holds it. */
    pressable: canPressSkill(runner, slot, rule, RAID_HZ),
    cancelActive,
    land,
    ticks,
    degrees,
    usesRage,
    /** The rage the button's bar shows, or `null` for a skill that spends none. */
    rage,
    value,
  };
}
