import type { Scene } from '@babylonjs/core';
import { raidMaterial } from '../../../../platform/babylon/raid/effects/raid-material.ts';
import { raidLightMaterial } from '../../../../platform/babylon/raid/effects/raid-light-sprite.ts';

export const longshotArrowGlow = '#76eb42';

const palettes = new WeakMap<Scene, ReturnType<typeof createPalette>>();

function createPalette(scene: Scene) {
  return {
    skill: raidMaterial(scene, 'Longshot skill arrow', '#c9ff91', 0.8),
    basic: raidMaterial(scene, 'Longshot basic arrow', '#c3b396'),
    wake: raidLightMaterial(scene, longshotArrowGlow),
  };
}

export function longshotArrowPalette(scene: Scene) {
  let palette = palettes.get(scene);
  if (!palette) {
    palette = createPalette(scene);
    palettes.set(scene, palette);
  }
  return palette;
}
