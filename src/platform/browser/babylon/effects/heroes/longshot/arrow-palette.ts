import { longshotFx } from '#content/combat/hero-fx/longshot.ts';
import type { Scene } from '@babylonjs/core';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import { lightSpriteMaterial } from '../../light-sprite.ts';

const palettes = new WeakMap<Scene, ReturnType<typeof createPalette>>();

function createPalette(scene: Scene) {
  const colors = longshotFx.arrowColors;
  return {
    skill: effectMaterial(scene, 'Longshot skill arrow', colors.arrow, 0.8),
    basic: effectMaterial(scene, 'Longshot basic arrow', longshotFx.basic.projectileColor),
    wake: lightSpriteMaterial(scene, colors.trail),
    ultimate: effectMaterial(scene, 'Longshot ultimate arrow', colors.ultimate, 1.25),
    ultimateWake: lightSpriteMaterial(scene, colors.ultimateWake),
    laser: effectMaterial(scene, 'Longshot laser core', colors.beam, 1.2),
    laserGlow: effectMaterial(scene, 'Longshot laser glow', colors.beamGlow, 0.9),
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
