import { type Scene } from '@babylonjs/core';
import { registerRaidSurface, type RaidSurface } from '../arena/raid-surface-light.ts';

import { effectMaterial } from '../../effects/effect-material.ts';
export { heroColors as raidColors } from '../../effects/effect-material.ts';

export function raidMaterial(
  scene: Scene,
  name: string,
  hex: string,
  glow = 0,
  surface?: RaidSurface,
) {
  const material = effectMaterial(scene, name, hex, glow);
  if (surface) registerRaidSurface(material, surface);
  return material;
}
