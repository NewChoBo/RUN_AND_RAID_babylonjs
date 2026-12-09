/** Health regained by a combatant that has gone a while without taking damage. */
export interface RestRecovery {
  /** Seconds without taking damage before recovery starts. */
  readonly afterSeconds: number;
  /** Share of the combatant's full health regained each second after that, in percent. */
  readonly percentPerSecond: number;
}
