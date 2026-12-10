import { clamp } from '../../../shared/math.ts';
import { locomotionSpeedScale } from '../../combat/combat-terrain.ts';
import {
  dashTravelProgress,
  travelLocked,
  type CombatGround,
  type DashPlan,
  type DashTravel,
} from '../../combat/combat-ground.ts';
import { applyForcedMotion } from '../../combat/movement/forced-motion.ts';
import { brakeAfter, brakeTransitionTicks } from '../../combat/movement/movement-input.ts';
import { displacedPosition } from '../../combat/movement/displacement.ts';
import type { ForcedMotion } from '../../combat/attack-rule.ts';
import { leapTravelTicks } from '../../combat/movement/air-timing.ts';
import { directionFromYaw } from '../../combat/projectiles/projectile-contact.ts';
import type {
  CombatDash,
  CombatantView,
  CombatPoint,
  Combatant,
} from '../../combat/combat-state.ts';
import {
  RAID_HZ,
  RAID_LOCOMOTION,
  RAID_RUN_LIMIT_X,
  raidRespawnTicks,
  WAGON,
} from '../raid-rules.ts';

export { RAID_JUMP_TICKS } from './air-movement.ts';

/** Distance in metres travelled by the wagon over this many match ticks (including sub-ticks). */
export const raidRoadTravel = (ticks: number, tickRate = RAID_HZ) =>
  (ticks * RAID_LOCOMOTION.roadMetresPerSecond) / tickRate;
/** A stationary patch of road, expressed in the wagon's frame at cast time and again after age ticks. */
export function raidGroundPointAfter(
  point: Readonly<CombatPoint>,
  age: number,
  tickRate = RAID_HZ,
): CombatPoint {
  return { x: point.x, z: point.z - raidRoadTravel(age, tickRate) };
}
/** The body stays on the road where it fell. The chase camera keeps its own formation position. */
export function raidCorpsePose(r: CombatantView, subtick = 0) {
  if (!r.respawn) return null;
  const age = raidRespawnTicks(r.deaths, r.tickRate) - r.respawn + subtick;
  return {
    ...displacedPosition(raidGroundPointAfter(r, age, r.tickRate), r, subtick),
    seconds: age / r.tickRate,
  };
}
// Metres per second relative to the wagon, from a free run to full braking.
const {
  runMetresPerSecond: RUN_SPEED,
  walkMetresPerSecond: BRAKE_SPEED,
  roadMetresPerSecond: ROAD_SPEED,
} = RAID_LOCOMOTION;
export const RAID_STRAFE_SPEED = RAID_LOCOMOTION.strafeMetresPerSecond;
const brakeRange = RUN_SPEED - BRAKE_SPEED;
const forwardSpeed = (brake: number) => RUN_SPEED - brakeRange * brake;

/** Intended stride speed over the road, before lane bounds and combat statuses. */
export function raidGroundRunSpeed(brake: number, side: number) {
  return Math.hypot(forwardSpeed(brake) + ROAD_SPEED, side * RAID_STRAFE_SPEED);
}

function forwardTravel(r: CombatantView, ticks: number) {
  const rampTicks = Math.min(ticks, Math.abs(r.brake - r.appliedBrake) * brakeTransitionTicks(r));
  const meanSpeed = forwardSpeed((r.appliedBrake + brakeAfter(r, rampTicks)) / 2);
  return (meanSpeed * rampTicks + forwardSpeed(r.brake) * (ticks - rampTicks)) / r.tickRate;
}
// Wagon-relative rear boundary estimated from the distant chase frames in docs/restoration/CAMERA.md.
export const RAID_REAR_Z = WAGON.z - 56;
export const RAID_FRONT_Z = WAGON.z - 1.6;

/** Bound a runner's body at arrival. Input and output use the same cast-time road frame. */
export function limitRaidPlacement(
  point: CombatPoint,
  travelTicks: number,
  runLimitX: number,
  tickRate = RAID_HZ,
): CombatPoint {
  const travel = raidRoadTravel(travelTicks, tickRate);
  const x = clamp(point.x, -runLimitX, runLimitX);
  const z = clamp(point.z, RAID_REAR_Z + travel, RAID_FRONT_Z + travel);
  return x === point.x && z === point.z ? point : { x, z };
}

export function raidCanStandAt(point: CombatPoint, runLimitX: number) {
  const bounded = limitRaidPlacement(point, 0, runLimitX);
  return point.x === bounded.x && point.z === bounded.z;
}

/** Position in the wagon frame when the leap reaches the road again. */
export function raidLeapLanding(
  point: CombatPoint,
  runLimitX: number,
  tickRate = RAID_HZ,
): CombatPoint {
  const leapTicks = leapTravelTicks(tickRate);
  return raidGroundPointAfter(
    limitRaidPlacement(point, leapTicks, runLimitX, tickRate),
    leapTicks,
    tickRate,
  );
}

/** Stop a straight dash at the first edge it meets in the arrival frame. */
export function limitRaidDash(
  from: CombatPoint,
  to: CombatPoint,
  ticks: number,
  runLimitX: number,
  tickRate = RAID_HZ,
): CombatPoint {
  const bounded = limitRaidPlacement(to, ticks, runLimitX, tickRate);
  if (bounded === to) return to;
  const travel = raidRoadTravel(ticks, tickRate);
  const dx = to.x - from.x;
  const dz = to.z - travel - from.z;
  const tx = bounded.x === to.x || dx === 0 ? 1 : (bounded.x - from.x) / dx;
  const tz = bounded.z === to.z || dz === 0 ? 1 : (bounded.z - travel - from.z) / dz;
  const fraction = Math.max(0, Math.min(tx, tz));
  return { x: from.x + dx * fraction, z: from.z + dz * fraction + travel };
}

/** One dash plan supplies both its road-relative motion and wagon-relative preview. */
export function planRaidDash(
  from: CombatantView,
  point: CombatPoint,
  ticks: number,
  travel: DashTravel,
): DashPlan {
  const { aerialVolley } = travel;
  if (travel.airSteering) {
    const end = raidSteeringPositionAfter(from, ticks);
    return { to: end, end, aerialVolley, aerialFlightOnly: undefined, ticks };
  }
  if (travel.runSpeedScale !== undefined) {
    const yaw = Math.atan2(point.x - from.x, point.z - from.z);
    const runningTicks = ticks * travel.runSpeedScale;
    const { dx, dz } = directionFromYaw(yaw);
    const distance = (raidGroundRunSpeed(0, 0) * runningTicks) / from.tickRate;
    point = { x: from.x + dx * distance, z: from.z + dz * distance };
  }
  const roadAnchored = point.z < from.z;
  const aerialGroundAnchored = aerialVolley && roadAnchored ? (true as const) : undefined;
  const roadTicks = aerialVolley && !aerialGroundAnchored ? 0 : ticks;
  const to = limitRaidDash(from, point, roadTicks, RAID_RUN_LIMIT_X, from.tickRate);
  const end = raidDashPositionAt(
    { from, to, ticks, aerialVolley, aerialGroundAnchored },
    ticks,
    RAID_RUN_LIMIT_X,
    from.tickRate,
  );
  return { to, end, aerialVolley, aerialGroundAnchored };
}

function raidDashPositionAt(
  dash: Pick<
    CombatDash,
    'from' | 'to' | 'ticks' | 'aerialVolley' | 'aerialFlightOnly' | 'aerialGroundAnchored'
  >,
  age: number,
  runLimitX: number,
  tickRate: number,
): CombatPoint {
  const { from, to, aerialVolley, aerialGroundAnchored } = dash;
  const t = dashTravelProgress(dash, age, tickRate);
  const point = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
  if (aerialVolley)
    return aerialGroundAnchored
      ? limitRaidPlacement(raidGroundPointAfter(point, age, tickRate), 0, runLimitX, tickRate)
      : point;
  return raidGroundPointAfter(point, age, tickRate);
}
function runAxis(position: number, delta: number, low: number, high: number, recovery: number) {
  return clamp(
    position + delta,
    Math.min(low, position + recovery),
    Math.max(high, position - recovery),
  );
}
/**
 * A steered charge over the road: its share of open-ground running speed along its heading, as
 * a straight charge plans it, whatever slows or haste the runner is under.
 */
function raidChargePositionAfter(r: CombatantView, ticks: number): CombatPoint {
  const dash = r.dash!;
  const { dx, dz } = directionFromYaw(dash.facing ?? r.yaw);
  const distance = (raidGroundRunSpeed(0, 0) * ticks * dash.steeredRun!) / r.tickRate;
  const ground = { x: r.x + dx * distance, z: r.z + dz * distance };
  return limitRaidPlacement(
    raidGroundPointAfter(ground, ticks, r.tickRate),
    0,
    RAID_RUN_LIMIT_X,
    r.tickRate,
  );
}
function raidSteeringPositionAfter(runner: CombatantView, ticks: number): CombatPoint {
  const { x, z, tickRate, steeringStrength } = runner;
  if (!steeringStrength || !ticks) return { x, z };
  const { dx, dz } = directionFromYaw(runner.yaw);
  const movementBonus = (runner.modifiers.moveSpeedPercent ?? 0) / 100;
  const seconds = (ticks / tickRate) * steeringStrength * locomotionSpeedScale(runner);
  const stride = RAID_STRAFE_SPEED * (1 + movementBonus);
  // Off the road, nothing carries the body along: steering back retreats over the ground at
  // walking pace while the wagon pulls away. Forward keeps the usual run past the wagon.
  const pace = dz < 0 ? BRAKE_SPEED - ROAD_SPEED : RUN_SPEED;
  const foreAft =
    Math.abs(dz) < 1e-9 ? 0 : (pace + (pace + ROAD_SPEED) * movementBonus) * Math.abs(dz);
  return limitRaidPlacement(
    { x: x + dx * stride * seconds, z: z + foreAft * seconds },
    0,
    RAID_RUN_LIMIT_X,
    tickRate,
  );
}
/** A body moved by a hit stops inside the lane it runs in. */
export function applyRaidForcedMotion(r: Combatant, attacker: CombatantView, motion: ForcedMotion) {
  applyForcedMotion(r, attacker, motion, (point) => limitRaidPlacement(point, 0, RAID_RUN_LIMIT_X));
}

/** Predict the next ground position, or sample an earlier pose within the active dash for its trail. */
export function raidRunnerPositionAfter(r: CombatantView, ticks: number): CombatPoint {
  // A runner locked in place keeps pace with the wagon, including during Full Moon's sweep.
  if (travelLocked(r)) return { x: r.x, z: r.z };
  const { tickRate } = r;
  const runLimitX = RAID_RUN_LIMIT_X;
  if (r.dash?.airSteering)
    return raidSteeringPositionAfter(r, Math.min(ticks, r.dash.ticks - r.dash.elapsed));
  if (r.dash?.steeredRun)
    return raidChargePositionAfter(r, Math.min(ticks, r.dash.ticks - r.dash.elapsed));
  if (r.dash)
    return raidDashPositionAt(
      r.dash,
      Math.min(r.dash.ticks, r.dash.elapsed + ticks),
      runLimitX,
      tickRate,
    );
  if (r.leap) {
    const { from, to, elapsed } = r.leap;
    const leapTicks = leapTravelTicks(tickRate);
    const age = Math.min(leapTicks, elapsed + ticks);
    const t = age / leapTicks;
    const end = limitRaidPlacement(to, leapTicks, runLimitX, tickRate);
    const point = { x: from.x + (end.x - from.x) * t, z: from.z + (end.z - from.z) * t };
    return raidGroundPointAfter(point, age, tickRate);
  }
  // Keep steering intent through a stagger so held controls resume on recovery.
  const speed = locomotionSpeedScale(r);
  const movementBonus = (r.modifiers.moveSpeedPercent ?? 0) / 100;
  const seconds = r.respawn ? 0 : (ticks / tickRate) * speed * (1 + movementBonus);
  const stride = RAID_STRAFE_SPEED * seconds;
  const road = raidRoadTravel(ticks, tickRate);
  const unmodified = forwardTravel(r, ticks);
  const relativeTravel = unmodified * speed;
  const travel = relativeTravel + (relativeTravel + road) * movementBonus;
  return {
    x: runAxis(r.x, r.side * stride, -runLimitX, runLimitX, stride),
    z: runAxis(
      r.z,
      r.respawn ? 0 : travel,
      RAID_REAR_Z,
      RAID_FRONT_Z,
      -Math.min(BRAKE_SPEED, forwardSpeed(r.appliedBrake)) * seconds,
    ),
  };
}

/** The road behind the wagon. Positions are in the wagon's frame, so standing ground slides back. */
export const raidRoad: CombatGround = {
  positionAfter: raidRunnerPositionAfter,
  planDash: planRaidDash,
  restingPoint: (runner, point) => limitRaidPlacement(point, 0, RAID_RUN_LIMIT_X),
};
