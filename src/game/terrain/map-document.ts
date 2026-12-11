/**
 * The engine-neutral map document (docs/architecture/MAP.md): what a map is, as JSON a tool
 * writes and the core reads without a browser or a renderer.
 *
 * Two layers. `visual` names GLB assets and where each stands; a renderer draws it and the core
 * reads only the positions. `rules` is everything play depends on: the ground's shapes, the boxes
 * placed things take up, spawns, regions, the scenario and navigation hints. Game space keeps +X
 * right, +Y up and +Z forward, in metres and radians (`Vec3`).
 *
 * A large world is split into sector files by `map-sectors.ts`; this is one whole document.
 */
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { MapScenario } from '../session/map-scenario.ts';
import type { TerrainCollider, TerrainShape } from './terrain.ts';

export const mapDocumentFormat = 'run-and-raid.map';
export const mapDocumentVersion = 1;

/** A rectangle on the ground plane, by its edges, in metres. */
export interface MapRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** A point on the ground plane. */
export interface MapPoint {
  readonly x: number;
  readonly z: number;
}

export interface MapMeta {
  /** Stable id: the terrain's id at runtime. */
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  /** The camera a test play uses. */
  readonly view?: 'quarter' | 'third';
  /** The tool and exporter that wrote the document, such as `blender-exporter 0.3`. */
  readonly generator?: string;
}

/** The space every value of the document is in. Fixed: a reader rejects any other. */
export interface MapSpace {
  readonly units: 'metre';
  readonly axes: { readonly right: '+x'; readonly up: '+y'; readonly forward: '+z' };
  /** Where bodies may stand. Things placed outside it are scenery. */
  readonly bounds: MapRect;
  /** Height of the open ground. */
  readonly base: number;
  /** Side of one cell of the grid the core bakes the ground into. */
  readonly cell: number;
}

export const mapSpaceAxes = { right: '+x', up: '+y', forward: '+z' } as const;

/** A model's footprint in its own units: its centre, half extents and the height of its top. */
export interface MapAssetBounds {
  readonly x: number;
  readonly z: number;
  readonly halfX: number;
  readonly halfZ: number;
  readonly height: number;
}

/** A GLB the visual layer places. */
export interface MapAsset {
  readonly id: string;
  /** Address of the GLB, relative to the game document. */
  readonly uri: string;
  /** Name of the model in engines that import their assets ahead of time. `id` when absent. */
  readonly name?: string;
  /** How it takes part in the sun's shadows. It casts and receives them when absent. */
  readonly shadows?: 'cast' | 'receive' | 'none';
  /** False keeps it clear of the fog, such as a backdrop past the fog's end. */
  readonly fog?: boolean;
  /** Placed in world units around the file's origin, rather than standing on its lowest point. */
  readonly keepOrigin?: boolean;
  /** Footprint for tools and for fading what hides the hero. */
  readonly bounds?: MapAssetBounds;
}

/** One asset set in the world. */
export interface MapPlacement {
  readonly id: string;
  readonly asset: string;
  /** Where its origin stands. With `ground`, `y` is 0 and the ground under (x, z) is its base. */
  readonly position: Vec3;
  readonly ground?: boolean;
  /** Turn about +Y, in radians, as `NodeFrame.yaw`: a quarter turn takes +Z to +X. */
  readonly yaw: number;
  /** Asset units to metres. */
  readonly scale: number;
  /** The rule body the placement shows, by id. Its base is that body's base. */
  readonly body?: string;
}

/** Colours of the ground shapes a renderer draws as boxes, as sRGB hex. */
export type MapLook = Partial<Record<'platform' | 'wall' | 'ramp' | 'pit' | 'mire', string>>;

export interface MapVisual {
  readonly assets: readonly MapAsset[];
  readonly placements: readonly MapPlacement[];
  readonly look?: MapLook;
}

/** One box of a body: a terrain collider, in metres from the body's position, before it turns. */
export type MapBox = TerrainCollider;

/**
 * What something placed takes up: the boxes no body passes or that it stands on. Boxes stay
 * square to the map, so a body turns by quarter turns only.
 */
export interface MapBody {
  readonly id: string;
  readonly position: Vec3;
  readonly ground?: boolean;
  readonly turns?: 1 | 2 | 3;
  readonly boxes: readonly MapBox[];
}

/** A place a body starts. The first is where the player starts. */
export interface MapSpawn {
  readonly id: string;
  readonly position: Vec3;
  readonly ground?: boolean;
  readonly yaw?: number;
  readonly team?: number;
}

export type MapArea =
  | {
      readonly kind: 'rect';
      readonly x: number;
      readonly z: number;
      readonly halfX: number;
      readonly halfZ: number;
    }
  | { readonly kind: 'circle'; readonly x: number; readonly z: number; readonly radius: number };

/** A named area for rules to refer to: a zone, a capture point, a safe area. */
export interface MapRegion {
  readonly id: string;
  readonly area: MapArea;
  readonly tags?: readonly string[];
}

/** A body that can be destroyed, and the box its hits land on. */
export interface MapStructure {
  readonly id: string;
  readonly body: string;
  readonly team: number;
  readonly x: number;
  readonly z: number;
  readonly halfX: number;
  readonly halfZ: number;
  readonly height: number;
}

/** A way across the ground the grid does not see, such as a jump or a drop. */
export interface MapNavLink {
  readonly from: MapPoint;
  readonly to: MapPoint;
  readonly both?: boolean;
}

export interface MapNavigation {
  /** Radius of the bodies that find their way. */
  readonly radius?: number;
  readonly links?: readonly MapNavLink[];
}

export interface MapRules {
  /** Later shapes are laid over earlier ones. */
  readonly ground: readonly TerrainShape[];
  readonly bodies: readonly MapBody[];
  readonly spawns: readonly MapSpawn[];
  readonly regions: readonly MapRegion[];
  readonly structures: readonly MapStructure[];
  readonly scenario: MapScenario;
  readonly navigation?: MapNavigation;
}

export interface MapDocument {
  readonly format: typeof mapDocumentFormat;
  readonly version: typeof mapDocumentVersion;
  readonly meta: MapMeta;
  readonly space: MapSpace;
  readonly visual: MapVisual;
  readonly rules: MapRules;
}

/** The result of reading untrusted JSON. `error` names the first bad value by its path. */
export type MapRead<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

/** An empty scenario: no goals, no limit, no events. */
export const emptyMapScenario: MapScenario = { target: 0, limit: 0, events: [] };

/** Quarter turns a yaw makes, or undefined when it is not a whole number of them. */
export function quarterTurns(yaw: number): 0 | 1 | 2 | 3 | undefined {
  const turns = yaw / (Math.PI / 2);
  const whole = Math.round(turns);
  if (Math.abs(turns - whole) > 1e-9) return;
  return (((whole % 4) + 4) % 4) as 0 | 1 | 2 | 3;
}
