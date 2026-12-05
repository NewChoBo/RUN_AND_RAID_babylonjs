import { Color3, Mesh, StandardMaterial, VertexBuffer, VertexData } from '@babylonjs/core';
import {
  VEIL,
  veilOf,
  type VeilLocal,
  type VeilParams,
} from '@run-and-raid/engine-core/contract/veil.ts';
import type {
  BabylonCustom,
  BabylonCustomEntry,
} from '@run-and-raid/engine-driver-babylon/babylon-driver.ts';

/** How far above the ground the veil lies, so it never fights the ground for depth. */
const lift = 0.1;

/**
 * The fog of war as a sheet draped over the ground: one vertex at each cell centre, as dark as the
 * cell's shade. Where the ground steps up to a ledge or a wall the sheet climbs with it.
 */
const draw: BabylonCustom = ({ scene }) => {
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
  let sheet: { mesh: Mesh; heights: Float32Array; colors: Float32Array; version: number } | null =
    null;

  function build({ minX, minZ, cell, columns, rows, color }: VeilParams, { heights }: VeilLocal) {
    sheet?.mesh.dispose();
    material.emissiveColor = Color3.FromHexString(color);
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

  return (draws) => {
    const veil = draws.map(veilOf).find((found) => !!found);
    if (!veil) {
      sheet?.mesh.setEnabled(false);
      return;
    }
    const { params, local } = veil;
    if (!sheet || sheet.heights !== local.heights) build(params, local);
    const current = sheet!;
    current.mesh.setEnabled(true);
    if (current.version === local.version) return;
    current.version = local.version;
    const { colors } = current;
    for (let id = 0; id < local.shade.length; id++) colors[id * 4 + 3] = local.shade[id]!;
    current.mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
  };
};

export const visionVeil: BabylonCustomEntry = [VEIL, draw];
