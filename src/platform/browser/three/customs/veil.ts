import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  type Float32BufferAttribute,
} from 'three';
import { threeX } from '@run-and-raid/engine-driver-three/game-coordinates.ts';
import type {
  ThreeCustom,
  ThreeCustomEntry,
} from '@run-and-raid/engine-driver-three/three-driver.ts';
import {
  VEIL,
  veilOf,
  type VeilLocal,
  type VeilParams,
} from '@run-and-raid/engine-core/contract/veil.ts';

/** How far above the ground the veil lies, so it never fights the ground for depth. */
const lift = 0.1;

/**
 * The fog of war as a sheet draped over the ground: one vertex at each cell centre, as dark as the
 * cell's shade. Where the ground steps up to a ledge or a wall the sheet climbs with it.
 */
const draw: ThreeCustom = ({ scene, signal }) => {
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    fog: false,
    // Pulled towards the camera in depth so far ground never shows through it.
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -8,
  });
  let sheet: {
    mesh: Mesh;
    heights: Float32Array;
    colors: Float32BufferAttribute | BufferAttribute;
    version: number;
  } | null = null;

  function release() {
    if (!sheet) return;
    sheet.mesh.removeFromParent();
    sheet.mesh.geometry.dispose();
    sheet = null;
  }
  signal.addEventListener(
    'abort',
    () => {
      release();
      material.dispose();
    },
    { once: true },
  );

  function build({ minX, minZ, cell, columns, rows, color }: VeilParams, { heights }: VeilLocal) {
    release();
    material.color = new Color(color);
    const count = columns * rows;
    const positions = new Float32Array(count * 3);
    for (let id = 0; id < count; id++) {
      positions[id * 3] = threeX(minX + ((id % columns) + 0.5) * cell);
      positions[id * 3 + 1] = heights[id]! + lift;
      positions[id * 3 + 2] = minZ + (Math.floor(id / columns) + 0.5) * cell;
    }
    const indices = new Uint32Array(Math.max(0, (columns - 1) * (rows - 1) * 6));
    let at = 0;
    for (let r = 0; r + 1 < rows; r++)
      for (let c = 0; c + 1 < columns; c++) {
        const a = r * columns + c;
        indices.set([a, a + 1, a + columns, a + 1, a + columns + 1, a + columns], at);
        at += 6;
      }
    // White vertices let the material colour through; each vertex carries its cell's shade in alpha.
    const shades = new Float32Array(count * 4).fill(1);
    for (let id = 0; id < count; id++) shades[id * 4 + 3] = 0;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    const colors = new BufferAttribute(shades, 4);
    geometry.setAttribute('color', colors);
    geometry.setIndex(new BufferAttribute(indices, 1));
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    // Drawn first among see-through things, so effects on seen ground show over it.
    mesh.renderOrder = -100;
    scene.add(mesh);
    sheet = { mesh, heights, colors, version: -1 };
  }

  return (draws) => {
    const veil = draws.map(veilOf).find((found) => !!found);
    if (!veil) {
      if (sheet) sheet.mesh.visible = false;
      return;
    }
    const { params, local } = veil;
    if (!sheet || sheet.heights !== local.heights) build(params, local);
    const current = sheet!;
    current.mesh.visible = true;
    if (current.version === local.version) return;
    current.version = local.version;
    const shades = current.colors.array as Float32Array;
    for (let id = 0; id < local.shade.length; id++) shades[id * 4 + 3] = local.shade[id]!;
    current.colors.needsUpdate = true;
  };
};

export const visionVeil: ThreeCustomEntry = [VEIL, draw];
