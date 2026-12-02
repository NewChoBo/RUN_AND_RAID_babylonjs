import { translate } from '#content/locales/locale.ts';
import {
  canUseRaidSkill,
  isRaidSpinCancel,
  raidRunnerAimKind,
  raidSkill,
} from '#game/raid/heroes/hero-catalog.ts';
import { RAID_HZ } from '#game/raid/raid-rules.ts';
import type { RaidRunner, Skill } from '#game/raid/raid-view.ts';
import { formatSkillCooldown, skillCooldownDegrees } from '../../../ui/skill-cooldown.ts';

export function raidSkillIndicator(runner: RaidRunner, slot: Skill) {
  const rule = raidSkill(runner.hero, slot);
  const cancelActive =
    (runner.dash?.skill === slot && rule.kind === 'pulse' && !!rule.recastDuringDash) ||
    isRaidSpinCancel(runner, slot);
  const land = slot === 2 && !!runner.heroView.escapeTicks;
  const ticks = cancelActive || land ? 0 : runner.cooldowns[slot]!;
  const degrees = skillCooldownDegrees(ticks, runner.cooldownDurations[slot]!);
  const usesRage = slot === 3 && !rule.noRageCost;
  let value = formatSkillCooldown(ticks, RAID_HZ);
  if (!ticks) {
    if (usesRage && runner.heroView.ultimateRecasts)
      value = translate('raid', 'bladeCharges', { count: runner.heroView.ultimateRecasts });
    else if (slot === 0 && runner.heroView.slashes) value = 4 - runner.heroView.slashes + '/4';
  }
  return {
    kind: raidRunnerAimKind(runner, slot),
    ready: canUseRaidSkill(runner, slot),
    cancelActive,
    land,
    ticks,
    degrees,
    usesRage,
    value,
  };
}
