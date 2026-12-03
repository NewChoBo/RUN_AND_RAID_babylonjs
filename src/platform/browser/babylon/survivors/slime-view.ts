import {
  Color3,
  LoadAssetContainerAsync,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  type Scene,
} from '@babylonjs/core';
import { survivalSlimeModel } from '#content/survivors/field-assets.ts';
import { slime } from '#game/survivors/slime.ts';
import { ModelMotion } from '../actors/model-motion.ts';
import { createCombatHealthBar } from '../actors/combat-health-bar.ts';
import type { SurvivalActorFrame, SurvivalFrame } from '#presentation/survivors/survival-frame.ts';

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
  const bounds = body.getHierarchyBoundingVectors(true);
  body.position.y -= bounds.min.y;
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
  let healthBar: ReturnType<typeof createCombatHealthBar> | undefined;

  return {
    root,
    meshes,
    motion,
    /** The model at rest, around the root. */
    box: {
      foot: 0,
      head: bounds.max.y - bounds.min.y,
      halfWidth: (bounds.max.x - bounds.min.x) / 2,
      halfDepth: (bounds.max.z - bounds.min.z) / 2,
    },
    draw(actor: SurvivalActorFrame, warning: SurvivalFrame['tell'], dt: number) {
      const { position, yaw, vitals, bar } = actor;
      const playback = actor.playback?.pose;
      root.setEnabled(actor.visible);
      if (bar) {
        healthBar ??= createCombatHealthBar(scene, root, 'slime', actor.barHeight, {
          width: bar.width,
          height: bar.thickness,
        });
        healthBar.draw(vitals, bar.ally);
      }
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
