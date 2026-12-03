import type { Vec3 } from './vec3.ts';

/** Absolute coordinates in the host's input space. */
export type ScreenPoint = Readonly<{ clientX: number; clientY: number }>;

export type WorldRay = Readonly<{ origin: Vec3; direction: Vec3 }>;

export interface SceneViewport {
  rayAt(cursor: ScreenPoint): WorldRay | undefined;
  projectToScreen(point: Vec3): ScreenPoint;
}
