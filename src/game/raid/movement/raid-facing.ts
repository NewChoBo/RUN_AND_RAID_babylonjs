import { attackTiming } from '../../../content/raid/balance/attack-timing.ts';
import type { RaidAction, RaidAim, RaidPoint, RaidRunner } from '../raid-view.ts';
import { RAID_LOCOMOTION } from '../raid-rules.ts';

type Steering = Pick<RaidRunner, 'side' | 'brake' | 'retreat'>;

export function raidSteeringYaw(runner: Steering) {
  const side = Math.abs(runner.side) < RAID_LOCOMOTION.steeringDeadZone ? 0 : runner.side;
  if (runner.retreat) return Math.atan2(side, -runner.brake);
  return (Math.sign(side) * Math.PI) / 2;
}

export function raidMovementFacing(runner: RaidRunner) {
  return runner.walkBackward ? raidSteeringYaw(runner) : runner.side * 0.25;
}

export function raidActionTicks(a: RaidAction) {
  // Full Moon starts along the current facing, including the tail of either original sword cast.
  if (a.hero === 'kaiken' && (a.skill === 0 || a.skill === 1))
    return attackTiming.kaiken.swordEnd[a.skill];
  return a.skill === 'basic' ? 10 : a.skill === 3 ? 24 : 16;
}

// A stronger attack keeps its facing when a basic attack overlaps its pose.
export function raidActiveAction(actions: readonly RaidAction[], slot: number, tick: number) {
  let active: RaidAction | undefined;
  for (const cue of actions) {
    if (
      cue.slot !== slot ||
      tick >= (cue.cancelledAt ?? Infinity) ||
      tick - cue.tick >= raidActionTicks(cue)
    )
      continue;
    if (
      !active ||
      cue.skill === 3 ||
      (active.skill !== 3 && (active.skill === 'basic' || cue.skill !== 'basic'))
    )
      active = cue;
  }
  return active;
}

export function raidPointFacing(from: Readonly<RaidPoint>, to: Readonly<RaidPoint>) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  return Math.hypot(dx, dz) > 1e-6 ? Math.atan2(dx, dz) : undefined;
}

/** Targeted casts preview the selected body. Empty ground supplies no target for a ward or bolt. */
export function raidAimFacing(aim: RaidAim) {
  if (!aim.point || aim.kind === 'pulse' || aim.status === 'unavailable') return;
  if ((aim.kind === 'target' || aim.kind === 'ward') && aim.target === undefined) return;
  return raidPointFacing(aim.origin, aim.point);
}

export function raidActionFacing(r: RaidRunner, active?: RaidAction) {
  const motion = r.leap ?? r.dash;
  return (
    r.dash?.facing ??
    (motion && raidPointFacing(motion.from, motion.to)) ??
    active?.facing ??
    (active && raidPointFacing(active.from, active.to))
  );
}

export function raidFacing(r: RaidRunner, active?: RaidAction) {
  return raidActionFacing(r, active) ?? raidMovementFacing(r);
}
