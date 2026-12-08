import { courtyard } from './courtyard.ts';
import type { FieldMap } from './field-maps.ts';
import { medievalModels, propPlacement, type TerrainProp } from './medieval-props.ts';
import type { TerrainShape } from '#game/terrain/terrain.ts';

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
      p.scale <= 0
    )
      return;
    ids.add(p.id);
    pieces.push(fitPiece({ id: p.id, asset: p.asset, x: p.x, z: p.z, scale: p.scale }));
  }
  return pieces;
}
export function draftFieldMap(pieces: readonly MapPiece[]): FieldMap {
  const props: TerrainProp[] = [];
  const shapes: TerrainShape[] = [];
  for (const { asset, x, z, scale } of pieces) {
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
    } else props.push({ model: asset, x, z, scale: palette[asset] * scale });
  }
  return {
    spec: { ...courtyard, id: 'edited-courtyard', shapes, placements: props.map(propPlacement) },
    props,
  };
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
