import { RAID_LOCOMOTION } from '../raid-rules.ts';

export {
  directionFromYaw as raidDirectionFromYaw,
  pointAlongDirection as raidPointAlongDirection,
} from '../../combat/projectile-contact.ts';

/** Side and brake control locomotion. Yaw is the steering angle for movement skills. */
export interface RaidMovementInput {
  side: number;
  brake: number;
  yaw: number;
  steeringStrength?: number;
}

export function raidSteeringStrength({ side, brake, steeringStrength }: RaidMovementInput) {
  const strength = steeringStrength ?? Math.min(1, Math.hypot(side, brake));
  return strength < RAID_LOCOMOTION.steeringDeadZone ? 0 : strength;
}

/** Digital controls and version 61 inputs express their heading with the same axes. */
export function raidMovementInput(
  side: number,
  brake: number,
  retreat: boolean,
): RaidMovementInput {
  const deadZone = RAID_LOCOMOTION.steeringDeadZone;
  const x = Math.abs(side) < deadZone ? 0 : side;
  const z = retreat && brake >= deadZone ? -brake : 0;
  return { side, brake, yaw: Math.atan2(x, z) };
}

export function readRaidMovementInput(value: unknown): RaidMovementInput | null {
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
    ...raidMovementInput(side, brake, retreat === true),
    ...(steeringStrength !== undefined && { steeringStrength }),
  };
}
