import { Vector3 } from '@babylonjs/core';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { raidStageSpec } from '#presentation/raid/raid-scene.ts';

// The stage's model addresses carry a build revision, which a test has none of.
(globalThis as { __MODEL_VERSIONS__?: Record<string, string> }).__MODEL_VERSIONS__ ??= {};

const vector = ({ x, y, z }: Vec3) => new Vector3(x, y, z);

/** The raid stage's sun shadows, in the form the Babylon driver hands to `createSunShadows`. */
export function raidSunShadowProfile() {
  const shadow = raidStageSpec().environment.shadow!;
  const enhanced = shadow.enhanced!;
  return {
    ...shadow,
    bounds: { min: vector(shadow.min), max: vector(shadow.max) },
    enhancedBounds: { min: vector(enhanced.min), max: vector(enhanced.max) },
  };
}
