import { combatActionFacing } from '../../combat/combat-facing.ts';
import type { CombatAction, CombatantView } from '../../combat/combat-state.ts';

export function raidMovementFacing(runner: CombatantView) {
  return runner.side * 0.25;
}

export function raidFacing(r: CombatantView, active?: CombatAction) {
  return combatActionFacing(r, active) ?? raidMovementFacing(r);
}
