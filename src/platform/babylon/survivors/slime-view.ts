import {
  Color3,
  LoadAssetContainerAsync,
  MeshBuilder,
  StandardMaterial,
  TransformNode,
  type Scene,
} from '@babylonjs/core';
import type { CombatMatch } from '#game/combat/combat-match.ts';
import { slime, slimeAttack } from '#game/survivors/slime.ts';
import { raidRunnerHeight } from '#game/raid/movement/runner-motion.ts';
import { secondsToTicks } from '#game/session/tick-time.ts';
import { ModelMotion } from '../actors/model-motion.ts';
import { healthMeter } from '../../../ui/combat-health-meter.ts';
import { createCombatHealthBar } from '../actors/combat-health-bar.ts';

export const slimeHeadHeight = 1.5;
// GreenBlob reaches maximum forward extension on the seventh frame of Bite_Front.
const biteContactSeconds = 7 / 30;

export async function createSlimeView(scene: Scene, match: CombatMatch, signal: AbortSignal) {
  const model = await LoadAssetContainerAsync('./assets/survivors/enemies/green-blob.glb', scene, {
    pluginOptions: { gltf: { animationStartMode: 0 } },
  });
  if (signal.aborted) {
    model.dispose();
    signal.throwIfAborted();
  }
  model.addAllToScene();
  const root = new TransformNode('slime root', scene);
  const body = model.meshes[0]!;
  body.scaling.scaleInPlace(0.7);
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
  const biteLength = motion.duration('Bite_Front');
  const hitLength = motion.duration('HitRecieve');
  const deathLength = motion.duration('Death');
  const respawnTicks = secondsToTicks(slime.respawnSeconds, match.tickRate);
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
      const enemy = match.runners[1]!;
      const alive = !enemy.respawn;
      const clock = match.tick + subtick;
      const deathSeconds = (respawnTicks - enemy.respawn + subtick) / match.tickRate;
      const dying = !alive && deathSeconds < deathLength;
      root.setEnabled(alive || dying);
      healthBar.draw(healthMeter(enemy, match.tick), false);
      const attack = slimeAttack(match, enemy.slot);
      const release = attack?.releaseTick ?? -Infinity;
      const charging = alive && attack !== undefined && clock < release;
      tell.setEnabled(charging);
      if (!alive && !dying) return;
      const point = alive ? match.positionAfter(enemy, subtick) : enemy;
      root.position.set(point.x, raidRunnerHeight(enemy, subtick), point.z);
      if (alive) root.rotation.y = enemy.yaw;
      tell.position.set(point.x, 0.045, point.z);
      const charge = charging ? Math.max(0, (clock - attack.tick) / (release - attack.tick)) : 0;
      tell.visibility = 0.42 + charge * 0.58;
      const bite = charging
        ? charge * biteContactSeconds
        : biteContactSeconds + (clock - release) / match.tickRate;
      let hitTick = -Infinity;
      for (const hit of match.healthChanges) {
        if (hit.target === enemy.slot && hit.amount < 0) hitTick = Math.max(hitTick, hit.tick);
      }
      const hitSeconds = (clock - hitTick) / match.tickRate;
      if (dying) motion.seek('Death', deathSeconds / deathLength, 0, false);
      else if (bite < biteLength) motion.seek('Bite_Front', bite / biteLength, 0, false);
      else if (hitSeconds < hitLength) motion.seek('HitRecieve', hitSeconds / hitLength, 0, false);
      else
        motion.loop(
          enemy.steeringStrength ? 'Walk' : 'Idle',
          reducedMotion ? 0 : clock / match.tickRate,
          dt,
        );
    },
  };
}
