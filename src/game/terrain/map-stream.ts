/**
 * A world streamed in sectors during play (docs/architecture/MAP.md#경기-중-구역-교체): the
 * sectors around a point are baked into one terrain covering them alone, and as the point moves
 * sectors come in and go out. The host reads the files; the core keeps no network.
 */
import { buildTerrain, type TerrainWindow } from './build-terrain.ts';
import type { MapDocument, MapPoint, MapRect, MapRead } from './map-document.ts';
import { mapRuntime, type MapRuntime } from './map-runtime.ts';
import {
  mergeMapSectors,
  readMapSector,
  type MapSector,
  type MapSectorEntry,
  type MapSectorManifest,
} from './map-sectors.ts';
import { defaultTerrainLimits, type TerrainLimits, type TerrainQuery } from './terrain.ts';

export interface MapStreamOptions {
  /** Sectors whose squares come within this many metres of the point are baked. */
  readonly radius: number;
  /**
   * Metres past `radius` a baked sector stays, so a body walking along a border does not bake
   * the same sectors again and again. 0 when absent.
   */
  readonly keep?: number;
  readonly limits?: TerrainLimits;
}

/** What one update did. */
export interface MapStreamChange {
  /** Sector squares that came into and went out of the baked window, by id. */
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

const reaches = (rect: MapRect, point: MapPoint, radius: number) => {
  const dx = Math.max(rect.minX - point.x, 0, point.x - rect.maxX);
  const dz = Math.max(rect.minZ - point.z, 0, point.z - rect.maxZ);
  return dx * dx + dz * dz <= radius * radius;
};

const overlaps = (a: MapRect, b: MapRect) =>
  a.minX <= b.maxX && b.minX <= a.maxX && a.minZ <= b.maxZ && b.minZ <= a.maxZ;

/**
 * Sectors streamed around a point. `update` brings in the squares near it and lets go of those
 * that fell behind; the terrain is baked over the squares in play only, with every sector whose
 * contents reach into them, so the ground there is what the whole map's would be.
 *
 * `ground` stays the same object through every swap and answers from the latest bake, for holders
 * that keep a terrain for the whole match. Its `bounds` and `shapes` change with each swap.
 */
export class MapSectorStream {
  readonly manifest: MapSectorManifest;
  readonly #read: (entry: MapSectorEntry) => unknown;
  readonly #options: MapStreamOptions;
  readonly #files = new Map<string, MapSector>();
  #active: readonly MapSectorEntry[] = [];
  #document: MapDocument | undefined;
  #runtime: MapRuntime | undefined;
  #terrain: TerrainQuery | undefined;
  #window: TerrainWindow | undefined;
  readonly ground: TerrainQuery;

  /** `read` returns a sector file's JSON for its manifest entry, or a promise of it. */
  constructor(
    manifest: MapSectorManifest,
    read: (entry: MapSectorEntry) => unknown,
    options: MapStreamOptions,
  ) {
    if (!(options.radius >= 0) || !((options.keep ?? 0) >= 0))
      throw new RangeError('A stream needs a radius and a keep of at least 0');
    this.manifest = manifest;
    this.#read = read;
    this.#options = options;
    this.ground = this.#view();
  }

  /** Ids of the sector squares baked, in the manifest's order. */
  get active(): readonly string[] {
    return this.#active.map(({ id }) => id);
  }
  /** Ids of the sector files held: the active ones and those reaching into them. */
  get loaded(): readonly string[] {
    return [...this.#files.keys()];
  }
  /** The baked part of the map, by its edges. */
  get window(): TerrainWindow | undefined {
    return this.#window;
  }
  /** The merged document of the loaded sectors. */
  get document(): MapDocument | undefined {
    return this.#document;
  }
  get runtime(): MapRuntime | undefined {
    return this.#runtime;
  }
  /** The latest bake itself. */
  get terrain(): TerrainQuery | undefined {
    return this.#terrain;
  }

  /**
   * Bring the sectors around `point` in and let go of those out of reach, baking again when the
   * set changes. Resolves to what changed, or an error naming the file that did not read.
   */
  async update(point: MapPoint): Promise<MapRead<MapStreamChange>> {
    const { radius, keep = 0 } = this.#options;
    const held = new Set(this.#active.map(({ id }) => id));
    const active = this.manifest.sectors.filter(({ id, bounds }) =>
      reaches(bounds, point, held.has(id) ? radius + keep : radius),
    );
    const added = active.filter(({ id }) => !held.has(id)).map(({ id }) => id);
    const kept = new Set(active.map(({ id }) => id));
    const removed = this.#active.filter(({ id }) => !kept.has(id)).map(({ id }) => id);
    if (this.#terrain && !added.length && !removed.length)
      return { ok: true, value: { added, removed } };
    if (!active.length) return { ok: false, error: 'No sector lies near the point' };
    const window = active.reduce<TerrainWindow>(
      (box, { bounds }) => ({
        minX: Math.min(box.minX, bounds.minX),
        maxX: Math.max(box.maxX, bounds.maxX),
        minZ: Math.min(box.minZ, bounds.minZ),
        maxZ: Math.max(box.maxZ, bounds.maxZ),
      }),
      active[0]!.bounds,
    );
    // Every sector whose contents reach the window, as a cliff of the next square may overhang
    // it, and those reaching the squares of these, whose ground the overhanging bodies stand on.
    const reaching = this.manifest.sectors.filter(({ extent }) => overlaps(extent, window));
    const needed = this.manifest.sectors.filter(({ extent }) =>
      reaching.some(({ bounds }) => overlaps(extent, bounds)),
    );
    for (const entry of needed) {
      if (this.#files.has(entry.id)) continue;
      const sector = readMapSector(await this.#read(entry));
      if (!sector.ok) return { ok: false, error: `${entry.uri} ${sector.error}` };
      if (sector.value.id !== entry.id)
        return {
          ok: false,
          error: `${entry.uri}: holds sector ${sector.value.id}, not ${entry.id}`,
        };
      this.#files.set(entry.id, sector.value);
    }
    const wanted = new Set(needed.map(({ id }) => id));
    // A Map keeps iterating after an entry is deleted.
    for (const id of this.#files.keys()) if (!wanted.has(id)) this.#files.delete(id);
    const merged = mergeMapSectors(
      this.manifest,
      needed.map(({ id }) => this.#files.get(id)!),
    );
    if (!merged.ok) return merged;
    const runtime = mapRuntime(merged.value);
    this.#document = merged.value;
    this.#runtime = runtime;
    this.#terrain = buildTerrain(
      runtime.terrain,
      this.#options.limits ?? defaultTerrainLimits,
      undefined,
      window,
    );
    this.#window = this.#terrain.bounds;
    this.#active = active;
    return { ok: true, value: { added, removed } };
  }

  /** A terrain that always answers from the latest bake. */
  #view(): TerrainQuery {
    const now = () => {
      if (!this.#terrain) throw new Error('The stream has not baked a terrain yet');
      return this.#terrain;
    };
    return {
      get id() {
        return now().id;
      },
      get limits() {
        return now().limits;
      },
      get bounds() {
        return now().bounds;
      },
      get shapes() {
        return now().shapes;
      },
      get placed() {
        return now().placed;
      },
      groundAt: (x, z) => now().groundAt(x, z),
      supportAt: (x, z, feet) => now().supportAt(x, z, feet),
      // A bake without boxes has every footprint clear and no ceilings.
      boxesClear: (x, z, feet, radius) => now().boxesClear?.(x, z, feet, radius) ?? true,
      verticalContact: (x, z, from, to, radius) => now().verticalContact?.(x, z, from, to, radius),
      standable: (x, z, feet, height) => now().standable(x, z, feet, height),
      move: (from, dx, dz, feet, radius, height) => now().move(from, dx, dz, feet, radius, height),
      rayBlocked: (a, b) => now().rayBlocked(a, b),
      hazardAt: (x, z) => now().hazardAt(x, z),
    };
  }
}
