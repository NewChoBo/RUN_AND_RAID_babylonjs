/**
 * What the simulation plays on, from a map document: the terrain to bake, the structures that can
 * break and the scenario. Reads only positions from the visual layer, never its assets.
 */
import type { MapScenario } from '../session/map-scenario.ts';
import type { MapStructureSpec } from '../structures/map-structures.ts';
import type { FlowHints } from './flow-field.ts';
import {
  bodyBoxes,
  colliderSets,
  quarterTurns,
  type MapBody,
  type MapColliderSet,
  type MapDocument,
  type MapPlacement,
  type MapRegion,
  type MapSpawn,
} from './map-document.ts';
import type { TerrainPlacement, TerrainSpec } from './terrain.ts';

export interface MapRuntime {
  readonly terrain: TerrainSpec;
  readonly scenario: MapScenario;
  /** The named areas events and spawns refer to (`MapRegions`). */
  readonly regions: readonly MapRegion[];
  /** Where bodies start; the first is the player's. */
  readonly spawns: readonly MapSpawn[];
  /** What the way-finding takes from the map besides its terrain, when it says anything. */
  readonly navigation?: FlowHints;
  /** Present when the scenario is a fight: kills, a last survivor or something destroyed. */
  readonly battle?: {
    readonly elimination: boolean;
    readonly structures: readonly MapStructureSpec[];
  };
}

const battleConditions: ReadonlySet<string> = new Set(['kills', 'soleSurvivor', 'destroyed']);

function bodyPlacement(body: MapBody, sets: ReadonlyMap<string, MapColliderSet>): TerrainPlacement {
  return {
    x: body.position.x,
    z: body.position.z,
    ...(body.turns && { turns: body.turns }),
    ...(!body.ground && { y: body.position.y }),
    colliders: bodyBoxes(body, sets),
  };
}

/** A placement with no body still stands somewhere: on the ground, or at its own height. */
function barePlacement(placement: MapPlacement): TerrainPlacement {
  const turns = quarterTurns(placement.yaw);
  return {
    x: placement.position.x,
    z: placement.position.z,
    ...(turns && { turns }),
    ...(!placement.ground && { y: placement.position.y }),
    colliders: [],
  };
}

/**
 * The order the terrain lays placed things in, which is also the index the runtime knows them by:
 * each visual placement with the body it shows, then the bodies nothing shows.
 */
export function placementOrder(doc: MapDocument): readonly (MapPlacement | MapBody)[] {
  const bodies = new Map(doc.rules.bodies.map((body) => [body.id, body]));
  const shown = new Set<string>();
  const order: (MapPlacement | MapBody)[] = doc.visual.placements.map((placement) => {
    const body = placement.body === undefined ? undefined : bodies.get(placement.body);
    if (!body) return placement;
    shown.add(body.id);
    return body;
  });
  for (const body of doc.rules.bodies) if (!shown.has(body.id)) order.push(body);
  return order;
}

/**
 * The runtime map. The terrain must be centred on the origin, as the baked grid is. Throws a
 * RangeError when it is not; read the document with `readMapDocument` first.
 */
export function mapRuntime(doc: MapDocument): MapRuntime {
  const { bounds, base, cell } = doc.space;
  if (bounds.minX !== -bounds.maxX || bounds.minZ !== -bounds.maxZ)
    throw new RangeError(`Map ${doc.meta.id} must be centred on the origin`);
  const order = placementOrder(doc);
  const sets = colliderSets(doc.rules);
  const placements = order.map((item) =>
    'boxes' in item ? bodyPlacement(item, sets) : barePlacement(item),
  );
  const spawn = doc.rules.spawns[0]!.position;
  const terrain: TerrainSpec = {
    id: doc.meta.id,
    sizeX: bounds.maxX - bounds.minX,
    sizeZ: bounds.maxZ - bounds.minZ,
    cell,
    base,
    spawn: { x: spawn.x, z: spawn.z },
    shapes: doc.rules.ground,
    ...(placements.length && { placements }),
  };
  const { scenario, regions, spawns, navigation } = doc.rules;
  const played: MapRuntime = {
    terrain,
    scenario,
    regions,
    spawns,
    ...((navigation?.areas?.length || navigation?.links?.length) && {
      navigation: {
        ...(navigation.areas && { areas: navigation.areas }),
        ...(navigation.links && { links: navigation.links }),
      },
    }),
  };
  if (!scenario.events.some(({ when }) => battleConditions.has(when.kind))) return played;
  const index = new Map<string, number>();
  order.forEach((item, i) => 'boxes' in item && index.set(item.id, i));
  return {
    ...played,
    battle: {
      elimination: scenario.events.some(({ when }) => when.kind === 'soleSurvivor'),
      structures: doc.rules.structures.map(({ body, ...structure }) => ({
        ...structure,
        placement: index.get(body)!,
      })),
    },
  };
}
