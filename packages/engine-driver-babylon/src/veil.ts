import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { VeilDraw } from '@run-and-raid/engine-core/contract/frame.ts';

/** How far above the ground the veil lies, so it never fights the ground for depth. */
const lift = 0.1;

/**
 * The veil draw: a sheet with one vertex at each cell centre, as dark as the cell's shade. Where
 * the ground steps up to a ledge or a wall the sheet climbs with it. The sheet is built again only
 * for another grid, and its shade uploaded only when it changed.
 */
export function createVeilSheet(scene: Scene) {
  const material = new StandardMaterial('vision veil', scene);
  material.disableLighting = true;
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  // Pulled towards the camera in depth so far ground never shows through it.
  material.zOffset = -4;
  material.zOffsetUnits = -8;
  material.fogEnabled = false;
  material.diffuseColor = Color3.Black();
  material.specularColor = Color3.Black();
  material.ambientColor = Color3.Black();
  let sheet: {
    mesh: Mesh;
    heights: VeilDraw['heights'];
    colors: Float32Array;
    version: number;
  } | null = null;
  let drawn = false;

  function build({ minX, minZ, cell, columns, rows, heights }: VeilDraw) {
    sheet?.mesh.dispose();
    const count = columns * rows;
    const positions = new Float32Array(count * 3);
    for (let id = 0; id < count; id++) {
      positions[id * 3] = minX + ((id % columns) + 0.5) * cell;
      positions[id * 3 + 1] = heights[id]! + lift;
      positions[id * 3 + 2] = minZ + (Math.floor(id / columns) + 0.5) * cell;
    }
    const indices = new Uint32Array(Math.max(0, (columns - 1) * (rows - 1) * 6));
    let at = 0;
    for (let r = 0; r + 1 < rows; r++)
      for (let c = 0; c + 1 < columns; c++) {
        const a = r * columns + c;
        indices.set([a, a + columns, a + 1, a + 1, a + columns, a + columns + 1], at);
        at += 6;
      }
    // White vertices let the emissive colour through; each vertex carries its cell's shade in alpha.
    const colors = new Float32Array(count * 4).fill(1);
    for (let id = 0; id < count; id++) colors[id * 4 + 3] = 0;
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.colors = colors;
    const mesh = new Mesh('vision veil', scene);
    data.applyToMesh(mesh, true);
    mesh.material = material;
    mesh.hasVertexAlpha = true;
    mesh.isPickable = false;
    // Drawn first among see-through things, so effects on seen ground show over it.
    mesh.alphaIndex = -100;
    sheet = { mesh, heights, colors, version: -1 };
  }

  return {
    draw(veil: VeilDraw) {
      if (!sheet || sheet.heights !== veil.heights) build(veil);
      const current = sheet!;
      drawn = true;
      current.mesh.setEnabled(true);
      material.emissiveColor = Color3.FromHexString(veil.color);
      if (current.version === veil.version) return;
      current.version = veil.version;
      const { colors } = current;
      for (let id = 0; id < veil.shade.length; id++) colors[id * 4 + 3] = veil.shade[id]!;
      current.mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
    },
    /** Hide the sheet when this frame drew no veil. */
    finish() {
      if (!drawn) sheet?.mesh.setEnabled(false);
      drawn = false;
    },
  };
}
