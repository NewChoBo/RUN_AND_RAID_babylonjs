import type { CombatantView, CombatPoint, CombatTarget } from '#game/combat/combat-state.ts';
import type { CombatView } from '#game/combat/combat-match.ts';
import { projectHomingShot, type FlightPoint } from '#game/combat/projectiles/homing-shots.ts';
import { shotHeight } from '#game/combat/combat-ground.ts';
import { feetHeight } from '#game/combat/combat-floor.ts';
import type { FxObjectiveBody } from './body-scale.ts';

export type FxGround = (x: number, z: number) => number;
export const flatFxGround: FxGround = () => 0;

/** A straight shot with a terrain collision plane uses that same plane for its trace. */
export const fxTraceHeight = (point: CombatPoint, groundAt: FxGround, flatHeight: number) =>
  groundAt === flatFxGround ? flatHeight : groundAt(point.x, point.z) + shotHeight;

export const fixedGroundPoint = (point: CombatPoint) => point;
export const currentActorPosition = ({ x, z }: CombatantView) => ({ x, z });

export type FxActorPosition = (
  combatant: CombatantView,
  subtick: number,
  worldStopped: boolean,
) => CombatPoint;
export type FxObjectiveContact = (
  target: CombatTarget,
  from: CombatPoint,
  tick: number,
) => CombatPoint | undefined;

/** The body of a target that is not a combatant, or undefined where the mode draws none. */
export type FxObjectiveBodyOf = (target: CombatTarget) => FxObjectiveBody | undefined;

export type FxObjectiveAim = (
  target: CombatTarget,
  from: CombatPoint,
  tick: number,
) => FlightPoint | undefined;

/** Floor contribution along a flight whose recorded heights are relative to its endpoints. */
export function fxFlightFloor(
  point: CombatPoint,
  origin: CombatPoint,
  start: number,
  target: CombatPoint | undefined,
  end: number,
) {
  if (!target || start === end) return start;
  const flown = Math.hypot(point.x - origin.x, point.z - origin.z);
  const left = Math.hypot(target.x - point.x, target.z - point.z);
  return start + (end - start) * (flown / (flown + left || 1));
}

export function createFxHomingSampler(
  actorPosition: FxActorPosition = currentActorPosition,
  objectiveAim?: FxObjectiveAim,
  groundAt: FxGround = flatFxGround,
) {
  const aim = (
    shot: CombatView['homingShots'][number],
    combatants: CombatView['combatants'],
    tick: number,
    subtick: number,
  ) => {
    if (typeof shot.target !== 'number')
      return objectiveAim?.(shot.target, shot, tick + subtick) ?? null;
    const target = combatants[shot.target];
    if (!target || target.respawn) return null;
    return {
      ...actorPosition(target, subtick, false),
      height: feetHeight(target, subtick) + 1,
    };
  };
  // The simulation records homing heights relative to the launching and receiving floors.
  // Carry that baseline between the endpoints, including across valleys between them.
  function frame(...[recorded, combatants, tick, subtick]: Parameters<typeof aim>) {
    const target = typeof recorded.target === 'number' ? combatants[recorded.target] : undefined;
    const start = groundAt === flatFxGround ? 0 : groundAt(recorded.origin.x, recorded.origin.z);
    const end = target?.floor ?? start;
    // Project on the simulation's flight path before lifting it so adjacent ticks meet.
    const projected = projectHomingShot(recorded, subtick, (fraction) => {
      const at = aim(recorded, combatants, tick, fraction);
      return at && end ? { ...at, height: at.height - end } : at;
    });
    if (!start && !end) return { shot: recorded, point: projected };
    const worldHeight = (p: FlightPoint) =>
      p.height + fxFlightFloor(p, recorded.origin, start, target, end);
    const shot = {
      ...recorded,
      height: worldHeight(recorded),
      origin: { ...recorded.origin, height: recorded.origin.height + start },
      previous: { ...recorded.previous, height: worldHeight(recorded.previous) },
    };
    return { shot, point: { ...projected, height: worldHeight(projected) } };
  }
  const sample = (...args: Parameters<typeof aim>) => frame(...args).point;
  return { aim, sample, frame };
}

export type FxHomingSampler = ReturnType<typeof createFxHomingSampler>;
