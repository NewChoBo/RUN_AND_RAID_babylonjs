import { activeSlow } from '../combat/raid-control.ts';
import { RaidEffectKind } from '../combat/raid-effect-kind.ts';
import { displaceRaidRunner, raidDisplacedPosition } from '../combat/displacement.ts';
import type { RaidForcedMotion } from '../skills/attack-rule.ts';
import { airHeightAfter, RAID_JUMP_TICKS, startRaidFall } from './air-movement.ts';
import {
  raidDirectionFromYaw,
  raidPointAlongDirection,
  raidSteeringYaw,
} from './raid-movement-input.ts';
import type { RaidDash, RaidRunner, RaidPoint, Runner } from '../raid-view.ts';
import {
  RAID_HZ,
  RAID_LEAP_TICKS,
  RAID_LOCOMOTION,
  raidRespawnTicks,
  WAGON,
} from '../raid-rules.ts';

export { RAID_JUMP_TICKS } from './air-movement.ts';

/** Distance in metres travelled by the wagon over this many match ticks (including sub-ticks). */
export const raidRoadTravel = (ticks: number) =>
  (ticks * RAID_LOCOMOTION.roadMetresPerSecond) / RAID_HZ;
/** A stationary patch of road, expressed in the wagon's frame at cast time and again after age ticks. */
export function raidGroundPointAfter(point: Readonly<RaidPoint>, age: number): RaidPoint {
  return { x: point.x, z: point.z - raidRoadTravel(age) };
}
/** The body stays on the road where it fell. The chase camera keeps its own formation position. */
export function raidCorpsePose(r: RaidRunner, subtick = 0) {
  if (!r.respawn) return null;
  const age = raidRespawnTicks(r.deaths) - r.respawn + subtick;
  return {
    ...raidDisplacedPosition(raidGroundPointAfter(r, age), r, subtick),
    seconds: age / RAID_HZ,
  };
}
export const raidLeapHeight = (fraction: number) =>
  RAID_LOCOMOTION.leapApexMetres * 4 * fraction * (1 - fraction);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const aerialTravelFraction = (age: number) => clamp((age - 3) / 33, 0, 1);
const legacyAerialVolleyApexMetres = 2.1;
// Metres per second relative to the wagon, from a free run to full braking.
const {
  runMetresPerSecond: RUN_SPEED,
  walkMetresPerSecond: BRAKE_SPEED,
  reverseGroundMetresPerSecond: REVERSE_SPEED,
  roadMetresPerSecond: ROAD_SPEED,
} = RAID_LOCOMOTION;
export const RAID_STRAFE_SPEED = RAID_LOCOMOTION.strafeMetresPerSecond;
const brakeRange = RUN_SPEED - BRAKE_SPEED;
const forwardSpeed = (brake: number) => RUN_SPEED - brakeRange * brake;
const fullRetreatBrake = (RUN_SPEED + ROAD_SPEED + REVERSE_SPEED) / brakeRange;

/** Intended stride speed over the road, before lane bounds and combat statuses. */
export function raidGroundRunSpeed(brake: number, side: number) {
  return Math.hypot(forwardSpeed(brake) + ROAD_SPEED, side * RAID_STRAFE_SPEED);
}

function brakeDemand(r: RaidRunner) {
  // Version 50's backward walk also had to make up the road scroll.
  return r.walkBackward ? (RUN_SPEED + ROAD_SPEED + REVERSE_SPEED * r.brake) / brakeRange : r.brake;
}

// Reversing takes 0.30 s. Returning to a free run takes 0.40 s.
function brakeTransitionTicks(r: RaidRunner, demand: number) {
  const range = demand > 1 || r.appliedBrake > 1 ? fullRetreatBrake : 1;
  return (
    ((demand >= r.appliedBrake ? RAID_LOCOMOTION.brakeSeconds : RAID_LOCOMOTION.recoverSeconds) *
      RAID_HZ) /
    range
  );
}
export function raidBrakeAfter(r: RaidRunner, ticks: number) {
  const demand = brakeDemand(r);
  const step = ticks / brakeTransitionTicks(r, demand);
  return r.appliedBrake + clamp(demand - r.appliedBrake, -step, step);
}
function forwardTravel(r: RaidRunner, ticks: number) {
  const demand = brakeDemand(r);
  const rampTicks = Math.min(
    ticks,
    Math.abs(demand - r.appliedBrake) * brakeTransitionTicks(r, demand),
  );
  const meanSpeed = forwardSpeed((r.appliedBrake + raidBrakeAfter(r, rampTicks)) / 2);
  return (meanSpeed * rampTicks + forwardSpeed(demand) * (ticks - rampTicks)) / RAID_HZ;
}
// Wagon-relative rear boundary estimated from the distant chase frames in docs/CAMERA.md.
export const RAID_REAR_Z = WAGON.z - 56;
export const RAID_FRONT_Z = WAGON.z - 1.6;

/** Bound a runner's body at arrival. Input and output use the same cast-time road frame. */
export function limitRaidPlacement(
  point: RaidPoint,
  travelTicks: number,
  runLimitX: number,
): RaidPoint {
  const travel = raidRoadTravel(travelTicks);
  const x = clamp(point.x, -runLimitX, runLimitX);
  const z = clamp(point.z, RAID_REAR_Z + travel, RAID_FRONT_Z + travel);
  return x === point.x && z === point.z ? point : { x, z };
}

/** Position in the wagon frame when the leap reaches the road again. */
export function raidLeapLanding(point: RaidPoint, runLimitX: number): RaidPoint {
  return raidGroundPointAfter(
    limitRaidPlacement(point, RAID_LEAP_TICKS, runLimitX),
    RAID_LEAP_TICKS,
  );
}

/** Stop a straight dash at the first edge it meets in the arrival frame. */
export function limitRaidDash(
  from: RaidPoint,
  to: RaidPoint,
  ticks: number,
  runLimitX: number,
): RaidPoint {
  const bounded = limitRaidPlacement(to, ticks, runLimitX);
  if (bounded === to) return to;
  const travel = raidRoadTravel(ticks);
  const dx = to.x - from.x;
  const dz = to.z - travel - from.z;
  const tx = bounded.x === to.x || dx === 0 ? 1 : (bounded.x - from.x) / dx;
  const tz = bounded.z === to.z || dz === 0 ? 1 : (bounded.z - travel - from.z) / dz;
  const fraction = Math.max(0, Math.min(tx, tz));
  return { x: from.x + dx * fraction, z: from.z + dz * fraction + travel };
}

/** One dash plan supplies both its road-relative motion and wagon-relative preview. */
export function planRaidDash(
  from: RaidRunner,
  point: RaidPoint,
  ticks: number,
  travel: { readonly aerialVolley?: true; readonly travelFrame?: 'wagon' },
) {
  const { aerialVolley } = travel;
  const aerialRoadAnchored = aerialVolley && from.retreat ? (true as const) : undefined;
  const formationTarget = travel.travelFrame === 'wagon' && !from.retreat ? point : undefined;
  const roadTicks = (aerialVolley && !aerialRoadAnchored) || formationTarget ? 0 : ticks;
  const to = limitRaidDash(from, point, roadTicks, from.runLimitX);
  const end = raidDashPositionAt(
    { from, to, ticks, aerialVolley, aerialRoadAnchored, formationTarget },
    ticks,
    from.runLimitX,
  );
  return { to, end, aerialVolley, aerialRoadAnchored, formationTarget };
}

/** Keep the current position and turn only the remaining airborne travel. */
export function steerRaidAerialDash(runner: Runner) {
  const dash = runner.dash;
  if (!dash?.airSteering || aerialTravelFraction(dash.elapsed) >= 1) return;
  const facing = raidSteeringYaw(runner);
  if (Math.abs(facing - (dash.facing ?? 0)) < 1e-9) return;
  dash.facing = facing;
  dash.airSteering.turn = {
    from: { x: runner.x, z: runner.z },
    age: dash.elapsed,
    direction: raidDirectionFromYaw(facing),
  };
}

function raidDashPositionAt(
  dash: Pick<
    RaidDash,
    | 'from'
    | 'to'
    | 'ticks'
    | 'aerialVolley'
    | 'aerialRoadAnchored'
    | 'formationTarget'
    | 'airSteering'
  >,
  age: number,
  runLimitX: number,
): RaidPoint {
  const { from, to, ticks, formationTarget, aerialVolley, aerialRoadAnchored, airSteering } = dash;
  const end = formationTarget ?? to;
  const t = aerialVolley ? aerialTravelFraction(age) : age / ticks;
  const turn = airSteering?.turn;
  if (airSteering && turn && age >= turn.age) {
    const travelled = airSteering.range * (t - aerialTravelFraction(turn.age));
    const point = raidPointAlongDirection(turn.from, turn.direction, travelled);
    const roadTicks = turn.direction.dz < 0 ? age - turn.age : 0;
    return limitRaidPlacement(raidGroundPointAfter(point, roadTicks), 0, runLimitX);
  }
  const point = { x: from.x + (end.x - from.x) * t, z: from.z + (end.z - from.z) * t };
  if (aerialVolley)
    return aerialRoadAnchored
      ? limitRaidPlacement(raidGroundPointAfter(point, age), 0, runLimitX)
      : point;
  // Full Moon keeps its speed up to the wall and can still be tapped there to spin.
  return formationTarget
    ? limitRaidDash(from, point, 0, runLimitX)
    : raidGroundPointAfter(point, age);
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
    const age = r.dash.elapsed + subtick;
    const rise = clamp((age - 3) / 5, 0, 1);
    const fall = clamp((36 - age) / 8, 0, 1);
    const smooth = (t: number) => t * t * (3 - 2 * t);
    const lift = smooth(rise);
    const apex = r.dash.aerialApexMetres ?? legacyAerialVolleyApexMetres;
    return apex * lift * smooth(fall) + (r.dash.takeoffHeight ?? 0) * (1 - lift);
  }
  if (r.air && !r.launchDuration) return airHeightAfter(r, subtick);
  return r.leap
    ? raidLeapHeight(Math.min(1, (r.leap.elapsed + subtick) / RAID_LEAP_TICKS))
    : jumpHeight(
        Math.max(0, r.jumping - subtick),
        r.launchDuration || (r.heroView.escapeTicks ? 2 * RAID_HZ : RAID_JUMP_TICKS),
        r.launchDuration ? r.launchFromHeight : 0,
      );
}
/** Keep the height and downward momentum of an interrupted airborne skill. */
export function fallFromRaidSkill(r: Runner) {
  const height = raidRunnerHeight(r);
  if (height > 0) startRaidFall(r, height, Math.min(0, raidRunnerHeight(r, 1) - height));
}

export function interruptRaidTravel(r: Runner, cancelLeap: boolean) {
  if (r.dash?.aerialVolley || (cancelLeap && r.leap)) fallFromRaidSkill(r);
  r.dash = null;
  if (cancelLeap) r.leap = null;
}

export function applyRaidForcedMotion(r: Runner, attacker: RaidRunner, motion: RaidForcedMotion) {
  if (r.trainingDummy) return;
  if (motion.kind === RaidEffectKind.KnockUp) {
    r.launchFromHeight = raidRunnerHeight(r);
    r.dash = r.leap = null;
    r.air = null;
    r.jumping = r.launchDuration = motion.ticks;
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
  const to = limitRaidPlacement(
    {
      x: origin.x + (separation ? dx / separation : 0) * reach,
      z: origin.z + (separation ? dz / separation : 1) * reach,
    },
    0,
    r.runLimitX,
  );
  displaceRaidRunner(r, to, attacker.slot);
}

/** Predict the next ground position, or sample an earlier pose within the active dash for its trail. */
export function raidRunnerPositionAfter(r: RaidRunner, ticks: number): RaidPoint {
  // A runner locked in place keeps pace with the wagon, including during Full Moon's sweep.
  if (
    r.trainingDummy ||
    r.stunned ||
    r.launchDuration ||
    (r.staggered && !r.leap) ||
    r.heroView.rootedTicks
  )
    return { x: r.x, z: r.z };
  const { runLimitX } = r;
  if (r.dash)
    return raidDashPositionAt(r.dash, Math.min(r.dash.ticks, r.dash.elapsed + ticks), runLimitX);
  if (r.leap) {
    const { from, to, elapsed } = r.leap;
    const age = Math.min(RAID_LEAP_TICKS, elapsed + ticks);
    const t = age / RAID_LEAP_TICKS;
    const end = limitRaidPlacement(to, RAID_LEAP_TICKS, runLimitX);
    const point = { x: from.x + (end.x - from.x) * t, z: from.z + (end.z - from.z) * t };
    return raidGroundPointAfter(point, age);
  }
  // Keep steering intent through a stagger so held controls resume on recovery.
  const speed = (1 - (activeSlow(r)?.percent ?? 0) / 100) * (r.hasteTicks ? 1.2 : 1);
  const movementBonus = (r.modifiers.moveSpeedPercent ?? 0) / 100;
  const seconds = r.respawn ? 0 : (ticks / RAID_HZ) * speed * (1 + movementBonus);
  const stride = RAID_STRAFE_SPEED * seconds;
  const road = raidRoadTravel(ticks);
  const unmodified = forwardTravel(r, ticks);
  const relativeTravel = unmodified * speed;
  const travel =
    r.walkBackward || r.appliedBrake > 1
      ? (unmodified + road) * speed * (1 + movementBonus) - road
      : relativeTravel + (relativeTravel + road) * movementBonus;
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
export function jumpHeight(ticks: number, duration = RAID_JUMP_TICKS, fromHeight = 0) {
  const t = clamp(ticks / duration, 0, 1);
  // The inherited height eases out by landing, with the same final velocity as a ground launch.
  return 4 * RAID_LOCOMOTION.jumpApexMetres * t * (1 - t) + fromHeight * t * t;
}
