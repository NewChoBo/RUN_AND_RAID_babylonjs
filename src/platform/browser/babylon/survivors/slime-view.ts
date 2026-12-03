import {
  Color3,
  LoadAssetContainerAsync,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  type Scene,
} from '@babylonjs/core';
import { slimeHeadHeight, survivalSlimeModel } from '#content/survivors/field-assets.ts';
import type { SurvivalViewSource } from '../../rendering/survival-view.ts';
import { slime } from '#game/survivors/slime.ts';
import { ModelMotion } from '../actors/model-motion.ts';
import { createCombatHealthBar } from '../actors/combat-health-bar.ts';
import { survivalSlimeFrame } from '#presentation/survivors/survival-actor-frame.ts';

export async function createSlimeView(
  scene: Scene,
  source: Pick<SurvivalViewSource, 'combatView' | 'positionAfter'>,
  signal: AbortSignal,
) {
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
    draw(subtick: number, dt: number, reducedMotion: boolean) {
      const { combatView } = source;
      const enemy = combatView.runners[1]!;
      const point = enemy.respawn ? enemy : source.positionAfter(enemy, subtick);
      const { position, yaw, vitals, playback, tellOpacity } = survivalSlimeFrame(
        combatView,
        enemy,
        motion,
        point,
        subtick,
        reducedMotion,
      );
      root.setEnabled(!!playback);
      healthBar.draw(vitals, false);
      tell.setEnabled(tellOpacity !== undefined);
      if (tellOpacity !== undefined) {
        tell.position.set(position.x, 0.045, position.z);
        tell.visibility = tellOpacity;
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
