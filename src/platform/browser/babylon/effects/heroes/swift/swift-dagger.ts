import type { CombatView } from '#game/combat/combat-match.ts';
import { MeshBuilder, Quaternion, TransformNode, Vector3, type Scene } from '@babylonjs/core';
import { daggerSpeed } from '#game/heroes/swift/tuning.ts';
import type { TrackingDagger } from '#game/heroes/swift/swift.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import {
  currentActorPosition,
  flatFxGround,
  fxFlightFloor,
  type FxGround,
  type FxActorPosition,
  type FxObjectiveContact,
} from '#presentation/combat/effects/effect-space.ts';

export function createSwiftDaggerFx(
  scene: Scene,
  actorPosition: FxActorPosition = currentActorPosition,
  objectiveContact: FxObjectiveContact = () => undefined,
  rigFor?: (slot: number) => TransformNode | undefined,
  groundAt: FxGround = flatFxGround,
) {
  const steel = effectMaterial(scene, 'Swift dagger steel', '#eedbff', 0.65);
  const hilt = effectMaterial(scene, 'Swift dagger hilt', '#9a5788', 0.3);
  const up = Vector3.Up();
  const origins = new WeakMap<TrackingDagger, { x: number; z: number; floor: number }>();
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
  return (view: CombatView, subtick: number, groundTick = view.tick + subtick) => {
    let count = 0;
    for (const combatant of view.combatants) {
      const shot = combatant.heroView.trackingDagger;
      if (!shot || view.tick < shot.releaseTick || combatant.respawn) continue;
      const target = typeof shot.target === 'number' ? view.combatants[shot.target] : undefined;
      if (target?.respawn) continue;
      const end = target
        ? actorPosition(target, subtick, groundTick < view.tick + subtick)
        : objectiveContact(shot.target, shot, groundTick);
      if (!end) continue;
      const to = new Vector3(end.x, target ? feetHeight(target, subtick) + 1 : 1.8, end.z);
      const root = (daggers[count] ??= createDagger());
      count++;
      root.setEnabled(true);
      let origin = origins.get(shot);
      if (!origin) {
        const cast = view.actions
          .slice()
          .reverse()
          .find((cue) => cue.slot === combatant.slot && cue.fx === 'trackingDagger');
        const point = view.tick === shot.releaseTick ? shot : (cast?.from ?? combatant);
        origin = {
          x: point.x,
          z: point.z,
          floor: view.tick === shot.releaseTick ? combatant.floor : groundAt(point.x, point.z),
        };
        origins.set(shot, origin);
      }
      const height =
        shot.height + fxFlightFloor(shot, origin, origin.floor, end, target?.floor ?? 0);
      root.position.set(shot.x, height, shot.z);
      const direction = to.subtract(root.position);
      const gap = direction.length();
      const fraction = gap ? Math.min(1, (subtick * daggerSpeed) / (combatant.tickRate * gap)) : 1;
      root.position.addInPlace(direction.scale(fraction));
      // Blend the animated hand into the authoritative flight path over the first two ticks.
      const age = view.tick + subtick - shot.releaseTick;
      if (age < 2) {
        let offset = launchOffsets.get(shot);
        if (!offset && view.tick === shot.releaseTick) {
          const rig = rigFor
            ? rigFor(combatant.slot)
            : scene.getTransformNodeByName(combatant.hero + ' facing');
          const hand = rig?.getDescendants(false, (node) =>
            /^Bip\d+ L Hand(?:\.\d+)?$/i.test(node.name),
          )[0];
          if (hand instanceof TransformNode) {
            offset = hand
              .computeWorldMatrix(true)
              .getTranslation()
              .subtract(new Vector3(shot.x, height, shot.z));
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
