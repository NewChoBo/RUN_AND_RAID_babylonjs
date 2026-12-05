import type { InstancesSpec, StaticSpec } from '@run-and-raid/engine-core/contract/stage.ts';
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

function addRamp(items: Box[], ramp: TerrainRamp, base: number, cell: number) {
  const alongX = ramp.axis === 'x';
  const half = alongX ? ramp.halfX : ramp.halfZ;
  const count = Math.ceil((2 * half) / cell);
  for (let i = 0; i < count; i++) {
    const fraction = (i + 0.5) / count;
    const offset = (2 * fraction - 1) * half;
    const rect = alongX
      ? { ...ramp, x: ramp.x + offset, halfX: half / count }
      : { ...ramp, z: ramp.z + offset, halfZ: half / count };
    items.push(box(rect, base, ramp.from + (ramp.to - ramp.from) * fraction));
  }
}

export function terrainStatics(spec: TerrainSpec, look?: Partial<TerrainLook>): StaticSpec[] {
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
  for (const shape of spec.shapes) {
    if (shape.kind === 'ramp') addRamp(groups.ramp, shape, spec.base, spec.cell);
    else if (shape.kind === 'hazard')
      groups[shape.effect].push(box(shape, spec.base, spec.base + minHeight));
    else groups[shape.kind].push(box(shape, spec.base, shape.top));
  }
  return kinds
    .filter((kind) => groups[kind].length > 0)
    .map((kind) => ({
      kind: 'instances',
      id: `terrain:${spec.id}:${kind}`,
      mesh: 'box',
      color: look?.[kind] ?? defaultLook[kind],
      items: groups[kind],
    }));
}
