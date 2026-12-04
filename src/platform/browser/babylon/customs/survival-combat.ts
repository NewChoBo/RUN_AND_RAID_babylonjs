import { TransformNode } from '@babylonjs/core';
import { slimeHeadHeight, survivalPracticeTarget } from '#content/survivors/field-assets.ts';
import { combatDecoyStyle, sampleCombatDecoy } from '#presentation/combat/decoy.ts';
import {
  SURVIVAL_COMBAT_FX,
  SURVIVAL_HERO_MODEL,
  SURVIVAL_SLIME_MODEL,
  type HeroModelFinish,
  type SurvivalCombatLocal,
} from '#presentation/survivors/survival-scene.ts';
import { combatBodyOpacity } from '../actors/body-opacity.ts';
import { createCombatDecoy } from '../actors/combat-decoy.ts';
import { createHeroAttachments } from '../actors/hero-attachments.ts';
import { ModelMotion } from '../actors/model-motion.ts';
import type {
  BabylonCustom,
  BabylonCustomEntry,
} from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';
import { createCombatProtection } from '../effects/barrier.ts';
import { createCombatEffects } from '../effects/combat-effects.ts';
import { createSwordAfterimage } from '../effects/sword-afterimage.ts';

/** The takes the slime plays. Its model carries others this mixer cannot sample. */
const slimeTakes = ['Idle', 'Walk', 'Bite_Front', 'HitRecieve', 'Death'];

/**
 * What Babylon still draws from the match itself: the hero's and the slime's motion on its own
 * mixer, the hero's attachments, ward, decoy and blade trail, and every combat effect. It
 * becomes pose layers and ordinary draws as the animation and FX steps of the roadmap land
 * (docs/architecture/ENGINE-ROADMAP.md).
 */
const draw: BabylonCustom = async ({ scene, model }) => {
  const heroModel = model(SURVIVAL_HERO_MODEL);
  if (!heroModel) throw new Error('The survival stage has no hero model');
  const { hero, outfit } = heroModel.spec.finish!.params as unknown as HeroModelFinish;
  const { container, parent: rig, spec } = heroModel;
  // Attachments follow the hero without turning with it.
  const anchor = new TransformNode(hero + ' actor', scene);
  const motion = new ModelMotion(
    container.animationGroups,
    spec.takes ?? container.animationGroups.map((group) => group.name),
    spec.aliases?.run ?? 'run',
  );
  const bladeTrail = createSwordAfterimage(hero, container.meshes);
  const attachments = createHeroAttachments(scene, hero, anchor);
  const protection = createCombatProtection(scene, hero);
  const wardHeight = protection.mesh.position.y;
  protection.mesh.setEnabled(false);
  const decoy = combatDecoyStyle(hero) && createCombatDecoy(scene, hero);
  const setBodyOpacity = decoy && combatBodyOpacity(container.meshes);
  await decoy?.prepare(undefined, () => !scene.isDisposed);
  const slimeModel = model(SURVIVAL_SLIME_MODEL);
  const slimeMotion =
    slimeModel && new ModelMotion(slimeModel.container.animationGroups, slimeTakes);
  const enemyHeadHeight = slimeModel ? slimeHeadHeight : survivalPracticeTarget.box.head;
  let shown: SurvivalCombatLocal | undefined;
  const effects = createCombatEffects(scene, {
    actorPosition: (runner, ticks) => shown!.source.positionAfter(runner, ticks),
    hasBladeTrail: (id) => id === hero && !!bladeTrail,
    rigFor: (slot) => (slot === 0 ? rig : undefined),
    barHeight: (slot) => (slot === 0 ? heroModel.report.box.head : enemyHeadHeight),
  });

  return (draws) => {
    const local = draws[0]?.local as SurvivalCombatLocal | undefined;
    if (!local) {
      // A frame without the draw shows none of this. Effects already playing are not cleared.
      anchor.setEnabled(false);
      protection.mesh.setEnabled(false);
      decoy?.draw(undefined, 0);
      return;
    }
    shown = local;
    const { source, state } = local;
    const { seconds, dt, subtick } = state;
    const { combatView } = source;
    const now = combatView.tick + subtick;
    const player = state.actors[source.playerSlot]!;
    const { position } = player;
    const runner = combatView.runners[source.playerSlot]!;
    anchor.position.set(position.x, position.y, position.z);
    if (decoy) {
      const sample = sampleCombatDecoy(runner, runner.team, now, now);
      decoy.draw(sample, player.barHeight);
      setBodyOpacity?.(sample?.casterOpacity ?? 1);
    }
    anchor.setEnabled(player.visible);
    attachments?.draw(runner, now, position, player.visible);
    protection.mesh.position.set(position.x, position.y + wardHeight, position.z);
    protection.draw(player.vitals);
    if (player.holdRunStart) motion.idle(seconds);
    else if (player.playback) motion.play(player.playback, dt);
    bladeTrail?.draw(
      state.swing,
      now,
      anchor.position,
      (runner.heroView.empoweredUntil ?? 0) > combatView.tick,
    );
    const enemy = slimeMotion && state.actors.find(({ kind }) => kind === 'slime');
    const take = enemy && enemy.playback?.pose;
    if (take && slimeMotion) {
      if (take.loop) slimeMotion.loop(take.clip, take.seconds, dt);
      else slimeMotion.seek(take.clip, take.seconds / slimeMotion.duration(take.clip), 0, false);
    }
    effects(combatView, subtick, [outfit ?? undefined], 0, state.reducedMotion, undefined, [
      position,
      ...combatView.runners.slice(1),
    ]);
  };
};

export const survivalCombat: BabylonCustomEntry = [SURVIVAL_COMBAT_FX, draw];
