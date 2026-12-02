import { longshotSkills } from '../raid/characters/longshot/skills.ts';
import { rollingShot } from '../raid/characters/longshot/tuning.ts';
import { usesSteering } from '../combat/skill-input.ts';
import { sweptEllipseContact } from '../combat/projectile-contact.ts';
import { aerialTravelFraction } from '../pawn/aerial-dash.ts';
import {
  moveSurvivor,
  SURVIVAL_MOVE_SPEED,
  SURVIVAL_TICK_RATE,
  type SurvivalPosition,
} from './field-movement.ts';

export const survivalSkills = ['q', 'w', 'e', 'r'] as const;
export const PRACTICE_RAIN_RADIUS = longshotSkills.w.attack.area.radius * 0.55;
export type SurvivalSkill = (typeof survivalSkills)[number];
type Attack = SurvivalSkill | 'basic';
export const practiceCooldownSeconds = { basic: 0.65, q: 4, w: 7, e: 6, r: 12 };
const dt = 1 / SURVIVAL_TICK_RATE;
const roll = longshotSkills.e;
const rain = longshotSkills.w.attack.pulse;
const rollDistanceScale = roll.range / (dt * SURVIVAL_MOVE_SPEED);
const volleyFrames: readonly number[] = rollingShot.volleyFrames;

export interface PracticeInput {
  move: SurvivalPosition;
  aim?: SurvivalPosition;
  target?: SurvivalPosition;
  jump: boolean;
  auto: boolean;
  shoot: boolean;
  skill?: SurvivalSkill;
  skillTarget?: number;
}

interface Shot {
  id: number;
  point: SurvivalPosition;
  direction: SurvivalPosition;
  remaining: number;
  speed: number;
  damage: number;
  pierce: boolean;
  hit: Set<number>;
}

const offset = (point: SurvivalPosition, direction: SurvivalPosition, distance: number) => ({
  x: point.x + direction.x * distance,
  z: point.z + direction.z * distance,
});
const squaredDistance = (a: SurvivalPosition, b: SurvivalPosition) =>
  (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

export class LongshotPractice {
  tick = 0;
  position = { x: 0, z: 0 };
  height = 0;
  verticalSpeed = 0;
  facing = { x: 0, z: 1 };
  cooldown = { basic: 0, q: 0, w: 0, e: 0, r: 0 };
  action?: { kind: Attack; tick: number };
  jumpTick = 0;
  readonly targets = [
    { x: 0, z: 6 },
    { x: 0, z: 10 },
    { x: 5, z: 6 },
    { x: -5, z: 7 },
    { x: 6, z: -4 },
    { x: -6, z: -5 },
    { x: 12, z: 2 },
  ].map((point) => ({ point, damage: 0, hitTick: -30 }));
  readonly shots: Shot[] = [];
  readonly descending: {
    from: SurvivalPosition;
    target: SurvivalPosition;
    height: number;
    tick: number;
  }[] = [];
  rain?: { point: SurvivalPosition; tick: number };
  roll?: { direction: SurvivalPosition; tick: number; startHeight: number };
  #nextShot = 0;
  #steering: SurvivalPosition = { x: 0, z: 1 };

  canTarget(index: number, range: number) {
    const point = this.targets[index]?.point;
    const distance = point && squaredDistance(this.position, point);
    return distance !== undefined && distance > 0 && distance <= range ** 2;
  }

  step(input: PracticeInput) {
    this.tick++;
    const moveSize = Math.hypot(input.move.x, input.move.z);
    if (moveSize > 0) this.#steering = { x: input.move.x / moveSize, z: input.move.z / moveSize };
    const nearest = this.targets.reduce((closest, target) =>
      squaredDistance(this.position, target.point) < squaredDistance(this.position, closest.point)
        ? target
        : closest,
    );
    const rule = input.skill && longshotSkills[input.skill];
    const targeting = rule && rule.kind === 'target';
    const designated =
      targeting && input.skillTarget !== undefined
        ? this.targets[input.skillTarget]?.point
        : undefined;
    const target = designated ?? input.target ?? nearest.point;
    const aim = (!targeting ? input.aim : undefined) ?? {
      x: target.x - this.position.x,
      z: target.z - this.position.z,
    };
    const aimSize = Math.hypot(aim.x, aim.z);
    const direction = aimSize > 0 ? { x: aim.x / aimSize, z: aim.z / aimSize } : this.facing;
    const validCast =
      !targeting ||
      (input.skillTarget !== undefined && this.canTarget(input.skillTarget, rule.range));
    if (input.skill && validCast && this.tick >= this.cooldown[input.skill]) {
      this.cast(input.skill, rule && usesSteering(rule) ? this.#steering : direction, input.target);
    } else if (
      this.tick >= this.cooldown.basic &&
      (!this.action || this.tick - this.action.tick >= 9) &&
      (input.shoot || (input.auto && squaredDistance(this.position, nearest.point) <= 14 ** 2))
    ) {
      this.cast('basic', direction);
    } else if (input.aim || input.target) this.facing = direction;
    else if ((!this.action || this.tick - this.action.tick >= 9) && (input.move.x || input.move.z))
      this.facing = input.move;

    const aerial = this.roll;
    if (aerial) {
      const age = this.tick - aerial.tick;
      const travelled = aerialTravelFraction(age);
      const nextTravel = aerialTravelFraction(age + 1);
      if (roll.airSteering && travelled < 1) aerial.direction = this.#steering;
      this.facing = aerial.direction;
      this.position = moveSurvivor(
        this.position,
        aerial.direction,
        rollDistanceScale * (nextTravel - travelled),
      );
      const progress = Math.min(1, (age + 1) / roll.travelTicks);
      const previousHeight = this.height;
      this.height = (1 - progress) * (aerial.startHeight + 4 * roll.aerialApexMetres * progress);
      this.verticalSpeed = (this.height - previousHeight) / dt;
      if (volleyFrames.includes(age)) {
        const target = moveSurvivor(
          this.position,
          aerial.direction,
          rollDistanceScale *
            (aerialTravelFraction(age + 1 + rollingShot.arrowFlightTicks) - nextTravel),
        );
        this.descending.push({
          from: this.position,
          target,
          height: 1 + this.height,
          tick: this.tick,
        });
      }
      if (progress === 1) {
        this.roll = undefined;
        this.verticalSpeed = 0;
      }
    } else {
      this.position = moveSurvivor(this.position, input.move);
      if (input.jump && this.height === 0) {
        this.verticalSpeed = 6.4;
        this.jumpTick = this.tick;
      }
      if (this.height > 0 || this.verticalSpeed > 0) {
        this.height = Math.max(0, this.height + this.verticalSpeed * dt);
        this.verticalSpeed = this.height > 0 ? this.verticalSpeed - 18 * dt : 0;
      }
    }
    for (const shot of this.descending) {
      if (this.tick - shot.tick === rollingShot.arrowFlightTicks)
        this.burst(shot.target, roll.attack.area.radius, 13);
    }
    while (
      this.descending.length &&
      this.tick - this.descending[0]!.tick >=
        rollingShot.arrowFlightTicks + rollingShot.plantedArrowTicks
    )
      this.descending.shift();

    if (this.rain) {
      const age = this.tick - this.rain.tick;
      if (age >= rain.intervalTicks * rain.count) this.rain = undefined;
      else if (age % rain.intervalTicks === 0)
        this.burst(this.rain.point, PRACTICE_RAIN_RADIUS, 16);
    }
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i]!;
      const travel = Math.min(shot.remaining, shot.speed * dt);
      const dx = shot.direction.x * travel;
      const dz = shot.direction.z * travel;
      const hits = this.targets
        .map(({ point }, index) => ({
          index,
          time: sweptEllipseContact(
            shot.point.x - point.x,
            shot.point.z - point.z,
            dx,
            dz,
            0.65,
            0.65,
          ),
        }))
        .filter(({ index, time }) => Number.isFinite(time) && !shot.hit.has(index))
        .sort((a, b) => a.time - b.time);
      for (const { index } of hits) {
        this.hit(index, shot.damage);
        shot.hit.add(index);
        if (!shot.pierce) break;
      }
      shot.point = offset(shot.point, shot.direction, travel);
      shot.remaining -= travel;
      if (shot.remaining <= 0 || (!shot.pierce && hits.length)) this.shots.splice(i, 1);
    }
  }

  private cast(kind: Attack, direction: SurvivalPosition, target?: SurvivalPosition) {
    this.facing = direction;
    this.action = { kind, tick: this.tick };
    this.cooldown[kind] = this.tick + Math.ceil(practiceCooldownSeconds[kind] * SURVIVAL_TICK_RATE);
    const yaw = Math.atan2(direction.x, direction.z);
    switch (kind) {
      case 'basic':
        this.launch(yaw, 14, 25, 8);
        break;
      case 'q':
      case 'r': {
        const { angles, reach, speed, pierces } = longshotSkills[kind].attack.flight;
        for (const angle of angles)
          this.launch(yaw + angle, reach, speed, kind === 'q' ? 10 : 56, pierces);
        break;
      }
      case 'w':
        this.rain = {
          point: offset(
            this.position,
            direction,
            target
              ? Math.min(longshotSkills.w.range, Math.sqrt(squaredDistance(this.position, target)))
              : 7,
          ),
          tick: this.tick,
        };
        break;
      case 'e':
        this.roll = { direction, tick: this.tick, startHeight: this.height };
        break;
    }
  }

  private launch(yaw: number, remaining: number, speed: number, damage: number, pierce = false) {
    this.shots.push({
      id: this.#nextShot++,
      point: this.position,
      direction: { x: Math.sin(yaw), z: Math.cos(yaw) },
      remaining,
      speed,
      damage,
      pierce,
      hit: new Set(),
    });
  }

  private burst(point: SurvivalPosition, radius: number, damage: number) {
    this.targets.forEach((target, index) => {
      if (squaredDistance(point, target.point) <= radius ** 2) this.hit(index, damage);
    });
  }

  private hit(index: number, damage: number) {
    const target = this.targets[index]!;
    target.damage += damage;
    target.hitTick = this.tick;
  }
}
