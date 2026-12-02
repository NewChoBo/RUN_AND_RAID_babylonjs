import { SKILL_COOLDOWNS } from '../raid-rules.ts';
import { matchedCooldownTicks } from '#content/raid/balance/skill-cooldowns.ts';
import { raidAdjustedBasicStats } from '#content/raid/balance/base-stats.ts';
import type { RaidEquipmentModifiers } from '#content/raid/draft/equipment.ts';
import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import { actionLocked } from '../combat/raid-control.ts';
import type { RaidHeroDefinition, HeroStats } from './hero-definition.ts';
import { heroKit, type HeroKit, type RaidHero } from './hero-id.ts';
import type { Skill, RaidRunner } from '../raid-view.ts';
import { usesSteering } from '../skills/skill-rule.ts';
import { RAID_RULES_VERSION } from '../raid-version.ts';
const kitLoaders: { [K in HeroKit]: () => Promise<Record<K, RaidHeroDefinition>> } = {
  hammer: () => import('../characters/hammer/hammer.ts'),
  abyss: () => import('../characters/abyss/abyss.ts'),
  longshot: () => import('../characters/longshot/longshot.ts'),
  jade: () => import('../characters/jade/jade.ts'),
  rend: () => import('../characters/rend/rend.ts'),
  bastion: () => import('../characters/bastion/bastion.ts'),
  rime: () => import('../characters/rime/rime.ts'),
  rildin: () => import('../characters/rildin/rildin.ts'),
  kaiken: () => import('../characters/kaiken/kaiken.ts'),
  swift: () => import('../characters/swift/swift.ts'),
  kali: () => import('../characters/kali/kali.ts'),
  drizz: () => import('../characters/drizz/drizz.ts'),
  alice: () => import('../characters/alice/alice.ts'),
  flare: () => import('../characters/flare/flare.ts'),
  froze: () => import('../characters/froze/froze.ts'),
  theresa: () => import('../characters/theresa/theresa.ts'),
  hof: () => import('../characters/hof/hof.ts'),
  vallet: () => import('../characters/vallet/vallet.ts'),
  freesia: () => import('../characters/freesia/freesia.ts'),
  magnus: () => import('../characters/magnus/magnus.ts'),
};

export const heroCatalog: Partial<Record<RaidHero, RaidHeroDefinition>> = {};
export const HEROES: Partial<Record<RaidHero, HeroStats>> = {};

async function loadKit<K extends HeroKit>(kit: K) {
  return (await kitLoaders[kit]())[kit];
}

/** Resolve definitions before constructing a match. Each match still creates its own hero state. */
export async function loadRaidHeroes(heroes: readonly RaidHero[]) {
  await Promise.all(
    [...new Set(heroes)].map(async (hero) => {
      if (heroCatalog[hero]) return;
      const definition =
        hero === 'dwight'
          ? (await import('../characters/abyss/abyss.ts')).archiveAbyss
          : await loadKit(heroKit(hero));
      heroCatalog[hero] = definition;
      HEROES[hero] = definition.stats;
    }),
  );
}

export function raidHeroDefinition(hero: RaidHero): RaidHeroDefinition {
  const definition = heroCatalog[hero];
  if (!definition) throw new Error('Raid hero is not loaded: ' + hero);
  return definition;
}

export function raidSkill(hero: RaidHero, skill: Skill, version = RAID_RULES_VERSION) {
  const definition = raidHeroDefinition(hero);
  return definition.skillForVersion?.(skill, version) ?? definition.skills[skill];
}
export function raidBattleStats(hero: RaidHero, modifiers: RaidEquipmentModifiers): HeroStats {
  const base = raidHeroDefinition(hero).stats;
  return {
    ...base,
    ...raidAdjustedBasicStats(base, modifiers),
    power: base.power + (modifiers.power ?? 0),
  };
}
export const raidSkillCooldown = (hero: RaidHero, skill: Skill, loadout?: RaidBattleLoadout) =>
  matchedCooldownTicks(hero, skill, skill === 3 ? 1 : loadout?.ranks?.[skill]) ??
  raidSkill(hero, skill).cooldownTicks ??
  SKILL_COOLDOWNS[skill];
export { raidReducedCooldown } from '#content/raid/balance/skill-cooldowns.ts';
export const raidBasicReach = (runner: RaidRunner, tick: number) =>
  raidHeroDefinition(runner.hero).basicReach(runner, tick);
export function raidAimKind(hero: RaidHero, skill: Skill, version = RAID_RULES_VERSION) {
  const rule = raidSkill(hero, skill, version);
  return usesSteering(rule) ? 'pulse' : rule.kind;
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
