import { clamp } from '../../../shared/math.ts';

/** Stick deflection below this is read as no steering. */
export const steeringDeadZone = 0.08;
/** Moving into a walk takes 0.30 s. Returning to a free run takes 0.40 s. */
export const brakeSeconds = 0.3;
export const recoverSeconds = 0.4;

/** Side and brake control locomotion. Yaw is the steering angle for movement skills. */
export interface MovementInput {
  side: number;
  brake: number;
  yaw: number;
  steeringStrength?: number;
}

export function steeringStrength({ side, brake, steeringStrength }: MovementInput) {
  const strength = steeringStrength ?? Math.min(1, Math.hypot(side, brake));
  return strength < steeringDeadZone ? 0 : strength;
}

/** Digital controls and version 61 inputs express their heading with the same axes. */
export function movementInput(side: number, brake: number, retreat: boolean): MovementInput {
  const x = Math.abs(side) < steeringDeadZone ? 0 : side;
  const z = retreat && brake >= steeringDeadZone ? -brake : 0;
  return { side, brake, yaw: Math.atan2(x, z) };
}

type Braking = { readonly brake: number; readonly appliedBrake: number; readonly tickRate: number };

export function brakeTransitionTicks(r: Braking) {
  return (r.brake >= r.appliedBrake ? brakeSeconds : recoverSeconds) * r.tickRate;
}

/** The brake in effect after `ticks`, as it follows the held brake. */
export function brakeAfter(r: Braking, ticks: number) {
  const step = ticks / brakeTransitionTicks(r);
  return r.appliedBrake + clamp(r.brake - r.appliedBrake, -step, step);
}

export function readMovementInput(value: unknown): MovementInput | null {
  if (!value || typeof value !== 'object') return null;
  const { side, brake, yaw, retreat, steeringStrength } = value as Record<string, unknown>;
  if (
    typeof side !== 'number' ||
    !(side >= -1 && side <= 1) ||
    typeof brake !== 'number' ||
    !(brake >= 0 && brake <= 1) ||
    (steeringStrength !== undefined &&
      (typeof steeringStrength !== 'number' || !(steeringStrength >= 0 && steeringStrength <= 1)))
  )
    return null;
  if ('yaw' in value)
    return typeof yaw === 'number' && Math.abs(yaw) <= Math.PI
      ? { side, brake, yaw, ...(steeringStrength !== undefined && { steeringStrength }) }
      : null;
  if ('retreat' in value && typeof retreat !== 'boolean') return null;
  return {
    ...movementInput(side, brake, retreat === true),
    ...(steeringStrength !== undefined && { steeringStrength }),
  };
}
