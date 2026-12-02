import type { CombatView } from '#game/combat/combat-match.ts';
import { MeshBuilder, Quaternion, TransformNode, Vector3, type Scene } from '@babylonjs/core';
import { daggerSpeed } from '#game/heroes/swift/tuning.ts';
import type { TrackingDagger } from '#game/heroes/swift/swift.ts';
import { wagonContact } from '#game/raid/arena/wagon.ts';
import { raidRunnerHeight } from '#game/raid/movement/runner-motion.ts';
import { raidVisualRunnerPosition } from '../../../../platform/babylon/raid/arena/raid-ending-view.ts';
import { raidMaterial } from '../../../../platform/babylon/raid/effects/raid-material.ts';
import type {
  FxActorPosition,
  FxObjectiveContact,
} from '../../../../platform/babylon/effects/effect-space.ts';

export function createSwiftDaggerFx(
  scene: Scene,
  actorPosition: FxActorPosition = raidVisualRunnerPosition,
  objectiveContact: FxObjectiveContact = (target, from, tick) =>
    target === 'wagon' ? wagonContact(from, tick) : undefined,
  rigFor?: (slot: number) => TransformNode | undefined,
) {
  const steel = raidMaterial(scene, 'Swift dagger steel', '#eedbff', 0.65);
  const hilt = raidMaterial(scene, 'Swift dagger hilt', '#9a5788', 0.3);
  const up = Vector3.Up();
  const launchOffsets = new WeakMap<TrackingDagger, Vector3>();
  const daggers: TransformNode[] = [];
  function createDagger() {
    const root = new TransformNode('Swift tracking dagger', scene);
    const blade = MeshBuilder.CreateCylinder(
      'Swift dagger blade',
      { height: 0.56, diameterTop: 0, diameterBottom: 0.16, tessellation: 4 },
      scene,
    );
    blade.scaling.z = 0.4;
    blade.material = steel;
    const grip = MeshBuilder.CreateCylinder(
      'Swift dagger grip',
      { height: 0.17, diameter: 0.08, tessellation: 6 },
      scene,
    );
    grip.position.y = -0.36;
    grip.material = hilt;
    const guard = MeshBuilder.CreateBox(
      'Swift dagger guard',
      { width: 0.24, height: 0.045, depth: 0.07 },
      scene,
    );
    guard.position.y = -0.27;
    guard.material = hilt;
    for (const part of [blade, grip, guard]) {
      part.parent = root;
      part.isPickable = false;
    }
    root.rotationQuaternion = Quaternion.Identity();
    return root;
  }
  return (view: CombatView, subtick: number, roadTick = view.tick + subtick) => {
    let count = 0;
    for (const runner of view.runners) {
      const shot = runner.heroView.trackingDagger;
      if (!shot || view.tick < shot.releaseTick || runner.respawn) continue;
      const target = typeof shot.target === 'number' ? view.runners[shot.target] : undefined;
      if (target?.respawn) continue;
      const end = target
        ? actorPosition(target, subtick, roadTick < view.tick + subtick)
        : objectiveContact(shot.target, shot, roadTick);
      if (!end) continue;
      const to = new Vector3(end.x, target ? raidRunnerHeight(target, subtick) + 1 : 1.8, end.z);
      const root = (daggers[count] ??= createDagger());
      count++;
      root.setEnabled(true);
      root.position.set(shot.x, shot.height, shot.z);
      const direction = to.subtract(root.position);
      const gap = direction.length();
      const fraction = gap ? Math.min(1, (subtick * daggerSpeed) / (runner.tickRate * gap)) : 1;
      root.position.addInPlace(direction.scale(fraction));
      // Blend the animated hand into the authoritative flight path over the first two ticks.
      const age = view.tick + subtick - shot.releaseTick;
      if (age < 2) {
        let offset = launchOffsets.get(shot);
        if (!offset && view.tick === shot.releaseTick) {
          const rig = rigFor
            ? rigFor(runner.slot)
            : scene.getTransformNodeByName(runner.hero + ' facing');
          const hand = rig?.getDescendants(false, (node) =>
            /^Bip\d+ L Hand(?:\.\d+)?$/i.test(node.name),
          )[0];
          if (hand instanceof TransformNode) {
            offset = hand
              .computeWorldMatrix(true)
              .getTranslation()
              .subtract(new Vector3(shot.x, shot.height, shot.z));
            launchOffsets.set(shot, offset);
          }
        }
        if (offset) root.position.addInPlace(offset.scale((1 - age / 2) * (1 - fraction)));
      }
      const heading = to.subtract(root.position);
      if (heading.lengthSquared() > 1e-8)
        Quaternion.FromUnitVectorsToRef(up, heading.normalize(), root.rotationQuaternion!);
    }
    for (let i = count; i < daggers.length; i++) daggers[i]!.setEnabled(false);
  };
}
