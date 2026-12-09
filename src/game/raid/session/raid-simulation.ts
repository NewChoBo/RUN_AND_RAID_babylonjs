import { createRaidBotController, type RaidBotController } from '../bots/raid-bots.ts';
import { applyRaidCommand } from './raid-feature.ts';
import { readRaidCommand, type RaidCommand, type RaidCommandName } from './raid-command.ts';
import type { RaidMatch } from '../raid-match.ts';
import type { RaidReplayRecorder } from '../replay/raid-replay-recorder.ts';

/** One rules session per match. Its caller supplies human orders and decides when a tick is due. */
export class RaidSimulation {
  readonly #humans: ReadonlySet<number>;
  readonly #bots: readonly RaidBotController[];
  readonly #recorder?: RaidReplayRecorder;
  readonly match: RaidMatch;

  constructor(match: RaidMatch, humans: ReadonlySet<number>, recorder?: RaidReplayRecorder) {
    this.match = match;
    this.#humans = humans;
    this.#recorder = recorder;
    recorder?.begin(match, humans);
    this.#bots = match.training
      ? []
      : match.combatants
          .filter((runner) => !humans.has(runner.slot))
          .map((runner) => createRaidBotController(runner, this.dispatch));
  }

  dispatch = (slot: number, action: RaidCommandName, payload?: unknown) => {
    if (!Number.isInteger(slot) || slot < 0 || slot >= this.match.combatants.length) return false;
    const command = readRaidCommand(action, payload, this.match.combatants.length);
    return command !== null && this.dispatchCommand(slot, command);
  };

  /** The caller supplies a validated command and the bound runner slot. */
  dispatchCommand(slot: number, command: RaidCommand): boolean {
    const { match } = this;
    const recorder = this.#recorder;
    if (!recorder || !this.#humans.has(slot)) return applyRaidCommand(match, slot, command);

    const runner = match.combatants[slot]!;
    const { side, brake, yaw, steeringStrength } = runner;
    if (!applyRaidCommand(match, slot, command)) return false;
    if (
      command.action !== 'move' ||
      side !== runner.side ||
      brake !== runner.brake ||
      yaw !== runner.yaw ||
      steeringStrength !== runner.steeringStrength
    )
      recorder.order(match, slot, command);
    return true;
  }

  step(guidedSlot?: number) {
    this.#recorder?.sampleAspect(this.match);
    if (guidedSlot === undefined) for (const bot of this.#bots) bot(this.match);
    this.match.step(guidedSlot);
  }
}
