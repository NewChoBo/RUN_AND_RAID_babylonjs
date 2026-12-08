import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import {
  draftBlock,
  draftGroundAt,
  editorSpawn,
  mapSize,
  palette,
  pieceSize,
  type MapPiece,
} from '#content/terrain/map-draft.ts';
import { medievalModelUrl } from '#content/terrain/medieval-props.ts';

const camera: CameraPose = {
  eye: { x: 0, y: 42, z: -28 },
  look: { x: 0, y: 0, z: 0 },
};

export const editorStage = {
  size: mapSize,
  camera,
  frustum(aspect: number) {
    const halfHeight = Math.max(mapSize.z / 2 + 0.5, (mapSize.x / 2 + 2) / aspect);
    return { halfHeight, halfWidth: halfHeight * aspect };
  },
};

interface EditorPiece {
  readonly id: string;
  readonly position: Vec3;
  readonly scale: number;
  readonly size: { halfX: number; halfZ: number; height: number };
  readonly appearance:
    { kind: 'wall' | 'platform' } | { kind: 'model'; url: string; scale: number };
}

export interface EditorFrame {
  readonly spawn: Vec3;
  readonly pieces: readonly EditorPiece[];
  readonly selected?: string;
}

export function editorFrame(pieces: readonly MapPiece[], selected?: string): EditorFrame {
  const { x, z } = editorSpawn;
  return {
    spawn: { x, y: draftGroundAt(pieces, x, z), z },
    selected,
    pieces: pieces.map(({ id, asset, x, z, scale }) => ({
      id,
      scale,
      size: pieceSize(asset),
      position: { x, y: typeof asset === 'number' ? 0 : draftGroundAt(pieces, x, z), z },
      appearance:
        typeof asset === 'number'
          ? { kind: draftBlock(asset).kind }
          : { kind: 'model', url: medievalModelUrl(asset), scale: palette[asset] },
    })),
  };
}
