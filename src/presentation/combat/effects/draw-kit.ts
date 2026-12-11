import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Ink, PolylineDraw, SpriteDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import { lightBlend, type LightPattern } from '@run-and-raid/engine-core/fx.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import { rotatePoint, type Rotation } from '../../rendering/turn.ts';

/** A light's colour, the mask it is drawn through and how broken that mask's edge is. */
export interface LightInk {
  readonly color: string;
  readonly pattern: LightPattern;
  readonly roughness?: number | undefined;
}

/** Light of a pattern. Every pattern adds to the scene except smoke and darkness, which lie over it. */
export const lightInk = ({ color, pattern, roughness }: LightInk, opacity: number): Ink => ({
  color,
  opacity: Math.min(1, opacity),
  pattern,
  ...(roughness !== undefined && { roughness }),
  blend: lightBlend(pattern),
});

/**
 * A light facing the camera, `width` wide and `height` tall, or none when it would not show. A
 * `texture` shapes it in place of its pattern; `blend` overrides how its pattern lays it on.
 */
export function lightSprite(
  center: Vec3,
  width: number,
  opacity: number,
  ink: LightInk,
  {
    height = width,
    rotation = 0,
    texture,
    blend,
  }: {
    height?: number;
    rotation?: number;
    texture?: string | undefined;
    blend?: Ink['blend'];
  } = {},
): SpriteDraw[] {
  if (opacity <= 0 || width <= 0 || height <= 0) return [];
  const look = lightInk(ink, opacity);
  return [
    {
      kind: 'sprite',
      center,
      width,
      height,
      rotation,
      ink: { ...look, ...(texture && { texture }), ...(blend && { blend }) },
    },
  ];
}

/**
 * A band round a circle that need not lie flat: the circle of `radius` turned by `rotation`
 * about `center`, `band` metres across in its own plane. It is drawn as a closed ribbon.
 */
export function tiltedBand(
  center: Vec3,
  radius: number,
  band: number,
  rotation: Rotation,
  ink: Ink,
  segments = 40,
): PolylineDraw[] {
  if (radius <= 0 || band <= 0 || ink.opacity <= 0) return [];
  const points: Vec3[] = [];
  const offsets: Vec3[] = [];
  for (let index = 0; index < segments; index++) {
    const angle = (2 * Math.PI * index) / segments;
    const out = rotatePoint(rotation, { x: Math.sin(angle), y: 0, z: Math.cos(angle) });
    points.push({
      x: center.x + out.x * radius,
      y: center.y + out.y * radius,
      z: center.z + out.z * radius,
    });
    offsets.push({ x: (out.x * band) / 2, y: (out.y * band) / 2, z: (out.z * band) / 2 });
  }
  return [{ kind: 'polyline', points, offsets, closed: true, width: 0, ink }];
}

/**
 * A flat polygon filled from its middle to each corner, drawn as a ribbon whose edges run from the
 * middle to the outline. The corners go round the outline in order.
 */
export function fan(outline: readonly Vec3[], ink: Ink): PolylineDraw[] {
  if (outline.length < 3 || ink.opacity <= 0) return [];
  let [x, y, z] = [0, 0, 0];
  for (const corner of outline) [x, y, z] = [x + corner.x, y + corner.y, z + corner.z];
  const middle = { x: x / outline.length, y: y / outline.length, z: z / outline.length };
  const half = (corner: Vec3) => ({
    x: (corner.x - middle.x) / 2,
    y: (corner.y - middle.y) / 2,
    z: (corner.z - middle.z) / 2,
  });
  // The first corner closes the ribbon again, so it is no closed outline.
  const corners = [...outline, outline[0]!];
  return [
    {
      kind: 'polyline',
      points: corners.map((corner) => ({
        x: middle.x + (corner.x - middle.x) / 2,
        y: middle.y + (corner.y - middle.y) / 2,
        z: middle.z + (corner.z - middle.z) / 2,
      })),
      offsets: corners.map(half),
      closed: false,
      width: 0,
      ink,
    },
  ];
}

/**
 * The plane that faces a camera: `right` runs level across the view and `rise` up it, both of
 * unit length.
 */
export function cameraPlane({ eye, look }: CameraPose) {
  const reach = Math.hypot(look.x - eye.x, look.y - eye.y, look.z - eye.z) || 1;
  const facing = {
    x: (look.x - eye.x) / reach,
    y: (look.y - eye.y) / reach,
    z: (look.z - eye.z) / reach,
  };
  const level = Math.hypot(facing.x, facing.z) || 1;
  return {
    right: { x: facing.z / level, y: 0, z: -facing.x / level },
    rise: {
      x: (-facing.x * facing.y) / level,
      y: (facing.x * facing.x + facing.z * facing.z) / level,
      z: (-facing.z * facing.y) / level,
    },
  };
}
