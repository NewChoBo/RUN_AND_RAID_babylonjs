import { RAID_HZ, raidTicksAtRate, SKILL_COOLDOWNS } from '../raid-rules.ts';
import { matchedCooldownTicks } from '#content/raid/balance/skill-cooldowns.ts';
import { raidAdjustedBasicStats } from '#content/raid/balance/base-stats.ts';
import type { RaidEquipmentModifiers } from '#content/raid/draft/equipment.ts';
import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import { canUseCombatSkill } from '../../combat/skill-availability.ts';
import type { HeroStats } from '../../heroes/hero-definition.ts';
import type { RaidHero } from './hero-id.ts';
import {
  HEROES,
  heroCatalog,
  loadHeroes,
  heroDefinition as raidHeroDefinition,
} from '../../heroes/hero-catalog.ts';
import type { Skill, RaidRunner } from '../raid-view.ts';
import { skillAimKind } from '../../combat/skill-input.ts';
import { RAID_RULES_VERSION } from '../raid-version.ts';
import { raidReplaySkill } from '../replay/raid-replay-skill.ts';
export { HEROES, heroCatalog, loadHeroes as loadRaidHeroes, raidHeroDefinition };

export function raidSkill(hero: RaidHero, skill: Skill, version = RAID_RULES_VERSION) {
  return raidReplaySkill(hero, skill, version, raidHeroDefinition(hero).skills[skill]);
}
export function raidBattleStats(hero: RaidHero, modifiers: RaidEquipmentModifiers): HeroStats {
  const base = raidHeroDefinition(hero).stats;
  return {
    ...base,
    ...raidAdjustedBasicStats(base, modifiers),
    power: base.power + (modifiers.power ?? 0),
  };
}
export const raidSkillCooldown = (
  hero: RaidHero,
  skill: Skill,
  loadout?: RaidBattleLoadout,
  tickRate = RAID_HZ,
) =>
  matchedCooldownTicks(hero, skill, skill === 3 ? 1 : loadout?.ranks?.[skill], tickRate) ??
  raidTicksAtRate(raidSkill(hero, skill).cooldownTicks ?? SKILL_COOLDOWNS[skill], tickRate);
export { raidReducedCooldown } from '#content/raid/balance/skill-cooldowns.ts';
export const raidBasicReach = (runner: RaidRunner, tick: number) =>
  raidHeroDefinition(runner.hero).basicReach(runner, tick);
export function raidAimKind(hero: RaidHero, skill: Skill, version = RAID_RULES_VERSION) {
  return skillAimKind(raidSkill(hero, skill, version));
}
export function raidProjectileProfile(hero: RaidHero, skill: Skill) {
  const { attack } = raidSkill(hero, skill);
  return attack.kind === 'projectile' ? attack.flight : undefined;
}
export const raidRunnerAimKind = (runner: RaidRunner, skill: Skill) =>
  raidAimKind(runner.hero, skill);
export const isRaidLeap = (hero: RaidHero, skill: Skill) => raidAimKind(hero, skill) === 'leap';
export { isSpinCancel as isRaidSpinCancel } from '../../combat/skill-availability.ts';
export function canUseRaidSkill(runner: RaidRunner, skill: Skill, version = RAID_RULES_VERSION) {
  return canUseCombatSkill(runner, skill, raidSkill(runner.hero, skill, version));
}
