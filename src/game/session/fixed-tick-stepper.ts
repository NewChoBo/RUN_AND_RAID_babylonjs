/** Consume host-supplied elapsed time in whole simulation ticks. */
export class FixedTickStepper {
  #pendingTicks = 0;

  reset() {
    this.#pendingTicks = 0;
  }

  advance(elapsedTicks: number, canStep: () => boolean, step: () => void) {
    this.#pendingTicks += elapsedTicks;
    while (this.#pendingTicks >= 1 && canStep()) {
      this.#pendingTicks--;
      step();
    }
    return this.#pendingTicks;
  }
}
