import { courtyard } from './courtyard.ts';
import { fieldMapDocument, requireFieldMap } from './field-map-document.ts';
import type { FieldMap } from './field-maps.ts';
import { medievalModels, propPlacement, type MedievalProp } from './medieval-props.ts';
import type { TerrainShape } from '#game/terrain/terrain.ts';
import type { MapScenario } from '#game/session/map-scenario.ts';
import type { MapStructureSpec } from '#game/structures/map-structures.ts';
import { emptyMapScenario, type MapDocument, type MapMeta } from '#game/terrain/map-document.ts';
import { readMapDocument } from '#game/terrain/map-document-io.ts';

/** Model units to metres at 100% in the palette. */
export const palette = {
  crate: 6,
  barrel: 6,
  tent: 5,
  'tree-a': 5,
  'home-a': 5,
  'tower-a': 4,
  'wall-gate': 4,
  well: 4,
} as const;
export type PaletteModel = keyof typeof palette;
const blocks = courtyard.shapes.filter((s) => s.kind === 'platform' || s.kind === 'wall');
export interface MapPiece {
  readonly side?: 'defend' | 'attack';
  readonly id: string;
  /** A model from the palette or the index of a block in the courtyard template. */
  readonly asset: PaletteModel | number;
  readonly x: number;
  readonly z: number;
  readonly scale: number;
}
export const paletteAssets: readonly MapPiece['asset'][] = [
  ...(Object.keys(palette) as PaletteModel[]),
  ...blocks.flatMap((block, index) =>
    blocks.findIndex((b) => b.kind === block.kind) === index ? [index] : [],
  ),
];
export const mapSize = { x: courtyard.sizeX, z: courtyard.sizeZ };
export const editorSpawn = courtyard.spawn;
export function newMapDraft(): MapPiece[] {
  return blocks.map(({ x, z }, asset) => ({ id: 'block-' + asset, asset, x, z, scale: 1 }));
}
export function draftBlock(asset: number) {
  return blocks[asset]!;
}
export function pieceSize(asset: MapPiece['asset']) {
  if (typeof asset === 'number') {
    const { halfX, halfZ, top } = draftBlock(asset);
    return { halfX, halfZ, height: top };
  }
  const bounds = medievalModels[asset],
    metres = palette[asset];
  return {
    halfX: (Math.abs(bounds.x) + bounds.halfX) * metres,
    halfZ: (Math.abs(bounds.z) + bounds.halfZ) * metres,
    height: bounds.height * metres,
  };
}
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export function maxPieceScale(asset: MapPiece['asset']) {
  const { halfX, halfZ } = pieceSize(asset);
  return Math.min(3, mapSize.x / (2 * halfX), mapSize.z / (2 * halfZ));
}
export function fitPiece(piece: MapPiece): MapPiece {
  const scale = clamp(piece.scale, 0.25, maxPieceScale(piece.asset));
  const size = pieceSize(piece.asset);
  const dx = Math.max(0, mapSize.x / 2 - size.halfX * scale);
  const dz = Math.max(0, mapSize.z / 2 - size.halfZ * scale);
  return { ...piece, scale, x: clamp(piece.x, -dx, dx), z: clamp(piece.z, -dz, dz) };
}
export function readMapDraft(raw: string | null): MapPiece[] | undefined {
  if (!raw) return;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return;
  }
  if (data?.version === 1) return readMapPieces(data.pieces);
}

export function readMapPieces(value: unknown): MapPiece[] | undefined {
  if (!Array.isArray(value)) return;
  const ids = new Set<string>();
  const pieces: MapPiece[] = [];
  for (const p of value) {
    if (
      !p ||
      typeof p.id !== 'string' ||
      !p.id ||
      ids.has(p.id) ||
      !(
        (Number.isInteger(p.asset) && blocks[p.asset]) ||
        (typeof p.asset === 'string' && Object.hasOwn(palette, p.asset))
      ) ||
      ![p.x, p.z, p.scale].every(Number.isFinite) ||
      p.scale <= 0 ||
      (p.side !== undefined && p.side !== 'defend' && p.side !== 'attack')
    )
      return;
    ids.add(p.id);
    pieces.push(
      fitPiece({
        id: p.id,
        asset: p.asset,
        x: p.x,
        z: p.z,
        scale: p.scale,
        ...(p.side && { side: p.side }),
      }),
    );
  }
  return pieces;
}
/**
 * A draft as a map document: the courtyard's extent and spawn, its blocks as ground shapes and its
 * models as placements with the bodies the palette gives them. Pieces keep their ids, so an event
 * that waits for a model's destruction names its structure.
 */
export function draftDocument(
  pieces: readonly MapPiece[],
  scenario: MapScenario = emptyMapScenario,
  meta: MapMeta = { id: 'edited-courtyard', name: '' },
): MapDocument {
  const props: MedievalProp[] = [];
  const ids: string[] = [];
  const structures: MapStructureSpec[] = [];
  const watched = new Set(
    scenario.events.flatMap(({ when }) => (when.kind === 'destroyed' ? [when.object] : [])),
  );
  const shapes: TerrainShape[] = [];
  for (const { id, asset, x, z, scale, side } of pieces) {
    if (typeof asset === 'number') {
      const b = draftBlock(asset);
      shapes.push({
        ...b,
        x,
        z,
        halfX: b.halfX * scale,
        halfZ: b.halfZ * scale,
        top: b.top * scale,
      });
    } else {
      if (watched.has(id)) {
        const size = pieceSize(asset);
        structures.push({
          id,
          placement: props.length,
          team: side === 'attack' ? 1 : 0,
          x,
          z,
          halfX: size.halfX * scale,
          halfZ: size.halfZ * scale,
          height: size.height * scale,
        });
      }
      ids.push(id);
      props.push({ model: asset, x, z, scale: palette[asset] * scale });
    }
  }
  return fieldMapDocument(
    {
      spec: { ...courtyard, id: meta.id, shapes, placements: props.map(propPlacement) },
      props,
      ...(structures.length && { battle: { elimination: false, structures } }),
    },
    { meta, scenario, ids },
  );
}

/** The field a draft plays on, read back from its map document. */
export function draftFieldMap(pieces: readonly MapPiece[], scenario?: MapScenario): FieldMap {
  return requireFieldMap(readMapDocument(draftDocument(pieces, scenario)));
}

/** Later ground shapes cover earlier ones, just as in the playable terrain. */
export function draftGroundAt(pieces: readonly MapPiece[], x: number, z: number) {
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i]!;
    if (typeof p.asset !== 'number') continue;
    const b = draftBlock(p.asset);
    if (Math.abs(x - p.x) <= b.halfX * p.scale && Math.abs(z - p.z) <= b.halfZ * p.scale)
      return b.top * p.scale;
  }
  return 0;
}
