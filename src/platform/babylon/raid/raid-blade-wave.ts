import {
  Color3,
  Geometry,
  Mesh,
  StandardMaterial,
  TransformNode,
  VertexData,
  type Scene,
} from '@babylonjs/core';

// Midway between the grounded pelvis (1.08 m) and lower spine (1.19–1.20 m) on Kaiken's four rigs.
const crescentHeight = 1.14;

/** A bowed blade of light with a white leading edge and a translucent wake. Unit half-width is one metre. */
export function createBladeWave(scene: Scene, name: string, color: Color3, ridgeHeight = 0) {
  const mesh = new Mesh(name, scene);
  const ink = new StandardMaterial(name + ' light', scene);
  ink.disableLighting = true;
  ink.emissiveColor = Color3.White();
  ink.backFaceCulling = false;
  ink.disableDepthWrite = true;
  const data = new VertexData();
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= 24; i++) {
    const x = i / 12 - 1;
    const width = 1 - x * x;
    for (const edge of [0, 0.78, 1]) {
      // Give a flying blade a shallow bevel so its bright edge survives an end-on view.
      positions.push(x, edge === 0.78 ? ridgeHeight * width : 0, width * (edge - 0.3));
      const bright = edge === 1 ? 1 : 0;
      colors.push(
        color.r + (1 - color.r) * bright,
        color.g + (1 - color.g) * bright,
        color.b + (1 - color.b) * bright,
        edge === 0 ? 0 : 0.93,
      );
    }
    if (i)
      for (const offset of [0, 1]) {
        const v = i * 3 + offset;
        indices.push(v - 3, v, v - 2, v - 2, v, v + 1);
      }
  }
  data.positions = positions;
  data.colors = colors;
  data.indices = indices;
  data.applyToMesh(mesh);
  mesh.material = ink;
  mesh.hasVertexAlpha = true;
  mesh.isPickable = false;
  return mesh;
}

// Kaiken's travelling Crescent at 0:55.67–0:55.94 has a continuous white edge.
// The blue wake narrows between several swept tips, exposing the paving behind it.
function createCrescentGeometry(scene: Scene) {
  const data = new VertexData();
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const tails = [
    { x: -0.6, span: 0.24, length: 1 },
    { x: -0.04, span: 0.32, length: 1.18 },
    { x: 0.52, span: 0.25, length: 0.79 },
  ];
  for (let i = 0; i <= 48; i++) {
    const x = i / 24 - 1;
    const span = 1 - x * x;
    const front = 1.16 * span;
    let wake = 0;
    for (const tail of tails) {
      const distance = Math.abs((x - tail.x) / tail.span);
      if (distance < 1) wake += tail.length * (1 - distance * distance) ** 2;
    }
    const sweep = 0.16 * span * wake;
    positions.push(x, 0, front);
    positions.push(x, 0.24 * span, front - 0.34 * span);
    positions.push(x, 0.1 * span, front - 0.7 * span);
    positions.push(x + sweep * 0.45, 0.055 * span, front - (0.79 + wake * 0.54) * span);
    positions.push(x + sweep, 0, front - (0.87 + wake) * span);
    // RGBA across the white edge, icy bevel and transparent trailing tips.
    // prettier-ignore
    colors.push(
      1, 0.99, 1, 1,
      0.89, 0.97, 1, 0.96,
      0.49, 0.86, 1, 0.82,
      0.46, 0.62, 1, 0.44,
      0.63, 0.62, 1, 0,
    );
    if (i > 0)
      for (let edge = 0; edge < 4; edge++) {
        const v = i * 5 + edge;
        indices.push(v - 5, v, v - 4, v - 4, v, v + 1);
      }
  }
  data.positions = positions;
  data.colors = colors;
  data.indices = indices;
  return new Geometry(Geometry.RandomId(), scene, data);
}

export function createFlyingBlade(scene: Scene) {
  const root = new TransformNode('travelling sword wave', scene);
  const blade = createBladeWave(scene, 'sword wave', new Color3(0.53, 0.84, 1), 0.12);
  const cross = blade.clone('crossing sword wave');
  const narrowBlade = blade.geometry!;
  let crescent: Geometry | undefined;
  blade.parent = cross.parent = root;
  cross.rotation.z = Math.PI / 2;
  return {
    hide: () => root.setEnabled(false),
    draw(
      form: 'horizontal' | 'upright' | 'cross',
      x: number,
      z: number,
      yaw: number,
      halfWidth: number,
    ) {
      root.setEnabled(true);
      const shape =
        form === 'horizontal' ? (crescent ??= createCrescentGeometry(scene)) : narrowBlade;
      if (blade.geometry !== shape) {
        // Babylon otherwise keeps the shorter index range when switching to a wider mesh.
        blade.releaseSubMeshes();
        shape.applyToMesh(blade);
      }
      root.position.set(x, form === 'horizontal' ? crescentHeight : 1, z);
      root.rotation.y = yaw;
      blade.rotation.z = form === 'upright' ? Math.PI / 2 : 0;
      blade.scaling.set(halfWidth, 1, form === 'horizontal' ? 1.18 : 0.8);
      cross.setEnabled(form === 'cross');
      cross.scaling.set(1.1, 1, 0.68);
    },
  };
}
