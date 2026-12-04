import { Matrix, Ray, Vector3, type Camera } from '@babylonjs/core';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { ProjectedViewport } from '@run-and-raid/engine-core/viewport.ts';

export function createSceneViewport(
  camera: Camera,
  surface: Pick<HTMLCanvasElement, 'getBoundingClientRect'>,
): ProjectedViewport {
  const screen = new Vector3();
  function project({ x, y, z }: Vec3) {
    camera.getViewMatrix();
    camera.getProjectionMatrix();
    Vector3.TransformCoordinatesFromFloatsToRef(x, y, z, camera.getTransformationMatrix(), screen);
    const engine = camera.getEngine();
    const depth = engine.isNDCHalfZRange ? 2 * screen.z - 1 : screen.z;
    return {
      x: (1 + screen.x) / 2,
      y: (1 - screen.y) / 2,
      depth: engine.useReverseDepthBuffer ? -depth : depth,
    };
  }
  return {
    project,
    rayAt(cursor) {
      const { left, top, width, height } = surface.getBoundingClientRect();
      if (!width || !height) return;
      return Ray.CreateNew(
        cursor.clientX - left,
        cursor.clientY - top,
        width,
        height,
        Matrix.IdentityReadOnly,
        camera.getViewMatrix(),
        camera.getProjectionMatrix(),
      );
    },
    projectToScreen(point) {
      const { left, top, width, height } = surface.getBoundingClientRect();
      const { x, y } = project(point);
      return { clientX: left + x * width, clientY: top + y * height };
    },
  };
}
