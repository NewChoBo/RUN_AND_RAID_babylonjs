import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';

/** A field camera tied to the hero's heading. */
export interface FieldLook {
  readonly yaw: number;
  camera(
    position: CombatPoint,
    modelHeight: number,
    feet: number,
    blocked?: (from: Vec3, to: Vec3) => boolean,
  ): CameraPose;
}
