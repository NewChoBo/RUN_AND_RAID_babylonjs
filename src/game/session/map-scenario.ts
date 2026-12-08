export type MapCondition =
  | { kind: 'start' }
  | { kind: 'elapsed'; seconds: number }
  | { kind: 'region'; x: number; z: number; radius: number };

export type MapAction =
  { kind: 'message'; text: string } | { kind: 'score'; points: number } | { kind: 'win' | 'lose' };

export interface MapEvent {
  readonly id: string;
  readonly when: MapCondition;
  readonly action: MapAction;
}

export interface MapScenario {
  /** Zero disables the corresponding end condition. */
  readonly target: number;
  readonly limit: number;
  readonly events: readonly MapEvent[];
}

/** Conditions run once, in authored order. Reaching the goal on the deadline counts. */
export class MapScenarioRun {
  score = 0;
  message = '';
  outcome: 'win' | 'lose' | undefined;
  remaining: number;
  readonly #fired = new Set<string>();

  readonly scenario: MapScenario;
  readonly tickRate: number;
  constructor(scenario: MapScenario, tickRate: number) {
    this.scenario = scenario;
    this.tickRate = tickRate;
    this.remaining = scenario.limit;
  }

  step(tick: number, position: { x: number; z: number }) {
    if (this.outcome) return;
    const { target, limit, events } = this.scenario;
    this.remaining = Math.max(0, limit - Math.floor(tick / this.tickRate));
    for (const { id, when, action } of events) {
      if (this.#fired.has(id)) continue;
      if (when.kind === 'elapsed' && tick < when.seconds * this.tickRate) continue;
      if (
        when.kind === 'region' &&
        Math.hypot(position.x - when.x, position.z - when.z) > when.radius
      )
        continue;
      this.#fired.add(id);
      switch (action.kind) {
        case 'message':
          this.message = action.text;
          break;
        case 'score':
          this.score += action.points;
          if (target && this.score >= target) this.outcome = 'win';
          break;
        default:
          this.outcome = action.kind;
      }
      if (this.outcome) return;
    }
    if (limit && !this.remaining) this.outcome = 'lose';
  }
}
