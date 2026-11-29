import { SKILL_COOLDOWNS } from '../raid-rules.ts';
import { matchedCooldownTicks } from '#content/raid/balance/skill-cooldowns.ts';
import type { RaidEquipmentModifiers } from '#content/raid/draft/equipment.ts';
import type { RaidBattleLoadout } from '#content/raid/draft/draft-loadout.ts';
import { actionLocked } from '../combat/raid-control.ts';
import type { RaidHeroDefinition, HeroStats } from './hero-definition.ts';
import { HERO_IDS, heroKit, type HeroKit, type RaidHero } from './hero-id.ts';
import type { Skill, RaidRunner } from '../raid-view.ts';
import { usesSteering } from '../skills/skill-rule.ts';
import { hammer } from '../characters/hammer/hammer.ts';
import { froze } from '../characters/froze/froze.ts';
import { abyss, archiveAbyss } from '../characters/abyss/abyss.ts';
import { longshot } from '../characters/longshot/longshot.ts';
import { jade } from '../characters/jade/jade.ts';
import { rend } from '../characters/rend/rend.ts';
import { bastion } from '../characters/bastion/bastion.ts';
import { rime } from '../characters/rime/rime.ts';
import { rildin } from '../characters/rildin/rildin.ts';
import { kaiken } from '../characters/kaiken/kaiken.ts';
import { swift } from '../characters/swift/swift.ts';
import { kali } from '../characters/kali/kali.ts';
import { drizz } from '../characters/drizz/drizz.ts';
import { alice } from '../characters/alice/alice.ts';
import { hof } from '../characters/hof/hof.ts';
import { theresa } from '../characters/theresa/theresa.ts';
import { vallet } from '../characters/vallet/vallet.ts';
import { freesia } from '../characters/freesia/freesia.ts';
import { flare } from '../characters/flare/flare.ts';
import { magnus } from '../characters/magnus/magnus.ts';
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
  HERO_IDS.map((id) => {
    const kit = heroKit(id);
    const definition = id === 'dwight' ? archiveAbyss : kits[kit];
    // Archive bodies borrow the kit, with their existing baseline jump and basic contact.
    return [
      id,
      id === kit ? definition : { ...definition, jump: undefined, basicContactTicks: undefined },
    ];
  }),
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
export function raidAimKind(hero: RaidHero, skill: Skill) {
  const rule = raidSkill(hero, skill);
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
