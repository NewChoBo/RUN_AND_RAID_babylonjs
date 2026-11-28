import { Material, Mesh, VertexData, type Scene } from '@babylonjs/core';
import { RAID_ROOM_CAPACITY } from '../../../content/raid/match-format.ts';
import type { RaidPoint, RaidView } from '../../../game/raid/raid-view.ts';
import { raidCorpsePose } from '../../../game/raid/runner-motion.ts';
import { RAID_RUNNER_SCALE, RAID_TEAM_RING_DIAMETER } from './hero-appearance.ts';
import { raidMaterial } from './raid-material.ts';

// The arrow starts at the outside of the foot ring and points along world +Z before rotation.
const ringRadius = (RAID_TEAM_RING_DIAMETER * RAID_RUNNER_SCALE) / 2;
const headLength = 0.24;
const allyScale = 1.28;
const overlapping = Math.cos(Math.PI / 8);

export function createRunnerBearings(scene: Scene) {
  const ally = raidMaterial(scene, 'allied runner bearing', '#a5ed31', 1);
  const enemy = raidMaterial(scene, 'enemy runner bearing', '#fa3026', 1);
  for (const material of [ally, enemy]) {
    material.disableLighting = true;
    material.backFaceCulling = false;
    // Sort after the translucent aim guides while retaining depth against the runner and road.
    material.transparencyMode = Material.MATERIAL_ALPHABLEND;
  }
  const head = new VertexData();
  head.positions = [-0.115, 0, 0, 0.115, 0, 0, 0, 0, headLength];
  head.indices = [0, 1, 2];
  const markers = Array.from({ length: RAID_ROOM_CAPACITY }, (_, slot) => {
    const mesh = new Mesh('runner bearing ' + slot, scene);
    head.applyToMesh(mesh);
    // Babylon uses Number.MAX_VALUE as the default transparent draw order.
    mesh.alphaIndex = Infinity;
    mesh.isPickable = false;
    mesh.setEnabled(false);
    return mesh;
  });
  const outerRadii = new Float32Array(markers.length);
  return (
    view: RaidView,
    positions: readonly RaidPoint[],
    slot: number,
    active: boolean,
    subtick = 0,
  ) => {
    const local = view.runners[slot]!;
    const origin = raidCorpsePose(local, subtick) ?? positions[slot]!;
    for (const [index, marker] of markers.entries()) {
      const target = view.runners[index];
      outerRadii[index] = 0;
      if (
        !active ||
        !target ||
        index === slot ||
        (target.team !== local.team && (target.heroView.concealedUntil ?? 0) > view.tick)
      ) {
        marker.setEnabled(false);
        continue;
      }
      const point = raidCorpsePose(target, subtick) ?? positions[index]!;
      const dx = point.x - origin.x,
        dz = point.z - origin.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.001) {
        marker.setEnabled(false);
        continue;
      }
      const yaw = Math.atan2(dx, dz);
      let radius = ringRadius;
      // Stack aligned arrows along their true bearings so a rearward shot still lines up.
      for (let i = 0; i < index; i++) {
        if (outerRadii[i]! > 0 && Math.cos(markers[i]!.rotation.y - yaw) > overlapping)
          radius = Math.max(radius, outerRadii[i]! + 0.035);
      }
      const friendly = target.team === local.team;
      const scale = friendly ? allyScale : 1;
      outerRadii[index] = radius + headLength * scale;
      marker.material = friendly ? ally : enemy;
      marker.scaling.setAll(scale);
      marker.rotation.y = yaw;
      marker.position.set(
        origin.x + (radius * dx) / distance,
        0.085,
        origin.z + (radius * dz) / distance,
      );
      marker.setEnabled(true);
    }
  };
}
