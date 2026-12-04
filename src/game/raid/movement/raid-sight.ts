import { BASIC_HALF_ANGLE, type CombatSight, type SightAim } from '../../combat/combat-ground.ts';
import type { RaidAim, RaidPoint, RaidRunner } from '../raid-view.ts';
import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';

export const RAID_CAMERA = { fov: 0.94, near: 0.3, far: 125 } as const;
const halfSlope = Math.tan(RAID_CAMERA.fov / 2);

export type RaidCameraRig = Readonly<{ height: number; distance: number; pitch: number }>;

const chaseRig: RaidCameraRig = { height: 4.05, distance: 8.6, pitch: (10.9 * Math.PI) / 180 };
const groundAimRig: RaidCameraRig = { height: 4.53, distance: 12.6, pitch: (16 * Math.PI) / 180 };
const selectionRig: RaidCameraRig = { ...chaseRig, height: 4.48, distance: 17.1 };

export function raidCameraRig(kind?: RaidAim['kind']): RaidCameraRig {
  switch (kind) {
    case 'target':
    case 'ward':
      return selectionRig;
    case 'direction':
    case 'field':
    case 'leap':
      return groundAimRig;
    default:
      return chaseRig;
  }
}

export function raidCameraPose(runner: RaidPoint, rig: RaidCameraRig = chaseRig): CameraPose {
  const eyeZ = runner.z - rig.distance;
  const lookDistance = 12;
  return {
    eye: { x: runner.x, y: rig.height, z: eyeZ },
    look: {
      x: runner.x,
      y: rig.height - lookDistance * Math.tan(rig.pitch),
      z: runner.z + (lookDistance - rig.distance),
    },
  };
}

// The cone faces along the road by default. Its ground outline uses the same half-angle.
export const RAID_BASIC_HALF_ANGLE = BASIC_HALF_ANGLE;
export function inBasicAttackArc(runner: RaidPoint, target: RaidPoint, facing = 0) {
  const heading = Math.atan2(target.x - runner.x, target.z - runner.z);
  const offset = heading - facing;
  const angle = facing === 0 ? heading : Math.atan2(Math.sin(offset), Math.cos(offset));
  return Math.abs(angle) <= RAID_BASIC_HALF_ANGLE;
}

export function inRaidSight(
  runner: RaidPoint,
  target: RaidPoint,
  height: number,
  aspect: number,
  rig?: RaidCameraRig,
) {
  const { eye, look } = raidCameraPose(runner, rig);
  const dx = look.x - eye.x,
    dy = look.y - eye.y,
    dz = look.z - eye.z;
  const horizontal = Math.hypot(dx, dz),
    length = Math.hypot(horizontal, dy);
  const x = target.x - eye.x,
    y = height - eye.y,
    z = target.z - eye.z;
  // Project the aim point onto the camera's right, up and forward axes (vertical FOV).
  const right = (dz * x - dx * z) / horizontal;
  const along = (dx * x + dz * z) / horizontal;
  const up = (horizontal * y - dy * along) / length;
  const depth = (horizontal * along + dy * y) / length;
  return (
    depth >= RAID_CAMERA.near &&
    depth <= RAID_CAMERA.far &&
    Math.abs(up) <= depth * halfSlope &&
    Math.abs(right) <= depth * halfSlope * aspect + 1e-10
  );
}

/** Clip the wagon's near-to-far side at its aim height. The chase camera looks straight along +Z. */
export function visibleWagonSide(
  runner: RaidPoint,
  near: RaidPoint,
  farZ: number,
  aspect: number,
  rig?: RaidCameraRig,
) {
  const height = 2;
  if (inRaidSight(runner, near, height, aspect, rig)) return near;
  const far = { x: near.x, z: farZ };
  if (!inRaidSight(runner, far, height, aspect, rig)) return;
  // Both endpoints stand in front of the chase camera. At this height only the side plane
  // can cut the edge of the carriage. Solve |right| = depth * tan(fov/2) * aspect.
  const { eye, look } = raidCameraPose(runner, rig);
  const dy = look.y - eye.y,
    dz = look.z - eye.z;
  const depth = Math.abs(near.x - eye.x) / (halfSlope * aspect);
  const z = eye.z + (depth * Math.hypot(dy, dz) - (height - eye.y) * dy) / dz;
  return { x: near.x, z: Math.max(near.z, Math.min(farZ, z)) };
}

export const standardAspect = 16 / 9;

/**
 * What a runner sees through its chase camera. `playerAspect` is the local player's screen.
 * Bots see their own chase view, independently of the local player's device.
 */
export function raidSight(playerAspect: () => number) {
  const aspect = (viewer: RaidRunner) => (viewer.slot === 0 ? playerAspect() : standardAspect);
  const rig = (aim?: SightAim) => aim && raidCameraRig(aim);
  return {
    canSee: (viewer, point, height, aim) =>
      inRaidSight(viewer, point, height, aspect(viewer), rig(aim)),
    basicReaches: (runner, point) => inBasicAttackArc(runner, point),
    wagonSide: (viewer: RaidRunner, near: RaidPoint, farZ: number, aim?: SightAim) =>
      visibleWagonSide(viewer, near, farZ, aspect(viewer), rig(aim)),
  } satisfies CombatSight & Record<'wagonSide', unknown>;
}
