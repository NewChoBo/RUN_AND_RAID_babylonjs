import {
  Color3,
  LoadAssetContainerAsync,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  type Scene,
} from '@babylonjs/core';
import { slimeHeadHeight, survivalSlimeModel } from '#content/survivors/field-assets.ts';
import { slime } from '#game/survivors/slime.ts';
import { ModelMotion } from '../actors/model-motion.ts';
import { createCombatHealthBar } from '../actors/combat-health-bar.ts';
import type {
  SurvivalActorFrame,
  SurvivalSceneFrame,
} from '#presentation/survivors/survival-scene-frame.ts';

export async function createSlimeView(scene: Scene, signal: AbortSignal) {
  const model = await LoadAssetContainerAsync(survivalSlimeModel.url, scene, {
    pluginOptions: { gltf: { animationStartMode: 0 } },
  });
  if (signal.aborted) {
    model.dispose();
    signal.throwIfAborted();
  }
  model.addAllToScene();
  const root = new TransformNode('slime root', scene);
  const body = model.meshes[0]!;
  body.scaling.scaleInPlace(survivalSlimeModel.scale);
  body.position.y -= body.getHierarchyBoundingVectors(true).min.y;
  body.parent = root;
  const meshes = body.getChildMeshes().filter((mesh) => mesh.getTotalVertices() > 0);
  const motion = new ModelMotion(model.animationGroups, [
    'Idle',
    'Walk',
    'Bite_Front',
    'HitRecieve',
    'Death',
  ]);
  function material(name: string, color: string) {
    const paint = new StandardMaterial(name, scene);
    paint.diffuseColor = Color3.FromHexString(color);
    paint.emissiveColor = paint.diffuseColor;
    paint.disableLighting = true;
    return paint;
  }
  const warning = material('slime windup', '#ffac4d');
  const tell = MeshBuilder.CreateTorus(
    'slime melee warning',
    { diameter: 2 * slime.reach, thickness: 0.045, tessellation: 48 },
    scene,
  );
  tell.material = warning;
  tell.isPickable = false;
  const healthBar = createCombatHealthBar(scene, root, 'slime', slimeHeadHeight, {
    width: 1.1,
    height: 0.16,
  });

  return {
    root,
    meshes,
    motion,
    draw(actor: SurvivalActorFrame, warning: SurvivalSceneFrame['tell'], dt: number) {
      const { position, yaw, vitals } = actor;
      const playback = actor.playback?.pose;
      root.setEnabled(actor.visible);
      healthBar.draw(vitals, false);
      tell.setEnabled(!!warning);
      if (warning) {
        tell.position.set(warning.position.x, 0.045, warning.position.z);
        tell.visibility = warning.opacity;
      }
      if (!playback) return;
      root.position.set(position.x, position.y, position.z);
      if (yaw !== undefined) root.rotation.y = yaw;
      const { clip, seconds, loop } = playback;
      if (loop) motion.loop(clip, seconds, dt);
      else motion.seek(clip, seconds / motion.duration(clip), 0, false);
    },
  };
}
