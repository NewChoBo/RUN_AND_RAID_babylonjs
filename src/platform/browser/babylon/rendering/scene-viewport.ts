import { Matrix, Ray, Vector3, Viewport, type Camera } from '@babylonjs/core';
import type { SceneViewport } from '#engine-interface/viewport.ts';

export function createSceneViewport(
  camera: Camera,
  surface: Pick<HTMLCanvasElement, 'getBoundingClientRect'>,
): SceneViewport {
  const position = new Vector3();
  const screen = new Vector3();
  const viewport = new Viewport(0, 0, 0, 0);
  return {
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
      viewport.x = left;
      viewport.y = top;
      viewport.width = width;
      viewport.height = height;
      Vector3.ProjectToRef(
        position.set(point.x, point.y, point.z),
        Matrix.IdentityReadOnly,
        camera.getTransformationMatrix(),
        viewport,
        screen,
      );
      return { clientX: screen.x, clientY: screen.y };
    },
  };
}
