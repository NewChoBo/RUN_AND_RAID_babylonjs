import { AIM_CONTROLS } from '#content/combat/aim-controls.ts';
import { t } from '#content/locales/locale.ts';
import { usesSteering } from '#game/combat/skills/skill-input.ts';
import { fieldSkills } from '#game/session/field-session.ts';
import type { Skill } from '#game/combat/combat-state.ts';
import type { HeroPractice } from '#game/survivors/hero-practice.ts';
import { survivalFieldDirection } from '#presentation/survivors/survival-camera.ts';
import type { SurvivalStage } from '../../platform/browser/rendering/survivors/survival-view.ts';
import type { AimFeedback, AimInput } from '../combat/aim/aim-pad.ts';

/**
 * What a skill would do if it were cast with this aim input now. A cursor is resolved on the
 * stage on screen; without a stage only a direction can be aimed.
 */
export function inspectSurvivalAim(
  practice: HeroPractice,
  stage: SurvivalStage | undefined,
  slot: Skill,
  input: AimInput,
  /** A direction on the screen as one on the ground, for the camera the field is seen with. */
  direction: (right: number, up: number) => { x: number; z: number } = survivalFieldDirection,
): AimFeedback {
  const rule = practice.definition.skills[slot];
  const origin = practice.position;
  // The slot finds where the caster is drawn, so the point under the cursor stays under it.
  const caster = { ...origin, slot: practice.playerSlot };
  const range = practice.skillRange(slot);
  const cursor = 'clientX' in input ? input : undefined;
  const placement =
    cursor && (rule.kind === 'field' || rule.kind === 'leap')
      ? stage?.placement(cursor, caster, range)
      : undefined;
  const aimed = 'dx' in input && (input.dx || input.dz) ? direction(input.dx, input.dz) : undefined;
  const targeted = rule.kind === 'target' || rule.kind === 'ward';
  const picked =
    cursor && targeted
      ? stage?.pickTarget(
          cursor,
          AIM_CONTROLS.targetRadiusPx,
          (index) => practice.previewSkill(slot, null, index).status === 'ready',
        )
      : undefined;
  const target = typeof picked === 'number' ? picked : undefined;
  const ground = aimed
    ? { x: origin.x + aimed.x * range, z: origin.z + aimed.z * range }
    : rule.kind === 'direction' && cursor
      ? stage?.aimAt(cursor, caster)
      : placement?.point;
  const preview = practice.previewSkill(slot, ground ?? null, target);
  return {
    ...preview,
    targetLabel:
      target === 0
        ? t('raid', practice.hero)
        : target === undefined
          ? undefined
          : t('raid', 'survivalSlime'),
    limitedCursor: placement?.limitedCursor,
  };
}

/** Capture a single skill press against the picture the player is aiming at. */
export function crosshairSkillOrder(practice: HeroPractice, stage: SurvivalStage, slot: Skill) {
  const skill = fieldSkills[slot];
  const rule = practice.match.skillRule(practice.playerSlot, slot);
  if (rule.kind === 'pulse' && !usesSteering(rule)) return { skill };
  const aim = stage.crosshair(
    { ...practice.position, slot: practice.playerSlot },
    practice.skillRange(slot),
  );
  if (!aim) return;
  if (rule.kind === 'target' || rule.kind === 'ward') {
    // Looking down at one's feet explicitly selects self for skills that allow it.
    const target = aim.target ?? (aim.atFeet ? practice.playerSlot : undefined);
    if (target !== undefined && practice.previewSkill(slot, null, target).status === 'ready')
      return { skill, index: target };
    return;
  }
  if (rule.kind === 'direction' || usesSteering(rule))
    return {
      skill,
      direction: { dx: Math.sin(aim.facing), dz: Math.cos(aim.facing), slope: aim.slope },
    };
  if (practice.previewSkill(slot, aim.point).status === 'ready')
    return { skill, target: aim.point };
}
