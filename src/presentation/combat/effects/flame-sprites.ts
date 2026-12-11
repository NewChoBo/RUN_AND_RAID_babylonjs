import type { SpriteDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';

/** The red of a flame's tongue and the yellow of its hot core, and how much of each shows. */
const tongue = { color: '#ff4a12', opacity: 0.78 } as const;
const core = { color: '#ffd45c', opacity: 0.62, width: 0.52, height: 0.72 } as const;

/**
 * A tongue of fire facing the camera, standing on the bottom of its box: the red body of the
 * `flame` light mask laid over what is behind it, and a narrower, shorter yellow core added to it.
 * `center` is the middle of the whole flame; `rotation` sways it in the screen plane.
 */
export function flameSprites(
  center: Vec3,
  width: number,
  height: number,
  opacity: number,
  rotation = 0,
): SpriteDraw[] {
  if (opacity <= 0 || width <= 0 || height <= 0) return [];
  const coreHeight = height * core.height;
  return [
    {
      kind: 'sprite',
      center,
      width,
      height,
      rotation,
      ink: {
        color: tongue.color,
        opacity: Math.min(1, opacity * tongue.opacity),
        pattern: 'flame',
        blend: 'normal',
      },
    },
    {
      kind: 'sprite',
      // The core stands on the same embers as the tongue.
      center: { x: center.x, y: center.y - (height - coreHeight) / 2, z: center.z },
      width: width * core.width,
      height: coreHeight,
      rotation,
      ink: {
        color: core.color,
        opacity: Math.min(1, opacity * core.opacity),
        pattern: 'flame',
        blend: 'add',
      },
    },
  ];
}
