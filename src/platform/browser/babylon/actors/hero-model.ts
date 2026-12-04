import { LoadAssetContainerAsync, type Scene, type TransformNode } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import type { HeroId } from '#game/heroes/hero-id.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import type { WatchBattleLook } from '@run-and-raid/engine-driver-babylon/battle-lighting.ts';
import { ModelMotion } from './model-motion.ts';
import { applyCharacterFinishes } from './character-finishes.ts';
import { placeSourceModel } from './source-model-size.ts';
import { equipFallbackHero } from './hero-equipment.ts';
import type { HeroMaterial } from './hero-hand.ts';

const clips = ['pulse', 'bolt', 'field', 'fury'] as const;

export async function loadHeroModel(
  scene: Scene,
  hero: HeroId,
  rig: TransformNode,
  watchLook: WatchBattleLook,
  outfit?: string,
  paint?: HeroMaterial,
) {
  const source = heroModelSource(hero, outfit);
  const model = await LoadAssetContainerAsync(source.url, scene, {
    pluginOptions: { gltf: { animationStartMode: 0 } },
  });
  try {
    if (scene.isDisposed) throw new Error('Hero scene disposed');
    const motion = source.loop
      ? new ModelMotion(
          model.animationGroups,
          source.clips ?? [
            ...new Set([
              'run',
              'walk',
              'jump',
              'death',
              'basic',
              ...clips,
              ...model.animationGroups.map((g) => g.name),
            ]),
          ],
          source.loop,
        )
      : undefined;
    model.addAllToScene();
    applyCharacterFinishes(model, source.outfitId, watchLook);
    const root = model.meshes[0]!;
    const modelSize = source.authored ? placeSourceModel(root, source.outfitId) : undefined;
    root.parent = rig;
    if (!source.authored) equipFallbackHero(model, hero, rig, paint);
    for (const mesh of rig.getChildMeshes()) mesh.isPickable = false;
    const left = model.transformNodes.find((node) => node.name === 'Bip001 L UpperArm');
    const right = model.transformNodes.find((node) => node.name === 'Bip001 R UpperArm');
    const dashShoulders = left && right ? { left, right } : undefined;
    return { model, motion, modelSize, dashShoulders };
  } catch (error) {
    model.dispose();
    throw error;
  }
}
