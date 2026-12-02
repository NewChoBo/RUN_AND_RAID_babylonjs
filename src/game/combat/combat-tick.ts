interface CombatPhases<Sample, Input> {
  prepare(): Sample;
  move(sample: Sample): void;
  act(sample: Sample, input: Input): void;
  beforeContacts(input: Input): void;
  projectiles(sample: Sample): void;
  homingShots(): void;
  fields(): void;
  releaseWindups(afterHits: boolean): void;
  resolveHits(): void;
  finish(): void;
}

/** Fixed-tick combat order. The host provides the world, participants and damage policy. */
export class CombatTick<Sample, Input> {
  #tick = 0;
  readonly #phases: CombatPhases<Sample, Input>;

  constructor(phases: CombatPhases<Sample, Input>) {
    this.#phases = phases;
  }

  get tick() {
    return this.#tick;
  }

  step(input: Input) {
    this.#tick++;
    const phases = this.#phases;
    const sample = phases.prepare();
    phases.move(sample);
    phases.act(sample, input);
    phases.beforeContacts(input);
    phases.projectiles(sample);
    phases.homingShots();
    phases.fields();
    phases.releaseWindups(false);
    phases.resolveHits();
    // Charged projectiles launch from the post-hit position and first move on the next tick.
    phases.releaseWindups(true);
    phases.finish();
  }
}
