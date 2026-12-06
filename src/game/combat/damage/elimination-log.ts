export interface EliminationEvent<Participant = number> {
  readonly tick: number;
  readonly attacker: Participant | null;
  readonly victim: Participant;
  readonly assists: readonly Participant[];
}

/** Records confirmed eliminations in simulation order for one match. */
export class EliminationLog<Participant = number> {
  readonly #events: EliminationEvent<Participant>[] = [];
  readonly #retentionTicks: number;

  constructor(retentionTicks: number) {
    this.#retentionTicks = retentionTicks;
  }

  get events(): readonly EliminationEvent<Participant>[] {
    return this.#events;
  }

  record(event: EliminationEvent<Participant>) {
    this.#events.push(event);
  }

  prune(tick: number) {
    while (this.#events.length && tick - this.#events[0]!.tick >= this.#retentionTicks)
      this.#events.shift();
  }
}
