import { usesSteering } from '#game/combat/skills/skill-input.ts';
import { fieldSkills } from '#game/session/field-session.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import type { FieldReticle, SkillAimSource } from '../combat/aim/field-reticle.ts';

/** Capture a single skill press against the picture the player is aiming at. */
export function crosshairSkillOrder(practice: SkillAimSource, stage: FieldReticle, slot: Skill) {
  const skill = fieldSkills[slot];
  const rule = practice.skillRule(slot);
  if (rule.kind === 'pulse' && !usesSteering(rule)) return { skill };
  const aim = stage.crosshair(
    { ...practice.position, height: practice.height, slot: practice.playerSlot },
    practice.skillRange(slot),
  );
  if (!aim) return;
  const direction = {
    dx: Math.sin(aim.facing),
    dz: Math.cos(aim.facing),
    slope: aim.slope,
    at: aim.at,
  };
  if (rule.kind === 'target' || rule.kind === 'ward') {
    if (aim.target !== undefined && aim.muzzleBlocked) return;
    // Looking down at one's feet explicitly selects self for skills that allow it.
    const target = aim.target ?? (aim.atFeet ? practice.playerSlot : undefined);
    if (target !== undefined && practice.previewSkill(slot, null, target).status === 'ready')
      return { skill, index: target, direction };
    return;
  }
  if (rule.kind === 'direction' || usesSteering(rule)) return { skill, direction };
  if (practice.previewSkill(slot, aim.point).status === 'ready')
    return { skill, target: aim.point, direction };
}
