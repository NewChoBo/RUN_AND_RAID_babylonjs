import type { PawnPosition } from '../../pawn/pawn.ts';
import type { CombatTargetId } from '../combat-target.ts';
import {
  HomingShots,
  type FlightPoint,
  type HomingFlight,
  type HomingShotView,
} from '../projectiles/homing-shots.ts';

/** How an already selected target receives the hit. A straight projectile uses world collision. */
export type TargetedDelivery =
  | { readonly kind: 'instant'; readonly contact?: PawnPosition }
  | { readonly kind: 'timed'; readonly ticks: number; readonly origin: PawnPosition }
  | ({ readonly kind: 'homing' } & HomingFlight);

export type TargetImpact = (point?: PawnPosition & { readonly height?: number }) => void;
type AimPoint = (caster: number, target: CombatTargetId, from: PawnPosition) => PawnPosition | null;
export type TrackTarget = (point: PawnPosition | null, tick: number) => void;
type TimedRound = {
  readonly target: CombatTargetId;
  readonly origin: PawnPosition;
  readonly impactTick: number;
  readonly impact: TargetImpact;
  readonly track?: TrackTarget;
};

export class TargetedAttacks<Hero, Skill> {
  readonly #homing = new HomingShots<Hero, Skill, CombatTargetId>();
  readonly #timed = new Map<number, TimedRound[]>();
  readonly #aimTimed: AimPoint;

  constructor(aimTimed: AimPoint) {
    this.#aimTimed = aimTimed;
  }

  get homingShots() {
    return this.#homing.shots;
  }

  deliver(
    source: { readonly caster: number; readonly hero: Hero; readonly skill: Skill },
    target: CombatTargetId,
    tick: number,
    tickRate: number,
    delivery: TargetedDelivery,
    impact: TargetImpact,
    track?: TrackTarget,
  ) {
    switch (delivery.kind) {
      case 'instant':
        impact(delivery.contact);
        return;
      case 'homing':
        this.#homing.launch(source, target, tick, tickRate, delivery, impact);
        return;
      case 'timed': {
        const pending = this.#timed.get(source.caster) ?? [];
        pending.push({
          target,
          origin: delivery.origin,
          impactTick: tick + delivery.ticks,
          impact,
          track,
        });
        this.#timed.set(source.caster, pending);
      }
    }
  }

  loseTarget(target: CombatTargetId) {
    this.#homing.loseTarget(target);
  }

  advanceHoming(
    tick: number,
    aim: (shot: HomingShotView<Hero, Skill, CombatTargetId>, tick: number) => FlightPoint | null,
  ) {
    this.#homing.step(tick, aim);
  }

  /** Timed rounds keep the firing owner's position in the contact phase, even after knockout. */
  advanceTimed(caster: number, tick: number) {
    const pending = this.#timed.get(caster);
    if (!pending) return;
    let kept = 0;
    for (const round of pending) {
      const point = this.#aimTimed(caster, round.target, round.origin);
      round.track?.(point, tick);
      if (!point) continue;
      if (tick >= round.impactTick) round.impact({ x: point.x, z: point.z });
      else pending[kept++] = round;
    }
    pending.length = kept;
    if (!kept) this.#timed.delete(caster);
  }
}
