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
import { quarterDirection, quarterOffset } from './quarter-view.ts';
import type { MapCondition } from '#game/session/map-scenario.ts';

const camera: CameraPose = {
  eye: { x: quarterOffset.x * 3, y: 1.4 + quarterOffset.y * 3, z: quarterOffset.z * 3 },
  look: { x: 0, y: 1.4, z: 0 },
};
const pitch = Math.atan2(quarterOffset.y, Math.hypot(quarterOffset.x, quarterOffset.z));

export const editorStage = {
  size: mapSize,
  camera,
  pan(dx: number, dy: number, metresPerPixel: number) {
    return quarterDirection(-dx * metresPerPixel, (dy * metresPerPixel) / Math.sin(pitch));
  },
  frustum(aspect: number) {
    const right = quarterDirection(1, 0),
      forward = quarterDirection(0, 1);
    const span = (axis: { x: number; z: number }) =>
      (mapSize.x * Math.abs(axis.x) + mapSize.z * Math.abs(axis.z)) / 2;
    const halfHeight =
      1.06 *
      Math.max(span(forward) * Math.sin(pitch) + 1.4 * Math.cos(pitch), span(right) / aspect);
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
  readonly region?: { center: Vec3; radius: number };
}

export function editorFrame(
  pieces: readonly MapPiece[],
  selected?: string,
  region?: Extract<MapCondition, { kind: 'region' }>,
): EditorFrame {
  const { x, z } = editorSpawn;
  return {
    spawn: { x, y: draftGroundAt(pieces, x, z), z },
    selected,
    region: region && {
      center: { x: region.x, y: draftGroundAt(pieces, region.x, region.z), z: region.z },
      radius: region.radius,
    },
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
