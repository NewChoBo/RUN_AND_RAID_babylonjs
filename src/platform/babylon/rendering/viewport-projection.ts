import { Matrix, Vector3, type Camera, type Scene } from '@babylonjs/core';

export function createViewportProjection(scene: Scene, camera: Camera) {
  const point = new Vector3();
  const projected = new Vector3();
  return (x: number, y: number, z: number) => {
    // Project into the normalized viewport, independently of the drawing-buffer density.
    Vector3.ProjectToRef(
      point.set(x, y, z),
      Matrix.IdentityReadOnly,
      scene.getTransformMatrix(),
      camera.viewport,
      projected,
    );
    const { x: screenX, y: screenY, z: depth } = projected;
    return depth >= 0 && depth <= 1 && screenX >= 0 && screenX <= 1 && screenY >= 0 && screenY <= 1
      ? { x: screenX, y: screenY }
      : null;
  };
}
