import { RAID_ROOM_CAPACITY } from '../../../content/raid/session/match-format.ts';
import type { RaidBattleLoadout } from '../../../content/raid/draft/draft-loadout.ts';
import { isHero, isBattleLoadout } from '../session/raid-draft.ts';
import { isRaidCommandName, type RaidCommandName } from '../session/raid-feature.ts';
import { RaidMatch, standardAspect, type RaidHero } from '../raid-match.ts';
import { ROUND_TICKS, WAGON_HP } from '../raid-rules.ts';
import { RaidSimulation } from '../session/raid-simulation.ts';
import { isRaidMovementInput, raidMovementInput } from '../movement/raid-movement-input.ts';
import {
  isSupportedRaidReplayVersion,
  RAID_LOADOUT_VERSION,
  RAID_REPLAY_VERSION,
} from '../raid-version.ts';
import { isRaidReplayTimeline, type RaidReplayTimeline } from './raid-replay-timeline.ts';

export { RAID_REPLAY_VERSION };

type ReplayEvent =
  | { tick: number; aspect: number }
  | { tick: number; slot: number; action: RaidCommandName; payload: unknown };

export interface RaidReplayTape {
  version: number;
  heroes: RaidHero[];
  humanSlots: number[];
  loadouts: RaidBattleLoadout[];
  events: ReplayEvent[];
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
const target = (v: unknown) => v === 'wagon' || slotNumber(v);

function validPayload(action: RaidCommandName, v: unknown) {
  if (action === 'jump') return v === null || typeof v === 'boolean';
  if (action === 'call')
    return v === 'advance' || v === 'retreat' || v === 'enemy1' || v === 'enemy2' || target(v);
  if (!record(v)) return false;
  if (action === 'move') return isRaidMovementInput(v) && (!('retreat' in v) || v.retreat === true);
  if (!integer(v.skill, 0, 3)) return false;
  if ('repeat' in v) return v.repeat === true;
  if ('target' in v) return target(v.target);
  if ('ally' in v) return slotNumber(v.ally);
  if ('dx' in v || 'dz' in v) return finite(v.dx) && finite(v.dz);
  if ('x' in v || 'z' in v) return finite(v.x) && finite(v.z);
  return Object.keys(v).length === 1;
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
    !heroes.every((hero, slot) =>
      isBattleLoadout(hero, loadouts[slot], version < RAID_LOADOUT_VERSION),
    ) ||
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
      !isRaidCommandName(event.action) ||
      !validPayload(event.action, event.payload)
    )
      return false;
  }
  return true;
}

/** Bot decisions are already deterministic. Store accepted human inputs before their next tick. */
export class RaidReplayRecorder {
  #match?: RaidMatch;
  #humanSlots: number[] = [];
  #events: ReplayEvent[] = [];
  #aspect = standardAspect;

  begin(match: RaidMatch, humans: ReadonlySet<number>) {
    this.#match = match.tick === 0 ? match : undefined;
    this.#humanSlots = [...humans].sort((a, b) => a - b);
    this.#events = [];
    this.#aspect = standardAspect;
  }

  sampleAspect(match: RaidMatch) {
    const aspect = match.playerAspect;
    if (aspect !== this.#aspect) {
      this.#aspect = aspect;
      this.#events.push({ tick: match.tick, aspect });
    }
  }

  order(match: RaidMatch, slot: number, action: RaidCommandName, input: unknown) {
    this.sampleAspect(match);
    // Copy only fields consumed by the rules. Pointer payloads need not outlive dispatch.
    let payload = input ?? null;
    if (action === 'move') {
      const { side, brake, retreat } = match.runners[slot]!;
      payload = raidMovementInput(side, brake, retreat);
    } else if (action === 'cast' && record(input)) {
      const { skill, target, ally, x, z, dx, dz } = input;
      if ('repeat' in input) payload = { skill, repeat: true };
      else if ('target' in input) payload = { skill, target };
      else if ('ally' in input) payload = { skill, ally };
      else if ('dx' in input) payload = { skill, dx, dz };
      else if ('x' in input) payload = { skill, x, z };
      else payload = { skill };
    }
    this.#events.push({ tick: match.tick, slot, action, payload });
  }

  finish(match: RaidMatch): RaidReplayTape | null {
    if (this.#match !== match || !match.result) return null;
    return {
      version: match.rulesVersion,
      durationTicks: match.tick,
      heroes: match.runners.map((r) => r.hero),
      humanSlots: [...this.#humanSlots],
      loadouts: match.runners.map((r) => ({ ...r.rageLoadout })),
      events: [...this.#events],
      result: { ...match.result },
      damage: [...match.damage],
    };
  }
}

/** Seeking backwards rebuilds transient state such as queued hits, cooldowns and AI. */
export class RaidReplayPlayer {
  readonly #tape: RaidReplayTape;
  #cursor = 0;
  #aspect = standardAspect;
  #simulation: RaidSimulation;

  constructor(tape: RaidReplayTape) {
    if (!isRaidReplayTape(tape)) throw new Error('Invalid or incompatible raid replay');
    this.#tape = tape;
    this.#simulation = this.#newSimulation();
  }
  #newSimulation() {
    const match = new RaidMatch(
      this.#tape.heroes,
      () => this.#aspect,
      this.#tape.loadouts,
      this.#tape.version,
    );
    return new RaidSimulation(match, new Set(this.#tape.humanSlots));
  }
  get match() {
    return this.#simulation.match;
  }
  restart() {
    this.#cursor = 0;
    this.#aspect = standardAspect;
    this.#simulation = this.#newSimulation();
  }
  seek(tick: number) {
    if (!Number.isFinite(tick)) throw new RangeError('Invalid replay tick');
    const to = Math.max(0, Math.min(this.#tape.durationTicks, Math.floor(tick)));
    if (to < this.match.tick) this.restart();
    this.step(to - this.match.tick);
  }
  step(ticks = 1) {
    if (!Number.isFinite(ticks) || ticks < 0) throw new RangeError('Invalid replay step');
    const { events, durationTicks, result, damage } = this.#tape;
    const until = Math.min(durationTicks, this.match.tick + Math.floor(ticks));
    while (this.match.tick < until) {
      while (this.#cursor < events.length && events[this.#cursor]!.tick === this.match.tick) {
        const event = events[this.#cursor++]!;
        if ('aspect' in event) this.#aspect = event.aspect;
        else if (!this.#simulation.dispatch(event.slot, event.action, event.payload))
          throw new Error('Recorded raid order could not be replayed');
      }
      this.#simulation.step();
      if (this.match.result && this.match.tick !== durationTicks)
        throw new Error('Replay ended before its recorded tick');
    }
    if (
      this.match.tick === durationTicks &&
      (this.match.result?.winner !== result.winner ||
        this.match.result.reason !== result.reason ||
        this.match.damage.some((score, team) => score !== damage[team]))
    )
      throw new Error('Replay result differs from the recorded match');
  }
}
