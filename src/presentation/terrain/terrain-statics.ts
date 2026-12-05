import type {
  GroundSpec,
  InstancesSpec,
  StaticSpec,
} from '@run-and-raid/engine-core/contract/stage.ts';
import type { TerrainRect, TerrainRamp, TerrainSpec } from '#game/terrain/terrain.ts';

const kinds = ['platform', 'wall', 'ramp', 'pit', 'mire'] as const;
type TerrainKind = (typeof kinds)[number];
/** One sRGB hex colour per batch of boxes. */
export type TerrainLook = Readonly<Record<TerrainKind, string>>;

const defaultLook: TerrainLook = {
  platform: '#aaa58f',
  wall: '#645f53',
  ramp: '#918978',
  pit: '#252824',
  mire: '#71583c',
};
const minHeight = 0.02;
type Box = InstancesSpec['items'][number];

function box(rect: TerrainRect, base: number, top: number): Box {
  // Extend shallow boxes downwards to keep the authored walking height.
  const halfHeight = Math.max(minHeight, top - base) / 2;
  return {
    position: { x: rect.x, y: top - halfHeight, z: rect.z },
    size: { x: rect.halfX, y: halfHeight, z: rect.halfZ },
    yaw: 0,
  };
}

/**
 * A textured surface laid on the tops of raised ground and along ramps, so they read as the same
 * earth as the field around them rather than bare boxes.
 */
export interface TerrainSurface {
  readonly url: string;
  readonly asset: string;
  /** Metres one repeat of the texture covers. */
  readonly repeatMetres: number;
  /** sRGB hex multiplied into the texture. */
  readonly color?: string;
}
/** How far a surface lies over the box under it. */
const surfaceLift = 0.012;

/** A surface over a rectangle: flat at `top`, or rising along a ramp's axis. */
function surfaceOver(
  id: string,
  rect: TerrainRect,
  surface: TerrainSurface,
  top: number,
  ramp?: TerrainRamp,
): GroundSpec {
  const size = 2 * rect.halfX;
  const length = 2 * rect.halfZ;
  // One tile each way: the corners carry a ramp's two heights, rows from -Z and columns from -X.
  const rise = ramp ? ramp.to - ramp.from : 0;
  return {
    kind: 'ground',
    id,
    center: { x: rect.x, z: rect.z },
    size,
    length,
    y: (ramp ? ramp.from : top) + surfaceLift,
    subdivisions: 1,
    ...(ramp && {
      heights: ramp.axis === 'x' ? [0, rise, 0, rise] : [0, 0, rise, rise],
    }),
    ...(surface.color && { color: surface.color }),
    texture: { url: surface.url, asset: surface.asset, repeat: size / surface.repeatMetres },
    receiveShadows: true,
  };
}

function addRamp(items: Box[], ramp: TerrainRamp, base: number, cell: number, under = false) {
  const alongX = ramp.axis === 'x';
  const half = alongX ? ramp.halfX : ramp.halfZ;
  const count = Math.ceil((2 * half) / cell);
  for (let i = 0; i < count; i++) {
    const fraction = (i + 0.5) / count;
    const offset = (2 * fraction - 1) * half;
    const rect = alongX
      ? { ...ramp, x: ramp.x + offset, halfX: half / count }
      : { ...ramp, z: ramp.z + offset, halfZ: half / count };
    // Under a surface each tread stops at its low edge, so none pokes through the slope.
    const at = under ? i / count : fraction;
    items.push(box(rect, base, ramp.from + (ramp.to - ramp.from) * at));
  }
}

/**
 * The boxes of a map's ground shapes in batches by kind. With a `surface`, platform tops and ramps
 * are also laid with it.
 */
export function terrainStatics(
  spec: TerrainSpec,
  look?: Partial<TerrainLook>,
  surface?: TerrainSurface,
): StaticSpec[] {
  if (!Number.isFinite(spec.cell) || spec.cell <= 0) {
    throw new RangeError('Terrain cell size must be positive and finite');
  }
  const groups: Record<TerrainKind, Box[]> = {
    platform: [],
    wall: [],
    ramp: [],
    pit: [],
    mire: [],
  };
  const surfaces: GroundSpec[] = [];
  for (const [index, shape] of spec.shapes.entries()) {
    const id = `terrain:${spec.id}:surface:${index}`;
    if (surface && shape.kind === 'platform')
      surfaces.push(surfaceOver(id, shape, surface, shape.top));
    if (surface && shape.kind === 'ramp') surfaces.push(surfaceOver(id, shape, surface, 0, shape));
    // A hill is the ground itself: the field's ground is raised over it (`hillHeight`).
    if (shape.kind === 'hill') continue;
    if (shape.kind === 'ramp') addRamp(groups.ramp, shape, spec.base, spec.cell, !!surface);
    else if (shape.kind === 'hazard')
      groups[shape.effect].push(box(shape, spec.base, spec.base + minHeight));
    else groups[shape.kind].push(box(shape, spec.base, shape.top));
  }
  const boxes = kinds
    .filter((kind) => groups[kind].length > 0)
    .map((kind): StaticSpec => ({
      kind: 'instances',
      id: `terrain:${spec.id}:${kind}`,
      mesh: 'box',
      color: look?.[kind] ?? defaultLook[kind],
      items: groups[kind],
    }));
  return [...boxes, ...surfaces];
}
