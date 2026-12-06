import { ActiveFields } from './active-fields.ts';
import type { HeroCombat } from '../heroes/hero-definition.ts';
import type { CombatPoint, DamageTarget, Skill } from './combat-state.ts';
import { applyAuthoredCrowdControl } from './crowd-control.ts';
import type { CombatHitRules } from './damage/hit-resolution.ts';
import { CombatEffectKind } from './effect-kind.ts';
import { planarDistance } from '../../shared/math.ts';

export class CombatFields extends ActiveFields<Skill, DamageTarget, HeroCombat> {
  constructor(
    groundPointAfter: (point: CombatPoint, ticks: number) => CombatPoint,
    forceMotion: CombatHitRules['forceMotion'],
  ) {
    super(
      groundPointAfter,
      (participants, target, effects, tick, caster) => {
        if (typeof target !== 'number') return;
        const recipient = participants[target]!;
        if (!recipient.controlImmune())
          applyAuthoredCrowdControl(recipient.self, effects, tick, caster, recipient.tickRate);
      },
      (participants, target, motion, caster) => {
        if (typeof target !== 'number') return;
        const recipient = participants[target]!;
        if (recipient.controlImmune()) return;
        if (
          motion.kind === CombatEffectKind.Pull &&
          planarDistance(recipient.self, motion.origin ?? caster.self) <= (motion.stopDistance ?? 1)
        )
          return;
        forceMotion(recipient.self, caster.self, motion);
      },
    );
  }
}
