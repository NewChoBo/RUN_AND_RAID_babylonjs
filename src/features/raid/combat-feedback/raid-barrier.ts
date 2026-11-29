import { Color3, FresnelParameters, MeshBuilder, type Scene } from '@babylonjs/core';
import { raidMaterial } from '../../../platform/babylon/raid/effects/raid-material.ts';

export const raidBarrierDiameter = 1.5;

export function createRaidBarrier(scene: Scene, name: string) {
  const mesh = MeshBuilder.CreateSphere(
    name + ' ward',
    { diameter: raidBarrierDiameter, segments: 14 },
    scene,
  );
  mesh.position.y = 0.99;
  mesh.scaling.y = 1.39;
  mesh.isPickable = false;
  const material = raidMaterial(scene, name + ' ward glow', '#78a7ff', 0.8);
  material.opacityFresnelParameters = new FresnelParameters({
    leftColor: Color3.Black(),
    rightColor: Color3.FromHexString('#afafaf'),
    power: 2,
  });
  material.alpha = 0.13;
  mesh.material = material;
  return mesh;
}
