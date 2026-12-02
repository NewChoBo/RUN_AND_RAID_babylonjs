import { CombatFields } from '../../combat/combat-fields.ts';
import { raidGroundPointAfter } from '../movement/runner-motion.ts';

export class RaidFields extends CombatFields {
  constructor(groundPointAfter = raidGroundPointAfter) {
    super(groundPointAfter);
  }
}
