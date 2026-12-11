import { Color3, FresnelParameters, MeshBuilder, type Scene } from '@babylonjs/core';
import { barrierShell } from '#presentation/combat/effects/status/barrier-shell.ts';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';

const barrierDiameter = 2 * barrierShell.radius;

function wardMaterial(scene: Scene, name: string, color: string, opacity: number) {
  const material = effectMaterial(scene, name, color, 0.8);
  material.opacityFresnelParameters = new FresnelParameters({
    leftColor: Color3.Black(),
    rightColor: Color3.FromHexString('#afafaf'),
    power: 2,
  });
  material.alpha = opacity;
  return material;
}

/** The plain glass of a barrier, as the training ground shows it on its exhibit. */
export function createBarrier(scene: Scene, name: string) {
  const mesh = MeshBuilder.CreateSphere(
    name + ' ward',
    { diameter: barrierDiameter, segments: 14 },
    scene,
  );
  mesh.position.y = barrierShell.centre;
  mesh.scaling.y = barrierShell.heightScale;
  mesh.isPickable = false;
  mesh.material = wardMaterial(scene, name + ' ward glow', '#78a7ff', 0.13);
  return mesh;
}
