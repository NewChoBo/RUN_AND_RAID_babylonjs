import type { Vec3 } from './vec3.ts';

/** Absolute coordinates in the host's input space. */
export type ScreenPoint = Readonly<{ clientX: number; clientY: number }>;

export type WorldRay = Readonly<{ origin: Vec3; direction: Vec3 }>;

export interface SceneViewport {
  rayAt(cursor: ScreenPoint): WorldRay | undefined;
  projectToScreen(point: Vec3): ScreenPoint;
}

/** Top-left normalized screen coordinates and signed depth (-1 near, +1 far). */
export type ProjectedPoint = Readonly<{ x: number; y: number; depth: number }>;

export interface ProjectedViewport extends SceneViewport {
  /** Project a game-space point without clipping it to the visible rectangle. */
  project(point: Vec3): ProjectedPoint;
}
