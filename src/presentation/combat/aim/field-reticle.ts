import type { CombatPoint } from '#game/combat/combat-state.ts';
import type { AimedPoint } from '#game/combat/projectiles/projectile-contact.ts';
import type { FieldSession } from '#game/session/field-session.ts';

export type SkillAimSource = Pick<
  FieldSession,
  'playerSlot' | 'position' | 'height' | 'skillRule' | 'skillRange' | 'previewSkill'
>;

export type ReticleCaster = CombatPoint & { readonly slot: number; readonly height?: number };

/** What the last presented frame puts under its screen centre, in simulation coordinates. */
export interface FieldReticle {
  crosshair(
    caster: ReticleCaster,
    range: number,
  ):
    | {
        point: CombatPoint;
        target?: number;
        facing: number;
        slope: number;
        atFeet: boolean;
        muzzleBlocked: boolean;
        at: AimedPoint;
      }
    | undefined;
}
