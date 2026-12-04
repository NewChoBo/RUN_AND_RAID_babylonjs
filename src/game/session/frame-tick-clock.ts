import { FixedTickStepper } from './fixed-tick-stepper.ts';

/**
 * The clock of a locally stepped session. The host passes the time of each rendered frame, and
 * the clock answers how long the frame took and how many whole ticks fit in it.
 */
export class FrameTickClock {
  #ticks = new FixedTickStepper();
  #previous: number | undefined;

  /**
   * Time the next frame from `now`. Without `now` the next frame takes no time, which is what a
   * loop wants after a pause.
   */
  restart(now?: number) {
    this.#previous = now;
  }

  /** Milliseconds since the previous frame, without counting this as a frame. */
  sincePrevious(now: number) {
    return now - (this.#previous ?? now);
  }

  /** Milliseconds the frame at `now` took. */
  frame(now: number) {
    const elapsed = this.sincePrevious(now);
    this.#previous = now;
    return elapsed;
  }

  /** Drop the part of a tick carried over from earlier frames. */
  resetTicks() {
    this.#ticks.reset();
  }

  /**
   * Run the whole ticks that fit in `seconds`, while `canStep` allows.
   * @returns The fraction of the way to the next tick, for interpolation.
   */
  advance(seconds: number, tickRate: number, canStep: () => boolean, step: () => void) {
    return this.#ticks.advance(seconds * tickRate, canStep, step);
  }
}
