import { clamp } from '../../../shared/math.ts';
import { AERIAL_LANDING_TICK, aerialTravelFraction } from '../../pawn/aerial-dash.ts';
import {
  locomotionSpeedScale,
  terrainRunnerPositionAfter,
  type CombatTerrain,
} from '../../combat/combat-terrain.ts';
import { CombatEffectKind } from '../../combat/effect-kind.ts';
import { displaceRaidRunner, raidDisplacedPosition } from '../combat/displacement.ts';
import type { ForcedMotion } from '../../combat/attack-rule.ts';
import { leapTravelTicks } from '../../combat/air-timing.ts';
import { raidAirMovementAt } from './air-movement.ts';
import { raidDirectionFromYaw } from './raid-movement-input.ts';
import type { RaidDash, RaidRunner, RaidPoint, Runner } from '../raid-view.ts';
import {
  RAID_HZ,
  RAID_LOCOMOTION,
  raidRespawnTicks,
  raidTicksAtRate,
  WAGON,
} from '../raid-rules.ts';

import { combatantHeight as raidRunnerHeight } from '../../combat/combatant-height.ts';
export { combatantHeight as raidRunnerHeight } from '../../combat/combatant-height.ts';
export { combatLeapHeight as raidLeapHeight } from '../../combat/combatant-height.ts';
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
// Wagon-relative rear boundary estimated from the distant chase frames in docs/restoration/CAMERA.md.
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
  const leapTicks = leapTravelTicks(tickRate);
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
  'to' | 'aerialVolley' | 'aerialFlightOnly' | 'aerialRoadAnchored'
> & { readonly end: RaidPoint; readonly ticks?: number };

/** One dash plan supplies both its road-relative motion and wagon-relative preview. */
export function planRaidDash(
  from: RaidRunner,
  point: RaidPoint,
  ticks: number,
  travel: {
    readonly aerialVolley?: true;
    readonly airSteering?: true;
    readonly runSpeedScale?: number;
  },
  terrain?: CombatTerrain,
): RaidDashPlan {
  const { aerialVolley } = travel;
  if (travel.airSteering) {
    const duration = terrain ? raidTicksAtRate(AERIAL_LANDING_TICK, from.tickRate) : ticks;
    const end = raidSteeringPositionAfter(from, duration, terrain);
    return {
      to: end,
      end,
      aerialVolley,
      aerialFlightOnly: terrain ? true : undefined,
      ticks: duration,
    };
  }
  if (travel.runSpeedScale !== undefined) {
    const yaw = Math.atan2(point.x - from.x, point.z - from.z);
    const runningTicks = ticks * travel.runSpeedScale;
    if (terrain) point = terrain.move(from, yaw, runningTicks, from.tickRate);
    else {
      const { dx, dz } = raidDirectionFromYaw(yaw);
      const distance = (raidGroundRunSpeed(0, 0) * runningTicks) / from.tickRate;
      point = { x: from.x + dx * distance, z: from.z + dz * distance };
    }
  }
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
    'from' | 'to' | 'ticks' | 'aerialVolley' | 'aerialFlightOnly' | 'aerialRoadAnchored'
  >,
  age: number,
  runLimitX: number,
  tickRate: number,
  terrain?: CombatTerrain,
): RaidPoint {
  const { from, to, aerialVolley, aerialRoadAnchored } = dash;
  const t = dashTravelProgress(dash, age, tickRate);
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
function raidSteeringPositionAfter(
  runner: RaidRunner,
  ticks: number,
  terrain?: CombatTerrain,
): RaidPoint {
  const { x, z, tickRate, steeringStrength } = runner;
  if (!steeringStrength || !ticks) return { x, z };
  if (terrain) return terrainRunnerPositionAfter(terrain, runner, ticks, steeringStrength);
  const { dx, dz } = raidDirectionFromYaw(runner.yaw);
  const movementBonus = (runner.modifiers.moveSpeedPercent ?? 0) / 100;
  const seconds = (ticks / tickRate) * steeringStrength * locomotionSpeedScale(runner);
  const stride = RAID_STRAFE_SPEED * (1 + movementBonus);
  const pace = dz < 0 ? BRAKE_SPEED : RUN_SPEED;
  const foreAft =
    Math.abs(dz) < 1e-9 ? 0 : (pace + (pace + ROAD_SPEED) * movementBonus) * Math.abs(dz);
  return limitRaidPlacement(
    { x: x + dx * stride * seconds, z: z + foreAft * seconds },
    0,
    runner.runLimitX,
    tickRate,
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
  if (motion.kind === CombatEffectKind.KnockUp) {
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
    motion.kind === CombatEffectKind.Push
      ? separation + (motion.distance ?? 2.5)
      : Math.min(
          separation,
          Math.max(motion.stopDistance ?? 1, separation - (motion.maxDistance ?? Infinity)),
        );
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
  if (r.dash?.airSteering)
    return raidSteeringPositionAfter(r, Math.min(ticks, r.dash.ticks - r.dash.elapsed), terrain);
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
    const leapTicks = leapTravelTicks(tickRate);
    const age = Math.min(leapTicks, elapsed + ticks);
    const t = age / leapTicks;
    const end = terrain
      ? terrain.bound(to)
      : limitRaidPlacement(to, leapTicks, runLimitX, tickRate);
    const point = { x: from.x + (end.x - from.x) * t, z: from.z + (end.z - from.z) * t };
    return terrain ? point : raidGroundPointAfter(point, age, tickRate);
  }
  // Keep steering intent through a stagger so held controls resume on recovery.
  if (terrain) return terrainRunnerPositionAfter(terrain, r, ticks, r.side);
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
