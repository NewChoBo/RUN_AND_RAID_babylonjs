import { Vector3 } from '@babylonjs/core';
import { RAID_COURSE_LIGHTING } from '#content/raid/arena/course-lighting.ts';
import { RAID_FRONT_Z, RAID_REAR_Z } from '#game/raid/movement/runner-motion.ts';
import { RAID_CAMERA, raidAimPullback, raidCameraPose } from '#game/raid/movement/raid-sight.ts';
import { RAID_ROAD_WIDTH } from '#game/raid/raid-rules.ts';

export function raidSunShadowProfile() {
  const tuning = RAID_COURSE_LIGHTING.sun.shadow;
  const rear = raidCameraPose({ x: 0, z: RAID_REAR_Z }, raidAimPullback('target')).eye.z;
  const far = RAID_FRONT_Z + RAID_CAMERA.far;
  const halfWidth = RAID_ROAD_WIDTH / 2 + tuning.roadsideMargin;
  const min = new Vector3(-halfWidth, 0, rear);
  return {
    ...tuning,
    bounds: { min, max: new Vector3(halfWidth, tuning.sceneryHeight, far) },
    enhancedBounds: { min, max: new Vector3(halfWidth, tuning.enhancedSceneryHeight, far) },
  };
}
