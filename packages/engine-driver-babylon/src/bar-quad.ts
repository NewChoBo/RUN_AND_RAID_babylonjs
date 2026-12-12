import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import type { Scene } from '@babylonjs/core/scene.js';
import { effectMaterial } from './effect-material.ts';

const pixels = { width: 256, height: 32 };

/** A camera-facing quad with a canvas texture, for a health meter painted in 2D. */
export function createBarQuad(scene: Scene, name: string, size: { width: number; height: number }) {
  const mesh = MeshBuilder.CreatePlane(name + ' health', size, scene);
  mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
  mesh.isPickable = false;
  mesh.setEnabled(false);
  const texture = new DynamicTexture(name + ' health meter', pixels, scene, false);
  texture.hasAlpha = true;
  const material = effectMaterial(scene, name + ' health meter', '#ffffff');
  material.diffuseTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.backFaceCulling = false;
  mesh.material = material;
  return { mesh, texture, context: texture.getContext(), ...pixels };
}
