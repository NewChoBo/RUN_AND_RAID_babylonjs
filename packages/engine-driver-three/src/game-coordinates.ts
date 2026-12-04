import { Raycaster, Vector2, Vector3, type Camera } from 'three';
import type { ProjectedViewport, ScreenPoint } from '@run-and-raid/engine-core/viewport.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';

// Keep up and forward unchanged when reflecting the game's left-handed space into Three.
export const threeX = (x: number) => -x;
export const threeYaw = (yaw: number) => -yaw;

export function gameGroundPoint(point: Pick<Vec3, 'x' | 'z'>) {
  return { x: threeX(point.x), z: point.z };
}

export function gameVector(point: Vec3): Vec3 {
  return { ...gameGroundPoint(point), y: point.y };
}

export function createGameViewport(
  camera: Camera,
  canvas: Pick<HTMLCanvasElement, 'getBoundingClientRect'>,
) {
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const projected = new Vector3();

  function projectScenePoint(x: number, y: number, z: number) {
    projected.set(x, y, z).project(camera);
    return { x: (1 + projected.x) / 2, y: (1 - projected.y) / 2, depth: projected.z };
  }

  function ray(cursor: ScreenPoint) {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    pointer.set(
      ((cursor.clientX - bounds.left) / bounds.width) * 2 - 1,
      1 - ((cursor.clientY - bounds.top) / bounds.height) * 2,
    );
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray;
  }
  const project = (x: number, y: number, z: number) => projectScenePoint(threeX(x), y, z);
  const viewport: ProjectedViewport = {
    project: ({ x, y, z }) => project(x, y, z),
    rayAt(cursor) {
      const value = ray(cursor);
      if (value)
        return { origin: gameVector(value.origin), direction: gameVector(value.direction) };
    },
    projectToScreen({ x, y, z }) {
      const point = project(x, y, z);
      const { left, top, width, height } = canvas.getBoundingClientRect();
      return { clientX: left + point.x * width, clientY: top + point.y * height };
    },
  };
  return {
    viewport,
    ray,
    project,
    projectScenePoint,
  };
}
