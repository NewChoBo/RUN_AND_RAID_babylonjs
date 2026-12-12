import {
  addToScene,
  createMeshFromData,
  createStandardMaterial,
  enableStandardVertexColors,
  markMaterialUboDirty,
  setMeshVisible,
  updateMeshGeometryCapacity,
  type EngineContext,
  type SceneContext,
} from '@babylonjs/lite';
import type { VeilDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import { veilGrid } from '@run-and-raid/engine-core/runtime/veil-grid.ts';
import { srgbRgb } from './colors.ts';

/**
 * The veil draw: the shared sheet (`veilGrid`), each vertex as dark as its cell's shade in its
 * vertex alpha. Made before the scene registers, so Lite builds its vertex-coloured pipeline with
 * the rest.
 */
export function createVeilSheet(engine: EngineContext, scene: SceneContext) {
  enableStandardVertexColors();
  const material = createStandardMaterial();
  material.backFaceCulling = false;
  material.disableLighting = true;
  material.specularColor = [0, 0, 0];
  material.alpha = 0.999;
  // The seed is one clear quad; the first veil builds the sheet over it.
  const mesh = createMeshFromData(
    engine,
    'vision veil',
    Float32Array.of(0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1),
    Float32Array.of(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0),
    Uint32Array.of(0, 2, 1, 1, 2, 3),
    new Float32Array(8),
    undefined,
    undefined,
    new Float32Array(16),
  );
  mesh.material = material;
  addToScene(scene, mesh);
  setMeshVisible(mesh, false);
  let shown = false;
  let drawn = false;
  let grid: { heights: VeilDraw['heights']; version: number; color: string } | undefined;
  let arrays:
    | { positions: Float32Array; normals: Float32Array; indices: Uint32Array; uvs: Float32Array }
    | undefined;
  let colors = new Float32Array(0);

  function build(veil: VeilDraw) {
    const { count, positions, indices } = veilGrid(veil);
    const normals = new Float32Array(count * 3);
    for (let id = 0; id < count; id++) normals[id * 3 + 1] = 1;
    arrays = { positions, normals, indices, uvs: new Float32Array(count * 2) };
    // White vertices let the colour through; each carries its cell's shade in alpha.
    colors = new Float32Array(count * 4).fill(1);
  }

  return {
    draw(veil: VeilDraw) {
      drawn = true;
      if (grid?.heights !== veil.heights) {
        build(veil);
        grid = { heights: veil.heights, version: -1, color: '' };
      }
      if (grid.color !== veil.color) {
        grid.color = veil.color;
        material.emissiveColor = srgbRgb(veil.color);
        markMaterialUboDirty(material);
      }
      if (grid.version !== veil.version) {
        grid.version = veil.version;
        for (let id = 0; id < veil.shade.length; id++) colors[id * 4 + 3] = veil.shade[id]!;
        const { positions, normals, indices, uvs } = arrays!;
        updateMeshGeometryCapacity(
          engine,
          mesh,
          positions,
          normals,
          indices,
          uvs,
          undefined,
          undefined,
          colors,
        );
      }
      if (!shown) setMeshVisible(mesh, (shown = true));
    },
    /** Hide the sheet when this frame drew no veil. */
    finish() {
      if (!drawn && shown) setMeshVisible(mesh, (shown = false));
      drawn = false;
    },
  };
}
