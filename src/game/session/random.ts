/**
 * A repeatable random source for match rules. The same seed gives the same numbers, so a replay
 * spawns the same enemies in the same places. Never use Math.random in a simulation.
 */
export class SeededRandom {
  #state: number;
  constructor(seed: number) {
    this.#state = seed >>> 0 || 0x9e3779b9;
  }
  /** A number in [0, 1). */
  next() {
    // mulberry32
    let t = (this.#state = (this.#state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** A number in [min, max). */
  range(min: number, max: number) {
    return min + (max - min) * this.next();
  }
  /** One of `items`. */
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)]!;
  }
  /** Where the source is, to save it and carry on later. */
  get state() {
    return this.#state;
  }
}
