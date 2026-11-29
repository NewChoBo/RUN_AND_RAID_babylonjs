import type { RaidDirection } from '../combat/projectiles/raid-projectiles.ts';
import {
  isRaidMovementInput,
  raidMovementInput,
  type RaidMovementInput,
} from '../movement/raid-movement-input.ts';
import type { RaidPing, RaidPoint, RaidTarget, Skill } from '../raid-view.ts';

export type RaidCastInput =
  | { skill: Skill }
  | ({ skill: Skill } & (
      { repeat: true } | { target: RaidTarget } | { ally: number } | RaidDirection | RaidPoint
    ));

export type RaidCommand =
  | { action: 'move'; payload: RaidMovementInput }
  | { action: 'jump'; payload: boolean | null }
  | { action: 'call'; payload: RaidTarget | RaidPing }
  | { action: 'cast'; payload: RaidCastInput };

export type RaidCommandName = RaidCommand['action'];
export type RaidOrder = (slot: number, action: RaidCommandName, payload?: unknown) => void;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const validSlot = (value: unknown, seats: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < seats;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function readCast(value: Record<string, unknown>, seats: number): RaidCastInput | null {
  const { skill, repeat, target, ally, dx, dz, x, z } = value;
  if (skill !== 0 && skill !== 1 && skill !== 2 && skill !== 3) return null;
  if ('repeat' in value)
    return repeat === true && Object.keys(value).length === 2 ? { skill, repeat } : null;
  const hasTarget = 'target' in value;
  const hasAlly = 'ally' in value;
  const hasDirection = 'dx' in value || 'dz' in value;
  const hasPoint = 'x' in value || 'z' in value;
  // Ignore metadata such as a client-supplied slot and allow only one form of aim.
  if ([hasTarget, hasAlly, hasDirection, hasPoint].filter(Boolean).length > 1) return null;
  if (hasTarget) return target === 'wagon' || validSlot(target, seats) ? { skill, target } : null;
  if (hasAlly) return validSlot(ally, seats) ? { skill, ally } : null;
  if (hasDirection) return finite(dx) && finite(dz) ? { skill, dx, dz } : null;
  if (hasPoint) return finite(x) && finite(z) ? { skill, x, z } : null;
  return { skill };
}

/** Decode command data shared by live orders and replays. Match state decides legality. */
export function readRaidCommand(
  action: unknown,
  value: unknown,
  seats: number,
): RaidCommand | null {
  if (action === 'jump')
    return value == null || typeof value === 'boolean' ? { action, payload: value ?? null } : null;
  if (action === 'call') {
    if (
      value === 'advance' ||
      value === 'retreat' ||
      value === 'enemy1' ||
      value === 'enemy2' ||
      value === 'wagon' ||
      validSlot(value, seats)
    )
      return { action, payload: value };
    return null;
  }
  if (!record(value)) return null;
  if (action === 'move') {
    if (isRaidMovementInput(value))
      return {
        action,
        payload: raidMovementInput(value.side, value.brake, value.retreat === true),
      };
    if (
      !('brake' in value) &&
      'side' in value &&
      'walk' in value &&
      typeof value.walk === 'boolean'
    ) {
      const legacy = { side: value.side, brake: Number(value.walk) };
      if (isRaidMovementInput(legacy)) return { action, payload: legacy };
    }
  }
  if (action === 'cast') {
    const payload = readCast(value, seats);
    if (payload) return { action, payload };
  }
  return null;
}
