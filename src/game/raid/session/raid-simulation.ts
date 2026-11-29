import { GameSession } from '../../session/game-session.ts';
import { createRaidBotController, type RaidBotController } from '../bots/raid-bots.ts';
import { createRaidFeature, type RaidPlayer } from './raid-feature.ts';
import type { RaidCommand, RaidCommandName } from './raid-command.ts';
import type { RaidMatch } from '../raid-match.ts';
import type { RaidReplayRecorder } from '../replay/raid-replay-recorder.ts';

/** One rules session per match. Its caller supplies human orders and decides when a tick is due. */
export class RaidSimulation {
  readonly #session: GameSession<RaidPlayer, RaidCommand>;
  readonly #humans: ReadonlySet<number>;
  readonly #bots: readonly RaidBotController[];
  readonly #recorder?: RaidReplayRecorder;
  readonly match: RaidMatch;

  constructor(match: RaidMatch, humans: ReadonlySet<number>, recorder?: RaidReplayRecorder) {
    this.match = match;
    this.#humans = humans;
    this.#recorder = recorder;
    recorder?.begin(match, humans);
    this.#session = new GameSession([createRaidFeature(match)]);
    for (const { slot } of match.runners) this.#session.addPlayer(String(slot), { slot });
    this.#bots = match.training
      ? []
      : match.runners
          .filter((runner) => !humans.has(runner.slot))
          .map((runner) => createRaidBotController(runner, this.#apply));
  }

  #apply = (slot: number, action: RaidCommandName, payload?: unknown) =>
    this.#session.dispatch(String(slot), { kind: 'raid.' + action, payload });

  dispatch = (slot: number, action: RaidCommandName, payload?: unknown) => {
    if (!this.#recorder || !this.#humans.has(slot)) return this.#apply(slot, action, payload).ok;
    const runner = this.match.runners[slot]!;
    const { side, brake, retreat } = runner;
    const result = this.#apply(slot, action, payload);
    if (
      result.ok &&
      result.event &&
      (action !== 'move' ||
        side !== runner.side ||
        brake !== runner.brake ||
        retreat !== runner.retreat)
    )
      this.#recorder.order(this.match, slot, result.event);
    return result.ok;
  };

  step(guidedSlot?: number) {
    this.#recorder?.sampleAspect(this.match);
    if (guidedSlot === undefined) for (const bot of this.#bots) bot(this.match);
    this.match.step(guidedSlot);
  }
}
