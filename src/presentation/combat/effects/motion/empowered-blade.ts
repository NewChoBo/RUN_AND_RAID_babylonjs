import type { ShapeDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { BoneEdge } from '@run-and-raid/engine-core/contract/report.ts';
import type { HeroFxProfile } from '#content/combat/hero-fx/types.ts';

type BladeStyle = NonNullable<HeroFxProfile['unboundBlade']>;

/**
 * The blade of light an empowered hero's weapon grows: tapering layers laid along the weapon's
 * measured edge and past its tip, hung on the weapon's bone so they follow the pose. They pulse
 * with the match clock. A driver that cannot reach the bone leaves them out.
 */
export function empoweredBladeDraws(
  style: BladeStyle,
  node: number,
  bone: string,
  edge: BoneEdge,
  now: number,
): ShapeDraw[] {
  const { inner, tip } = edge;
  const { extension, layers, pulsePerTick } = style;
  const x = (tip.x - inner.x) * extension,
    y = (tip.y - inner.y) * extension,
    z = (tip.z - inner.z) * extension;
  const length = Math.hypot(x, y, z);
  if (!length) return [];
  // A cone's point is its top: tip it from straight up onto the edge.
  const pitch = Math.acos(Math.max(-1, Math.min(1, y / length)));
  const yaw = Math.atan2(x, z);
  const center = { x: inner.x + x / 2, y: inner.y + y / 2, z: inner.z + z / 2 };
  const phase = Math.sin(now * pulsePerTick);
  return layers.map(({ width, color, opacity, pulse }) => ({
    kind: 'shape',
    shape: 'cone',
    center,
    size: { x: width, y: length, z: width },
    yaw,
    pitch,
    surface: 'flat',
    ink: { color, opacity: opacity + pulse * phase, blend: 'add' },
    socket: { node, bone },
  }));
}
