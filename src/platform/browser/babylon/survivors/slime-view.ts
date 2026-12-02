import {
  Color3,
  LoadAssetContainerAsync,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  type Scene,
} from '@babylonjs/core';
import { survivalSlimeModel } from '#content/survivors/field-assets.ts';
import type { SurvivalViewSource } from '../../rendering/survival-view.ts';
import { slime } from '#game/survivors/slime.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';
import { ModelMotion } from '../actors/model-motion.ts';
import { healthMeter } from '../../../../ui/combat-health-meter.ts';
import { createCombatHealthBar } from '../actors/combat-health-bar.ts';
import { slimeMotion } from '../../../../presentation/actors/slime-motion.ts';

export const slimeHeadHeight = 1.5;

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
      const alive = !enemy.respawn;
      const pose = slimeMotion(motion, combatView, enemy, subtick);
      root.setEnabled(!!pose);
      healthBar.draw(healthMeter(enemy, combatView.tick), false);
      tell.setEnabled(pose?.charge !== undefined);
      if (!pose) return;
      const point = alive ? source.positionAfter(enemy, subtick) : enemy;
      root.position.set(point.x, combatantHeight(enemy, subtick), point.z);
      if (alive) root.rotation.y = enemy.yaw;
      tell.position.set(point.x, 0.045, point.z);
      tell.visibility = 0.42 + (pose.charge ?? 0) * 0.58;
      if (pose.loop) motion.loop(pose.clip, reducedMotion ? 0 : pose.seconds, dt);
      else motion.seek(pose.clip, pose.seconds / motion.duration(pose.clip), 0, false);
    },
  };
}
