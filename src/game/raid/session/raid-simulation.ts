import { GameSession } from '../../session/game-session.ts';
import { driveRaidBots } from '../bots/raid-bots.ts';
import { createRaidFeature, type RaidCommandName, type RaidPlayer } from './raid-feature.ts';
import type { RaidMatch } from '../raid-match.ts';
import type { RaidReplayRecorder } from '../replay/raid-replay.ts';

/** One rules session per match. Its caller supplies human orders and decides when a tick is due. */
export class RaidSimulation {
  readonly #session: GameSession<RaidPlayer>;
  readonly #humans: ReadonlySet<number>;
  readonly #recorder?: RaidReplayRecorder;
  readonly match: RaidMatch;

  constructor(match: RaidMatch, humans: ReadonlySet<number>, recorder?: RaidReplayRecorder) {
    this.match = match;
    this.#humans = humans;
    this.#recorder = recorder;
    recorder?.begin(match, humans);
    this.#session = new GameSession([createRaidFeature(match)]);
    for (const { slot } of match.runners) this.#session.addPlayer(String(slot), { slot });
  }

  #apply = (slot: number, action: RaidCommandName, payload?: unknown) =>
    this.#session.dispatch(String(slot), { kind: 'raid.' + action, payload }).ok;

  dispatch = (slot: number, action: RaidCommandName, payload?: unknown) => {
    if (!this.#recorder || !this.#humans.has(slot)) return this.#apply(slot, action, payload);
    const runner = this.match.runners[slot]!;
    const { side, brake, retreat } = runner;
    const accepted = this.#apply(slot, action, payload);
    if (
      accepted &&
      (action !== 'move' ||
        side !== runner.side ||
        brake !== runner.brake ||
        retreat !== runner.retreat)
    )
      this.#recorder.order(this.match, slot, action, payload);
    return accepted;
  };

  step(guidedSlot?: number) {
    this.#recorder?.sampleAspect(this.match);
    if (guidedSlot === undefined && !this.match.training)
      driveRaidBots(this.match, this.#apply, this.#humans);
    this.match.step(guidedSlot);
  }
}
