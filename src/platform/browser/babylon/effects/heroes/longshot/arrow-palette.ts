import { longshotFx } from '#content/combat/hero-fx/longshot.ts';
import type { Scene } from '@babylonjs/core';
import { effectMaterial } from '@run-and-raid/engine-driver-babylon/effect-material.ts';
import { lightSpriteMaterial } from '../../light-sprite.ts';

type ArrowColors = { readonly [Part in keyof typeof longshotFx.arrowColors]: string };

const palettes = new WeakMap<Scene, Map<ArrowColors, ReturnType<typeof createPalette>>>();

function createPalette(scene: Scene, colors: ArrowColors) {
  // The plain basic arrow keeps its own shaft colour; a power's palette paints it too.
  const basic = colors === longshotFx.arrowColors ? longshotFx.basic.projectileColor : colors.basic;
  return {
    skill: effectMaterial(scene, 'Longshot skill arrow', colors.arrow, 0.8),
    basic: effectMaterial(scene, 'Longshot basic arrow', basic),
    wake: lightSpriteMaterial(scene, colors.trail),
    ultimate: effectMaterial(scene, 'Longshot ultimate arrow', colors.ultimate, 1.25),
    ultimateWake: lightSpriteMaterial(scene, colors.ultimateWake),
    laser: effectMaterial(scene, 'Longshot laser core', colors.beam, 1.2),
    laserGlow: effectMaterial(scene, 'Longshot laser glow', colors.beamGlow, 0.9),
  };
}

/** The arrow materials for `colors`, Longshot's own by default. Made once per scene. */
export function longshotArrowPalette(scene: Scene, colors: ArrowColors = longshotFx.arrowColors) {
  let byColors = palettes.get(scene);
  if (!byColors) palettes.set(scene, (byColors = new Map()));
  let palette = byColors.get(colors);
  if (!palette) byColors.set(colors, (palette = createPalette(scene, colors)));
  return palette;
}
