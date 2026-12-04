import { Vector3 } from '@babylonjs/core';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { RAID_ARENA, raidStageSpec } from '#presentation/raid/raid-scene.ts';

const vector = ({ x, y, z }: Vec3) => new Vector3(x, y, z);

/** The raid stage's sun shadows, in the form the Babylon driver hands to `createSunShadows`. */
export function raidSunShadowProfile() {
  const shadow = raidStageSpec({ custom: [RAID_ARENA] }).environment.shadow!;
  const enhanced = shadow.enhanced!;
  return {
    ...shadow,
    bounds: { min: vector(shadow.min), max: vector(shadow.max) },
    enhancedBounds: { min: vector(enhanced.min), max: vector(enhanced.max) },
  };
}
