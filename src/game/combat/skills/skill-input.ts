import type { CombatPoint, CombatTarget } from '../combat-state.ts';
import type { ShotDirection } from '../projectiles/projectile-contact.ts';
import type { SkillInfo } from './skill-rule.ts';

export type SkillAimKind = 'pulse' | 'direction' | 'field' | 'leap' | 'target' | 'ward';

interface SkillInputRule {
  readonly kind: SkillAimKind;
  readonly steeringCast?: SteeringCastMode;
}
/**
 * A cast without aim. `true` takes the way the caster steers when pressed; `'forward'` takes the
 * way its front points (`CombatRead.forwardYaw`), which a mode can fix, such as up the road.
 */
export type SteeringCastMode = true | 'forward';

export function usesSteering(rule: SkillInputRule) {
  return rule.steeringCast !== undefined;
}

export function skillAimKind(rule: SkillInputRule): SkillAimKind {
  return usesSteering(rule) ? 'pulse' : rule.kind;
}

export type SkillInput = CombatPoint | CombatTarget | ShotDirection;
export function castInput(
  rule: SkillInfo,
  combatant: CombatPoint,
  input: SkillInput | undefined,
): { point: CombatPoint | null; target?: CombatTarget; direction?: ShotDirection } | null {
  if (usesSteering(rule)) return input === undefined ? { point: null } : null;
  switch (rule.kind) {
    case 'pulse':
      return input === undefined ? { point: null } : null;
    case 'direction': {
      if (!input || typeof input !== 'object' || !('dx' in input)) return null;
      return { point: { x: combatant.x + input.dx, z: combatant.z + input.dz }, direction: input };
    }
    case 'ward':
      return typeof input === 'number' ? { point: null, target: input } : null;
    case 'target':
      return typeof input === 'number' || typeof input === 'string'
        ? { point: null, target: input }
        : null;
    case 'leap':
    case 'field':
      return input && typeof input === 'object' && 'x' in input ? { point: input } : null;
  }
}
