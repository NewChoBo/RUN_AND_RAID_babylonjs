import { combatActionFacing } from '../../combat/combat-facing.ts';
import type { RaidAction, RaidRunner } from '../raid-view.ts';

export {
  activeCombatAction as raidActiveAction,
  pointFacing as raidPointFacing,
  combatAimFacing as raidAimFacing,
  combatActionFacing as raidActionFacing,
} from '../../combat/combat-facing.ts';

export function raidMovementFacing(runner: RaidRunner) {
  return runner.side * 0.25;
}

export function raidFacing(r: RaidRunner, active?: RaidAction) {
  return combatActionFacing(r, active) ?? raidMovementFacing(r);
}
