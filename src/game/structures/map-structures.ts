import { fromLegacyHealth } from '../combat/health-units.ts';
import { Deployables, type Deployable } from '../combat/deployables.ts';
import {
  placedCollider,
  type PlacedBox,
  type TerrainPlacement,
  type TerrainQuery,
} from '../terrain/terrain.ts';

export interface MapStructureSpec {
  readonly id: string;
  readonly placement: number;
  readonly team: number;
  readonly x: number;
  readonly z: number;
  readonly halfX: number;
  readonly halfZ: number;
  readonly height: number;
}
export class MapStructures {
  readonly destroyed = new Set<string>();
  readonly removedPlacements = new Set<number>();
  readonly items: readonly (Deployable & { spec: MapStructureSpec; box: PlacedBox })[];
  constructor(
    specs: readonly MapStructureSpec[],
    terrain: TerrainQuery,
    placements: readonly TerrainPlacement[],
  ) {
    const objects = new Deployables<{
      spec: MapStructureSpec;
      box: PlacedBox;
      hitBoxes: readonly PlacedBox[];
    }>();
    for (const spec of specs) {
      const { x, z, team } = spec;
      const bottom = terrain.placed?.[spec.placement] ?? 0;
      // Put the hittable face just outside the solid surface so a hit on it precedes a wall contact.
      const box = {
        kind: 'wall' as const,
        x,
        z,
        bottom,
        top: bottom + spec.height + 0.06,
        halfX: spec.halfX + 0.06,
        halfZ: spec.halfZ + 0.06,
      };
      const placement = placements[spec.placement];
      const hitBoxes = placement?.colliders.map((c) => {
        const b = placedCollider(placement, c, bottom);
        return {
          ...b,
          halfX: b.halfX + 0.06,
          halfZ: b.halfZ + 0.06,
          top: b.top + 0.06,
          bottom: b.bottom - 0.06,
        };
      });
      objects.place(
        { x, z },
        0,
        { slot: -1, team },
        {
          maxHp: fromLegacyHealth(60),
          lifetimeTicks: Infinity,
          contactRadius: Math.max(spec.halfX, spec.halfZ),
        },
        { spec, box, hitBoxes: hitBoxes?.length ? hitBoxes : [box] },
      );
    }
    this.items = objects.items;
  }
  settle(terrain: TerrainQuery) {
    let changed = false;
    for (const { spec, vitals } of this.items) {
      if (vitals.hp > 0 || this.destroyed.has(spec.id)) continue;
      this.destroyed.add(spec.id);
      this.removedPlacements.add(spec.placement);
      terrain.removePlacement?.(spec.placement);
      changed = true;
    }
    return changed;
  }
}
