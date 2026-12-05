import { AIM_CONTROLS } from '#content/combat/aim-controls.ts';
import { t } from '#content/locales/locale.ts';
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
  const direction =
    'dx' in input && (input.dx || input.dz)
      ? survivalFieldDirection(input.dx, input.dz)
      : undefined;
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
  const ground = direction
    ? { x: origin.x + direction.x * range, z: origin.z + direction.z * range }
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
