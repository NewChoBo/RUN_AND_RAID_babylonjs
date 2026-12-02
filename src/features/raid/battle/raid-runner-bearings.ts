import { Material, Mesh, VertexData, type Scene } from '@babylonjs/core';
import { RAID_ROOM_CAPACITY } from '#content/raid/session/match-format.ts';
import type { RaidPoint, RaidView } from '#game/raid/raid-view.ts';
import { raidCorpsePose } from '#game/raid/movement/runner-motion.ts';
import { RAID_TEAM_RING_DIAMETER } from '../../../platform/browser/babylon/raid/actors/hero-appearance.ts';
import { HERO_BODY_SCALE } from '../../../platform/browser/babylon/actors/hero-appearance.ts';
import { raidMaterial } from '../../../platform/browser/babylon/raid/effects/raid-material.ts';

// The arrow starts at the outside of the foot ring and points along world +Z before rotation.
const ringRadius = (RAID_TEAM_RING_DIAMETER * HERO_BODY_SCALE) / 2;
const headLength = 0.24;
const allyScale = 1.28;

export function createRunnerBearings(scene: Scene) {
  const ally = raidMaterial(scene, 'allied runner bearing', '#a5ed31', 1);
  const enemy = raidMaterial(scene, 'enemy runner bearing', '#fa3026', 1);
  for (const material of [ally, enemy]) {
    material.disableLighting = true;
    material.backFaceCulling = false;
    // Blend while preserving depth against the runner and road.
    material.transparencyMode = Material.MATERIAL_ALPHABLEND;
  }
  const head = new VertexData();
  head.positions = [-0.115, 0, 0, 0.115, 0, 0, 0, 0, headLength];
  head.indices = [0, 1, 2];
  const markers = Array.from({ length: RAID_ROOM_CAPACITY }, (_, slot) => {
    const mesh = new Mesh('runner bearing ' + slot, scene);
    head.applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.setEnabled(false);
    return mesh;
  });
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
      const friendly = target.team === local.team;
      marker.material = friendly ? ally : enemy;
      // Keep enemies visible over allied arrows and the aim guide when they overlap.
      marker.alphaIndex = friendly ? Number.MAX_VALUE : Infinity;
      marker.scaling.setAll(friendly ? allyScale : 1);
      marker.rotation.y = Math.atan2(dx, dz);
      marker.position.set(
        origin.x + (ringRadius * dx) / distance,
        0.085,
        origin.z + (ringRadius * dz) / distance,
      );
      marker.setEnabled(true);
    }
  };
}
