import {
  Mesh,
  Quaternion,
  TransformNode,
  Vector3,
  VertexBuffer,
  VertexData,
  type Scene,
} from '@babylonjs/core';
import { heroKit, type RaidHero } from '#game/raid/heroes/hero-id.ts';
import { attackTiming } from '#content/raid/balance/attack-timing.ts';
import { raidHomingShotPosition } from '#game/raid/combat/projectiles/raid-homing-shots.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import { equipRaidHand } from '../../../../platform/babylon/raid/actors/raid-equipment.ts';
import { createFlightLights } from '../../../../platform/babylon/effects/flight-lights.ts';
import { raidLightMaterial } from '../../../../platform/babylon/effects/light-sprite.ts';
import { raidVisualRunnerPosition } from '../../../../platform/babylon/raid/arena/raid-ending-view.ts';
import type { FxActorPosition } from '../../../../platform/babylon/effects/effect-space.ts';

function detachWeapon(body: Mesh, prop: TransformNode) {
  const bone = body.skeleton?.bones.find((part) => part.getTransformNode() === prop);
  const positions = body.getVerticesData(VertexBuffer.PositionKind);
  const normals = body.getVerticesData(VertexBuffer.NormalKind);
  const uvs = body.getVerticesData(VertexBuffer.UVKind);
  const joints = body.getVerticesData(VertexBuffer.MatricesIndicesKind);
  const weights = body.getVerticesData(VertexBuffer.MatricesWeightsKind);
  const original = body.getIndices();
  if (!bone || !positions || !normals || !uvs || !joints || !weights || !original) return;

  const joint = bone.getIndex();
  const inverseBind = bone.getAbsoluteInverseBindMatrix();
  const remap = new Map<number, number>();
  const points: number[] = [],
    directions: number[] = [],
    texture: number[] = [],
    faces: number[] = [],
    kept: number[] = [];
  const onWeapon = (vertex: number) => joints[4 * vertex] === joint && weights[4 * vertex]! >= 0.99;
  for (let i = 0; i < original.length; i += 3) {
    const triangle = [original[i]!, original[i + 1]!, original[i + 2]!];
    if (!triangle.every(onWeapon)) {
      kept.push(...triangle);
      continue;
    }
    for (const vertex of triangle) {
      let index = remap.get(vertex);
      if (index === undefined) {
        index = remap.size;
        remap.set(vertex, index);
        const point = Vector3.FromArray(positions, 3 * vertex);
        const normal = Vector3.FromArray(normals, 3 * vertex);
        points.push(...Vector3.TransformCoordinates(point, inverseBind).asArray());
        directions.push(...Vector3.TransformNormal(normal, inverseBind).normalize().asArray());
        texture.push(uvs[2 * vertex]!, uvs[2 * vertex + 1]!);
      }
      faces.push(index);
    }
  }
  if (!faces.length) return;
  const mesh = new Mesh('Hammer thrown weapon', body.getScene());
  mesh.material = body.material;
  mesh.isPickable = false;
  const data = new VertexData();
  data.positions = points;
  data.normals = directions;
  data.uvs = texture;
  data.indices = faces;
  data.applyToMesh(mesh);
  const center = mesh.getBoundingInfo().boundingBox.center.clone();
  mesh.position.copyFrom(center).negateInPlace();
  mesh.bakeCurrentTransformIntoVertices();
  return { mesh, center, body, prop, original, kept };
}

/** Use the same equipped weapon for the windup and the released projectile. */
export function createRaidHammerThrow(
  scene: Scene,
  rigFor: (slot: number) => TransformNode | undefined,
  actorPosition: FxActorPosition = raidVisualRunnerPosition,
) {
  function create(hero: RaidHero, rig: TransformNode | undefined) {
    const prop = rig?.getChildTransformNodes().find((node) => node.name === 'wp_bn');
    const body = rig
      ?.getChildMeshes()
      .find((mesh): mesh is Mesh => mesh instanceof Mesh && !!mesh.skeleton);
    const equipped = prop && body ? detachWeapon(body, prop) : undefined;
    equipped?.body.makeGeometryUnique();
    const weapon = equipped?.mesh ?? new TransformNode('Hammer thrown weapon', scene);
    if (!equipped) {
      equipRaidHand(scene, hero, 'warhammer', weapon);
      for (const part of weapon.getChildMeshes()) part.isPickable = false;
    }
    weapon.rotationQuaternion = Quaternion.Identity();
    return {
      hero,
      rig,
      equipped,
      weapon,
      start: -1,
      offset: Vector3.Zero(),
      spinAxis: Vector3.Right(),
      rotation: Quaternion.Identity(),
    };
  }
  type Flight = ReturnType<typeof create>;
  const flights = new Map<number, Flight>();
  const drawn = new Set<number>();
  const wake = createFlightLights(scene, 'Hammer flight wake');
  return (view: CombatView, subtick: number, reducedMotion = false) => {
    drawn.clear();
    const now = view.tick + subtick;
    if (!reducedMotion) {
      for (const cue of view.actions) {
        if (cue.fx !== 'hammerThrow' || cue.releaseTick === undefined) continue;
        if (now < cue.tick || now >= cue.releaseTick || now >= (cue.cancelledAt ?? Infinity))
          continue;
        const runner = view.runners[cue.slot]!;
        const center = actorPosition(runner, subtick, false);
        const progress = (now - cue.tick) / (cue.releaseTick - cue.tick);
        const opacity = Math.sin(progress * Math.PI * 0.5) ** 2;
        wake.draw(
          center.x,
          1.1,
          center.z,
          3.2,
          0.68 * opacity,
          raidLightMaterial(scene, '#ffc76c'),
        );
      }
    }
    for (const shot of view.homingShots) {
      if (heroKit(shot.hero) !== 'hammer' || shot.skill !== 3 || shot.impactTick !== null) continue;
      let flight = flights.get(shot.caster);
      const rig = rigFor(shot.caster);
      if (
        !flight ||
        flight.hero !== shot.hero ||
        flight.rig !== rig ||
        flight.equipped?.body.isDisposed()
      ) {
        if (flight) {
          if (flight.start !== -1 && flight.equipped && !flight.equipped.body.isDisposed())
            flight.equipped.body.setIndices(flight.equipped.original);
          flight.weapon.dispose();
        }
        flight = create(shot.hero, rig);
        flights.set(shot.caster, flight);
      }
      const { equipped, weapon, offset, rotation, spinAxis } = flight;
      const starting = flight.start !== shot.launchTick;
      if (starting) {
        flight.start = shot.launchTick;
        offset.setAll(0);
        if (equipped) {
          const launchPose = equipped.prop.computeWorldMatrix(true);
          launchPose.decompose(weapon.scaling, rotation);
          if (view.tick === shot.launchTick) {
            Vector3.TransformCoordinatesToRef(equipped.center, launchPose, offset);
            offset.set(offset.x - shot.x, offset.y - shot.height, offset.z - shot.z);
          }
          equipped.body.setIndices(equipped.kept);
        }
      }
      const sample = raidHomingShotPosition(shot, view.runners, view.tick, subtick);
      const age = view.tick + subtick - shot.launchTick;
      const blend = Math.max(0, 1 - age / 3);
      weapon.position.set(
        sample.x + blend * offset.x,
        sample.height + blend * offset.y,
        sample.z + blend * offset.z,
      );
      const dx = sample.x - shot.previous.x;
      const dz = sample.z - shot.previous.z;
      if (dx * dx + dz * dz > 1e-8) spinAxis.set(dz, 0, -dx).normalize();
      if (reducedMotion) weapon.rotationQuaternion!.copyFrom(rotation);
      else
        Quaternion.RotationAxis(spinAxis, age * attackTiming.hammer.throwSpinPerTick).multiplyToRef(
          rotation,
          weapon.rotationQuaternion!,
        );
      weapon.setEnabled(true);
      if (!reducedMotion) {
        const { x, y, z } = weapon.position;
        wake.draw(x, y, z, 2.5, 0.68, raidLightMaterial(scene, '#ffba45'));
        wake.draw(
          x - dx * 0.6,
          y + 0.2,
          z - dz * 0.6,
          1.4,
          0.75,
          raidLightMaterial(scene, '#ffe5a3', 'glint'),
        );
      }
      drawn.add(shot.caster);
    }
    wake.end();
    for (const [slot, flight] of flights) {
      if (drawn.has(slot) || flight.start === -1) continue;
      if (flight.equipped && !flight.equipped.body.isDisposed())
        flight.equipped.body.setIndices(flight.equipped.original);
      flight.weapon.setEnabled(false);
      flight.start = -1;
    }
  };
}
