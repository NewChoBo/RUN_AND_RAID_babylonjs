import { RAID_HZ, ROUND_TICKS } from '../raid-rules.ts';
import { RAID_RULES_VERSION } from '../raid-version.ts';
import { isPlayableRaidRoster, type RaidSeat } from './raid-draft.ts';
import type { RaidFrames } from './raid-round.ts';

export const RAID_RESUME_WINDOW_MS = 60_000;
export const RAID_RESUME_PROTOCOL = 'resume-1';
export const raidResumeKey = 'run-and-raid.resume.core6';
export const raidResumeLifetime = (ROUND_TICKS / RAID_HZ) * 1000 + RAID_RESUME_WINDOW_MS;

export interface RaidResumeTicket {
  readonly version: number;
  readonly room: string;
  readonly user: string;
  readonly actor: number;
  readonly seats: RaidSeat[];
  readonly expiresAt: number;
  readonly quick: boolean;
}

export interface RaidResumeState {
  readonly batches: readonly unknown[];
  readonly tick: number;
  readonly paused: boolean;
  readonly departed: readonly number[];
  readonly seq: number;
  readonly aimId: number;
}

export interface RaidResumeSource extends Omit<RaidResumeState, 'departed' | 'batches'> {
  readonly batches: readonly RaidFrames[];
}

export function isRaidResumeTicket(value: unknown): value is RaidResumeTicket {
  if (!value || typeof value !== 'object') return false;
  const ticket = value as Partial<RaidResumeTicket>;
  return (
    ticket.version === RAID_RULES_VERSION &&
    typeof ticket.room === 'string' &&
    ticket.room.length > 0 &&
    ticket.room.length <= 128 &&
    typeof ticket.user === 'string' &&
    /^[a-f0-9-]{36}$/i.test(ticket.user) &&
    typeof ticket.expiresAt === 'number' &&
    Number.isSafeInteger(ticket.expiresAt) &&
    typeof ticket.quick === 'boolean' &&
    isPlayableRaidRoster(ticket.seats) &&
    ticket.seats.some((seat) => seat.actor === ticket.actor)
  );
}
