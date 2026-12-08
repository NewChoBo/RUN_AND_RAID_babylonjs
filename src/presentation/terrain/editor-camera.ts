import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import { mapSize } from '#content/terrain/map-draft.ts';

export const editorCamera: CameraPose = {
  eye: { x: 0, y: 42, z: -28 },
  look: { x: 0, y: 0, z: 0 },
};

export function editorFrustum(aspect: number) {
  const halfHeight = Math.max(mapSize.z / 2 + 0.5, (mapSize.x / 2 + 2) / aspect);
  return { halfHeight, halfWidth: halfHeight * aspect };
}
