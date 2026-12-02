import { raidActionFacing, raidActiveAction } from '../raid/movement/raid-facing.ts';
import { loadRaidHeroes, raidHeroDefinition } from '../raid/heroes/hero-catalog.ts';
import { RaidMatch, raidRunnerHeight, type RaidHero } from '../raid/raid-match.ts';
import type { Skill } from '../raid/raid-view.ts';
import { usesSteering } from '../combat/skill-input.ts';
import { boundSurvivalPoint, moveSurvivor, type SurvivalPosition } from './field-movement.ts';

export const survivalSkills = ['q', 'w', 'e', 'r'] as const;
export type SurvivalSkill = (typeof survivalSkills)[number];

interface PracticeInput {
  move: SurvivalPosition;
  aim?: SurvivalPosition;
  target?: SurvivalPosition;
  jump: boolean | 'hold' | 'release';
  auto: boolean;
  shoot: boolean;
  skill?: SurvivalSkill;
  skillTarget?: number;
}

const terrain = {
  bound: boundSurvivalPoint,
  move: (point: SurvivalPosition, yaw: number, magnitude: number, tickRate: number) =>
    moveSurvivor(point, { x: Math.sin(yaw), z: Math.cos(yaw) }, magnitude, tickRate),
};
const targets = [
  { x: 0, z: 2.25 },
  { x: 0, z: 6 },
  { x: 5, z: 6 },
  { x: -5, z: 7 },
  { x: 6, z: -4 },
  { x: -6, z: -5 },
  { x: 12, z: 2 },
];

export async function createHeroPractice(hero: RaidHero) {
  await loadRaidHeroes([hero, 'rend']);
  return new HeroPractice(hero);
}

export class HeroPractice {
  readonly match: RaidMatch;
  readonly definition;
  damage = 0;
  jumpTick = 0;

  constructor(hero: RaidHero) {
    this.definition = raidHeroDefinition(hero);
    this.match = RaidMatch.combatPractice(hero, terrain, targets);
  }

  get runner() {
    return this.match.runners[0]!;
  }
  get hero() {
    return this.runner.hero;
  }
  get position() {
    const { x, z } = this.runner;
    return { x, z };
  }
  get height() {
    return raidRunnerHeight(this.runner);
  }
  get tick() {
    return this.match.tick;
  }
  get action() {
    return raidActiveAction(this.match.actions, 0, this.tick);
  }
  get facing() {
    return raidActionFacing(this.runner, this.action) ?? this.runner.yaw;
  }

  step(input: PracticeInput) {
    const { x, z } = input.move;
    const magnitude = Math.min(1, Math.hypot(x, z));
    this.match.move(0, magnitude, 0, magnitude ? Math.atan2(x, z) : this.runner.yaw);
    if (input.jump === 'release') this.match.jump(0, false);
    else if (input.jump && this.match.jump(0, input.jump === 'hold' ? true : undefined))
      this.jumpTick = this.tick;
    if (input.skill) {
      const slot = survivalSkills.indexOf(input.skill) as Skill;
      const rule = this.definition.skills[slot];
      const point = input.target;
      if (rule.kind === 'pulse' || usesSteering(rule)) this.match.cast(0, slot);
      else if (rule.kind === 'target' || rule.kind === 'ward') {
        if (input.skillTarget !== undefined) this.match.cast(0, slot, input.skillTarget);
      } else if (point) {
        this.match.cast(
          0,
          slot,
          rule.kind === 'direction'
            ? { dx: point.x - this.runner.x, dz: point.z - this.runner.z }
            : point,
        );
      }
    }
    const aim =
      input.aim ??
      (input.target && {
        x: input.target.x - this.runner.x,
        z: input.target.z - this.runner.z,
      });
    const yaw = input.shoot && aim ? Math.atan2(aim.x, aim.z) : undefined;
    this.match.step(input.auto || input.shoot ? 0 : -1, yaw);
    for (const change of this.match.healthChanges)
      if (change.tick === this.tick && change.target !== 0 && change.amount < 0)
        this.damage -= change.amount;
  }
}
