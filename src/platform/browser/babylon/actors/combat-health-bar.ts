import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  type Scene,
  type TransformNode,
} from '@babylonjs/core';
import type { CombatVitals } from '../../../../presentation/combat/health-display.ts';
import { healthMeterPainter } from '../../../../ui/combat-health-meter.ts';
import { effectMaterial } from '../effects/effect-material.ts';

export const combatHealthBarSize = { width: 1.48, height: 0.22 };

export function createCombatHealthBar(
  scene: Scene,
  parent: TransformNode,
  name: string,
  y: number,
  size = combatHealthBarSize,
) {
  const mesh = MeshBuilder.CreatePlane(name + ' health', size, scene);
  mesh.parent = parent;
  mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
  mesh.position.y = y;
  mesh.isPickable = false;
  mesh.setEnabled(false);
  const width = 256;
  const height = 32;
  const texture = new DynamicTexture(name + ' health meter', { width, height }, scene, false);
  texture.hasAlpha = true;
  const material = effectMaterial(scene, name + ' health meter', '#ffffff');
  material.diffuseTexture = texture;
  material.useAlphaFromDiffuseTexture = true;
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  material.backFaceCulling = false;
  mesh.material = material;
  const paint = healthMeterPainter(texture.getContext(), width, height);

  return {
    mesh,
    draw(vitals: CombatVitals, ally: boolean) {
      mesh.setEnabled(vitals.hp > 0);
      if (vitals.hp > 0 && paint(vitals, ally)) texture.update();
    },
  };
}
