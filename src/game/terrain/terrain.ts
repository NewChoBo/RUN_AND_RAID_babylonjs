/**
 * Ground with height and obstacles, the same for every mode (docs/architecture/COMBAT.md#지형).
 *
 * A map is authored as a list of shapes (`TerrainSpec`) and baked into a grid that answers the
 * questions the simulation asks each tick (`TerrainQuery`). Game space keeps +X right, +Y up and
 * +Z forward, in metres. Every answer is deterministic: plain arithmetic on the baked grid, never
 * a renderer's mesh.
 */

/** A point on the ground plane. */
export interface TerrainPoint {
  readonly x: number;
  readonly z: number;
}

/** A point in space: `y` is height above the map's zero. */
export interface TerrainPoint3 extends TerrainPoint {
  readonly y: number;
}

/** An axis-aligned rectangle on the ground plane, by its centre and half extents. */
export interface TerrainRect {
  readonly x: number;
  readonly z: number;
  readonly halfX: number;
  readonly halfZ: number;
}

/** A raised floor a body can stand on: a platform, a step, a rock top. */
export interface TerrainPlatform extends TerrainRect {
  readonly kind: 'platform';
  /** Height of its top, in metres. */
  readonly top: number;
}

/** Something no body passes or stands on, which blocks sight and shots up to its top. */
export interface TerrainWall extends TerrainRect {
  readonly kind: 'wall';
  readonly top: number;
}

/**
 * A slope between two heights along one axis: `from` at the low edge (`-axis` side), `to` at the
 * high edge. Bodies walk it whatever its steepness.
 */
export interface TerrainRamp extends TerrainRect {
  readonly kind: 'ramp';
  readonly axis: 'x' | 'z';
  readonly from: number;
  readonly to: number;
}

/** A place that hurts or hinders a body standing in it. */
export interface TerrainHazard extends TerrainRect {
  readonly kind: 'hazard';
  /** `pit`: a fall, after which the body is put back where it last stood. `mire`: slows. */
  readonly effect: 'pit' | 'mire';
}

/**
 * A gentle mound of the ground itself, filling the ellipse inside its rectangle: `top` metres high
 * at the centre, falling smoothly to the ground at the ellipse's edge. Bodies walk over it.
 */
export interface TerrainHill extends TerrainRect {
  readonly kind: 'hill';
  readonly top: number;
}

export type TerrainShape =
  TerrainPlatform | TerrainWall | TerrainRamp | TerrainHazard | TerrainHill;

/** Height the hills of `shapes` add to the ground at (x, z): the highest hill there, 0 off them. */
export function hillHeight(shapes: readonly TerrainShape[], x: number, z: number): number {
  let highest = 0;
  for (const shape of shapes) {
    if (shape.kind !== 'hill') continue;
    const d = Math.hypot((x - shape.x) / shape.halfX, (z - shape.z) / shape.halfZ);
    if (d < 1) highest = Math.max(highest, (shape.top * (1 + Math.cos(Math.PI * d))) / 2);
  }
  return highest;
}

/**
 * One box a placed object takes up, as the object stands before it is turned: its centre and half
 * extents in metres from the object's centre, and its top above the object's base.
 */
export interface TerrainCollider {
  readonly x: number;
  readonly z: number;
  readonly halfX: number;
  readonly halfZ: number;
  readonly height: number;
  /** Height of the underside above the placement base. */
  readonly bottom?: number;
  /** Both kinds block within their vertical span. Only a platform supports feet on its top. */
  readonly kind: 'wall' | 'platform';
}

/**
 * Something set on the ground, such as a building, a rock or a crate, with the boxes it takes up.
 * It stands on the ground under its centre, laid by the map's shapes, unless `y` gives its base.
 */
export interface TerrainPlacement {
  readonly x: number;
  readonly z: number;
  /** Quarter turns about the vertical: its boxes stay square to the map. */
  readonly turns?: 0 | 1 | 2 | 3;
  readonly y?: number;
  readonly colliders: readonly TerrainCollider[];
}

export type PlacedBox = (TerrainPlatform | TerrainWall) & { readonly bottom: number };

/** The box a placed object's collider takes up on the map, turned with it and set on its base. */
export function placedCollider(
  placement: TerrainPlacement,
  collider: TerrainCollider,
  base: number,
): PlacedBox {
  const turns = placement.turns ?? 0;
  const sin = [0, 1, 0, -1][turns]!,
    cos = [1, 0, -1, 0][turns]!;
  const across = sin !== 0;
  return {
    kind: collider.kind,
    x: placement.x + collider.x * cos + collider.z * sin,
    z: placement.z - collider.x * sin + collider.z * cos,
    halfX: across ? collider.halfZ : collider.halfX,
    halfZ: across ? collider.halfX : collider.halfZ,
    top: base + collider.height,
    bottom: base + (collider.bottom ?? 0),
  };
}

/** A map as authored. Later shapes are laid over earlier ones. */
export interface TerrainSpec {
  readonly id: string;
  /** Full extent along X and Z, centred on the origin. Outside it nothing can stand. */
  readonly sizeX: number;
  readonly sizeZ: number;
  /** Side of one grid cell, in metres. */
  readonly cell: number;
  /** Height of the open ground. */
  readonly base: number;
  readonly shapes: readonly TerrainShape[];
  /** Objects set on the ground after its shapes: buildings, rocks, crates. */
  readonly placements?: readonly TerrainPlacement[];
  readonly spawn: TerrainPoint;
}

/** Tunable limits of how bodies cross the ground. */
export interface TerrainLimits {
  /** The highest edge a body walks up without jumping. */
  readonly step: number;
}

export const bodyHeight = 1.8;

export const defaultTerrainLimits: TerrainLimits = { step: 0.45 };

/** The baked map: what the simulation asks about the ground. */
export interface TerrainQuery {
  /** Remove a breakable placement's collision surfaces for the rest of this match. */
  removePlacement?(index: number): void;
  /** The authored shapes and the boxes of the placed objects, for exact edge checks. */
  readonly shapes?: readonly TerrainShape[];
  /** The base each of the map's placed objects stands on, in the order they were placed. */
  readonly placed?: readonly number[];
  readonly id: string;
  readonly limits: TerrainLimits;
  /** Extent of the ground a body may stand on. */
  readonly bounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  /**
   * Height of the floor under a point: the open ground, a platform's top, a ramp's slope there.
   * Inside a wall or outside the bounds, the height of that wall's top or of the edge respectively;
   * whether a body may be there is `blocked`'s question.
   */
  groundAt(x: number, z: number): number;
  /** Highest walkable surface within a step of the feet, or the underlying terrain. */
  supportAt(x: number, z: number, feet: number): number;
  /** Whether a body's whole footprint clears the placed boxes. */
  boxesClear?(x: number, z: number, feet: number, radius: number): boolean;
  /** Feet height at first contact with a box ceiling or platform on a vertical sweep. */
  verticalContact?(
    x: number,
    z: number,
    from: number,
    to: number,
    radius: number,
  ): number | undefined;
  /** Whether a body with its feet at `feet` may stand at the point (inside the bounds, not in a wall, and the floor no more than `step` above its feet). */
  standable(x: number, z: number, feet: number, height?: number): boolean;
  /**
   * Move a body with its feet at `feet` from `from` by (`dx`, `dz`). Where the way is blocked it
   * slides along the blocking edge, one axis at a time, and stops short of it. `radius` keeps the
   * body's edge, not only its centre, out of walls and off edges too high to climb.
   */
  move(
    from: TerrainPoint,
    dx: number,
    dz: number,
    feet: number,
    radius?: number,
    height?: number,
  ): TerrainPoint;
  /** Whether the straight line from `a` to `b` passes through a wall or under a floor. */
  rayBlocked(a: TerrainPoint3, b: TerrainPoint3): boolean;
  /** The hazard at a point, the last laid shape winning, if any. */
  hazardAt(x: number, z: number): TerrainHazard['effect'] | undefined;
}

/** Open ground of one height and no obstacles, inside a square: the plain field. */
export function flatTerrain(
  size: number,
  base = 0,
  limits: TerrainLimits = defaultTerrainLimits,
): TerrainQuery {
  const half = size / 2;
  const bounds = { minX: -half, maxX: half, minZ: -half, maxZ: half };
  const inside = (x: number, z: number) =>
    x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
  const clampTo = (value: number, low: number, high: number) =>
    Math.max(low, Math.min(high, value));
  return {
    id: 'flat',
    limits,
    bounds,
    groundAt: () => base,
    supportAt: () => base,
    standable: (x, z, feet) => inside(x, z) && base - feet <= limits.step,
    move(from, dx, dz, _feet, radius = 0) {
      return {
        x: clampTo(from.x + dx, bounds.minX + radius, bounds.maxX - radius),
        z: clampTo(from.z + dz, bounds.minZ + radius, bounds.maxZ - radius),
      };
    },
    rayBlocked: (a, b) => a.y < base || b.y < base,
    hazardAt: () => undefined,
  };
}
