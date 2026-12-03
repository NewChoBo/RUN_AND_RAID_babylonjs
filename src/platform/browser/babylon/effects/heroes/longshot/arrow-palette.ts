import { longshotEffectColors as colors } from '#content/combat/effect-colors.ts';
import { basicProjectileColors } from '#content/combat/fx-palette.ts';
import type { Scene } from '@babylonjs/core';
import { effectMaterial } from '../../effect-material.ts';
import { raidLightMaterial } from '../../light-sprite.ts';

const palettes = new WeakMap<Scene, ReturnType<typeof createPalette>>();

function createPalette(scene: Scene) {
  return {
    skill: effectMaterial(scene, 'Longshot skill arrow', colors.arrow, 0.8),
    basic: effectMaterial(
      scene,
      'Longshot basic arrow',
      basicProjectileColors.longshot ?? colors.basic,
    ),
    wake: raidLightMaterial(scene, colors.trail),
    ultimate: effectMaterial(scene, 'Longshot ultimate arrow', colors.ultimate, 1.25),
    ultimateWake: raidLightMaterial(scene, colors.ultimateWake),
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
