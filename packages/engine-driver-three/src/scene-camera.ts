import { PerspectiveCamera } from 'three';
import type { PerspectiveLens, SceneCamera } from '@run-and-raid/engine-core/camera.ts';
import { threeX } from './game-coordinates.ts';

export function createSceneCamera({
  fov,
  near,
  far,
}: PerspectiveLens): SceneCamera & { camera: PerspectiveCamera } {
  const camera = new PerspectiveCamera((fov * 180) / Math.PI, 1, near, far);
  return {
    camera,
    setPose({ eye, look }) {
      camera.position.set(threeX(eye.x), eye.y, eye.z);
      camera.lookAt(threeX(look.x), look.y, look.z);
      camera.updateMatrixWorld();
    },
  };
}
