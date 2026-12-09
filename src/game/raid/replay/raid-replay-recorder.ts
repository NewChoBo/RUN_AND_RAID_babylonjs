import { standardAspect, type RaidMatch } from '../raid-match.ts';
import type { RaidCommand } from '../session/raid-command.ts';
import type { RaidReplayEvent, RaidReplayTape } from './raid-replay.ts';

/** Bot decisions are already deterministic. Store accepted human inputs before their next tick. */
export class RaidReplayRecorder {
  #match?: RaidMatch;
  #humanSlots: number[] = [];
  #events: RaidReplayEvent[] = [];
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

  order(match: RaidMatch, slot: number, command: RaidCommand) {
    this.sampleAspect(match);
    this.#events.push({ tick: match.tick, slot, ...command });
  }

  finish(match: RaidMatch): RaidReplayTape | null {
    if (this.#match !== match || !match.result) return null;
    return {
      version: match.rulesVersion,
      tickRate: match.tickRate,
      durationTicks: match.tick,
      heroes: match.combatants.map((r) => r.hero),
      humanSlots: [...this.#humanSlots],
      loadouts: match.combatants.map((r) => ({ ...r.rageLoadout })),
      events: [...this.#events],
      result: { ...match.result },
      damage: [...match.damage],
    };
  }
}
