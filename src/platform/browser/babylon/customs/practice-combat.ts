import { TransformNode } from '@babylonjs/core';
import type { CustomDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { JsonValue } from '@run-and-raid/engine-core/contract/json.ts';
import { combatDecoyStyle, sampleCombatDecoy } from '#presentation/combat/effects/status/decoy.ts';
import type { HeroModelFinish } from '#presentation/actors/hero-model.ts';
import {
  PRACTICE_COMBAT_FX,
  PRACTICE_HERO_MODEL,
  type PracticeCombatLocal,
} from '#presentation/field/practice-scene.ts';
import { createCombatDecoy } from '../actors/combat-decoy.ts';
import { createHeroAttachments } from '../actors/hero-attachments.ts';
import type {
  BabylonCustom,
  BabylonCustomEntry,
} from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';
import { bodyOpacity } from '@run-and-raid/engine-driver-babylon/body-opacity.ts';
import { createCombatProtection } from '../effects/barrier.ts';
import { createCombatEffects } from '../effects/combat-effects.ts';
import { createSwordAfterimage, playTrailLook } from '../effects/sword-afterimage.ts';

/**
 * What Babylon still draws from the match itself: the hero's attachments, ward, decoy and blade
 * trail, and every combat effect. The models are posed by the frame's nodes before this runs.
 * It becomes ordinary draws as the FX step of the roadmap lands
 * (docs/architecture/ENGINE-ROADMAP.md).
 */
const draw: BabylonCustom = async ({ scene, model, watchLook }) => {
  const heroModel = model(PRACTICE_HERO_MODEL);
  if (!heroModel) throw new Error('The practice stage has no hero model');
  const { hero, outfit } = heroModel.spec.finish!.params as unknown as HeroModelFinish;
  const { container, parent: rig } = heroModel;
  // Attachments follow the hero without turning with it.
  const anchor = new TransformNode(hero + ' actor', scene);
  const bladeTrail = createSwordAfterimage(hero, container.meshes, playTrailLook);
  const attachments = createHeroAttachments(scene, hero, anchor);
  attachments?.wear?.(container.transformNodes, outfit);
  const protection = createCombatProtection(scene, hero);
  // The ward wraps the model, which carries its own size.
  protection.wear(rig, heroModel.report.box);
  protection.mesh.setEnabled(false);
  const decoy = combatDecoyStyle(hero) && createCombatDecoy(scene, hero, watchLook);
  const setBodyOpacity = decoy && bodyOpacity(container.meshes);
  await decoy?.prepare(undefined, () => !scene.isDisposed);
  let shown: PracticeCombatLocal | undefined;
  let effects: ReturnType<typeof createCombatEffects> | undefined;
  const options: Parameters<typeof createCombatEffects>[1] = {
    actorPosition: (combatant, ticks) => shown!.source.positionAfter(combatant, ticks),
    hasBladeTrail: (id) => id === hero && !!bladeTrail,
    rigFor: (slot) => (slot === 0 ? rig : undefined),
    barHeight: (slot) =>
      slot === 0 ? heroModel.report.box.head : (shown?.state.actors[slot]?.barHeight ?? 0),
    bodyScale: (slot) => shown?.state.actors[slot]?.bodyScale,
  };
  /** Effects made while the field loads, on flat ground; a field with terrain makes its own. */
  let warmed: ReturnType<typeof createCombatEffects> | undefined;

  const paint = (draws: readonly CustomDraw[]) => {
    const local = draws[0]?.local as PracticeCombatLocal | undefined;
    if (!local) {
      // A frame without the draw shows none of this. Effects already playing are not cleared.
      anchor.setEnabled(false);
      protection.mesh.setEnabled(false);
      decoy?.draw(undefined, 0);
      return;
    }
    shown = local;
    const { source, state } = local;
    const { subtick } = state;
    const { combatView } = source;
    const now = combatView.tick + subtick;
    const player = state.actors[source.playerSlot]!;
    const { position } = player;
    const combatant = combatView.combatants[source.playerSlot]!;
    anchor.position.set(position.x, position.y, position.z);
    if (decoy) {
      const sample = sampleCombatDecoy(combatant, combatant.team, now, now);
      decoy.draw(sample, player.barHeight);
      setBodyOpacity?.(sample?.casterOpacity ?? 1);
    }
    anchor.setEnabled(player.visible);
    attachments?.draw(combatant, now, position, player.visible);
    protection.draw(player.vitals, true, now / combatant.tickRate);
    bladeTrail?.draw(
      state.swing,
      now,
      anchor.position,
      (combatant.heroView.empoweredUntil ?? 0) > combatView.tick,
    );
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
