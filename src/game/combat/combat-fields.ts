import { ActiveFields } from './active-fields.ts';
import type { HeroCombat } from '../heroes/hero-definition.ts';
import type { CombatPoint, DamageTarget, Skill } from './combat-state.ts';
import { applyAuthoredCrowdControl } from './crowd-control.ts';

export class CombatFields extends ActiveFields<Skill, DamageTarget, HeroCombat> {
  constructor(groundPointAfter: (point: CombatPoint, ticks: number) => CombatPoint) {
    super(groundPointAfter, (participants, target, effects, tick, caster) => {
      if (typeof target !== 'number') return;
      const recipient = participants[target]!;
      if (!recipient.controlImmune())
        applyAuthoredCrowdControl(recipient.self, effects, tick, caster, recipient.tickRate);
    });
  }
}
