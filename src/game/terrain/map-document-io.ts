/**
 * Reading and writing the map document (docs/architecture/MAP.md). The reader takes untrusted
 * JSON, checks every value and copies only the fields it knows; an older version would be brought
 * up to the current one here, at the boundary, and nowhere else.
 */
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { MapAction, MapCondition, MapEvent, MapScenario } from '../session/map-scenario.ts';
import type { TerrainShape } from './terrain.ts';
import {
  mapDocumentFormat,
  mapDocumentOldest,
  mapDocumentVersion,
  mapSpaceAxes,
  type MapArea,
  type MapAsset,
  type MapAssetBounds,
  type MapBody,
  type MapBox,
  type MapColliderRow,
  type MapColliderSet,
  type MapDocument,
  type MapLook,
  type MapMeta,
  type MapNavArea,
  type MapNavigation,
  type MapPlacement,
  type MapPoint,
  type MapRead,
  type MapRect,
  type MapRegion,
  type MapRules,
  type MapSpace,
  type MapSpawn,
  type MapStructure,
  type MapVisual,
} from './map-document.ts';

/** A bad value, named by its path in the document. */
export class MapFormatError extends Error {}

type Fields = Readonly<Record<string, unknown>>;

const fail = (path: string, problem: string): never => {
  throw new MapFormatError(`${path}: ${problem}`);
};

export function fields(value: unknown, path: string): Fields {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'must be an object');
  return value as Fields;
}

export function text(value: unknown, path: string, empty = false): string {
  if (typeof value !== 'string') return fail(path, 'must be a string');
  if (!empty && !value) fail(path, 'must not be empty');
  return value;
}

export function number(
  value: unknown,
  path: string,
  limits: { min?: number; above?: number; integer?: boolean } = {},
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fail(path, 'must be a number');
  if (limits.integer && !Number.isInteger(value)) fail(path, 'must be a whole number');
  if (limits.min !== undefined && value < limits.min) fail(path, `must be at least ${limits.min}`);
  if (limits.above !== undefined && value <= limits.above)
    fail(path, `must be more than ${limits.above}`);
  return value;
}

function flag(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') fail(path, 'must be true or false');
  return value as boolean;
}

function oneOf<const T extends string | number>(
  value: unknown,
  path: string,
  options: readonly T[],
) {
  if (!options.includes(value as T)) fail(path, `must be one of ${options.join(', ')}`);
  return value as T;
}

export function list<T>(value: unknown, path: string, item: (value: unknown, path: string) => T) {
  if (!Array.isArray(value)) return fail(path, 'must be a list');
  return value.map((entry, index) => item(entry, `${path}[${index}]`));
}

/** `{ [key]: read(value) }` when the field is there, else nothing to spread. */
function optional<K extends string, T>(
  from: Fields,
  key: K,
  path: string,
  read: (value: unknown, path: string) => T,
): { [P in K]?: T } {
  return from[key] === undefined
    ? {}
    : ({ [key]: read(from[key], `${path}.${key}`) } as { [P in K]?: T });
}

/** Ids of `items` must be unique. */
export function unique(items: readonly { id: string }[], path: string) {
  const seen = new Set<string>();
  items.forEach(({ id }, index) => {
    if (seen.has(id)) fail(`${path}[${index}].id`, `repeats ${JSON.stringify(id)}`);
    seen.add(id);
  });
  return seen;
}

const size = { min: 0 };

export function readRect(value: unknown, path: string): MapRect {
  const v = fields(value, path);
  const rect = {
    minX: number(v.minX, `${path}.minX`),
    maxX: number(v.maxX, `${path}.maxX`),
    minZ: number(v.minZ, `${path}.minZ`),
    maxZ: number(v.maxZ, `${path}.maxZ`),
  };
  if (rect.maxX <= rect.minX) fail(`${path}.maxX`, 'must be more than minX');
  if (rect.maxZ <= rect.minZ) fail(`${path}.maxZ`, 'must be more than minZ');
  return rect;
}

function readPoint(value: unknown, path: string): MapPoint {
  const v = fields(value, path);
  return { x: number(v.x, `${path}.x`), z: number(v.z, `${path}.z`) };
}

function readVec3(value: unknown, path: string): Vec3 {
  const v = fields(value, path);
  return { x: number(v.x, `${path}.x`), y: number(v.y, `${path}.y`), z: number(v.z, `${path}.z`) };
}

/** A position and its `ground` flag: grounded positions keep y at 0. */
function readStanding(v: Fields, path: string) {
  const position = readVec3(v.position, `${path}.position`);
  const ground = optional(v, 'ground', path, flag);
  if (ground.ground && position.y !== 0) fail(`${path}.position.y`, 'must be 0 on the ground');
  return { position, ...ground };
}

function readMeta(value: unknown, path: string): MapMeta {
  const v = fields(value, path);
  return {
    id: text(v.id, `${path}.id`),
    name: text(v.name, `${path}.name`, true),
    ...optional(v, 'description', path, (d, p) => text(d, p, true)),
    ...optional(v, 'view', path, (d, p) => oneOf(d, p, ['quarter', 'third'])),
    ...optional(v, 'generator', path, (d, p) => text(d, p, true)),
  };
}

function readSpace(value: unknown, path: string): MapSpace {
  const v = fields(value, path);
  oneOf(v.units, `${path}.units`, ['metre']);
  const axes = fields(v.axes, `${path}.axes`);
  for (const key of ['right', 'up', 'forward'] as const)
    oneOf(axes[key], `${path}.axes.${key}`, [mapSpaceAxes[key]]);
  return {
    units: 'metre',
    axes: mapSpaceAxes,
    bounds: readRect(v.bounds, `${path}.bounds`),
    base: number(v.base, `${path}.base`),
    cell: number(v.cell, `${path}.cell`, { above: 0 }),
  };
}

function readBounds(value: unknown, path: string): MapAssetBounds {
  const v = fields(value, path);
  return {
    x: number(v.x, `${path}.x`),
    z: number(v.z, `${path}.z`),
    halfX: number(v.halfX, `${path}.halfX`, size),
    halfZ: number(v.halfZ, `${path}.halfZ`, size),
    height: number(v.height, `${path}.height`, size),
  };
}

function readAsset(value: unknown, path: string): MapAsset {
  const v = fields(value, path);
  return {
    id: text(v.id, `${path}.id`),
    uri: text(v.uri, `${path}.uri`),
    ...optional(v, 'name', path, text),
    ...optional(v, 'shadows', path, (d, p) => oneOf(d, p, ['cast', 'receive', 'none'])),
    ...optional(v, 'fog', path, flag),
    ...optional(v, 'keepOrigin', path, flag),
    ...optional(v, 'bounds', path, readBounds),
  };
}

export function readPlacement(value: unknown, path: string): MapPlacement {
  const v = fields(value, path);
  return {
    id: text(v.id, `${path}.id`),
    asset: text(v.asset, `${path}.asset`),
    ...readStanding(v, path),
    yaw: number(v.yaw, `${path}.yaw`),
    scale: number(v.scale, `${path}.scale`, { above: 0 }),
    ...optional(v, 'body', path, text),
  };
}

const lookKeys = ['platform', 'wall', 'ramp', 'pit', 'mire'] as const;
function readLook(value: unknown, path: string): MapLook {
  const v = fields(value, path);
  const look: Record<string, string> = {};
  for (const key of lookKeys) {
    if (v[key] === undefined) continue;
    const colour = text(v[key], `${path}.${key}`);
    if (!/^#[0-9a-f]{6}$/i.test(colour)) fail(`${path}.${key}`, 'must be an sRGB hex colour');
    look[key] = colour;
  }
  return look;
}

function readVisual(value: unknown, path: string): MapVisual {
  const v = fields(value, path);
  return {
    assets: list(v.assets, `${path}.assets`, readAsset),
    placements: list(v.placements, `${path}.placements`, readPlacement),
    ...optional(v, 'look', path, readLook),
  };
}

function readRectShape(v: Fields, path: string) {
  return {
    x: number(v.x, `${path}.x`),
    z: number(v.z, `${path}.z`),
    halfX: number(v.halfX, `${path}.halfX`, size),
    halfZ: number(v.halfZ, `${path}.halfZ`, size),
  };
}

export function readShape(value: unknown, path: string): TerrainShape {
  const v = fields(value, path);
  const kind = oneOf(v.kind, `${path}.kind`, ['platform', 'wall', 'ramp', 'hazard', 'hill']);
  const rect = readRectShape(v, path);
  switch (kind) {
    case 'platform':
    case 'wall':
    case 'hill':
      return { kind, ...rect, top: number(v.top, `${path}.top`) };
    case 'ramp':
      return {
        kind,
        ...rect,
        axis: oneOf(v.axis, `${path}.axis`, ['x', 'z']),
        from: number(v.from, `${path}.from`),
        to: number(v.to, `${path}.to`),
      };
    case 'hazard':
      return { kind, ...rect, effect: oneOf(v.effect, `${path}.effect`, ['pit', 'mire']) };
  }
}

function readBox(value: unknown, path: string): MapBox {
  const v = fields(value, path);
  return {
    x: number(v.x, `${path}.x`),
    z: number(v.z, `${path}.z`),
    halfX: number(v.halfX, `${path}.halfX`, size),
    halfZ: number(v.halfZ, `${path}.halfZ`, size),
    height: number(v.height, `${path}.height`),
    ...optional(v, 'bottom', path, number),
    kind: oneOf(v.kind, `${path}.kind`, ['wall', 'platform']),
  };
}

function readColliderRow(value: unknown, path: string): MapColliderRow {
  const row = list(value, path, (n, p) => number(n, p));
  if (row.length !== 6) fail(path, 'must be [x, z, halfX, halfZ, bottom, height]');
  if (row[2]! < 0 || row[3]! < 0) fail(path, 'must not have a negative half extent');
  return row as unknown as MapColliderRow;
}

function readColliderSet(value: unknown, path: string): MapColliderSet {
  const v = fields(value, path);
  return {
    id: text(v.id, `${path}.id`),
    kind: oneOf(v.kind, `${path}.kind`, ['wall', 'platform']),
    rows: list(v.rows, `${path}.rows`, readColliderRow),
  };
}

export function readBody(value: unknown, path: string): MapBody {
  const v = fields(value, path);
  return {
    id: text(v.id, `${path}.id`),
    ...readStanding(v, path),
    ...optional(v, 'turns', path, (d, p) => oneOf(d, p, [1, 2, 3])),
    ...optional(v, 'colliders', path, (d, p) => {
      const use = fields(d, p);
      return {
        set: text(use.set, `${p}.set`),
        scale: number(use.scale, `${p}.scale`, { above: 0 }),
      };
    }),
    boxes: list(v.boxes, `${path}.boxes`, readBox),
  };
}

function readSpawn(value: unknown, path: string): MapSpawn {
  const v = fields(value, path);
  return {
    id: text(v.id, `${path}.id`),
    ...readStanding(v, path),
    ...optional(v, 'yaw', path, number),
    ...optional(v, 'team', path, (d, p) => number(d, p, { min: 0, integer: true })),
    ...optional(v, 'region', path, text),
  };
}

function readArea(value: unknown, path: string): MapArea {
  const v = fields(value, path);
  const kind = oneOf(v.kind, `${path}.kind`, ['rect', 'circle']);
  const x = number(v.x, `${path}.x`),
    z = number(v.z, `${path}.z`);
  return kind === 'rect'
    ? {
        kind,
        x,
        z,
        halfX: number(v.halfX, `${path}.halfX`, size),
        halfZ: number(v.halfZ, `${path}.halfZ`, size),
      }
    : { kind, x, z, radius: number(v.radius, `${path}.radius`, { above: 0 }) };
}

function readRegion(value: unknown, path: string): MapRegion {
  const v = fields(value, path);
  return {
    id: text(v.id, `${path}.id`),
    area: readArea(v.area, `${path}.area`),
    ...optional(v, 'tags', path, (d, p) => list(d, p, (t, q) => text(t, q))),
  };
}

function readStructure(value: unknown, path: string): MapStructure {
  const v = fields(value, path);
  return {
    id: text(v.id, `${path}.id`),
    body: text(v.body, `${path}.body`),
    team: number(v.team, `${path}.team`, { min: 0, integer: true }),
    x: number(v.x, `${path}.x`),
    z: number(v.z, `${path}.z`),
    halfX: number(v.halfX, `${path}.halfX`, size),
    halfZ: number(v.halfZ, `${path}.halfZ`, size),
    height: number(v.height, `${path}.height`, size),
  };
}

const whole = { min: 0, integer: true };

function readCondition(value: unknown, path: string): MapCondition {
  const v = fields(value, path);
  const kind = oneOf(v.kind, `${path}.kind`, [
    'kills',
    'soleSurvivor',
    'destroyed',
    'start',
    'elapsed',
    'region',
  ]);
  switch (kind) {
    case 'kills':
      return { kind, count: number(v.count, `${path}.count`, { min: 1, integer: true }) };
    case 'destroyed':
      return { kind, object: text(v.object, `${path}.object`) };
    case 'elapsed':
      return { kind, seconds: number(v.seconds, `${path}.seconds`, whole) };
    case 'region':
      return v.region !== undefined
        ? { kind, region: text(v.region, `${path}.region`) }
        : {
            kind,
            x: number(v.x, `${path}.x`),
            z: number(v.z, `${path}.z`),
            radius: number(v.radius, `${path}.radius`, { above: 0 }),
          };
    default:
      return { kind };
  }
}

function readAction(value: unknown, path: string): MapAction {
  const v = fields(value, path);
  const kind = oneOf(v.kind, `${path}.kind`, ['message', 'score', 'win', 'lose']);
  if (kind === 'message') return { kind, text: text(v.text, `${path}.text`, true) };
  if (kind === 'score')
    return { kind, points: number(v.points, `${path}.points`, { min: 1, integer: true }) };
  return { kind };
}

function readEvent(value: unknown, path: string): MapEvent {
  const v = fields(value, path);
  return {
    id: text(v.id, `${path}.id`),
    when: readCondition(v.when, `${path}.when`),
    action: readAction(v.action, `${path}.action`),
  };
}

function readScenario(value: unknown, path: string): MapScenario {
  const v = fields(value, path);
  const events = list(v.events, `${path}.events`, readEvent);
  unique(events, `${path}.events`);
  return {
    target: number(v.target, `${path}.target`, whole),
    limit: number(v.limit, `${path}.limit`, whole),
    events,
  };
}

function readNavArea(value: unknown, path: string): MapNavArea {
  const v = fields(value, path);
  const area: MapNavArea = {
    area: readArea(v.area, `${path}.area`),
    ...optional(v, 'cost', path, (d, p) => number(d, p, { above: 0 })),
    ...optional(v, 'blocked', path, flag),
  };
  if (area.cost === undefined && !area.blocked) fail(path, 'must give a cost or block the way');
  return area;
}

function readNavigation(value: unknown, path: string): MapNavigation {
  const v = fields(value, path);
  return {
    ...optional(v, 'radius', path, (d, p) => number(d, p, { above: 0 })),
    ...optional(v, 'links', path, (d, p) =>
      list(d, p, (link, q) => {
        const l = fields(link, q);
        return {
          from: readPoint(l.from, `${q}.from`),
          to: readPoint(l.to, `${q}.to`),
          ...optional(l, 'both', q, flag),
          ...optional(l, 'cost', q, (c, r) => number(c, r, size)),
        };
      }),
    ),
    ...optional(v, 'areas', path, (d, p) => list(d, p, readNavArea)),
  };
}

function readRules(value: unknown, path: string): MapRules {
  const v = fields(value, path);
  return {
    ground: list(v.ground, `${path}.ground`, readShape),
    ...optional(v, 'colliders', path, (d, p) => list(d, p, readColliderSet)),
    bodies: list(v.bodies, `${path}.bodies`, readBody),
    spawns: list(v.spawns, `${path}.spawns`, readSpawn),
    regions: list(v.regions, `${path}.regions`, readRegion),
    structures: list(v.structures, `${path}.structures`, readStructure),
    scenario: readScenario(v.scenario, `${path}.scenario`),
    ...optional(v, 'navigation', path, readNavigation),
  };
}

/**
 * Checks a format tag and version, the first fields any map file names. Versions from `oldest`
 * on read; each is a subset of the next, so nothing older needs bringing up yet.
 */
export function readHeader(
  value: unknown,
  format: string,
  version: number,
  oldest = version,
): Fields {
  const v = fields(value, '$');
  if (v.format !== format) fail('$.format', `must be ${JSON.stringify(format)}`);
  if (
    typeof v.version !== 'number' ||
    !Number.isInteger(v.version) ||
    v.version < oldest ||
    v.version > version
  )
    fail(
      '$.version',
      typeof v.version === 'number' && v.version > version
        ? `${v.version} is newer than this reader (${version})`
        : oldest === version
          ? `must be ${version}`
          : `must be ${oldest} to ${version}`,
    );
  return v;
}

/**
 * Ids are unique within each list and every reference names something in the document. `whole`
 * false skips references, for the shared part of a document split into sectors.
 */
export function checkReferences(doc: MapDocument, whole = true) {
  const assets = unique(doc.visual.assets, '$.visual.assets');
  unique(doc.visual.placements, '$.visual.placements');
  const bodies = unique(doc.rules.bodies, '$.rules.bodies');
  const sets = unique(doc.rules.colliders ?? [], '$.rules.colliders');
  unique(doc.rules.spawns, '$.rules.spawns');
  const regions = unique(doc.rules.regions, '$.rules.regions');
  unique(doc.rules.structures, '$.rules.structures');
  if (!doc.rules.spawns.length) fail('$.rules.spawns', 'must name where the player starts');
  doc.rules.scenario.events.forEach(({ when }, i) => {
    if (when.kind === 'region' && 'region' in when && !regions.has(when.region))
      fail(
        `$.rules.scenario.events[${i}].when.region`,
        `names no region ${JSON.stringify(when.region)}`,
      );
  });
  doc.rules.spawns.forEach(({ region }, i) => {
    if (region !== undefined && !regions.has(region))
      fail(`$.rules.spawns[${i}].region`, `names no region ${JSON.stringify(region)}`);
  });
  doc.rules.bodies.forEach((body, i) => {
    if (body.colliders && !sets.has(body.colliders.set))
      fail(
        `$.rules.bodies[${i}].colliders.set`,
        `names no collider set ${JSON.stringify(body.colliders.set)}`,
      );
  });
  if (!whole) return;
  const shown = new Set<string>();
  doc.visual.placements.forEach((p, i) => {
    const path = `$.visual.placements[${i}]`;
    if (!assets.has(p.asset)) fail(`${path}.asset`, `names no asset ${JSON.stringify(p.asset)}`);
    if (p.body === undefined) return;
    if (!bodies.has(p.body)) fail(`${path}.body`, `names no body ${JSON.stringify(p.body)}`);
    if (shown.has(p.body)) fail(`${path}.body`, `is shown by another placement already`);
    shown.add(p.body);
  });
  doc.rules.structures.forEach((s, i) => {
    if (!bodies.has(s.body))
      fail(`$.rules.structures[${i}].body`, `names no body ${JSON.stringify(s.body)}`);
  });
}

/** The fields of a whole document, without checking its references. */
export function readDocumentFields(v: Fields): MapDocument {
  return {
    format: mapDocumentFormat,
    version: mapDocumentVersion,
    meta: readMeta(v.meta, '$.meta'),
    space: readSpace(v.space, '$.space'),
    visual: readVisual(v.visual, '$.visual'),
    rules: readRules(v.rules, '$.rules'),
  };
}

/** Run a reader, turning a bad value into an error result. */
export function readSafely<T>(read: () => T): MapRead<T> {
  try {
    return { ok: true, value: read() };
  } catch (error) {
    if (error instanceof MapFormatError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Parse JSON text, or take a value already parsed. */
export function parsed(json: unknown): unknown {
  if (typeof json !== 'string') return json;
  try {
    return JSON.parse(json);
  } catch {
    return fail('$', 'is not JSON');
  }
}

/** Read a map document from JSON text or a parsed value. */
export function readMapDocument(json: unknown): MapRead<MapDocument> {
  return readSafely(() => {
    const doc = readDocumentFields(
      readHeader(parsed(json), mapDocumentFormat, mapDocumentVersion, mapDocumentOldest),
    );
    checkReferences(doc);
    return doc;
  });
}

/**
 * JSON text of a map file: a document, a sector manifest or a sector. Numbers that JSON cannot
 * hold (NaN, infinities) are refused rather than written as null.
 */
export function writeMapDocument(file: object, indent?: number): string {
  return JSON.stringify(
    file,
    (key, value) => {
      if (typeof value === 'number' && !Number.isFinite(value))
        throw new RangeError(`Map value ${key} is not a finite number`);
      return value;
    },
    indent,
  );
}
