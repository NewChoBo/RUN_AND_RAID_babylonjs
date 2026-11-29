import {
  ShadowGenerator,
  type AbstractMesh,
  type DirectionalLight,
  type TransformNode,
} from '@babylonjs/core';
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
        generator = new ShadowGenerator(1024, sun);
        // The road can keep its previous shader while a quality change compiles.
        // Poisson filtering samples ordinary textures throughout that transition.
        generator.usePoissonSampling = true;
        generator.bias = 0.0003;
        generator.darkness = 0.16;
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
