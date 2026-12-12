import { BoundingBox } from '@babylonjs/core/Culling/boundingBox.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

interface SunShadowBounds {
  min: Vector3;
  max: Vector3;
}

export interface SunShadowProfile {
  bounds: SunShadowBounds;
  enhancedBounds?: SunShadowBounds;
  mapSize: number;
  frustumPadding: number;
  depthBias: number;
  normalBias: number;
  darkness: number;
}

/** Own the shadow map and track the live caster groups inside the supplied world bounds. */
export function createSunShadows(sun: DirectionalLight, tuning: SunShadowProfile) {
  const scene = sun.getScene();
  const engine = scene.getEngine();
  const groups = new Map<TransformNode, readonly AbstractMesh[]>();
  const observed = new WeakSet<TransformNode>();
  let generator: ShadowGenerator | undefined;
  const direction = sun.direction.normalizeToNew();
  function fitFrustum(bounds: SunShadowBounds) {
    const { min: worldMin, max: worldMax } = bounds;
    const centre = worldMin.add(worldMax).scaleInPlace(0.5);
    sun.position
      .copyFrom(centre)
      .subtractInPlace(direction.scale(Vector3.Distance(worldMin, worldMax)));
    const view = Matrix.LookAtLH(sun.position, sun.position.add(direction), Vector3.Up());
    const { minimumWorld: min, maximumWorld: max } = new BoundingBox(worldMin, worldMax, view);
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
  fitFrustum(tuning.bounds);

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
        if (tuning.enhancedBounds) fitFrustum(enhanced ? tuning.enhancedBounds : tuning.bounds);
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
        if (!observed.has(group)) {
          observed.add(group);
          group.onDisposeObservable.addOnce(() => {
            if (groups.delete(group)) refresh();
          });
        }
        for (const mesh of meshes) if (mesh.getTotalVertices() > 0) mesh.receiveShadows = true;
        groups.set(group, meshes);
      } else groups.delete(group);
      refresh();
    },
  };
}

export type SunShadows = ReturnType<typeof createSunShadows>;
