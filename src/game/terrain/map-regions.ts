/**
 * The named areas of a map's rules (docs/architecture/MAP.md#영역): what scenario events,
 * spawns and modes refer to by id or tag instead of by coordinates. Plain arithmetic on the
 * document's rectangles and circles, the same in every host.
 */
import type { MapArea, MapPoint, MapRegion, MapSpawn } from './map-document.ts';

/** Whether a point on the ground lies in an area, its edge included. */
export function areaContains(area: MapArea, point: MapPoint): boolean {
  const dx = point.x - area.x,
    dz = point.z - area.z;
  return area.kind === 'rect'
    ? Math.abs(dx) <= area.halfX && Math.abs(dz) <= area.halfZ
    : dx * dx + dz * dz <= area.radius * area.radius;
}

/** A point of an area, spread evenly over it by two draws of `random` in [0, 1). */
export function areaPoint(area: MapArea, random: () => number): MapPoint {
  if (area.kind === 'rect')
    return {
      x: area.x + (2 * random() - 1) * area.halfX,
      z: area.z + (2 * random() - 1) * area.halfZ,
    };
  const angle = 2 * Math.PI * random();
  const reach = area.radius * Math.sqrt(random());
  return { x: area.x + reach * Math.sin(angle), z: area.z + reach * Math.cos(angle) };
}

/** The rectangle an area fills. */
export function areaBounds(area: MapArea) {
  const halfX = area.kind === 'rect' ? area.halfX : area.radius;
  const halfZ = area.kind === 'rect' ? area.halfZ : area.radius;
  return { minX: area.x - halfX, maxX: area.x + halfX, minZ: area.z - halfZ, maxZ: area.z + halfZ };
}

/** The regions of one map, looked up by id and tag. */
export class MapRegions {
  readonly #byId: ReadonlyMap<string, MapRegion>;
  readonly list: readonly MapRegion[];

  constructor(regions: readonly MapRegion[]) {
    this.list = regions;
    this.#byId = new Map(regions.map((region) => [region.id, region]));
  }

  get(id: string): MapRegion | undefined {
    return this.#byId.get(id);
  }

  /** Whether the point is in the region. A region the map does not have holds nothing. */
  contains(id: string, point: MapPoint): boolean {
    const region = this.#byId.get(id);
    return !!region && areaContains(region.area, point);
  }

  /** The regions a point lies in, in the map's order. */
  at(point: MapPoint): MapRegion[] {
    return this.list.filter((region) => areaContains(region.area, point));
  }

  /** The regions carrying a tag, in the map's order. */
  tagged(tag: string): MapRegion[] {
    return this.list.filter((region) => region.tags?.includes(tag));
  }

  /**
   * A place for a body in the region: points drawn from it in turn until `fit` accepts one, such as
   * `placementNear` keeping it off walls, and inside the region still. Undefined when the region is
   * not there or no draw fits within `tries`.
   */
  spawnPoint(
    id: string,
    random: () => number,
    fit: (point: MapPoint) => MapPoint | undefined = (point) => point,
    tries = 16,
  ): MapPoint | undefined {
    const region = this.#byId.get(id);
    if (!region) return;
    for (let i = 0; i < tries; i++) {
      const point = fit(areaPoint(region.area, random));
      if (point && areaContains(region.area, point)) return point;
    }
  }
}

/**
 * Where a body starts from a spawn: a point of its region when it names one, else its position,
 * each through `fit`. Undefined only when `fit` accepts neither.
 */
export function spawnPlace(
  spawn: MapSpawn,
  regions: MapRegions,
  random: () => number,
  fit: (point: MapPoint) => MapPoint | undefined = (point) => point,
): MapPoint | undefined {
  const drawn =
    spawn.region === undefined ? undefined : regions.spawnPoint(spawn.region, random, fit);
  return drawn ?? fit({ x: spawn.position.x, z: spawn.position.z });
}
