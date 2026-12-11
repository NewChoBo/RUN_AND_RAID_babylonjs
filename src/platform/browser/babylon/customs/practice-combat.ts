import type { CustomDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { JsonValue } from '@run-and-raid/engine-core/contract/json.ts';
import type { HeroModelFinish } from '#presentation/actors/hero-model.ts';
import {
  PRACTICE_COMBAT_FX,
  PRACTICE_HERO_MODEL,
  type PracticeCombatLocal,
} from '#presentation/field/practice-scene.ts';
import type {
  BabylonCustom,
  BabylonCustomEntry,
} from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';
import { hasWeaponTrail } from '#presentation/combat/effects/motion/weapon-trail.ts';
import { createCombatEffects } from '../effects/combat-effects.ts';

/**
 * What Babylon still draws from the match itself: the combat effects the frame's draws do not.
 * The models are posed by the frame's nodes before this runs. It becomes ordinary draws as the FX
 * step of the roadmap lands (docs/architecture/ENGINE.md#검증).
 */
const draw: BabylonCustom = async ({ scene, model }) => {
  const heroModel = model(PRACTICE_HERO_MODEL);
  if (!heroModel) throw new Error('The practice stage has no hero model');
  const { hero, outfit } = heroModel.spec.finish!.params as unknown as HeroModelFinish;
  const { parent: rig } = heroModel;
  // The frame draws the weapon's trail, so the effects it replaces stay off.
  const bladeTrail = hasWeaponTrail(hero, heroModel.report.edges);
  let shown: PracticeCombatLocal | undefined;
  let effects: ReturnType<typeof createCombatEffects> | undefined;
  const options: Parameters<typeof createCombatEffects>[1] = {
    actorPosition: (combatant, ticks) => shown!.source.positionAfter(combatant, ticks),
    hasBladeTrail: (id) => id === hero && bladeTrail,
    rigFor: (slot) => (slot === 0 ? rig : undefined),
    barHeight: (slot) =>
      slot === 0 ? heroModel.report.box.head : (shown?.state.actors[slot]?.barHeight ?? 0),
    bodyScale: (slot) => shown?.state.actors[slot]?.bodyScale,
  };
  /** Effects made while the field loads, on flat ground; a field with terrain makes its own. */
  let warmed: ReturnType<typeof createCombatEffects> | undefined;

  const paint = (draws: readonly CustomDraw[]) => {
    const local = draws[0]?.local as PracticeCombatLocal | undefined;
    // A frame without the draw shows none of this. Effects already playing are not cleared.
    if (!local) return;
    shown = local;
    const { source, state } = local;
    const { subtick } = state;
    const { combatView } = source;
    const { position } = state.actors[source.playerSlot]!;
    effects ??=
      (!state.groundAt && warmed) ||
      createCombatEffects(scene, {
        ...options,
        ...(state.groundAt && { groundAt: state.groundAt }),
      });
    effects(combatView, subtick, [outfit ?? undefined], 0, state.reducedMotion, undefined, [
      position,
      ...combatView.combatants.slice(1),
    ]);
  };
  /** What the field's heroes and monsters cast, made while the field loads. */
  async function warm(params: JsonValue) {
    warmed ??= effects ?? createCombatEffects(scene, options);
    await warmed.warm(params as unknown as Parameters<typeof warmed.warm>[0]);
  }
  return Object.assign(paint, { warm });
};

export const practiceCombat: BabylonCustomEntry = [PRACTICE_COMBAT_FX, draw];
