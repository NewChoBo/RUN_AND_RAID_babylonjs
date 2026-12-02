import { ActiveFields } from '../../combat/active-fields.ts';
import type { HeroCombat } from '../../heroes/hero-definition.ts';
import { raidGroundPointAfter } from '../movement/runner-motion.ts';
import type { Skill } from '../raid-view.ts';
import type { RaidDamageTarget } from './raid-deployables.ts';
import { applyCrowdControl } from './raid-control.ts';

export class RaidFields extends ActiveFields<Skill, RaidDamageTarget, HeroCombat> {
  constructor(groundPointAfter = raidGroundPointAfter) {
    super(groundPointAfter, (participants, target, effects, tick, caster) => {
      if (typeof target !== 'number') return;
      const recipient = participants[target]!;
      if (!recipient.controlImmune())
        applyCrowdControl(recipient.self, effects, tick, caster, recipient.tickRate);
    });
  }
}
