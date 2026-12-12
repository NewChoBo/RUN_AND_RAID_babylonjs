import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { Scene } from '@babylonjs/core/scene.js';

export function createFlameMaterial(scene: Scene) {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const height = (y + 0.5) / size;
    // A broad ember bed narrows into an off-centre, curling tongue.
    const width = Math.sin(Math.PI * height) ** 0.47 * (1 - 0.78 * height);
    const bend = height * (0.23 * Math.sin(7 * height) + 0.16 * Math.sin(14 * height));
    for (let x = 0; x < size; x++) {
      const offset = (((x + 0.5) / size) * 2 - 1 - bend) / width;
      const heat = Math.max(0, 1 - offset * offset);
      const core = heat ** 2 * (1 - height);
      const i = (y * size + x) * 4;
      pixels[i] = 255;
      pixels[i + 1] = 48 + 190 * core;
      pixels[i + 2] = 8 + 86 * core ** 2;
      pixels[i + 3] = 220 * heat * Math.min(1, height * 14, (1 - height) * 7);
    }
  }
  const texture = RawTexture.CreateRGBATexture(
    pixels,
    size,
    size,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  texture.hasAlpha = true;
  const material = new StandardMaterial('Flare fire', scene);
  material.diffuseTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.emissiveColor = Color3.White();
  material.disableLighting = material.disableDepthWrite = true;
  material.alpha = 0.78;
  return material;
}

export function createFlame(scene: Scene, name: string, material: StandardMaterial) {
  const mesh = MeshBuilder.CreatePlane(name, { size: 1 }, scene);
  mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
  mesh.material = material;
  mesh.isPickable = false;
  return mesh;
}
