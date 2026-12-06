import type { Skill } from '../combat-state.ts';
import type { CombatRead } from '../../heroes/hero-definition.ts';
import { areaRadius } from '../attack-area.ts';
import { attackArea } from '../attack-rule.ts';
import type { SkillInfo } from './skill-rule.ts';

export interface SkillRange {
  /** Maximum input or travel distance, and horizontal impact radius, in metres. */
  readonly range: number;
  readonly radius: number;
  readonly areaCenter?: 'volleyImpact' | 'deployment';
}

export function measureSkill(rule: SkillInfo, combat: CombatRead, slot: Skill): SkillRange {
  const { attack } = rule;
  const area = attackArea(attack);
  const recast = rule.kind === 'pulse' && rule.recastDuringDash && combat.self.dash?.skill === slot;
  const hidden =
    attack.kind === 'area' && (attack.on === 'counter' || (attack.on === 'dashEnd' && !recast));
  const radius = area && !hidden ? areaRadius(area, combat) : 0;
  if (attack.kind === 'projectile')
    return {
      range: attack.flight.reach,
      radius: attack.splashRadius ?? radius,
    };
  const areaCenter = attack.kind === 'none' ? attack.areaCenter : undefined;
  return {
    range: !recast && 'range' in rule ? (rule.range ?? radius) : areaCenter ? 0 : radius,
    radius,
    ...(areaCenter && { areaCenter }),
  };
}
