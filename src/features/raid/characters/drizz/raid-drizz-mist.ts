import type { Scene } from '@babylonjs/core';
import { createFlightLights } from '../../../../platform/babylon/raid/effects/raid-flight-lights.ts';
import { raidLightMaterial } from '../../../../platform/babylon/raid/effects/raid-light-sprite.ts';

export function createDrizzMist(scene: Scene, name: string) {
  const cloud = createFlightLights(scene, name);
  return {
    draw(
      x: number,
      height: number,
      z: number,
      yaw: number,
      availableLength: number,
      age: number,
      opacity = 1,
    ) {
      const length = Math.min(1.7, availableLength);
      if (length < 0.18 || opacity <= 0) return;
      const directionX = Math.sin(yaw);
      const directionZ = Math.cos(yaw);
      const material = raidLightMaterial(scene, '#503d61', 'mist');
      for (let i = 0; i < 3; i++) {
        const t = (i + 1) / 3;
        const behind = length * t;
        const curl = Math.sin(age * 0.14 - t * 3) * behind;
        cloud.draw(
          x - directionX * behind + 0.14 * curl * directionZ,
          height + 0.2 * behind + 0.08 * curl,
          z - directionZ * behind - 0.14 * curl * directionX,
          (0.76 + 0.6 * t) * Math.min(1, 0.58 + length),
          (0.38 - 0.2 * t) * opacity * Math.min(1, length / 0.65),
          material,
        );
      }
    },
    end: cloud.end,
  };
}
