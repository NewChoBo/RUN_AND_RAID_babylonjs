import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { PerspectiveLens, SceneCamera } from '@run-and-raid/engine-core/camera.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';

export function createSceneCamera(
  scene: Scene,
  name: string,
  { fov, near, far }: PerspectiveLens,
  start: Vec3,
): SceneCamera & { camera: FreeCamera } {
  const camera = new FreeCamera(name, new Vector3(start.x, start.y, start.z), scene);
  camera.fov = fov;
  camera.minZ = near;
  camera.maxZ = far;
  const target = new Vector3();
  return {
    camera,
    setPose({ eye, look }) {
      camera.position.set(eye.x, eye.y, eye.z);
      camera.setTarget(target.set(look.x, look.y, look.z));
    },
  };
}
