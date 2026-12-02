import type { PawnPosition } from '../pawn/pawn.ts';
import type { HomingAttack } from './attack-rule.ts';
import type { CombatTargetId } from './combat-target.ts';

export interface FlightPoint extends PawnPosition {
  height: number;
}

interface HomingShot<Hero, Skill, Target> extends FlightPoint {
  readonly caster: number;
  readonly hero: Hero;
  readonly target: Target;
  readonly launchTick: number;
  readonly previous: FlightPoint;
  readonly metersPerTick: number;
  readonly attack: HomingAttack;
  readonly skill: Skill;
  impactTick: number | null;
}

export type HomingShotView<Hero, Skill, Target> = Readonly<
  Omit<HomingShot<Hero, Skill, Target>, 'attack' | 'previous'>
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
  readonly #contacts = new WeakMap<HomingShot<Hero, Skill, Target>, (point: FlightPoint) => void>();

  get shots(): readonly HomingShotView<Hero, Skill, Target>[] {
    return this.#shots;
  }

  launch(
    caster: number,
    hero: Hero,
    origin: FlightPoint,
    tick: number,
    tickRate: number,
    target: Target,
    skill: Skill,
    attack: HomingAttack,
    onImpact?: (point: FlightPoint) => void,
  ) {
    const shot: HomingShot<Hero, Skill, Target> = {
      ...origin,
      previous: { ...origin },
      caster,
      hero,
      target,
      skill,
      attack,
      metersPerTick: attack.speed / tickRate,
      launchTick: tick,
      impactTick: null,
    };
    this.#shots.push(shot);
    if (onImpact) this.#contacts.set(shot, onImpact);
  }

  loseTarget(slot: Target) {
    this.#shots = this.#shots.filter((shot) => shot.target !== slot || shot.impactTick !== null);
  }

  step(
    tick: number,
    aimPoint: (shot: HomingShotView<Hero, Skill, Target>, tick: number) => FlightPoint | null,
    impact: (
      shot: HomingShotView<Hero, Skill, Target>,
      point: FlightPoint,
      attack: HomingAttack,
    ) => void,
  ) {
    if (!this.#shots.length) return;
    this.#shots = this.#shots.filter((shot) => {
      if (shot.impactTick !== null) return false;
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
        this.#contacts.get(shot)?.(position);
        impact(shot, position, shot.attack);
      }
      return true;
    });
  }
}
