import type { Camera, Scene } from '@babylonjs/core';
import {
  observeGraphicsSettings,
  type GraphicsSettings,
} from '../../browser/device/battle-settings.ts';
import { createBattleLighting, type BattleLightingProfile } from './battle-lighting.ts';
import { observeBattleResolution } from './battle-resolution.ts';
import { createSunShadows, type SunShadowProfile } from './sun-shadows.ts';

export function createBattleGraphics(
  scene: Scene,
  camera: Camera,
  canvas: HTMLCanvasElement,
  lighting: BattleLightingProfile,
  shadowProfile: SunShadowProfile,
  applySceneSettings?: (settings: GraphicsSettings) => void,
) {
  observeBattleResolution(canvas, scene.getEngine());
  const look = createBattleLighting(scene, camera, lighting);
  const shadows = createSunShadows(look.sun, shadowProfile);
  const stop = observeGraphicsSettings((settings) => {
    const { quality, strength } = settings;
    look.setEffects(settings);
    applySceneSettings?.(settings);
    shadows.setEnabled(quality === 'high', strength === 'strong');
  });
  scene.onDisposeObservable.addOnce(stop);
  return shadows;
}
