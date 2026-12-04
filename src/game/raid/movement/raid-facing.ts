import { combatActionFacing } from '../../combat/combat-facing.ts';
import type { RaidAction, RaidRunner } from '../raid-view.ts';

export {
  activeCombatAction as raidActiveAction,
  combatAimFacing as raidAimFacing,
} from '../../combat/combat-facing.ts';

export function raidMovementFacing(runner: RaidRunner) {
  return runner.side * 0.25;
}

export function raidFacing(r: RaidRunner, active?: RaidAction) {
  return combatActionFacing(r, active) ?? raidMovementFacing(r);
}
