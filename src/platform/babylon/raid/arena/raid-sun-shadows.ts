import {
  BoundingBox,
  Matrix,
  ShadowGenerator,
  Vector3,
  type AbstractMesh,
  type DirectionalLight,
  type TransformNode,
} from '@babylonjs/core';
import { RAID_COURSE_LIGHTING } from '../../../../content/raid/arena/course-lighting.ts';
import { RAID_FRONT_Z, RAID_REAR_Z } from '../../../../game/raid/movement/runner-motion.ts';
import {
  RAID_CAMERA,
  raidAimPullback,
  raidCameraPose,
} from '../../../../game/raid/movement/raid-sight.ts';
import { RAID_ROAD_WIDTH } from '../../../../game/raid/raid-rules.ts';

/** Fit a stable sun map around the road visible from every chase position. */
export function createRaidSunShadows(sun: DirectionalLight) {
  const scene = sun.getScene();
  const engine = scene.getEngine();
  const tuning = RAID_COURSE_LIGHTING.sun.shadow;
  const groups = new Map<TransformNode, readonly AbstractMesh[]>();
  let generator: ShadowGenerator | undefined;
  const rear = raidCameraPose({ x: 0, z: RAID_REAR_Z }, raidAimPullback('target')).eye.z;
  const far = RAID_FRONT_Z + RAID_CAMERA.far;
  const halfWidth = RAID_ROAD_WIDTH / 2 + tuning.roadsideMargin;
  const roadMin = new Vector3(-halfWidth, 0, rear);
  const direction = sun.direction.normalizeToNew();
  function fitFrustum(enhanced: boolean) {
    const height = enhanced ? tuning.enhancedSceneryHeight : tuning.sceneryHeight;
    const roadMax = new Vector3(halfWidth, height, far);
    const centre = roadMin.add(roadMax).scaleInPlace(0.5);
    sun.position.copyFrom(centre).addInPlace(direction.scale(rear - far));
    const view = Matrix.LookAtLH(sun.position, sun.position.add(direction), Vector3.Up());
    const { minimumWorld: min, maximumWorld: max } = new BoundingBox(roadMin, roadMax, view);
    const padding = tuning.frustumPadding;
    const nearDepth = min.z - padding;
    const farDepth = max.z + padding;
    sun.customProjectionMatrixBuilder = (_view, _meshes, projection) => {
      const reverse = engine.useReverseDepthBuffer;
      Matrix.OrthoOffCenterLHToRef(
        min.x - padding,
        max.x + padding,
        min.y - padding,
        max.y + padding,
        reverse ? farDepth : nearDepth,
        reverse ? nearDepth : farDepth,
        projection,
        engine.isNDCHalfZRange,
      );
    };
    sun.forceProjectionMatrixCompute();
  }
  let wideFrustum = false;
  fitFrustum(wideFrustum);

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
    setEnabled(enabled: boolean, enhanced = false) {
      if (enhanced !== wideFrustum) {
        wideFrustum = enhanced;
        fitFrustum(enhanced);
      }
      if (enabled === !!generator) return;
      if (enabled) {
        const { mapSize, depthBias, normalBias, darkness } = tuning;
        const { maxTextureSize } = engine.getCaps();
        generator = new ShadowGenerator(Math.min(mapSize, maxTextureSize), sun);
        // Babylon falls back to Poisson sampling on devices without shadow samplers.
        generator.usePercentageCloserFiltering = true;
        generator.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
        generator.bias = depthBias;
        generator.normalBias = normalBias;
        generator.darkness = darkness;
        refresh();
      } else {
        const usesDepthSampler = generator?.usePercentageCloserFiltering;
        generator?.dispose();
        generator = undefined;
        // Discard shaders still sampling the released depth map during a quality change.
        if (usesDepthSampler) {
          for (const mesh of scene.meshes) if (mesh.receiveShadows) mesh.resetDrawCache();
        }
      }
    },
    setShadowMeshes(group: TransformNode, meshes?: readonly AbstractMesh[]) {
      if (groups.get(group) === meshes) return;
      if (meshes) {
        for (const mesh of meshes) if (mesh.getTotalVertices() > 0) mesh.receiveShadows = true;
        groups.set(group, meshes);
      } else groups.delete(group);
      refresh();
    },
  };
}

export type RaidSunShadows = ReturnType<typeof createRaidSunShadows>;
