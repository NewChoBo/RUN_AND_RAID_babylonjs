import { Raycaster, Vector2, Vector3, type Camera } from 'three';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { ProjectedViewport } from '@run-and-raid/engine-core/viewport.ts';
import { threeX } from '@run-and-raid/engine-driver-three/game-coordinates.ts';

const gameVector = ({ x, y, z }: Vec3): Vec3 => ({ x: threeX(x), y, z });

/** What a Three camera itself projects and picks, in game coordinates. */
export function createGameViewport(
  camera: Camera,
  surface: Pick<HTMLCanvasElement, 'getBoundingClientRect'>,
): ProjectedViewport {
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const projected = new Vector3();
  function project({ x, y, z }: Vec3) {
    projected.set(threeX(x), y, z).project(camera);
    return { x: (1 + projected.x) / 2, y: (1 - projected.y) / 2, depth: projected.z };
  }
  return {
    project,
    rayAt(cursor) {
      const { left, top, width, height } = surface.getBoundingClientRect();
      if (!width || !height) return;
      pointer.set(
        ((cursor.clientX - left) / width) * 2 - 1,
        1 - ((cursor.clientY - top) / height) * 2,
      );
      raycaster.setFromCamera(pointer, camera);
      const { origin, direction } = raycaster.ray;
      return { origin: gameVector(origin), direction: gameVector(direction) };
    },
    projectToScreen(point) {
      const { left, top, width, height } = surface.getBoundingClientRect();
      const { x, y } = project(point);
      return { clientX: left + x * width, clientY: top + y * height };
    },
  };
}
