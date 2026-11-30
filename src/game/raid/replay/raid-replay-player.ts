import { RaidMatch, standardAspect } from '../raid-match.ts';
import { RAID_RULES_VERSION } from '../raid-version.ts';
import { RaidSimulation } from '../session/raid-simulation.ts';
import { RAID_VIEW_MOTION, type RaidView } from '../raid-view.ts';
import { raidHeroJump } from '../heroes/hero-jump.ts';
import { RAID_JUMP_BEHAVIOR } from '../movement/air-movement.ts';
import type { RaidCommandName } from '../session/raid-command.ts';
import { isRaidReplayTape, replayCommandPayload, type RaidReplayTape } from './raid-replay.ts';

interface PlaybackSimulation {
  readonly match: RaidView;
  dispatch(slot: number, action: RaidCommandName, payload: unknown): boolean;
  step(): void;
}
type SimulationFactory = (aspect: () => number) => PlaybackSimulation;

/** Open the simulator for the recorded rule version. The same factory is reused on seek. */
export async function createRaidReplayPlayer(tape: RaidReplayTape): Promise<RaidReplayPlayer> {
  if (!isRaidReplayTape(tape)) throw new Error('Invalid or incompatible raid replay');
  const { heroes, loadouts, humanSlots, version } = tape;
  const humans = new Set(humanSlots);
  if (version === RAID_RULES_VERSION) {
    return new RaidReplayPlayer(
      tape,
      (aspect) => new RaidSimulation(new RaidMatch(heroes, aspect, loadouts), humans),
    );
  }
  const legacy = await import('./legacy/v39-v60.mjs');
  return new RaidReplayPlayer(tape, (aspect) => {
    const match = new legacy.RaidMatch(heroes, aspect, loadouts, version);
    for (const runner of match.runners)
      Object.defineProperties(runner, {
        [RAID_VIEW_MOTION]: { value: legacy, enumerable: true },
        [RAID_JUMP_BEHAVIOR]: { value: raidHeroJump(runner.hero), enumerable: true },
      });
    return new legacy.RaidSimulation(match, humans);
  });
}

/** Seeking backwards rebuilds transient state such as queued hits, cooldowns and AI. */
export class RaidReplayPlayer {
  readonly #tape: RaidReplayTape;
  readonly #createSimulation: SimulationFactory;
  #cursor = 0;
  #aspect = standardAspect;
  #simulation: PlaybackSimulation;

  constructor(tape: RaidReplayTape, createSimulation: SimulationFactory) {
    this.#createSimulation = createSimulation;
    this.#tape = tape;
    this.#simulation = this.#newSimulation();
  }
  #newSimulation() {
    return this.#createSimulation(() => this.#aspect);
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
        else if (
          !this.#simulation.dispatch(
            event.slot,
            event.action,
            replayCommandPayload(event.action, event.payload),
          )
        )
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
