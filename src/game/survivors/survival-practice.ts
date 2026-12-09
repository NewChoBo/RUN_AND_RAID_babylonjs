import { survivalStageOne } from '#content/survivors/survival-stage.ts';
import type { FieldMapSource } from '#content/terrain/field-maps.ts';
import { loadHeroes } from '../heroes/hero-catalog.ts';
import type { HeroId } from '../heroes/hero-id.ts';
import type { FieldRunRules } from '../session/field-run.ts';
import type { FieldAttackControl } from '../session/field-session.ts';
import { HeroPractice } from '../session/hero-practice.ts';
import type { TerrainQuery } from '../terrain/terrain.ts';
import type { SurvivalStage } from './run/survival-round.ts';
import { SurvivalRun } from './run/survival-run.ts';

/** A stage's rounds as the run the practice field hosts. */
export const survivalRunRules = (stage: SurvivalStage): FieldRunRules<SurvivalRun> => ({
  pool: stage.pool,
  start: ({ match, playerSlot, reserve, seed, powers, field, place }) =>
    new SurvivalRun(match, playerSlot, stage, reserve, seed, powers, field, place),
});

/** The practice field with a survivors run on it: `stage`'s rounds against one hero. */
export function survivalRunField(
  hero: HeroId,
  seed = 1,
  map?: TerrainQuery | FieldMapSource,
  attacks: FieldAttackControl = 'assisted',
  stage: SurvivalStage = survivalStageOne,
) {
  return new HeroPractice(hero, 'run', seed, map, attacks, survivalRunRules(stage));
}

export async function createSurvivalRunField(
  hero: HeroId,
  seed = 1,
  map?: FieldMapSource,
  attacks: FieldAttackControl = 'assisted',
) {
  await loadHeroes([hero, 'rend']);
  return survivalRunField(hero, seed, map, attacks);
}
