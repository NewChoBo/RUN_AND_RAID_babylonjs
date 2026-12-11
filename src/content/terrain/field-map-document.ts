import type { MapScenario } from '#game/session/map-scenario.ts';
import {
  emptyMapScenario,
  mapDocumentFormat,
  mapDocumentVersion,
  quarterTurns,
  type MapAsset,
  type MapBody,
  type MapDocument,
  type MapMeta,
  type MapPlacement,
  type MapRead,
  type MapStructure,
} from '#game/terrain/map-document.ts';
import { mapRuntime } from '#game/terrain/map-runtime.ts';
import type { TerrainPlacement } from '#game/terrain/terrain.ts';
import type { FieldMap } from './field-maps.ts';
import {
  medievalAsset,
  medievalAssetId,
  medievalModelOf,
  propYaw,
  type MedievalModel,
  type TerrainProp,
} from './medieval-props.ts';

/**
 * Field maps and map documents (docs/architecture/MAP.md). A field map's props are the medieval
 * models; its placements, in the same order, become the bodies of the rule layer.
 */

export interface FieldMapExport {
  readonly meta: MapMeta;
  /** The scenario a played map runs. Its battle, if any, comes from its events. */
  readonly scenario?: MapScenario;
  /** Ids of the props, in order. `<model>-<index>` when absent. */
  readonly ids?: readonly string[];
}

function standing({ x, z, y }: { x: number; z: number; y?: number }) {
  return { position: { x, y: y ?? 0, z }, ...(y === undefined && { ground: true as const }) };
}

function bodyOf(id: string, placement: TerrainPlacement): MapBody {
  return {
    id,
    ...standing(placement),
    ...(placement.turns && { turns: placement.turns }),
    boxes: placement.colliders,
  };
}

/** Whether the runtime lays the same placement for the prop when the document gives it no body. */
function bare(placement: TerrainPlacement, prop: TerrainProp) {
  return (
    !placement.colliders.length &&
    placement.x === prop.x &&
    placement.z === prop.z &&
    placement.y === prop.y &&
    placement.turns === (quarterTurns(propYaw(prop)) || undefined)
  );
}

/** A field map as a map document. */
export function fieldMapDocument(map: FieldMap, options: FieldMapExport): MapDocument {
  const { spec, props } = map;
  const placements = spec.placements ?? [];
  const ids = props.map((prop, index) => options.ids?.[index] ?? `${prop.model}-${index}`);
  const bodyIds = placements.map((_, index) => ids[index] ?? `body-${index}`);
  const structures = map.battle?.structures ?? [];
  const named = new Set(structures.map((structure) => structure.placement));
  const bodies: MapBody[] = [];
  const shown = new Set<number>();
  const models = new Map<MedievalModel, MapAsset>();
  const visual = props.map((prop, index): MapPlacement => {
    const placement = placements[index];
    const body = placement && (named.has(index) || !bare(placement, prop));
    if (body) shown.add(index);
    if (!models.has(prop.model)) models.set(prop.model, medievalAsset(prop.model));
    return {
      id: ids[index]!,
      asset: medievalAssetId(prop.model),
      ...standing(prop),
      yaw: propYaw(prop),
      scale: prop.scale,
      ...(body && { body: bodyIds[index]! }),
    };
  });
  placements.forEach((placement, index) => {
    if (shown.has(index) || index < props.length) return;
    bodies.push(bodyOf(bodyIds[index]!, placement));
  });
  // Bodies keep the order of the placements they come from.
  bodies.unshift(...[...shown].map((index) => bodyOf(bodyIds[index]!, placements[index]!)));
  return {
    format: mapDocumentFormat,
    version: mapDocumentVersion,
    meta: options.meta,
    space: {
      units: 'metre',
      axes: { right: '+x', up: '+y', forward: '+z' },
      bounds: {
        minX: -spec.sizeX / 2,
        maxX: spec.sizeX / 2,
        minZ: -spec.sizeZ / 2,
        maxZ: spec.sizeZ / 2,
      },
      base: spec.base,
      cell: spec.cell,
    },
    visual: {
      assets: [...models.values()],
      placements: visual,
      ...(map.look && { look: map.look }),
    },
    rules: {
      ground: spec.shapes,
      bodies,
      spawns: [{ id: 'player', ...standing(spec.spawn) }],
      regions: [],
      structures: structures.map(({ placement, ...structure }): MapStructure => ({
        ...structure,
        body: bodyIds[placement]!,
      })),
      scenario: options.scenario ?? emptyMapScenario,
    },
  };
}

/** A field map and its scenario from a map document read with `readMapDocument`. */
export function fieldMapFromDocument(
  doc: MapDocument,
): MapRead<{ map: FieldMap; scenario: MapScenario }> {
  const assets = new Map(doc.visual.assets.map((asset) => [asset.id, asset]));
  const props: TerrainProp[] = [];
  for (const [index, placement] of doc.visual.placements.entries()) {
    const model = medievalModelOf(placement.asset);
    if (!model || !assets.has(placement.asset))
      return {
        ok: false,
        error: `$.visual.placements[${index}].asset: ${placement.asset} is not a model this game has`,
      };
    const turns = quarterTurns(placement.yaw);
    props.push({
      model,
      x: placement.position.x,
      z: placement.position.z,
      scale: placement.scale,
      ...(turns === undefined ? { yaw: placement.yaw } : turns && { turns }),
      ...(!placement.ground && { y: placement.position.y }),
    });
  }
  let runtime;
  try {
    runtime = mapRuntime(doc);
  } catch (error) {
    if (error instanceof RangeError)
      return { ok: false, error: `$.space.bounds: ${error.message}` };
    throw error;
  }
  return {
    ok: true,
    value: {
      map: {
        spec: runtime.terrain,
        props,
        ...(doc.visual.look && { look: doc.visual.look }),
        ...(runtime.battle && { battle: runtime.battle }),
      },
      scenario: runtime.scenario,
    },
  };
}

/** A map the game itself wrote, which must read and play. */
export function requireFieldMap(read: MapRead<MapDocument>): FieldMap {
  if (!read.ok) throw new Error(`A map document does not read: ${read.error}`);
  const field = fieldMapFromDocument(read.value);
  if (!field.ok) throw new Error(`A map document does not play: ${field.error}`);
  return field.value.map;
}
