import type { HeroCombat } from './heroes/hero-definition.ts';
import type { HomingAttack } from './skills/attack-rule.ts';
import { RAID_HZ } from './raid-rules.ts';
import type { RaidPoint, RaidRunner, RaidTarget, Skill } from './raid-view.ts';
import { raidRunnerHeight, raidRunnerPositionAfter } from './runner-motion.ts';
import { wagonContact } from './wagon.ts';

interface FlightPoint extends RaidPoint {
  height: number;
}

interface IceLance extends FlightPoint {
  readonly caster: number;
  readonly target: RaidTarget;
  readonly launchTick: number;
  readonly previous: FlightPoint;
  readonly metersPerTick: number;
  readonly attack: HomingAttack;
  readonly skill: Skill;
  impactTick: number | null;
}

export type RaidIceLance = Readonly<Omit<IceLance, 'attack' | 'skill' | 'previous'>> & {
  readonly previous: Readonly<FlightPoint>;
};

function aimPoint(
  shot: RaidIceLance,
  runners: readonly RaidRunner[],
  tick: number,
  subtick: number,
) {
  if (shot.target === 'wagon') return { ...wagonContact(shot, tick + subtick), height: 1.8 };
  const runner = runners[shot.target];
  if (!runner || runner.respawn) return null;
  return {
    ...raidRunnerPositionAfter(runner, subtick),
    height: raidRunnerHeight(runner, subtick) + 1,
  };
}

function flightStep(shot: RaidIceLance, aim: FlightPoint, ticks: number) {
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
export function raidIceLancePosition(
  shot: RaidIceLance,
  runners: readonly RaidRunner[],
  tick: number,
  subtick: number,
): Readonly<FlightPoint> {
  const fraction = Math.max(0, Math.min(1, subtick));
  if (shot.impactTick !== null || !fraction) return shot;
  const aim = aimPoint(shot, runners, tick, fraction);
  return aim ? flightStep(shot, aim, fraction).position : shot;
}

export class RaidIceLances {
  #shots: IceLance[] = [];

  get shots(): readonly RaidIceLance[] {
    return this.#shots;
  }

  launch(c: HeroCombat, target: RaidTarget, skill: Skill, attack: HomingAttack) {
    const start = { x: c.self.x, z: c.self.z, height: c.height(c.self) + 1 };
    this.#shots.push({
      ...start,
      previous: start,
      caster: c.self.slot,
      target,
      skill,
      attack,
      metersPerTick: attack.speed / RAID_HZ,
      launchTick: c.tick(),
      impactTick: null,
    });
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
        c.strike(shot.target, shot.attack.hit, shot.skill, true, position);
      }
      return true;
    });
  }
}
