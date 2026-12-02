import type { HeroDefinition, HeroStats } from './hero-definition.ts';
import type { HeroId } from './hero-id.ts';
import { loadHeroDefinition } from './hero-kit-loader.ts';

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
