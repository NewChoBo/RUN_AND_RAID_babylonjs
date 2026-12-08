import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { CombatPoint } from '#game/combat/combat-state.ts';

/** A field camera tied to the hero's heading. */
export interface FieldLook {
  readonly yaw: number;
  /** A camera at eye level can omit its own body and overhead bar. */
  readonly hideLocalBody?: boolean;
  camera(
    position: CombatPoint,
    modelHeight: number,
    feet: number,
    blocked?: (from: Vec3, to: Vec3) => boolean,
  ): CameraPose;
}

export interface FieldFrameInput {
  /** The player's interpolated ground position and the last tick's movement. */
  readonly position: CombatPoint;
  readonly delta: CombatPoint;
  readonly height: number;
  /** Continuous presentation clock for looping clips. */
  readonly seconds: number;
  /** Seconds since the previous frame, for pose cross-fades. */
  readonly dt: number;
  /** Fraction of the next simulation tick, used to interpolate other actors. */
  readonly subtick: number;
  /** Camera override for a view that follows the hero's heading. */
  readonly look?: FieldLook;
}
