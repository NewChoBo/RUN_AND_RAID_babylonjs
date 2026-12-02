import { RaidMatch, standardAspect } from '../raid-match.ts';
import { loadRaidHeroes } from '../heroes/hero-catalog.ts';
import { heroKit } from '../../heroes/hero-id.ts';
import { RaidSimulation } from '../session/raid-simulation.ts';
import { isRaidReplayTape, RAID_LEGACY_REPLAY_HZ, type RaidReplayTape } from './raid-replay.ts';
import { planLegacyRaidDash } from './raid-replay-dash.ts';

export async function createRaidReplayPlayer(tape: RaidReplayTape): Promise<RaidReplayPlayer> {
  if (!isRaidReplayTape(tape)) throw new Error('Invalid or incompatible raid replay');
  await loadRaidHeroes(tape.heroes);
  return new RaidReplayPlayer(tape);
}

/** Seeking backwards rebuilds transient state such as queued hits, cooldowns and AI. */
export class RaidReplayPlayer {
  readonly #tape: RaidReplayTape;
  readonly #recordedTickRate: number;
  #cursor = 0;
  #aspect = standardAspect;
  #simulation: RaidSimulation;

  constructor(tape: RaidReplayTape) {
    this.#tape = tape;
    this.#recordedTickRate = tape.tickRate ?? RAID_LEGACY_REPLAY_HZ;
    this.#simulation = this.#newSimulation();
  }
  #newSimulation() {
    const { heroes, loadouts, humanSlots, version } = this.#tape;
    return new RaidSimulation(
      new RaidMatch(heroes, () => this.#aspect, loadouts, undefined, version, {
        tickRate: this.#recordedTickRate,
        planDash: version <= 66 ? planLegacyRaidDash : undefined,
        ...(version <= 67 && {
          projectileBasics: false,
          projectileFlightTicks: (hero, slot, ticks) =>
            heroKit(hero) === 'hof' && slot === 0 ? 0 : ticks,
        }),
      }),
      new Set(humanSlots),
    );
  }
  get match() {
    return this.#simulation.match;
  }
  get tickRate() {
    return this.match.tickRate;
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
