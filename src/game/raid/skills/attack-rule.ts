import type { FieldPulse, HitRule, ProjectileAttack } from '../../combat/attack-rule.ts';
import type { AttackArea, CircleArea } from './attack-area.ts';

export type {
  FieldEffect,
  FieldPulse,
  ForcedMotion as RaidForcedMotion,
  HitRule,
  ProjectileAttack,
  ProjectileContact,
  ProjectileProfile,
} from '../../combat/attack-rule.ts';

export interface AreaHit {
  readonly area: AttackArea;
  readonly hit: HitRule;
}
export interface DirectAttack {
  readonly kind: 'direct';
  readonly on: 'cast';
  readonly hit: HitRule;
  readonly splash?: AreaHit;
}
export interface DashStrike {
  readonly kind: 'direct';
  readonly on: 'dashEnd';
  readonly contactRange: number;
  readonly hit: HitRule;
}
export interface DashPathAttack {
  readonly kind: 'dashPath';
  readonly halfWidth: number;
  readonly hit: HitRule;
}
export type AreaTrigger = 'cast' | 'land' | 'spinPulse' | 'counter' | 'dashEnd';
export interface AreaAttack<T extends AreaTrigger = AreaTrigger> extends AreaHit {
  readonly kind: 'area';
  readonly on: T;
}
/** A designated target is locked at cast time. Other bodies cannot intercept this shot. */
export interface HomingAttack {
  readonly kind: 'homing';
  readonly speed: number;
  readonly hit: HitRule;
  readonly splash?: AreaHit;
  readonly windupTicks?: number;
}
export interface FieldAttack {
  readonly kind: 'field';
  readonly area: CircleArea;
  readonly hit?: HitRule;
  readonly hitDelay?: { readonly sinceRulesVersion: number; readonly ticks: number };
  readonly pulse?: FieldPulse;
}
export function fieldHitDelay(attack: FieldAttack, rulesVersion: number) {
  const delay = attack.hitDelay;
  return delay && rulesVersion >= delay.sinceRulesVersion ? delay.ticks : 0;
}
export interface NonAttacking {
  readonly kind: 'none';
  readonly area?: CircleArea;
}
export type SkillAttack =
  | NonAttacking
  | DirectAttack
  | DashStrike
  | DashPathAttack
  | AreaAttack
  | ProjectileAttack
  | HomingAttack
  | FieldAttack;
export const noAttack: NonAttacking = { kind: 'none' };

export function attackArea(attack: SkillAttack) {
  switch (attack.kind) {
    case 'area':
    case 'field':
    case 'none':
      return attack.area;
    case 'homing':
      return attack.splash?.area;
    case 'direct':
      return attack.on === 'cast' ? attack.splash?.area : undefined;
    default:
      return undefined;
  }
}
