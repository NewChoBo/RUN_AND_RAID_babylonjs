import type { CombatRead } from '../heroes/hero-definition.ts';
import type { RaidPoint } from '../raid-view.ts';
import { wagonSectorContact } from '../arena/wagon.ts';
import { distance } from '../raid-rules.ts';

/** Horizontal metres in the wagon frame. Sectors default to +Z, with angles in radians. */
interface AreaRange {
  readonly radius: number | ((read: CombatRead) => number);
  readonly belowHeight?: number;
}
export interface CircleArea extends AreaRange {
  readonly kind: 'circle';
}
export interface SectorArea extends AreaRange {
  readonly kind: 'sector';
  readonly halfAngle: number;
  readonly rearwardYaw?: (read: CombatRead) => number | undefined;
}
export type AttackArea = CircleArea | SectorArea;
export const casterCircle: CircleArea = { kind: 'circle', radius: (read) => read.stats.radius };
export const fieldCircle: CircleArea = {
  kind: 'circle',
  radius: (read) => read.stats.radius + 0.6,
};
export function areaRadius(area: AttackArea, read: CombatRead) {
  return typeof area.radius === 'number' ? area.radius : area.radius(read);
}
export function areaTargets(read: CombatRead, area: AttackArea, center: RaidPoint, radius: number) {
  const enemies = read.damageTargets(center, radius);
  if (area.kind === 'circle' && area.belowHeight === undefined) return enemies;
  const yaw = area.kind === 'sector' ? area.rearwardYaw?.(read) : undefined;
  const diagonal = yaw !== undefined && yaw !== Math.PI;
  const sin = diagonal ? Math.sin(yaw) : 0;
  const cos = diagonal ? Math.cos(yaw) : 1;
  return enemies.filter((id) => {
    if (id === 'wagon' && area.kind === 'sector') {
      if (yaw !== undefined) return false;
      const contact = wagonSectorContact(center, read.tick(), area.halfAngle);
      return contact !== null && distance(center, contact) <= radius;
    }
    const point = read.position(id)!;
    if (
      area.belowHeight !== undefined &&
      'jumping' in point &&
      read.height(point) >= area.belowHeight
    )
      return false;
    if (area.kind === 'circle') return true;
    const dx = point.x - center.x;
    const dz = point.z - center.z;
    const angle = diagonal
      ? Math.atan2(Math.abs(dx * cos - dz * sin), dx * sin + dz * cos)
      : Math.atan2(Math.abs(dx), yaw === undefined ? dz : -dz);
    return angle <= area.halfAngle;
  });
}
