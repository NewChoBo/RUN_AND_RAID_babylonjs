import type { MapAction, MapEvent, MapScenario } from '#game/session/map-scenario.ts';
import { mapSize, newMapDraft, readMapDraft, readMapPieces, type MapPiece } from './map-draft.ts';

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
