/**
 * A large map split into sector files (docs/architecture/MAP.md#구역): a manifest holds what the
 * whole map shares and lists the sectors, each sector file holds the ground shapes, bodies and
 * placements that stand in one square of a grid. A host reads the manifest, then only the sectors
 * near where play is; the core assembles them into one document without touching the network.
 */
import {
  checkReferences,
  fields,
  list,
  number,
  parsed,
  readBody,
  readDocumentFields,
  readHeader,
  readPlacement,
  readRect,
  readSafely,
  readShape,
  text,
  MapFormatError,
} from './map-document-io.ts';
import {
  bodyBoxes,
  colliderSets,
  mapDocumentFormat,
  mapDocumentVersion,
  type MapBody,
  type MapColliderSet,
  type MapDocument,
  type MapPlacement,
  type MapPoint,
  type MapRead,
  type MapRect,
} from './map-document.ts';
import { placedCollider, type TerrainShape } from './terrain.ts';

export const mapSectorsFormat = 'run-and-raid.map-sectors';
export const mapSectorFormat = 'run-and-raid.map-sector';
export const mapSectorsVersion = 2;
/** Version 1 sectors had no collider sets in their shared rules; they read as they are. */
export const mapSectorsOldest = 1;

/** A document's fields without its format tag: what a manifest shares with every sector. */
export type MapDocumentFields = Omit<MapDocument, 'format' | 'version'>;

/** One sector as the manifest lists it. */
export interface MapSectorEntry {
  readonly id: string;
  /** The square of the grid it owns: what stands with its centre in it. */
  readonly bounds: MapRect;
  /** Everything it holds reaches no further than this, which may pass its bounds. */
  readonly extent: MapRect;
  /** Address of its file, relative to the manifest. */
  readonly uri: string;
}

export interface MapSectorManifest {
  readonly format: typeof mapSectorsFormat;
  readonly version: typeof mapSectorsVersion;
  /** Everything but the ground shapes, bodies and placements, which the sectors hold. */
  readonly shared: MapDocumentFields;
  /** Side of a grid square, in metres, from the map's lowest corner. */
  readonly grid: { readonly size: number };
  readonly sectors: readonly MapSectorEntry[];
}

/** Where each item of a sector stood in the whole document, so layering and indices survive. */
export interface MapSectorOrder {
  readonly ground: readonly number[];
  readonly placements: readonly number[];
  readonly bodies: readonly number[];
}

export interface MapSector {
  readonly format: typeof mapSectorFormat;
  readonly version: typeof mapSectorsVersion;
  /** The map's id. */
  readonly map: string;
  readonly id: string;
  readonly ground: readonly TerrainShape[];
  readonly placements: readonly MapPlacement[];
  readonly bodies: readonly MapBody[];
  readonly order: MapSectorOrder;
}

export interface MapSplit {
  readonly manifest: MapSectorManifest;
  readonly sectors: readonly MapSector[];
}

const union = (a: MapRect | undefined, b: MapRect): MapRect =>
  a
    ? {
        minX: Math.min(a.minX, b.minX),
        maxX: Math.max(a.maxX, b.maxX),
        minZ: Math.min(a.minZ, b.minZ),
        maxZ: Math.max(a.maxZ, b.maxZ),
      }
    : b;

const around = (x: number, z: number, halfX: number, halfZ = halfX): MapRect => ({
  minX: x - halfX,
  maxX: x + halfX,
  minZ: z - halfZ,
  maxZ: z + halfZ,
});

function bodyExtent(body: MapBody, sets: ReadonlyMap<string, MapColliderSet>): MapRect {
  let extent = around(body.position.x, body.position.z, 0);
  const placement = { x: body.position.x, z: body.position.z, turns: body.turns, colliders: [] };
  for (const box of bodyBoxes(body, sets)) {
    const placed = placedCollider(placement, box, 0);
    extent = union(extent, around(placed.x, placed.z, placed.halfX, placed.halfZ));
  }
  return extent;
}

/** A turned asset stays inside the circle around its origin that holds its footprint. */
function placementExtent(placement: MapPlacement, doc: MapDocument): MapRect {
  const bounds = doc.visual.assets.find((asset) => asset.id === placement.asset)?.bounds;
  const reach = bounds
    ? (Math.hypot(bounds.x, bounds.z) + Math.hypot(bounds.halfX, bounds.halfZ)) * placement.scale
    : 0;
  return around(placement.position.x, placement.position.z, reach);
}

/**
 * Split a document into sectors of `size` metres. Each ground shape, body and placement goes to
 * the square its centre stands in (a placement with a body goes with its body); what stands past
 * the map's edge goes to the nearest square. Squares holding nothing get no file.
 */
export function splitMapDocument(
  doc: MapDocument,
  size: number,
  uri: (sector: string) => string = (sector) => `${doc.meta.id}.${sector}.json`,
): MapSplit {
  if (!(Number.isFinite(size) && size > 0)) throw new RangeError('Sector size must be positive');
  const { bounds } = doc.space;
  const columns = Math.max(1, Math.ceil((bounds.maxX - bounds.minX) / size));
  const rows = Math.max(1, Math.ceil((bounds.maxZ - bounds.minZ) / size));
  const clamp = (n: number, high: number) => Math.max(0, Math.min(high, n));
  const square = ({ x, z }: MapPoint) => {
    const i = clamp(Math.floor((x - bounds.minX) / size), columns - 1);
    const j = clamp(Math.floor((z - bounds.minZ) / size), rows - 1);
    return j * columns + i;
  };
  type Bucket = {
    ground: [number, TerrainShape][];
    placements: [number, MapPlacement][];
    bodies: [number, MapBody][];
    extent?: MapRect;
  };
  const buckets = new Map<number, Bucket>();
  const bucket = (key: number) => {
    let found = buckets.get(key);
    if (!found) buckets.set(key, (found = { ground: [], placements: [], bodies: [] }));
    return found;
  };
  doc.rules.ground.forEach((shape, index) => {
    const b = bucket(square(shape));
    b.ground.push([index, shape]);
    b.extent = union(b.extent, around(shape.x, shape.z, shape.halfX, shape.halfZ));
  });
  const bodySquare = new Map<string, number>();
  const sets = colliderSets(doc.rules);
  doc.rules.bodies.forEach((body, index) => {
    const key = square(body.position);
    bodySquare.set(body.id, key);
    const b = bucket(key);
    b.bodies.push([index, body]);
    b.extent = union(b.extent, bodyExtent(body, sets));
  });
  doc.visual.placements.forEach((placement, index) => {
    const linked = placement.body === undefined ? undefined : bodySquare.get(placement.body);
    const b = bucket(linked ?? square(placement.position));
    b.placements.push([index, placement]);
    b.extent = union(b.extent, placementExtent(placement, doc));
  });
  const sectors: MapSector[] = [];
  const entries: MapSectorEntry[] = [];
  for (const key of [...buckets.keys()].sort((a, b) => a - b)) {
    const b = buckets.get(key)!;
    const i = key % columns,
      j = Math.floor(key / columns);
    const id = `x${i}z${j}`;
    const minX = bounds.minX + i * size,
      minZ = bounds.minZ + j * size;
    entries.push({
      id,
      bounds: {
        minX,
        maxX: Math.min(bounds.maxX, minX + size),
        minZ,
        maxZ: Math.min(bounds.maxZ, minZ + size),
      },
      extent: b.extent!,
      uri: uri(id),
    });
    sectors.push({
      format: mapSectorFormat,
      version: mapSectorsVersion,
      map: doc.meta.id,
      id,
      ground: b.ground.map(([, shape]) => shape),
      placements: b.placements.map(([, placement]) => placement),
      bodies: b.bodies.map(([, body]) => body),
      order: {
        ground: b.ground.map(([index]) => index),
        placements: b.placements.map(([index]) => index),
        bodies: b.bodies.map(([index]) => index),
      },
    });
  }
  const { meta, space, visual, rules } = doc;
  return {
    manifest: {
      format: mapSectorsFormat,
      version: mapSectorsVersion,
      shared: {
        meta,
        space,
        visual: { ...visual, placements: [] },
        rules: { ...rules, ground: [], bodies: [] },
      },
      grid: { size },
      sectors: entries,
    },
    sectors,
  };
}

/** The sectors whose contents reach within `radius` of a point on the ground. */
export function sectorsNear(
  manifest: MapSectorManifest,
  point: MapPoint,
  radius: number,
): MapSectorEntry[] {
  return manifest.sectors.filter(({ extent }) => {
    const dx = Math.max(extent.minX - point.x, 0, point.x - extent.maxX);
    const dz = Math.max(extent.minZ - point.z, 0, point.z - extent.maxZ);
    return dx * dx + dz * dz <= radius * radius;
  });
}

const fail = (path: string, problem: string): never => {
  throw new MapFormatError(`${path}: ${problem}`);
};

function readOrder(
  value: unknown,
  path: string,
  lengths: Readonly<Record<keyof MapSectorOrder, readonly unknown[]>>,
): MapSectorOrder {
  const v = fields(value, path);
  const indices = (key: keyof MapSectorOrder) => {
    const read = list(v[key], `${path}.${key}`, (n, p) => number(n, p, { min: 0, integer: true }));
    if (read.length !== lengths[key].length)
      fail(`${path}.${key}`, `must give one place for each of the sector's ${key}`);
    return read;
  };
  return {
    ground: indices('ground'),
    placements: indices('placements'),
    bodies: indices('bodies'),
  };
}

/** Read a sector manifest from JSON text or a parsed value. */
export function readMapSectorManifest(json: unknown): MapRead<MapSectorManifest> {
  return readSafely(() => {
    const v = readHeader(parsed(json), mapSectorsFormat, mapSectorsVersion, mapSectorsOldest);
    const shared = readDocumentFields(fields(v.shared, '$.shared'));
    for (const [key, items] of [
      ['visual.placements', shared.visual.placements],
      ['rules.ground', shared.rules.ground],
      ['rules.bodies', shared.rules.bodies],
    ] as const)
      if (items.length) fail(`$.shared.${key}`, 'belongs in the sectors');
    checkReferences(shared, false);
    const grid = fields(v.grid, '$.grid');
    const sectors = list(v.sectors, '$.sectors', (entry, path): MapSectorEntry => {
      const e = fields(entry, path);
      return {
        id: text(e.id, `${path}.id`),
        bounds: readRect(e.bounds, `${path}.bounds`),
        extent: readRect(e.extent, `${path}.extent`),
        uri: text(e.uri, `${path}.uri`),
      };
    });
    if (new Set(sectors.map(({ id }) => id)).size !== sectors.length)
      fail('$.sectors', 'repeat a sector id');
    const { meta, space, visual, rules } = shared;
    return {
      format: mapSectorsFormat,
      version: mapSectorsVersion,
      shared: { meta, space, visual, rules },
      grid: { size: number(grid.size, '$.grid.size', { above: 0 }) },
      sectors,
    };
  });
}

/** Read one sector file from JSON text or a parsed value. */
export function readMapSector(json: unknown): MapRead<MapSector> {
  return readSafely(() => {
    const v = readHeader(parsed(json), mapSectorFormat, mapSectorsVersion, mapSectorsOldest);
    const ground = list(v.ground, '$.ground', readShape);
    const bodies = list(v.bodies, '$.bodies', readBody);
    const placements = list(v.placements, '$.placements', readPlacement);
    return {
      format: mapSectorFormat,
      version: mapSectorsVersion,
      map: text(v.map, '$.map'),
      id: text(v.id, '$.id'),
      ground,
      placements,
      bodies,
      order: readOrder(v.order, '$.order', { ground, placements, bodies }),
    };
  });
}

/**
 * One document from the manifest and some of its sectors, every item back in its place in the
 * whole map. With every sector it is the document that was split. With some, structures whose
 * bodies were not loaded are left out.
 */
export function mergeMapSectors(
  manifest: MapSectorManifest,
  sectors: readonly MapSector[],
): MapRead<MapDocument> {
  return readSafely(() => {
    const { shared } = manifest;
    const listed = new Set(manifest.sectors.map(({ id }) => id));
    const loaded = new Set<string>();
    const ground: [number, TerrainShape][] = [],
      placements: [number, MapPlacement][] = [],
      bodies: [number, MapBody][] = [];
    for (const sector of sectors) {
      const path = `sector ${sector.id}`;
      if (sector.map !== shared.meta.id) fail(path, `belongs to map ${sector.map}`);
      if (!listed.has(sector.id)) fail(path, 'is not in the manifest');
      if (loaded.has(sector.id)) fail(path, 'is loaded twice');
      loaded.add(sector.id);
      sector.ground.forEach((item, i) => ground.push([sector.order.ground[i]!, item]));
      sector.placements.forEach((item, i) => placements.push([sector.order.placements[i]!, item]));
      sector.bodies.forEach((item, i) => bodies.push([sector.order.bodies[i]!, item]));
    }
    const sorted = <T>(items: [number, T][], what: string) => {
      items.sort((a, b) => a[0] - b[0]);
      items.forEach(([place], i) => {
        if (i && items[i - 1]![0] === place) fail(`${what}[${place}]`, 'comes from two sectors');
      });
      return items.map(([, item]) => item);
    };
    const rules = {
      ...shared.rules,
      ground: sorted(ground, 'ground'),
      bodies: sorted(bodies, 'bodies'),
    };
    const present = new Set(rules.bodies.map(({ id }) => id));
    const doc: MapDocument = {
      format: mapDocumentFormat,
      version: mapDocumentVersion,
      meta: shared.meta,
      space: shared.space,
      visual: { ...shared.visual, placements: sorted(placements, 'placements') },
      rules: {
        ...rules,
        structures: rules.structures.filter(({ body }) => present.has(body)),
      },
    };
    checkReferences(doc);
    return doc;
  });
}

/**
 * Read the sectors a host fetches and assemble them. `read` returns a sector file's JSON for its
 * manifest entry; `near` keeps to the sectors reaching within a radius of a point.
 */
export async function loadMapSectors(
  manifest: MapSectorManifest,
  read: (entry: MapSectorEntry) => unknown,
  near?: MapPoint & { readonly radius: number },
): Promise<MapRead<MapDocument>> {
  const entries = near ? sectorsNear(manifest, near, near.radius) : manifest.sectors;
  const sectors: MapSector[] = [];
  for (const entry of entries) {
    const sector = readMapSector(await read(entry));
    if (!sector.ok) return { ok: false, error: `${entry.uri} ${sector.error}` };
    if (sector.value.id !== entry.id)
      return { ok: false, error: `${entry.uri}: holds sector ${sector.value.id}, not ${entry.id}` };
    sectors.push(sector.value);
  }
  return mergeMapSectors(manifest, sectors);
}
