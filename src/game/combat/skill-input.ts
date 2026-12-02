export type SkillAimKind = 'pulse' | 'direction' | 'field' | 'leap' | 'target' | 'ward';

interface SkillInputRule {
  readonly kind: SkillAimKind;
  readonly steeringCast?: true;
}

export function usesSteering(rule: SkillInputRule) {
  return rule.steeringCast === true;
}

export function skillAimKind(rule: SkillInputRule): SkillAimKind {
  return usesSteering(rule) ? 'pulse' : rule.kind;
}
