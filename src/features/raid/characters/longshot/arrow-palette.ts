import type { Scene } from '@babylonjs/core';
import { raidMaterial } from '../../../../platform/babylon/raid/effects/raid-material.ts';
import { raidLightMaterial } from '../../../../platform/babylon/raid/effects/raid-light-sprite.ts';

const palettes = new WeakMap<Scene, ReturnType<typeof createPalette>>();

function createPalette(scene: Scene) {
  return {
    skill: raidMaterial(scene, 'Longshot skill arrow', '#c9ff91', 0.8),
    basic: raidMaterial(scene, 'Longshot basic arrow', '#c3b396'),
    wake: raidLightMaterial(scene, '#76eb42'),
    ultimate: raidMaterial(scene, 'Longshot ultimate arrow', '#a1fd54', 1.25),
    ultimateWake: raidLightMaterial(scene, '#68ff1c'),
    laser: raidMaterial(scene, 'Longshot laser core', '#c1ff88', 1.2),
    laserGlow: raidMaterial(scene, 'Longshot laser glow', '#41c71a', 0.9),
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
