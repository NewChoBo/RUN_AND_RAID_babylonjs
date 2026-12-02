import { activeSlow } from '../combat/raid-control.ts';
import { clamp, smoothstep } from '../../../shared/math.ts';
import { AERIAL_LANDING_TICK, aerialTravelFraction } from '../../pawn/aerial-dash.ts';
import type { CombatTerrain } from '../../combat/combat-terrain.ts';
import { RaidEffectKind } from '../combat/raid-effect-kind.ts';
import { displaceRaidRunner, raidDisplacedPosition } from '../combat/displacement.ts';
import type { ForcedMotion } from '../../combat/attack-rule.ts';
import { airHeightAfter, raidAirMovementAt, raidJumpTicks } from './air-movement.ts';
import { raidDirectionFromYaw, raidPointAlongDirection } from './raid-movement-input.ts';
import type { RaidDash, RaidRunner, RaidPoint, Runner } from '../raid-view.ts';
import {
  RAID_HZ,
  raidLeapTicks,
  RAID_LOCOMOTION,
  raidRespawnTicks,
  raidTicksAtRate,
  WAGON,
} from '../raid-rules.ts';

export { RAID_JUMP_TICKS } from './air-movement.ts';

/** Distance in metres travelled by the wagon over this many match ticks (including sub-ticks). */
export const raidRoadTravel = (ticks: number, tickRate = RAID_HZ) =>
  (ticks * RAID_LOCOMOTION.roadMetresPerSecond) / tickRate;
/** A stationary patch of road, expressed in the wagon's frame at cast time and again after age ticks. */
export function raidGroundPointAfter(
  point: Readonly<RaidPoint>,
  age: number,
  tickRate = RAID_HZ,
): RaidPoint {
  return { x: point.x, z: point.z - raidRoadTravel(age, tickRate) };
}
/** The body stays on the road where it fell. The chase camera keeps its own formation position. */
export function raidCorpsePose(r: RaidRunner, subtick = 0) {
  if (!r.respawn) return null;
  const age = raidRespawnTicks(r.deaths, r.tickRate) - r.respawn + subtick;
  return {
    ...raidDisplacedPosition(raidGroundPointAfter(r, age, r.tickRate), r, subtick),
    seconds: age / r.tickRate,
  };
}
export const raidLeapHeight = (fraction: number) =>
  RAID_LOCOMOTION.leapApexMetres * 4 * fraction * (1 - fraction);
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

// Moving into a walk takes 0.30 s. Returning to a free run takes 0.40 s.
function brakeTransitionTicks(r: RaidRunner) {
  return (
    (r.brake >= r.appliedBrake ? RAID_LOCOMOTION.brakeSeconds : RAID_LOCOMOTION.recoverSeconds) *
    r.tickRate
  );
}
export function raidBrakeAfter(r: RaidRunner, ticks: number) {
  const step = ticks / brakeTransitionTicks(r);
  return r.appliedBrake + clamp(r.brake - r.appliedBrake, -step, step);
}
function forwardTravel(r: RaidRunner, ticks: number) {
  const rampTicks = Math.min(ticks, Math.abs(r.brake - r.appliedBrake) * brakeTransitionTicks(r));
  const meanSpeed = forwardSpeed((r.appliedBrake + raidBrakeAfter(r, rampTicks)) / 2);
  return (meanSpeed * rampTicks + forwardSpeed(r.brake) * (ticks - rampTicks)) / r.tickRate;
}
// Wagon-relative rear boundary estimated from the distant chase frames in docs/CAMERA.md.
export const RAID_REAR_Z = WAGON.z - 56;
export const RAID_FRONT_Z = WAGON.z - 1.6;

/** Bound a runner's body at arrival. Input and output use the same cast-time road frame. */
export function limitRaidPlacement(
  point: RaidPoint,
  travelTicks: number,
  runLimitX: number,
  tickRate = RAID_HZ,
): RaidPoint {
  const travel = raidRoadTravel(travelTicks, tickRate);
  const x = clamp(point.x, -runLimitX, runLimitX);
  const z = clamp(point.z, RAID_REAR_Z + travel, RAID_FRONT_Z + travel);
  return x === point.x && z === point.z ? point : { x, z };
}

export function raidCanStandAt(point: RaidPoint, runLimitX: number) {
  const bounded = limitRaidPlacement(point, 0, runLimitX);
  return point.x === bounded.x && point.z === bounded.z;
}

/** Position in the wagon frame when the leap reaches the road again. */
export function raidLeapLanding(
  point: RaidPoint,
  runLimitX: number,
  tickRate = RAID_HZ,
): RaidPoint {
  const leapTicks = raidLeapTicks(tickRate);
  return raidGroundPointAfter(
    limitRaidPlacement(point, leapTicks, runLimitX, tickRate),
    leapTicks,
    tickRate,
  );
}

/** Stop a straight dash at the first edge it meets in the arrival frame. */
export function limitRaidDash(
  from: RaidPoint,
  to: RaidPoint,
  ticks: number,
  runLimitX: number,
  tickRate = RAID_HZ,
): RaidPoint {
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

export type RaidDashPlan = Pick<
  RaidDash,
  'to' | 'aerialVolley' | 'aerialFlightOnly' | 'aerialRoadAnchored' | 'positionAt'
> & { readonly end: RaidPoint; readonly ticks?: number };

/** One dash plan supplies both its road-relative motion and wagon-relative preview. */
export function planRaidDash(
  from: RaidRunner,
  point: RaidPoint,
  ticks: number,
  travel: { readonly aerialVolley?: true },
  terrain?: CombatTerrain,
): RaidDashPlan {
  const { aerialVolley } = travel;
  if (terrain) {
    const end = terrain.bound(point);
    return {
      to: end,
      end,
      aerialVolley,
      ...(aerialVolley && {
        aerialFlightOnly: true,
        ticks: raidTicksAtRate(AERIAL_LANDING_TICK, from.tickRate),
      }),
    };
  }
  const roadAnchored = point.z < from.z;
  const aerialRoadAnchored = aerialVolley && roadAnchored ? (true as const) : undefined;
  const roadTicks = aerialVolley && !aerialRoadAnchored ? 0 : ticks;
  const to = limitRaidDash(from, point, roadTicks, from.runLimitX, from.tickRate);
  const end = raidDashPositionAt(
    { from, to, ticks, aerialVolley, aerialRoadAnchored },
    ticks,
    from.runLimitX,
    from.tickRate,
  );
  return { to, end, aerialVolley, aerialRoadAnchored };
}

/** Keep the current position and turn only the remaining airborne travel. */
export function steerRaidAerialDash(runner: Runner) {
  const dash = runner.dash;
  if (!dash?.airSteering || dashTravelProgress(dash, dash.elapsed, runner.tickRate) >= 1) return;
  const facing = runner.yaw;
  if (Math.abs(facing - (dash.facing ?? 0)) < 1e-9) return;
  dash.facing = facing;
  dash.airSteering.turn = {
    from: { x: runner.x, z: runner.z },
    age: dash.elapsed,
    direction: raidDirectionFromYaw(facing),
  };
}

function dashTravelProgress(
  dash: Pick<RaidDash, 'ticks' | 'aerialVolley' | 'aerialFlightOnly'>,
  age: number,
  tickRate: number,
) {
  if (!dash.aerialVolley || dash.aerialFlightOnly) return age / dash.ticks;
  return aerialTravelFraction(age * (RAID_HZ / tickRate));
}

function raidDashPositionAt(
  dash: Pick<
    RaidDash,
    | 'from'
    | 'to'
    | 'ticks'
    | 'aerialVolley'
    | 'aerialFlightOnly'
    | 'aerialRoadAnchored'
    | 'positionAt'
    | 'airSteering'
  >,
  age: number,
  runLimitX: number,
  tickRate: number,
  terrain?: CombatTerrain,
): RaidPoint {
  const { from, to, positionAt, aerialVolley, aerialRoadAnchored, airSteering } = dash;
  if (positionAt) return positionAt(age);
  const t = dashTravelProgress(dash, age, tickRate);
  const turn = airSteering?.turn;
  if (airSteering && turn && age >= turn.age) {
    const travelled = airSteering.range * (t - dashTravelProgress(dash, turn.age, tickRate));
    const point = raidPointAlongDirection(turn.from, turn.direction, travelled);
    if (terrain) return terrain.bound(point);
    const roadTicks = turn.direction.dz < 0 ? age - turn.age : 0;
    return limitRaidPlacement(
      raidGroundPointAfter(point, roadTicks, tickRate),
      0,
      runLimitX,
      tickRate,
    );
  }
  const point = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
  if (terrain) return terrain.bound(point);
  if (aerialVolley)
    return aerialRoadAnchored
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
export function raidRunnerHeight(r: RaidRunner, subtick = 0) {
  if (r.dash?.aerialVolley) {
    // The Max take flips around the pelvis. The moving character supplies the lift above the road.
    const age = (r.dash.elapsed + subtick) * (RAID_HZ / r.tickRate);
    const apex = r.dash.aerialApexMetres ?? RAID_LOCOMOTION.jumpApexMetres;
    const takeoff = r.dash.takeoffHeight ?? 0;
    if (r.dash.aerialFlightOnly) {
      const progress = Math.min(1, (r.dash.elapsed + subtick) / r.dash.ticks);
      const peak = Math.max(apex, takeoff);
      if (progress <= 0.5) return takeoff + (peak - takeoff) * smoothstep(progress * 2);
      return peak * smoothstep((1 - progress) * 2);
    }
    if (r.dash.smoothAerialLift) {
      const peak = Math.max(apex, takeoff);
      if (age <= 18) return takeoff + (peak - takeoff) * smoothstep(clamp((age - 3) / 15, 0, 1));
      return peak * smoothstep(clamp((AERIAL_LANDING_TICK - age) / 18, 0, 1));
    }
    const rise = clamp((age - 3) / 5, 0, 1);
    const fall = clamp((AERIAL_LANDING_TICK - age) / 8, 0, 1);
    const lift = smoothstep(rise);
    return apex * lift * smoothstep(fall) + takeoff * (1 - lift);
  }
  if (r.air && !r.launchDuration) return airHeightAfter(r, subtick);
  return r.leap
    ? raidLeapHeight(Math.min(1, (r.leap.elapsed + subtick) / raidLeapTicks(r.tickRate)))
    : raidAirMovementAt(r.tickRate).fixedHeight(
        Math.max(0, r.jumping - subtick),
        r.launchDuration || (r.heroView.escapeTicks ? 2 * r.tickRate : raidJumpTicks(r.tickRate)),
        r.launchDuration ? r.launchFromHeight : 0,
      );
}
/** Keep the height and downward momentum of an interrupted airborne skill. */
export function fallFromRaidSkill(r: Runner) {
  const height = raidRunnerHeight(r);
  if (height > 0)
    raidAirMovementAt(r.tickRate).startFall(
      r,
      height,
      Math.min(0, raidRunnerHeight(r, 1) - height),
    );
}

export function interruptRaidTravel(r: Runner, cancelLeap: boolean) {
  if (r.dash?.aerialVolley || (cancelLeap && r.leap)) fallFromRaidSkill(r);
  r.dash = null;
  if (cancelLeap) r.leap = null;
}

export function applyRaidForcedMotion(
  r: Runner,
  attacker: RaidRunner,
  motion: ForcedMotion,
  terrain?: CombatTerrain,
) {
  if (r.trainingDummy) return;
  if (motion.kind === RaidEffectKind.KnockUp) {
    r.launchFromHeight = raidRunnerHeight(r);
    r.dash = r.leap = null;
    r.air = null;
    r.jumping = r.launchDuration = raidTicksAtRate(motion.ticks, r.tickRate);
    return;
  }
  interruptRaidTravel(r, true);
  const origin = motion.origin ?? attacker;
  const dx = r.x - origin.x;
  const dz = r.z - origin.z;
  const separation = Math.hypot(dx, dz);
  const reach =
    motion.kind === RaidEffectKind.Push
      ? separation + (motion.distance ?? 2.5)
      : Math.min(motion.stopDistance ?? 1, separation);
  const desired = {
    x: origin.x + (separation ? dx / separation : 0) * reach,
    z: origin.z + (separation ? dz / separation : 1) * reach,
  };
  const to = terrain?.bound(desired) ?? limitRaidPlacement(desired, 0, r.runLimitX);
  displaceRaidRunner(r, to, attacker.slot);
}

/** Predict the next ground position, or sample an earlier pose within the active dash for its trail. */
export function raidRunnerPositionAfter(
  r: RaidRunner,
  ticks: number,
  terrain?: CombatTerrain,
): RaidPoint {
  // A runner locked in place keeps pace with the wagon, including during Full Moon's sweep.
  if (
    r.trainingDummy ||
    r.stunned ||
    r.launchDuration ||
    (r.staggered && !r.leap) ||
    r.heroView.rootedTicks
  )
    return { x: r.x, z: r.z };
  const { runLimitX, tickRate } = r;
  if (r.dash)
    return raidDashPositionAt(
      r.dash,
      Math.min(r.dash.ticks, r.dash.elapsed + ticks),
      runLimitX,
      tickRate,
      terrain,
    );
  if (r.leap) {
    const { from, to, elapsed } = r.leap;
    const leapTicks = raidLeapTicks(tickRate);
    const age = Math.min(leapTicks, elapsed + ticks);
    const t = age / leapTicks;
    const end = terrain
      ? terrain.bound(to)
      : limitRaidPlacement(to, leapTicks, runLimitX, tickRate);
    const point = { x: from.x + (end.x - from.x) * t, z: from.z + (end.z - from.z) * t };
    return terrain ? point : raidGroundPointAfter(point, age, tickRate);
  }
  // Keep steering intent through a stagger so held controls resume on recovery.
  const speed = (1 - (activeSlow(r)?.percent ?? 0) / 100) * (r.hasteTicks ? 1.2 : 1);
  if (terrain) return terrain.move(r, r.yaw, r.side * ticks * speed, tickRate);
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
