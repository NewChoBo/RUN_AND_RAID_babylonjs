import { RAID_HZ, raidTicksAtRate, SKILL_COOLDOWNS } from '../raid-rules.ts';
import { matchedCooldownTicks } from '#content/raid/balance/skill-cooldowns.ts';
import { raidAdjustedBasicStats } from '#content/raid/balance/base-stats.ts';
import type { RaidEquipmentModifiers } from '#content/raid/draft/equipment.ts';
import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import { actionLocked } from '../combat/raid-control.ts';
import type { HeroDefinition, HeroStats } from '../../heroes/hero-definition.ts';
import type { RaidHero } from './hero-id.ts';
import { loadHeroDefinition } from '../../heroes/hero-kit-loader.ts';
import type { Skill, RaidRunner } from '../raid-view.ts';
import { skillAimKind } from '../../combat/skill-input.ts';
import { RAID_RULES_VERSION } from '../raid-version.ts';
import { raidReplaySkill } from '../replay/raid-replay-skill.ts';
export const heroCatalog: Partial<Record<RaidHero, HeroDefinition>> = {};
export const HEROES: Partial<Record<RaidHero, HeroStats>> = {};

/** Resolve definitions before constructing a match. Each match still creates its own hero state. */
export async function loadRaidHeroes(heroes: readonly RaidHero[]) {
  await Promise.all(
    [...new Set(heroes)].map(async (hero) => {
      if (heroCatalog[hero]) return;
      const definition = await loadHeroDefinition(hero);
      heroCatalog[hero] = definition;
      HEROES[hero] = definition.stats;
    }),
  );
}

export function raidHeroDefinition(hero: RaidHero): HeroDefinition {
  const definition = heroCatalog[hero];
  if (!definition) throw new Error('Raid hero is not loaded: ' + hero);
  return definition;
}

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
export const isRaidSpinCancel = (runner: RaidRunner, skill: Skill) =>
  runner.spin?.skill === skill && !!runner.spin.cancelCue;
export function canUseRaidSkill(runner: RaidRunner, skill: Skill, version = RAID_RULES_VERSION) {
  if (runner.respawn || runner.silenced || runner.taunt || actionLocked(runner) || runner.leap)
    return false;
  if (runner.spin) return isRaidSpinCancel(runner, skill);
  const rule = raidSkill(runner.hero, skill, version);
  if (runner.dash)
    return runner.dash.skill === skill && rule.kind === 'pulse' && !!rule.recastDuringDash;
  return (
    (!runner.cooldowns[skill] || (skill === 2 && !!runner.heroView.escapeTicks)) &&
    (!rule.available || rule.available(runner)) &&
    (!rule.requiresJump || runner.jumping > 0) &&
    !(rule.kind === 'leap' && runner.jumping) &&
    (skill !== 3 || rule.noRageCost || runner.rage >= 100 || !!runner.heroView.ultimateRecasts)
  );
}
