import type { MapScenario } from '#game/session/map-scenario.ts';
import {
  emptyMapScenario,
  mapDocumentFormat,
  mapDocumentVersion,
  quarterTurns,
  type MapAsset,
  type MapBody,
  type MapColliderSet,
  type MapDocument,
  type MapMeta,
  type MapPlacement,
  type MapRead,
  type MapStructure,
} from '#game/terrain/map-document.ts';
import { mapRuntime } from '#game/terrain/map-runtime.ts';
import type { TerrainCollider, TerrainPlacement } from '#game/terrain/terrain.ts';
import type { FieldMap } from './field-maps.ts';
import {
  bakedColliders,
  medievalAsset,
  medievalColliderSet,
  medievalModelOf,
  propAssetId,
  propYaw,
  type TerrainProp,
} from './medieval-props.ts';

/**
 * Field maps and map documents (docs/architecture/MAP.md). A field map's props are the medieval
 * models or any GLB a document lists; its placements, in the same order, become the bodies of the
 * rule layer. A body whose boxes are a model's baked ones names that model's collider set.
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

const sameBox = (a: TerrainCollider, b: TerrainCollider) =>
  a.x === b.x &&
  a.z === b.z &&
  a.halfX === b.halfX &&
  a.halfZ === b.halfZ &&
  a.height === b.height &&
  a.bottom === b.bottom &&
  a.kind === b.kind;

/** The collider set a prop's boxes are, at its scale, if they are its model's baked boxes. */
function colliderSetOf(prop: TerrainProp | undefined, placement: TerrainPlacement) {
  if (!prop?.model) return;
  const baked = bakedColliders(prop.model, prop.scale);
  if (
    !baked?.length ||
    baked.length !== placement.colliders.length ||
    !baked.every((box, i) => sameBox(box, placement.colliders[i]!))
  )
    return;
  return medievalColliderSet(prop.model);
}

function bodyOf(
  id: string,
  placement: TerrainPlacement,
  prop: TerrainProp | undefined,
  sets: Map<string, MapColliderSet>,
): MapBody {
  const set = colliderSetOf(prop, placement);
  if (set) sets.set(set.id, set);
  return {
    id,
    ...standing(placement),
    ...(placement.turns && { turns: placement.turns }),
    ...(set && { colliders: { set: set.id, scale: prop!.scale } }),
    boxes: set ? [] : placement.colliders,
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
  const sets = new Map<string, MapColliderSet>();
  const shown = new Set<number>();
  const assets = new Map<string, MapAsset>();
  const visual = props.map((prop, index): MapPlacement => {
    const placement = placements[index];
    const body = placement && (named.has(index) || !bare(placement, prop));
    if (body) shown.add(index);
    const asset = propAssetId(prop);
    if (!assets.has(asset)) assets.set(asset, prop.asset ?? medievalAsset(prop.model));
    return {
      id: ids[index]!,
      asset,
      ...standing(prop),
      yaw: propYaw(prop),
      scale: prop.scale,
      ...(body && { body: bodyIds[index]! }),
    };
  });
  placements.forEach((placement, index) => {
    if (shown.has(index) || index < props.length) return;
    bodies.push(bodyOf(bodyIds[index]!, placement, undefined, sets));
  });
  // Bodies keep the order of the placements they come from.
  bodies.unshift(
    ...[...shown].map((index) => bodyOf(bodyIds[index]!, placements[index]!, props[index], sets)),
  );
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
      assets: [...assets.values()],
      placements: visual,
      ...(map.look && { look: map.look }),
    },
    rules: {
      ground: spec.shapes,
      ...(sets.size && { colliders: [...sets.values()] }),
      bodies,
      spawns: map.spawns ?? [{ id: 'player', ...standing(spec.spawn) }],
      regions: map.regions ?? [],
      structures: structures.map(({ placement, ...structure }): MapStructure => ({
        ...structure,
        body: bodyIds[placement]!,
      })),
      scenario: options.scenario ?? emptyMapScenario,
      ...(map.navigation && { navigation: map.navigation }),
    },
  };
}

/** Addresses a renderer can load a model from: a glTF file, by a path or a web address. */
const modelAddress = /^(?:(?:https?:)?\/\/[^\s]+|[^:\s]+)\.(?:glb|gltf)(?:[?#]\S*)?$/i;

/** A field map and its scenario from a map document read with `readMapDocument`. */
export function fieldMapFromDocument(
  doc: MapDocument,
): MapRead<{ map: FieldMap; scenario: MapScenario }> {
  const assets = new Map(doc.visual.assets.map((asset) => [asset.id, asset]));
  for (const [index, asset] of doc.visual.assets.entries()) {
    // The game's own models are named by their ids; any other plays from the address it lists.
    if (asset.id.startsWith('medieval/') && !medievalModelOf(asset.id))
      return {
        ok: false,
        error: `$.visual.assets[${index}].id: ${asset.id} is not a model this game has`,
      };
    if (!medievalModelOf(asset.id) && !modelAddress.test(asset.uri))
      return {
        ok: false,
        error: `$.visual.assets[${index}].uri: ${asset.uri} is not a glTF model's address`,
      };
  }
  const props: TerrainProp[] = [];
  for (const [index, placement] of doc.visual.placements.entries()) {
    const asset = assets.get(placement.asset);
    if (!asset)
      return {
        ok: false,
        error: `$.visual.placements[${index}].asset: names no asset ${placement.asset}`,
      };
    const model = medievalModelOf(placement.asset);
    const turns = quarterTurns(placement.yaw);
    props.push({
      ...(model ? { model } : { asset }),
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
        ...(runtime.regions.length && { regions: runtime.regions }),
        ...(runtime.spawns.length > 1 && { spawns: runtime.spawns }),
        ...(runtime.navigation && { navigation: runtime.navigation }),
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
