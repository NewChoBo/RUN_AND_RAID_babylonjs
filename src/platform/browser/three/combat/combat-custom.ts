import { createFxHomingSampler } from '#presentation/combat/effect-space.ts';
import {
  SURVIVAL_COMBAT_FX,
  type SurvivalCombatLocal,
} from '#presentation/survivors/survival-scene.ts';
import type { ThreeCustom, ThreeCustomEntry } from '../driver/three-driver.ts';
import { createCombatEffects } from './effects.ts';

/**
 * Attack and hit effects that still read the match, as one custom draw. The effects become
 * ordinary draws when the FX draw list replaces this (docs/architecture/ENGINE-ROADMAP.md).
 */
const draw: ThreeCustom = ({ scene, camera, signal }) => {
  let effects: ReturnType<typeof createCombatEffects> | undefined;
  let drawn: SurvivalCombatLocal['source'] | undefined;
  return (draws) => {
    const local = draws[0]?.local as SurvivalCombatLocal | undefined;
    if (!local) return effects?.clear();
    const { source, state } = local;
    if (!effects || drawn !== source) {
      if (effects) throw new Error('A stage draws the combat effects of one match');
      drawn = source;
      effects = createCombatEffects(
        scene,
        signal,
        createFxHomingSampler((runner, fraction) => source.positionAfter(runner, fraction)),
      );
    }
    effects(
      source.combatView,
      state.subtick,
      state.actors.map(({ position }) => position),
      (slot) => (slot === source.playerSlot ? state.actors[slot]!.position.y : 0),
      camera,
      state.reducedMotion,
    );
  };
};

export const survivalCombatFx: ThreeCustomEntry = [SURVIVAL_COMBAT_FX, draw];
