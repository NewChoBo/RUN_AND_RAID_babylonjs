import type { RaidDirection } from '../combat/projectiles/raid-projectiles.ts';
import { RAID_LOCOMOTION } from '../raid-rules.ts';
import type { RaidPoint } from '../raid-view.ts';

/** Side and brake control locomotion. Yaw is the steering angle for movement skills. */
export interface RaidMovementInput {
  side: number;
  brake: number;
  yaw: number;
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
  const { side, brake, yaw, retreat } = value as Record<string, unknown>;
  if (
    typeof side !== 'number' ||
    !(side >= -1 && side <= 1) ||
    typeof brake !== 'number' ||
    !(brake >= 0 && brake <= 1)
  )
    return null;
  if ('yaw' in value)
    return typeof yaw === 'number' && Math.abs(yaw) <= Math.PI ? { side, brake, yaw } : null;
  if ('retreat' in value && typeof retreat !== 'boolean') return null;
  return raidMovementInput(side, brake, retreat === true);
}

export function raidDirectionFromYaw(yaw: number): RaidDirection {
  return { dx: Math.sin(yaw), dz: Math.cos(yaw) };
}

export function raidPointAlongDirection(
  from: Readonly<RaidPoint>,
  direction: RaidDirection,
  metres: number,
): RaidPoint {
  return { x: from.x + direction.dx * metres, z: from.z + direction.dz * metres };
}
