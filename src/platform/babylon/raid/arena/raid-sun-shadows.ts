import {
  ShadowGenerator,
  type AbstractMesh,
  type DirectionalLight,
  type TransformNode,
} from '@babylonjs/core';
import { RAID_COURSE_LIGHTING } from '../../../../content/raid/arena/course-lighting.ts';
import { RAID_REAR_Z } from '../../../../game/raid/movement/runner-motion.ts';
import { WAGON } from '../../../../game/raid/raid-rules.ts';

/** One sun map covers the playable stretch in wagon coordinates, independent of camera motion. */
export function createRaidSunShadows(sun: DirectionalLight) {
  const groups = new Map<TransformNode, readonly AbstractMesh[]>();
  let generator: ShadowGenerator | undefined;
  const extent = WAGON.z - RAID_REAR_Z + 12;
  sun.position.copyFrom(sun.direction).normalize().scaleInPlace(-extent);
  sun.position.z += (RAID_REAR_Z + WAGON.z) / 2;
  sun.shadowFrustumSize = extent;
  sun.shadowMinZ = extent / 2;
  sun.shadowMaxZ = extent * 1.5;

  function refresh() {
    const map = generator?.getShadowMap();
    if (!map) return;
    const casters: AbstractMesh[] = [];
    for (const meshes of groups.values())
      for (const mesh of meshes) if (mesh.getTotalVertices() > 0) casters.push(mesh);
    map.renderList = casters;
  }
  sun.onDisposeObservable.addOnce(() => {
    groups.clear();
    generator = undefined;
  });
  return {
    get active() {
      return !!generator;
    },
    setEnabled(enabled: boolean) {
      if (enabled === !!generator) return;
      if (enabled) {
        const { mapSize, depthBias, darkness } = RAID_COURSE_LIGHTING.sun.shadow;
        const { maxTextureSize } = sun.getScene().getEngine().getCaps();
        generator = new ShadowGenerator(Math.min(mapSize, maxTextureSize), sun);
        // Babylon falls back to Poisson sampling on devices without shadow samplers.
        generator.usePercentageCloserFiltering = true;
        generator.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
        generator.bias = depthBias;
        generator.darkness = darkness;
        refresh();
      } else {
        generator?.dispose();
        generator = undefined;
      }
    },
    setCasters(group: TransformNode, meshes?: readonly AbstractMesh[]) {
      if (groups.get(group) === meshes) return;
      if (meshes) groups.set(group, meshes);
      else groups.delete(group);
      refresh();
    },
  };
}

export type RaidSunShadows = ReturnType<typeof createRaidSunShadows>;
