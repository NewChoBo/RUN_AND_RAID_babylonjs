import type { MapAction, MapEvent, MapScenario } from '#game/session/map-scenario.ts';
import type { MapDocument, MapRead } from '#game/terrain/map-document.ts';
import {
  draftBlock,
  draftDocument,
  editorSpawn,
  mapSize,
  newMapDraft,
  palette,
  readMapDraft,
  readMapPieces,
  type MapPiece,
  type PaletteModel,
} from './map-draft.ts';
import { medievalModelOf } from './medieval-props.ts';

export interface EditorMap {
  readonly id: string;
  readonly name: string;
  readonly pieces: MapPiece[];
  readonly view: 'quarter' | 'third';
  readonly scenario: MapScenario;
}
export interface MapLibrary {
  readonly version: 2;
  readonly active: string;
  readonly maps: EditorMap[];
}
export function newEditorMap(id: string, name: string, pieces: MapPiece[] = []): EditorMap {
  return { id, name, pieces, view: 'quarter', scenario: { target: 0, limit: 0, events: [] } };
}
export function initialLibrary(name: string, legacy: string | null): MapLibrary {
  const map = newEditorMap('courtyard', name, readMapDraft(legacy) ?? newMapDraft());
  return { version: 2, active: map.id, maps: [map] };
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const numeric = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const integer = (v: unknown, min: number, max: number): v is number =>
  numeric(v, min, max) && Number.isInteger(v);
export const mapLimits = { name: 64, points: 999, seconds: 3600, message: 160, radius: 16 };
function validEvent(v: unknown): v is MapEvent {
  if (!record(v) || typeof v.id !== 'string' || !v.id || !record(v.when)) return false;
  const { when, action } = v;
  const condition =
    when.kind === 'start' ||
    when.kind === 'soleSurvivor' ||
    (when.kind === 'kills' && integer(when.count, 1, mapLimits.points)) ||
    (when.kind === 'destroyed' && typeof when.object === 'string') ||
    (when.kind === 'elapsed' && integer(when.seconds, 1, mapLimits.seconds)) ||
    (when.kind === 'region' &&
      numeric(when.x, -mapSize.x / 2, mapSize.x / 2) &&
      numeric(when.z, -mapSize.z / 2, mapSize.z / 2) &&
      numeric(when.radius, 0.5, mapLimits.radius));
  return condition && validMapAction(action);
}
export function validMapAction(action: unknown): action is MapAction {
  return (
    record(action) &&
    (action.kind === 'win' ||
      action.kind === 'lose' ||
      (action.kind === 'score' && integer(action.points, 1, mapLimits.points)) ||
      (action.kind === 'message' &&
        typeof action.text === 'string' &&
        action.text.length <= mapLimits.message))
  );
}
function validMapEvents(events: unknown): events is readonly MapEvent[] {
  return (
    Array.isArray(events) &&
    events.every(validEvent) &&
    new Set(events.map((event: MapEvent) => event.id)).size === events.length
  );
}
export function readLibrary(raw: string): MapLibrary | undefined {
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return;
  }
  if (data?.version !== 2 || !Array.isArray(data.maps)) return;
  const maps: EditorMap[] = [];
  for (const m of data.maps) {
    if (
      !m ||
      typeof m.id !== 'string' ||
      !m.id ||
      maps.some((map) => map.id === m.id) ||
      typeof m.name !== 'string' ||
      !m.name.trim() ||
      m.name.length > mapLimits.name ||
      (m.view !== 'quarter' && m.view !== 'third')
    )
      return;
    const s = m.scenario;
    const pieces = readMapPieces(m.pieces);
    if (
      !pieces ||
      !s ||
      !integer(s.target, 0, mapLimits.points) ||
      !integer(s.limit, 0, mapLimits.seconds) ||
      !validMapEvents(s.events)
    )
      return;
    maps.push({ id: m.id, name: m.name, pieces, view: m.view, scenario: s });
  }
  if (!maps.some((m) => m.id === data.active)) return;
  return { version: 2, active: data.active, maps };
}

/** A map of the editor as a map document (docs/architecture/MAP.md). */
export function editorMapDocument(map: EditorMap): MapDocument {
  return draftDocument(map.pieces, map.scenario, {
    id: map.id,
    name: map.name,
    view: map.view,
    generator: 'run-and-raid map editor',
  });
}

/** Every block of the courtyard template, which the editor scales into ground shapes. */
const blockAssets = newMapDraft().map(({ asset }) => asset as number);
const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));

/**
 * The editor map a document holds, when the editor can edit it: the courtyard's extent, ground
 * shapes that are scaled blocks, and palette models standing unturned on the ground. Blocks come
 * before models; each keeps its order among its own kind, which is all that layers.
 */
export function editorMapFromDocument(doc: MapDocument): MapRead<EditorMap> {
  const refuse = (error: string): MapRead<EditorMap> => ({ ok: false, error });
  const { bounds } = doc.space;
  if (
    !close(bounds.maxX - bounds.minX, mapSize.x) ||
    !close(bounds.maxZ - bounds.minZ, mapSize.z) ||
    bounds.minX !== -bounds.maxX ||
    bounds.minZ !== -bounds.maxZ
  )
    return refuse('$.space.bounds: the editor edits maps of the courtyard size only');
  const ids = new Set(doc.visual.placements.map(({ id }) => id));
  const pieces: MapPiece[] = [];
  for (const [index, shape] of doc.rules.ground.entries()) {
    // The block it scales least, so it stays within the editor's sizes.
    let asset: number | undefined,
      least = Infinity;
    for (const candidate of blockAssets) {
      const block = draftBlock(candidate);
      if (block.kind !== shape.kind || (shape.kind !== 'platform' && shape.kind !== 'wall'))
        continue;
      const scale = shape.halfX / block.halfX;
      const stretch = Math.abs(Math.log(scale));
      if (
        stretch < least &&
        close(shape.halfZ, block.halfZ * scale) &&
        close(shape.top, block.top * scale)
      ) {
        asset = candidate;
        least = stretch;
      }
    }
    if (asset === undefined)
      return refuse(`$.rules.ground[${index}]: the editor has no block of this shape`);
    let id = `block-${index}`;
    while (ids.has(id)) id += '-';
    ids.add(id);
    const block = draftBlock(asset);
    pieces.push({ id, asset, x: shape.x, z: shape.z, scale: shape.halfX / block.halfX });
  }
  const teams = new Map(doc.rules.structures.map(({ body, team }) => [body, team]));
  for (const [index, placement] of doc.visual.placements.entries()) {
    const model = medievalModelOf(placement.asset);
    if (!model || !Object.hasOwn(palette, model) || !placement.ground || placement.yaw !== 0)
      return refuse(
        `$.visual.placements[${index}]: the editor places palette models unturned on the ground`,
      );
    const asset = model as PaletteModel;
    const team = placement.body === undefined ? undefined : teams.get(placement.body);
    pieces.push({
      id: placement.id,
      asset,
      x: placement.position.x,
      z: placement.position.z,
      scale: placement.scale / palette[asset],
      ...(team === 1 && { side: 'attack' as const }),
    });
  }
  const fitted = readMapPieces(pieces);
  if (!fitted) return refuse('$.visual.placements: the editor cannot place these pieces');
  const { scenario, spawns } = doc.rules;
  const spawn = spawns[0]!.position;
  if (!close(spawn.x, editorSpawn.x) || !close(spawn.z, editorSpawn.z))
    return refuse('$.rules.spawns[0]: the editor keeps the courtyard spawn');
  if (
    !integer(scenario.target, 0, mapLimits.points) ||
    !integer(scenario.limit, 0, mapLimits.seconds) ||
    !validMapEvents(scenario.events)
  )
    return refuse('$.rules.scenario: the editor cannot hold these rules');
  const name = (doc.meta.name.trim() || doc.meta.id).slice(0, mapLimits.name);
  return {
    ok: true,
    value: { id: doc.meta.id, name, pieces: fitted, view: doc.meta.view ?? 'quarter', scenario },
  };
}
