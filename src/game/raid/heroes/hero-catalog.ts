import { SKILL_COOLDOWNS } from '../raid-rules.ts';
import { matchedCooldownTicks } from '../../../content/raid/skill-cooldowns.ts';
import type { RaidEquipmentModifiers } from '../../../content/raid/equipment.ts';
import type { RaidBattleLoadout } from '../../../content/raid/draft-loadout.ts';
import { actionLocked } from '../raid-control.ts';
import type { RaidHeroDefinition, HeroStats } from './hero-definition.ts';
import { HERO_IDS, heroKit, type HeroKit, type RaidHero } from './hero-id.ts';
import type { Skill, RaidRunner } from '../raid-view.ts';
import { hammer } from '../../../features/raid/characters/hammer/hammer.ts';
import { froze } from '../../../features/raid/characters/froze/froze.ts';
import { abyss, archiveAbyss } from './abyss.ts';
import { longshot } from './longshot.ts';
import { jade } from './jade.ts';
import { rend } from './rend.ts';
import { bastion } from './bastion.ts';
import { rime } from './rime.ts';
import { rildin } from './rildin.ts';
import { kaiken } from './kaiken.ts';
import { swift } from './swift.ts';
import { kali } from './kali.ts';
import { drizz } from './drizz.ts';
import { alice } from './alice.ts';
import { hof } from './hof.ts';
import { theresa } from './theresa.ts';
import { vallet } from './vallet.ts';
import { freesia } from './freesia.ts';
import { flare } from './flare.ts';
import { magnus } from './magnus.ts';
const kits = {
  hammer,
  abyss,
  longshot,
  jade,
  rend,
  bastion,
  rime,
  rildin,
  kaiken,
  swift,
  kali,
  drizz,
  alice,
  flare,
  froze,
  theresa,
  hof,
  vallet,
  freesia,
  magnus,
} satisfies Record<HeroKit, RaidHeroDefinition>;
export const heroCatalog = Object.fromEntries(
  HERO_IDS.map((id) => [id, id === 'dwight' ? archiveAbyss : kits[heroKit(id)]]),
) as Record<RaidHero, RaidHeroDefinition>;
export const HEROES = Object.fromEntries(
  HERO_IDS.map((id) => [id, heroCatalog[id].stats]),
) as Record<RaidHero, HeroStats>;
export const raidSkill = (hero: RaidHero, skill: Skill) => heroCatalog[hero].skills[skill];
export function raidBattleStats(hero: RaidHero, modifiers: RaidEquipmentModifiers): HeroStats {
  const base = HEROES[hero];
  return {
    ...base,
    hp: base.hp + (modifiers.hp ?? 0),
    basicAttack: base.basicAttack + (modifiers.basicAttack ?? 0),
    power: base.power + (modifiers.power ?? 0),
    cooldown: Math.round(base.cooldown / (1 + (modifiers.basicSpeedPercent ?? 0) / 100)),
  };
}
export const raidSkillCooldown = (hero: RaidHero, skill: Skill, loadout?: RaidBattleLoadout) =>
  matchedCooldownTicks(hero, skill, skill === 3 ? 1 : loadout?.ranks?.[skill]) ??
  raidSkill(hero, skill).cooldownTicks ??
  SKILL_COOLDOWNS[skill];
export function raidReducedCooldown(ticks: number, modifiers: RaidEquipmentModifiers) {
  const reduction = modifiers.cooldownReductionPercent;
  return ticks === 0 || !reduction ? ticks : Math.max(1, Math.round(ticks * (1 - reduction / 100)));
}
export const raidBasicReach = (runner: RaidRunner, tick: number) =>
  heroCatalog[runner.hero].basicReach(runner, tick);
export const raidAimKind = (hero: RaidHero, skill: Skill) => raidSkill(hero, skill).kind;
export function raidProjectileProfile(hero: RaidHero, skill: Skill) {
  const { attack } = raidSkill(hero, skill);
  return attack.kind === 'projectile' ? attack.flight : undefined;
}
export const raidRunnerAimKind = (runner: RaidRunner, skill: Skill) =>
  raidAimKind(runner.hero, skill);
export const isRaidLeap = (hero: RaidHero, skill: Skill) => raidAimKind(hero, skill) === 'leap';
export const isRaidSpinCancel = (runner: RaidRunner, skill: Skill) =>
  runner.spin?.skill === skill && !!runner.spin.cancelCue;
export function canUseRaidSkill(runner: RaidRunner, skill: Skill) {
  if (runner.respawn || runner.silenced || runner.taunt || actionLocked(runner) || runner.leap)
    return false;
  if (runner.spin) return isRaidSpinCancel(runner, skill);
  const rule = raidSkill(runner.hero, skill);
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
