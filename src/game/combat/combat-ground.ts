import { aerialTravelFraction } from '../pawn/aerial-dash.ts';
import { authoredCombatHz } from '../session/tick-time.ts';
import type { CombatantView, CombatDash, CombatPoint } from './combat-state.ts';
import { controlHeld } from './crowd-control.ts';
import type { TerrainHazard } from '../terrain/terrain.ts';

/** How a dash covers its distance. */
export interface DashTravel {
  readonly aerialVolley?: true;
  readonly airSteering?: true;
  readonly runSpeedScale?: number;
}

/** Where a dash goes, and where its body stands when it ends. */
export type DashPlan = Pick<
  CombatDash,
  'to' | 'aerialVolley' | 'aerialFlightOnly' | 'aerialGroundAnchored'
> & { readonly end: CombatPoint; readonly ticks?: number };

/**
 * The ground a match is fought on: how a body travels over it and where it may come to rest.
 * Each mode supplies its own, such as a road that follows a wagon or a field that stands still.
 */
export interface CombatGround {
  /** Where the combatant is after `ticks` of its own running, dash or leap. Zero ticks is now. */
  positionAfter(combatant: CombatantView, ticks: number): CombatPoint;
  planDash(from: CombatantView, point: CombatPoint, ticks: number, travel: DashTravel): DashPlan;
  /** Where a body that a hit moves toward `point` comes to rest. */
  restingPoint(combatant: CombatantView, point: CombatPoint): CombatPoint;
  /**
   * Height of the ground at a point, on ground with height. Absent on flat ground, where every
   * floor stays zero.
   */
  floorAt?(point: CombatPoint): number;
  /** Ground targeted by an area. A picked surface can be above a second walkable floor. */
  areaFloorAt?(point: CombatPoint): number;
  /** First box contact along this tick's vertical movement, expressed as feet height. */
  verticalContact?(point: CombatPoint, from: number, to: number): number | undefined;
  /** The highest edge a body walks up or down without jumping or falling. */
  readonly stepHeight?: number;
  /** What hurts or hinders a body standing at a point, on ground with hazards. */
  hazardAt?(point: CombatPoint): TerrainHazard['effect'] | undefined;
  /**
   * Where a body that leaves the ground for `to` comes down, on ground with walls: `to` if it
   * may stand there, else the nearest such point back toward `from`.
   */
  landingPoint?(from: CombatPoint, to: CombatPoint): CombatPoint;
  /**
   * Where along the straight line from `from` to `to`, flown `height` above the map's zero, a
   * wall or cliff stops it: 0 to 1, or null when the way is clear. Absent on open ground.
   */
  blockedAlong?(
    from: CombatPoint,
    to: CombatPoint,
    height: number,
    endHeight?: number,
  ): number | null;
}

/** How far above or below an area's ground a body may stand and still be within its reach. */
export const areaHeightReach = 1.2;
/** Height of the eyes above the floor, where sight is drawn from. */
export const eyeHeight = 1.5;
/** Height above its caster's floor at which a straight shot flies. */
export const shotHeight = 1;

/** The aims that look for a body rather than a place on the ground. */
export type SightAim = 'target' | 'ward';

/** What a combatant can see and reach from where it stands. */
export interface CombatSight {
  canSee(viewer: CombatantView, point: CombatPoint, height: number, aim?: SightAim): boolean;
  /** Whether a basic attack reaches a visible point. `aimYaw` is where the attacker aims, if it does. */
  basicReaches(combatant: CombatantView, point: CombatPoint, aimYaw?: number): boolean;
}

/** Turn a steered charge toward `yaw`, keeping its pace, so its wake follows the new way. */
export function steerCharge(dash: CombatDash, at: CombatPoint, yaw: number) {
  const span = Math.hypot(dash.to.x - dash.from.x, dash.to.z - dash.from.z);
  const behind = (span * dash.elapsed) / Math.max(1, dash.ticks);
  const dx = Math.sin(yaw);
  const dz = Math.cos(yaw);
  dash.facing = yaw;
  dash.from = { x: at.x - dx * behind, z: at.z - dz * behind };
  dash.to = { x: dash.from.x + dx * span, z: dash.from.z + dz * span };
}

/** Half the angle of the cone a basic attack covers. */
export const BASIC_HALF_ANGLE = Math.PI / 4;

/** Whether the body is held where it is: its own travel does not move it this tick. */
export function travelLocked(r: CombatantView) {
  return !!(
    r.trainingDummy ||
    controlHeld(r) ||
    r.launchDuration ||
    (r.staggered && !r.leap) ||
    r.heroView.rootedTicks
  );
}

/** The fraction of a dash covered at `age` ticks. */
export function dashTravelProgress(
  dash: Pick<CombatDash, 'ticks' | 'aerialVolley' | 'aerialFlightOnly'>,
  age: number,
  tickRate: number,
) {
  if (!dash.aerialVolley || dash.aerialFlightOnly) return age / dash.ticks;
  return aerialTravelFraction(age * (authoredCombatHz / tickRate));
}
