import type { BlobDraw, Ink } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';

/** Keep the ground mark at the floor while contact fades over the first radius of a jump. */
export function actorShadow(
  feet: Vec3,
  floor: number,
  surfaceOffset: number,
  radius: number,
  ink: Ink,
  contactVisibility = 1,
): BlobDraw {
  const clearance = Math.max(0, feet.y - floor);
  return {
    kind: 'blob',
    center: { x: feet.x, y: floor + surfaceOffset, z: feet.z },
    radius,
    ink,
    contact: contactVisibility * Math.max(0, 1 - clearance / radius),
  };
}
