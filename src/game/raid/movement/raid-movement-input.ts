import type { RaidDirection } from '../combat/projectiles/raid-projectiles.ts';
import { RAID_LOCOMOTION } from '../raid-rules.ts';
import type { RaidPoint } from '../raid-view.ts';

/** The command carries the held controls. Brake changes pace, and retreat aims a movement skill. */
export interface RaidMovementInput {
  side: number;
  brake: number;
  retreat?: boolean;
}

export function raidMovementInput(
  side: number,
  brake: number,
  retreat: boolean,
): RaidMovementInput {
  return {
    side,
    brake,
    ...(retreat && brake >= RAID_LOCOMOTION.steeringDeadZone && { retreat: true }),
  };
}

export function isRaidMovementInput(value: unknown): value is RaidMovementInput {
  return (
    value !== null &&
    typeof value === 'object' &&
    'side' in value &&
    typeof value.side === 'number' &&
    value.side >= -1 &&
    value.side <= 1 &&
    'brake' in value &&
    typeof value.brake === 'number' &&
    value.brake >= 0 &&
    value.brake <= 1 &&
    (!('retreat' in value) || typeof value.retreat === 'boolean')
  );
}

export function raidSteeringYaw(input: Readonly<RaidMovementInput>) {
  const side = Math.abs(input.side) < RAID_LOCOMOTION.steeringDeadZone ? 0 : input.side;
  return input.retreat ? Math.atan2(side, -input.brake) : (Math.sign(side) * Math.PI) / 2;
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
