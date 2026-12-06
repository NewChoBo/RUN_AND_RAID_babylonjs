import type { PawnPosition } from '../../pawn/pawn.ts';
import type { CombatTargetId } from '../combat-target.ts';

export interface FlightPoint extends PawnPosition {
  height: number;
}

export interface HomingFlight {
  readonly origin: FlightPoint;
  readonly speed: number;
  readonly advanceOnLaunch?: true;
}

interface HomingShot<Hero, Skill, Target> extends FlightPoint {
  readonly caster: number;
  readonly hero: Hero;
  readonly target: Target;
  readonly launchTick: number;
  readonly origin: Readonly<FlightPoint>;
  readonly previous: FlightPoint;
  readonly metersPerTick: number;
  readonly skill: Skill;
  impactTick: number | null;
}

export type HomingShotView<Hero, Skill, Target> = Readonly<
  Omit<HomingShot<Hero, Skill, Target>, 'previous'>
> & {
  readonly previous: Readonly<FlightPoint>;
};

function flightStep(
  shot: Readonly<FlightPoint> & { readonly metersPerTick: number },
  aim: FlightPoint,
  ticks: number,
) {
  const dx = aim.x - shot.x;
  const dz = aim.z - shot.z;
  const dh = aim.height - shot.height;
  const gap = Math.hypot(dx, dz, dh);
  const travel = shot.metersPerTick * ticks;
  if (gap <= travel) return { position: aim, arrived: true };
  const fraction = travel / gap;
  return {
    position: {
      x: shot.x + dx * fraction,
      z: shot.z + dz * fraction,
      height: shot.height + dh * fraction,
    },
    arrived: false,
  };
}

/** Project a render fraction without moving the authoritative projectile. */
export function projectHomingShot<Hero, Skill, Target>(
  shot: HomingShotView<Hero, Skill, Target>,
  subtick: number,
  aimPoint: (fraction: number) => FlightPoint | null,
): Readonly<FlightPoint> {
  const fraction = Math.max(0, Math.min(1, subtick));
  if (shot.impactTick !== null || !fraction) return shot;
  const aim = aimPoint(fraction);
  return aim ? flightStep(shot, aim, fraction).position : shot;
}

export class HomingShots<Hero, Skill, Target extends CombatTargetId> {
  #shots: HomingShot<Hero, Skill, Target>[] = [];
  readonly #delivery = new WeakMap<
    HomingShot<Hero, Skill, Target>,
    { readonly advanceOnLaunch?: true; readonly impact: (point: FlightPoint) => void }
  >();

  get shots(): readonly HomingShotView<Hero, Skill, Target>[] {
    return this.#shots;
  }

  launch(
    source: { readonly caster: number; readonly hero: Hero; readonly skill: Skill },
    target: Target,
    tick: number,
    tickRate: number,
    { origin, speed, advanceOnLaunch }: HomingFlight,
    impact: (point: FlightPoint) => void,
  ) {
    const shot: HomingShot<Hero, Skill, Target> = {
      ...origin,
      origin: { ...origin },
      previous: { ...origin },
      ...source,
      target,
      metersPerTick: speed / tickRate,
      launchTick: tick,
      impactTick: null,
    };
    this.#shots.push(shot);
    this.#delivery.set(shot, { advanceOnLaunch, impact });
  }

  loseTarget(slot: Target) {
    this.#shots = this.#shots.filter((shot) => shot.target !== slot || shot.impactTick !== null);
  }

  step(
    tick: number,
    aimPoint: (shot: HomingShotView<Hero, Skill, Target>, tick: number) => FlightPoint | null,
  ) {
    if (!this.#shots.length) return;
    this.#shots = this.#shots.filter((shot) => {
      if (shot.impactTick !== null) return false;
      const delivery = this.#delivery.get(shot)!;
      if (!delivery.advanceOnLaunch && shot.launchTick === tick) return true;
      const aim = aimPoint(shot, tick);
      if (!aim) return false;
      const { position, arrived } = flightStep(shot, aim, 1);
      shot.previous.x = shot.x;
      shot.previous.z = shot.z;
      shot.previous.height = shot.height;
      shot.x = position.x;
      shot.z = position.z;
      shot.height = position.height;
      if (arrived) {
        shot.impactTick = tick;
        delivery.impact(position);
      }
      return true;
    });
  }
}
