import type { CombatPoint } from '#game/combat/combat-state.ts';

export type ScreenPoint = Readonly<{ clientX: number; clientY: number }>;

type WorldVector = Readonly<{ x: number; y: number; z: number }>;

export function groundAimInRange(
  origin: WorldVector,
  direction: WorldVector,
  caster: CombatPoint,
  range: number,
) {
  // Preserve the bearing above the horizon, where the forward ray misses the ground.
  const down = -direction.y;
  const dx = (origin.x - caster.x) * down + origin.y * direction.x;
  const dz = (origin.z - caster.z) * down + origin.y * direction.z;
  const length = Math.hypot(dx, dz);
  const inside = down > 0 && length <= range * down;
  if (!length) return { point: { ...caster }, limited: !inside };
  // Leave a margin so rounding cannot move a rim cast outside the simulation's range.
  const scale = inside ? 1 / down : Math.max(0, range - 1e-7) / length;
  return { point: { x: caster.x + dx * scale, z: caster.z + dz * scale }, limited: !inside };
}
