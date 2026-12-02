import type { CombatantView, CombatPoint, CombatTarget } from '#game/combat/combat-state.ts';

export type FxActorPosition = (
  runner: CombatantView,
  subtick: number,
  worldStopped: boolean,
) => CombatPoint;
export type FxObjectiveContact = (
  target: CombatTarget,
  from: CombatPoint,
  tick: number,
) => CombatPoint | undefined;
