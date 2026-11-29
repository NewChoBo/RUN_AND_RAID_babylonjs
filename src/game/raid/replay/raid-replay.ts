import { RAID_ROOM_CAPACITY } from '../../../content/raid/session/match-format.ts';
import type { RaidBattleLoadout } from '../../../content/raid/draft/draft-loadout.ts';
import { isHero, isBattleLoadout } from '../session/raid-draft.ts';
import { readRaidCommand, type RaidCommandName } from '../session/raid-command.ts';
import type { RaidMatch, RaidHero } from '../raid-match.ts';
import { ROUND_TICKS, WAGON_HP } from '../raid-rules.ts';
import { isSupportedRaidReplayVersion, RAID_LOADOUT_VERSION } from './legacy/versions.ts';
import { isRaidReplayTimeline, type RaidReplayTimeline } from './raid-replay-timeline.ts';

export type RaidReplayEvent =
  | { tick: number; aspect: number }
  | { tick: number; slot: number; action: RaidCommandName; payload: unknown };

export interface RaidReplayTape {
  version: number;
  heroes: RaidHero[];
  humanSlots: number[];
  loadouts: RaidBattleLoadout[];
  events: RaidReplayEvent[];
  durationTicks: number;
  result: NonNullable<RaidMatch['result']>;
  damage: number[];
  timeline?: RaidReplayTimeline;
}

export interface RaidReplaySource {
  readonly tape: RaidReplayTape;
  readonly slot: number;
  readonly outfits: readonly (string | undefined)[];
}

const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const integer = (v: unknown, low: number, high: number): v is number =>
  finite(v) && Number.isInteger(v) && v >= low && v <= high;
const slotNumber = (v: unknown): v is number => integer(v, 0, RAID_ROOM_CAPACITY - 1);

export function replayCommandPayload(action: unknown, value: unknown) {
  if (action === 'move' && record(value) && !('brake' in value) && typeof value.walk === 'boolean')
    return { side: value.side, brake: Number(value.walk) };
  return value;
}

function isReplayLoadout(hero: RaidHero, value: unknown, version: number) {
  if (!isBattleLoadout(hero, value)) return false;
  return (
    version >= RAID_LOADOUT_VERSION ||
    Object.keys(value).every((key) =>
      ['counterRank', 'iceShieldRank', 'swiftRageBonus'].includes(key),
    )
  );
}

export function isRaidReplayTape(value: unknown): value is RaidReplayTape {
  if (!record(value) || !isSupportedRaidReplayVersion(value.version)) return false;
  const { version, heroes, humanSlots, loadouts, durationTicks, result, damage, events } = value;
  if (
    !Array.isArray(heroes) ||
    heroes.length !== RAID_ROOM_CAPACITY ||
    !Array.from(heroes).every(isHero) ||
    !Array.isArray(humanSlots) ||
    !Array.from(humanSlots).every(slotNumber) ||
    new Set(humanSlots).size !== humanSlots.length ||
    !Array.isArray(loadouts) ||
    loadouts.length !== heroes.length ||
    !heroes.every((hero, slot) => isReplayLoadout(hero, loadouts[slot], version)) ||
    !integer(durationTicks, 1, ROUND_TICKS) ||
    (value.timeline !== undefined && !isRaidReplayTimeline(value.timeline, durationTicks)) ||
    !record(result) ||
    !(
      result.reason === 'destruction' ||
      (result.reason === 'time' && durationTicks === ROUND_TICKS)
    ) ||
    !(result.winner === 'draw' || result.winner === 0 || result.winner === 1) ||
    !Array.isArray(damage) ||
    damage.length !== 2 ||
    !Array.from(damage).every((n) => integer(n, 0, WAGON_HP)) ||
    !Array.isArray(events)
  )
    return false;
  let previousTick = 0;
  for (const event of events) {
    if (!record(event) || !integer(event.tick, previousTick, durationTicks - 1)) return false;
    previousTick = event.tick;
    if ('aspect' in event) {
      if (!finite(event.aspect) || event.aspect <= 0) return false;
    } else if (
      !humanSlots.includes(event.slot) ||
      !readRaidCommand(
        event.action,
        replayCommandPayload(event.action, event.payload),
        heroes.length,
      )
    )
      return false;
  }
  return true;
}
