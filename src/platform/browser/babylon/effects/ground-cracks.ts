import { groundCrackTriangles } from '#presentation/combat/effects/area/ground-cracks.ts';
import { Color3, Mesh, StandardMaterial, VertexData, type Scene } from '@babylonjs/core';

const positions = [...groundCrackTriangles()];
const indices = Array.from({ length: positions.length / 3 }, (_, index) => index);

export function createGroundCracks(scene: Scene) {
  const mesh = new Mesh('ground pulse cracks', scene);
  const geometry = new VertexData();
  geometry.positions = positions;
  geometry.indices = indices;
  geometry.applyToMesh(mesh);
  mesh.isPickable = false;
  const ink = new StandardMaterial('ground pulse crack ink', scene);
  ink.disableLighting = true;
  ink.backFaceCulling = false;
  ink.disableDepthWrite = true;
  ink.transparencyMode = StandardMaterial.MATERIAL_ALPHABLEND;
  mesh.material = ink;
  let color: string | undefined;

  return {
    hide() {
      mesh.setEnabled(false);
    },
    draw(
      x: number,
      z: number,
      sample: { color: string; radius: number; opacity: number },
      floor = 0,
    ) {
      if (color !== sample.color) {
        color = sample.color;
        ink.emissiveColor = Color3.FromHexString(color);
      }
      mesh.position.set(x, floor + 0.08, z);
      mesh.scaling.set(sample.radius, 1, sample.radius);
      mesh.visibility = sample.opacity;
      mesh.setEnabled(true);
    },
  };
}
