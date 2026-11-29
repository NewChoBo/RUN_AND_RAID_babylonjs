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
  readonly rearward?: (read: CombatRead) => boolean;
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
  const enemies = read.enemies(center, radius);
  if (area.kind === 'circle' && area.belowHeight === undefined) return enemies;
  const rearward = area.kind === 'sector' && area.rearward?.(read);
  return enemies.filter((id) => {
    if (id === 'wagon' && area.kind === 'sector') {
      if (rearward) return false;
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
    return (
      area.kind === 'circle' ||
      Math.atan2(Math.abs(point.x - center.x), (point.z - center.z) * (rearward ? -1 : 1)) <=
        area.halfAngle
    );
  });
}
