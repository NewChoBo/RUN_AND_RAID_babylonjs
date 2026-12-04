import { TransformNode } from '@babylonjs/core';
import { HERO_MODEL_FINISH, type HeroModelFinish } from '#presentation/survivors/survival-scene.ts';
import { applyCharacterFinishes } from '../actors/character-finishes.ts';
import { HERO_BODY_SCALE, HERO_RIG_SCALE } from '../actors/hero-appearance.ts';
import { equipFallbackHero } from '../actors/hero-equipment.ts';
import { sourceModelScale } from '../actors/source-model-size.ts';
import type { BabylonFinishEntry } from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';
import type { BabylonFinish, BabylonModel } from '@run-and-raid/engine-driver-babylon/models.ts';

const finishOf = (model: BabylonModel) => model.spec.finish!.params as unknown as HeroModelFinish;

/**
 * A hero model as the battle shows it: finished materials, the shared rig scale between the node
 * and the body, and stand-in equipment for a model without its own.
 */
const finish: BabylonFinish = {
  prepare(model) {
    const { hero, outfit } = finishOf(model);
    applyCharacterFinishes(model.container, outfit ?? undefined, model.watchLook);
    const rig = new TransformNode(hero, model.scene);
    rig.parent = model.node;
    const scale = HERO_RIG_SCALE * HERO_BODY_SCALE;
    rig.scaling.setAll(scale);
    // The rig carries the battle scale, so the body keeps one authored metre to one metre.
    model.body.scaling.scaleInPlace(sourceModelScale(outfit ?? undefined) / scale);
    model.parent = rig;
  },
  complete(model) {
    const { hero, authored } = finishOf(model);
    if (!authored) equipFallbackHero(model.container, hero, model.parent);
  },
};

export const heroFinish: BabylonFinishEntry = [HERO_MODEL_FINISH, finish];
