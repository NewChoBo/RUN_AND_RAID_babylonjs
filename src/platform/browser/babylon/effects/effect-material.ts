import { Color3, StandardMaterial, type Scene } from '@babylonjs/core';

export function effectMaterial(scene: Scene, name: string, hex: string, glow = 0) {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = Color3.FromHexString(hex);
  material.specularColor = material.diffuseColor.scale(0.22);
  material.emissiveColor = material.diffuseColor.scale(glow);
  return material;
}
