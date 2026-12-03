import type { Vec3 } from './vec3.ts';

export type CameraPose = Readonly<{ eye: Vec3; look: Vec3 }>;

export interface PerspectiveLens {
  /** Vertical field of view in radians. */
  readonly fov: number;
  readonly near: number;
  readonly far: number;
}

export interface SceneCamera {
  setPose(pose: CameraPose): void;
}
