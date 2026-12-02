import { Color3, FresnelParameters, MeshBuilder, type Scene } from '@babylonjs/core';
import { raidMaterial } from '../raid/effects/raid-material.ts';
import type { healthMeter } from '../../../features/raid/combat-feedback/raid-health-meter.ts';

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

export function createCombatProtection(scene: Scene, name: string) {
  const mesh = createRaidBarrier(scene, name);
  const shield = mesh.material;
  const respawn = raidMaterial(scene, name + ' respawn rim', '#ffdc88', 1);
  respawn.disableLighting = true;
  respawn.alpha = 0.07;
  respawn.opacityFresnelParameters = new FresnelParameters({
    leftColor: Color3.FromHexString('#c6c6c6'),
    rightColor: Color3.Black(),
    power: 1,
  });
  return {
    mesh,
    draw(vitals: ReturnType<typeof healthMeter>, visible = true) {
      const { invulnerable, reducedDamage, barrier, guarding } = vitals;
      mesh.setEnabled(visible && (invulnerable || reducedDamage || barrier > 0 || guarding));
      mesh.material = invulnerable ? respawn : shield;
    },
  };
}
