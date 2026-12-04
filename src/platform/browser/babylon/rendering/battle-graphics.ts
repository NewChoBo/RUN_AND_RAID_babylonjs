import type { Camera, Scene } from '@babylonjs/core';
import type { LightingSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import {
  createBattleLighting,
  type BattleLook,
} from '@run-and-raid/engine-driver-babylon/battle-lighting.ts';
import {
  createSunShadows,
  type SunShadowProfile,
} from '@run-and-raid/engine-driver-babylon/sun-shadows.ts';

/**
 * Lights, grading and sun shadows of a battle scene. The owner passes the quality and strength
 * to draw with, at the start and whenever they change.
 */
export function createBattleGraphics(
  scene: Scene,
  camera: Camera,
  lighting: LightingSpec,
  shadowProfile: SunShadowProfile,
) {
  const look = createBattleLighting(scene, camera, lighting);
  const shadows = createSunShadows(look.sun, shadowProfile);
  return {
    shadows,
    setLook(settings: BattleLook) {
      look.setEffects(settings);
      shadows.setEnabled(settings.quality === 'high', settings.strength === 'strong');
    },
  };
}
