import type { CombatantView, CombatPoint, CombatTarget } from '#game/combat/combat-state.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import { projectHomingShot, type FlightPoint } from '#game/combat/homing-shots.ts';
import { combatantHeight } from '#game/combat/combatant-height.ts';

export const fixedGroundPoint = (point: CombatPoint) => point;
export const currentActorPosition = ({ x, z }: CombatantView) => ({ x, z });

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

export type FxObjectiveAim = (
  target: CombatTarget,
  from: CombatPoint,
  tick: number,
) => FlightPoint | undefined;

export function createFxHomingSampler(
  actorPosition: FxActorPosition = currentActorPosition,
  objectiveAim?: FxObjectiveAim,
) {
  const aim = (
    shot: CombatView['homingShots'][number],
    runners: CombatView['runners'],
    tick: number,
    subtick: number,
  ) => {
    if (typeof shot.target !== 'number')
      return objectiveAim?.(shot.target, shot, tick + subtick) ?? null;
    const target = runners[shot.target];
    if (!target || target.respawn) return null;
    return {
      ...actorPosition(target, subtick, false),
      height: combatantHeight(target, subtick) + 1,
    };
  };
  const sample = (...[shot, runners, tick, subtick]: Parameters<typeof aim>) =>
    projectHomingShot(shot, subtick, (fraction) => aim(shot, runners, tick, fraction));
  return { aim, sample };
}

export type FxHomingSampler = ReturnType<typeof createFxHomingSampler>;
