import { standardAspect, type RaidMatch } from '../raid-match.ts';
import type { RaidCommand } from '../session/raid-command.ts';
import { raidMovementInput } from '../movement/raid-movement-input.ts';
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
    const { tick } = match;
    if (command.action === 'move') {
      const { side, brake, retreat } = match.runners[slot]!;
      this.#events.push({
        tick,
        slot,
        action: 'move',
        payload: raidMovementInput(side, brake, retreat),
      });
    } else {
      this.#events.push({ tick, slot, ...command });
    }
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
