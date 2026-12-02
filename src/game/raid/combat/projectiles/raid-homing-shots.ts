import type { HeroCombat } from '../../../heroes/hero-definition.ts';
import type { RaidHero } from '../../heroes/hero-id.ts';
import type { HomingAttack } from '../../../combat/attack-rule.ts';
import { areaRadius, areaTargets } from '../../../combat/attack-area.ts';
import { RAID_HZ } from '../../raid-rules.ts';
import type { RaidPoint, RaidRunner, RaidTarget, Skill } from '../../raid-view.ts';
import { raidRunnerHeight, raidRunnerPositionAfter } from '../../movement/runner-motion.ts';
import { wagonTarget } from '../../arena/wagon.ts';

interface FlightPoint extends RaidPoint {
  height: number;
}

interface HomingShot extends FlightPoint {
  readonly caster: number;
  readonly hero: RaidHero;
  readonly target: RaidTarget;
  readonly launchTick: number;
  readonly previous: FlightPoint;
  readonly metersPerTick: number;
  readonly attack: HomingAttack;
  readonly skill: Skill;
  impactTick: number | null;
}

export type RaidHomingShot = Readonly<Omit<HomingShot, 'attack' | 'previous'>> & {
  readonly previous: Readonly<FlightPoint>;
};

function aimPoint(
  shot: RaidHomingShot,
  runners: readonly RaidRunner[],
  tick: number,
  subtick: number,
) {
  if (shot.target === wagonTarget.id) {
    const at = tick + subtick;
    return { ...wagonTarget.aimPoint(shot, at), height: wagonTarget.aimHeight(at) };
  }
  const runner = runners[shot.target];
  if (!runner || runner.respawn) return null;
  return {
    ...raidRunnerPositionAfter(runner, subtick),
    height: raidRunnerHeight(runner, subtick) + 1,
  };
}

function flightStep(shot: RaidHomingShot, aim: FlightPoint, ticks: number) {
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

/** Project only the current render fraction. The simulation owns contact and its terminal pose. */
export function raidHomingShotPosition(
  shot: RaidHomingShot,
  runners: readonly RaidRunner[],
  tick: number,
  subtick: number,
): Readonly<FlightPoint> {
  const fraction = Math.max(0, Math.min(1, subtick));
  if (shot.impactTick !== null || !fraction) return shot;
  const aim = aimPoint(shot, runners, tick, fraction);
  return aim ? flightStep(shot, aim, fraction).position : shot;
}

export class RaidHomingShots {
  #shots: HomingShot[] = [];
  readonly #contacts = new WeakMap<HomingShot, (point: FlightPoint) => void>();

  get shots(): readonly RaidHomingShot[] {
    return this.#shots;
  }

  launch(
    c: HeroCombat,
    target: RaidTarget,
    skill: Skill,
    attack: HomingAttack,
    onImpact?: (point: FlightPoint) => void,
  ) {
    const start = { x: c.self.x, z: c.self.z, height: c.height(c.self) + 1 };
    const shot: HomingShot = {
      ...start,
      previous: start,
      caster: c.self.slot,
      hero: c.self.hero,
      target,
      skill,
      attack,
      metersPerTick: attack.speed / RAID_HZ,
      launchTick: c.tick(),
      impactTick: null,
    };
    this.#shots.push(shot);
    if (onImpact) this.#contacts.set(shot, onImpact);
  }

  loseTarget(slot: number) {
    this.#shots = this.#shots.filter((shot) => shot.target !== slot || shot.impactTick !== null);
  }

  step(contexts: readonly HeroCombat[], runners: readonly RaidRunner[], tick: number) {
    if (!this.#shots.length) return;
    this.#shots = this.#shots.filter((shot) => {
      if (shot.impactTick !== null) return false;
      const c = contexts[shot.caster]!;
      const aim = aimPoint(shot, runners, tick, 0);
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
        c.strike(shot.target, shot.attack.hit, shot.skill, true, position);
        const splash = shot.attack.splash;
        if (splash)
          for (const id of areaTargets(c, splash.area, position, areaRadius(splash.area, c)))
            if (id !== shot.target) c.strike(id, splash.hit, shot.skill);
      }
      return true;
    });
  }
}
