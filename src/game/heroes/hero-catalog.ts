import type { HeroDefinition, HeroStats } from './hero-definition.ts';
import type { HeroId } from './hero-id.ts';
import { loadHeroDefinition } from './hero-kit-loader.ts';
import { adjustedBasicStats } from '#content/combat/hero-stats.ts';
import type { CombatModifiers } from '../combat/combat-loadout.ts';
import type { CombatantView, Skill } from '../combat/combat-state.ts';
import { canUseCombatSkill } from '../combat/skills/skill-availability.ts';
import { skillAimKind } from '../combat/skills/skill-input.ts';

export const heroCatalog: Partial<Record<HeroId, HeroDefinition>> = {};
export const HEROES: Partial<Record<HeroId, HeroStats>> = {};

/** Resolve definitions before constructing a match. Each match still creates its own hero state. */
export async function loadHeroes(heroes: readonly HeroId[]) {
  await Promise.all(
    [...new Set(heroes)].map(async (hero) => {
      if (heroCatalog[hero]) return;
      const definition = await loadHeroDefinition(hero);
      heroCatalog[hero] = definition;
      HEROES[hero] = definition.stats;
    }),
  );
}

export function heroDefinition(hero: HeroId): HeroDefinition {
  const definition = heroCatalog[hero];
  if (!definition) throw new Error('Hero is not loaded: ' + hero);
  return definition;
}

export function heroSkill(hero: HeroId, skill: Skill) {
  return heroDefinition(hero).skills[skill];
}
export function heroSkillAimKind(hero: HeroId, skill: Skill) {
  return skillAimKind(heroSkill(hero, skill));
}
export const heroBasicReach = (combatant: CombatantView, tick: number) =>
  heroDefinition(combatant.hero).basicReach(combatant, tick);
export function canUseHeroSkill(combatant: CombatantView, skill: Skill) {
  return canUseCombatSkill(combatant, skill, heroSkill(combatant.hero, skill));
}
/** A hero's stats with the basic-attack and power modifiers of its loadout applied. */
export function heroBattleStats(hero: HeroId, modifiers: CombatModifiers): HeroStats {
  const base = heroDefinition(hero).stats;
  return {
    ...base,
    ...adjustedBasicStats(base, modifiers),
    power: base.power + (modifiers.power ?? 0),
  };
}
