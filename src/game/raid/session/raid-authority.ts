import { millisecondsToTicks, ticksToMilliseconds } from '../../session/tick-time.ts';
import { RAID_FRAME_BATCH_LIMIT, type RaidFrames, type RaidRound } from './raid-round.ts';

/** The caller supplies monotonic time and the authenticated participant from its transport. */
export class RaidAuthority {
  readonly #round: RaidRound;
  readonly #departed = new Set<number>();
  #startsAt: number;
  #paused = false;

  constructor(round: RaidRound, startsAt: number) {
    this.#round = round;
    this.#startsAt = startsAt;
  }

  get startsAt() {
    return this.#startsAt;
  }

  get lastTickAt() {
    const { tick, tickRate } = this.#round.match;
    return this.#startsAt + ticksToMilliseconds(tick, tickRate);
  }

  enqueue(participant: number, input: unknown, now: number) {
    return (
      !this.#paused &&
      !this.#round.match.result &&
      !this.#departed.has(participant) &&
      this.#round.enqueue(participant, input, now < this.#startsAt)
    );
  }

  setPaused(paused: boolean, now: number) {
    if (paused === this.#paused || this.#round.match.result) return false;
    this.#paused = paused;
    if (paused) this.#round.releaseControls();
    else {
      // Time spent paused never creates simulation debt.
      const { tick, tickRate } = this.#round.match;
      this.#startsAt = now - ticksToMilliseconds(tick, tickRate);
    }
    return true;
  }

  setDeparted(participants: readonly number[]) {
    const newlyDeparted = participants.filter((participant) => !this.#departed.has(participant));
    this.#departed.clear();
    for (const participant of participants) this.#departed.add(participant);
    if (newlyDeparted.length) this.#round.releaseControls(this.#paused ? undefined : newlyDeparted);
  }

  advance(now: number): RaidFrames[] {
    const { match } = this.#round;
    const batches: RaidFrames[] = [];
    if (this.#paused || match.result) return batches;
    const due = Math.floor(millisecondsToTicks(now - this.#startsAt, match.tickRate)) - match.tick;
    let ticks = Math.min(due, match.tickRate * 2);
    while (ticks > 0 && !match.result) {
      const count = Math.min(RAID_FRAME_BATCH_LIMIT, ticks);
      const batch = this.#round.advance(count);
      if (!batch.frames.length) break;
      batches.push(batch);
      ticks -= count;
    }
    return batches;
  }
}
