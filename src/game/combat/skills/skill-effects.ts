import type { HeroCombat } from '../../heroes/hero-definition.ts';
import type {
  EnemyTargetSkill,
  GroundSkill,
  InstantSkill,
  ProjectileSkill,
  SkillBehavior,
  SkillCast,
} from './skill-rule.ts';
import { casterCircle, fieldCircle, type CircleArea } from '../attack-area.ts';
import { authoredTicksAtRate, secondsToTicks } from '../../session/tick-time.ts';
import type {
  AreaHit,
  AreaAttack,
  FieldPulse,
  FieldAttack,
  HitRule,
  ProjectileProfile,
} from '../attack-rule.ts';

/**
 * An area hit around the caster. With `windupSeconds` it gathers for that long first and strikes
 * around wherever the caster stands by then.
 */
export function sweep(
  hit: HitRule,
  area: CircleArea = casterCircle,
  windupSeconds?: number,
): InstantSkill & SkillBehavior<unknown, 'pulse'> {
  return {
    kind: 'pulse',
    attack: { kind: 'area', on: 'cast', area, hit, ...(windupSeconds && { windupSeconds }) },
    apply(combat, cast) {
      combat.record(cast.skill, combat.self, 'ground');
    },
  };
}
export function field(
  hit: HitRule = { powerScale: 3 },
  pulse?: FieldPulse,
  area: CircleArea = fieldCircle,
): GroundSkill<FieldAttack> & SkillBehavior<unknown, 'field'> {
  return {
    kind: 'field',
    range: 15,
    attack: { kind: 'field', area, hit, pulse },
    apply(combat, cast) {
      combat.record(cast.skill, cast.point, 'ground');
    },
  };
}
export function bolt(
  hit: HitRule,
  options: {
    range?: number;
    splash?: AreaHit;
    onCast?: (combat: HeroCombat, cast: SkillCast<'target'>) => void;
  } = {},
): EnemyTargetSkill & SkillBehavior<unknown, 'target'> {
  return {
    kind: 'target',
    range: options.range ?? 16,
    attack: { kind: 'direct', on: 'cast', hit, splash: options.splash },
    apply(combat, cast) {
      combat.record(cast.skill, cast.point);
      options.onCast?.(combat, cast);
    },
  };
}
export function projectile(
  flight: ProjectileProfile,
  hit: HitRule,
  windupTicks?: number,
): ProjectileSkill {
  return { kind: 'direction', attack: { kind: 'projectile', flight, hit, windupTicks } };
}
export function spin(
  ticks: number,
  attack: AreaAttack<'spinPulse'>,
  options?: { cancelOnRetap?: true; locksJump?: true },
): InstantSkill & SkillBehavior<unknown, 'pulse'> {
  return {
    kind: 'pulse',
    attack,
    apply(combat, cast) {
      const cue = combat.record(cast.skill, combat.self);
      const duration = authoredTicksAtRate(ticks, combat.tickRate);
      combat.self.spin = {
        skill: cast.skill,
        remaining: duration,
        duration,
        interval: secondsToTicks(0.5, combat.tickRate),
        radius: cast.radius,
        ...(options?.locksJump && { locksJump: true }),
        cancelCue: options?.cancelOnRetap ? cue : undefined,
      };
      if (combat.controlImmune()) combat.self.slows.length = 0;
    },
  };
}
