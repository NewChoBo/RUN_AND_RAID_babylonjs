import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Draw, Frame, NodeFrame } from '@run-and-raid/engine-core/contract/frame.ts';
import type { AssetReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec, StageSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { rayActorBoxDistance } from '@run-and-raid/engine-core/runtime/pick.ts';
import type { WorldRay } from '@run-and-raid/engine-core/viewport.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import {
  draftBlock,
  draftGroundAt,
  editorSpawn,
  mapSize,
  palette,
  pieceSize,
  type MapPiece,
  type PaletteModel,
} from '#content/terrain/map-draft.ts';
import { medievalModelUrl } from '#content/terrain/medieval-props.ts';
import { screenLighting } from '../rendering/screen-lighting.ts';
import { quarterDirection, quarterOffset } from './quarter-view.ts';
import type { MapCircleCondition } from '#game/session/map-scenario.ts';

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
    | { kind: 'wall' | 'platform' }
    | { kind: 'model'; model: PaletteModel; url: string; scale: number };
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
  region?: MapCircleCondition,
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
          : {
              kind: 'model',
              model: asset,
              url: medievalModelUrl(asset),
              scale: palette[asset],
            },
    })),
  };
}

/** The stage model of a palette model: one per model, at the palette's scale. */
export const editorModelId = (model: PaletteModel) => `prop:${model}@${palette[model]}`;

const colors = {
  background: '#202a30',
  ground: '#79876d',
  platform: '#b5ab8f',
  wall: '#827b70',
  loading: '#bdab85',
  grid: '#535f53',
  spawn: '#93dce6',
  selection: '#ffdd77',
  region: '#77e2ee',
  regionFill: '#165d72',
};
/**
 * A narrow lens from far away, so the board reads almost as a plan drawn to scale: the overview
 * sizes things the same wherever they stand. Zoom moves the camera nearer.
 */
const lens = { fov: 0.09, near: 20, far: 2500 };
const zoomLimits = { least: 0.6, most: 4 };
/** Metres between grid lines. */
const gridStep = 2;

/** Every palette model at the scale it is placed, with room for `counts` copies of each. */
export function editorModels(counts: ReadonlyMap<PaletteModel, number> = new Map()): ModelSpec[] {
  return (Object.keys(palette) as PaletteModel[]).map((model) => {
    const id = editorModelId(model);
    const instances = counts.get(model) ?? 1;
    return {
      id,
      url: medievalModelUrl(model),
      asset: id,
      scale: palette[model],
      keepOrigin: true,
      shadows: 'none',
      ...(instances > 1 && { instances }),
    };
  });
}

/**
 * The editor's stage: the courtyard's ground under a sky light and a sun. Its palette models
 * load later, as many copies as the board shows; `editorModels` lists them for the renderer.
 */
export function editorStageSpec(): StageSpec {
  return {
    lens,
    environment: {
      background: colors.background,
      lighting: screenLighting({
        fill: { direction: [0, 1, 0], intensity: 0.85 },
        sun: { direction: [0.5, -1, 0.35], intensity: 0.85 },
      }),
    },
    models: [],
    statics: [
      {
        kind: 'ground',
        id: 'courtyard',
        size: mapSize.x,
        length: mapSize.z,
        y: 0,
        subdivisions: 1,
        color: colors.ground,
        receiveShadows: false,
      },
    ],
  };
}

/** How many copies of each palette model a frame shows. */
export function editorModelCounts(frame: EditorFrame) {
  const counts = new Map<PaletteModel, number>();
  for (const { appearance } of frame.pieces)
    if (appearance.kind === 'model')
      counts.set(appearance.model, (counts.get(appearance.model) ?? 0) + 1);
  return counts;
}

/** The overview camera: zoomed in by a magnification and slid across the board. */
export function createEditorCamera() {
  let magnification = 1;
  let shift = { x: 0, z: 0 };
  const { eye, look } = editorStage.camera;
  const reach = Math.hypot(eye.x - look.x, eye.y - look.y, eye.z - look.z);
  const back = {
    x: (eye.x - look.x) / reach,
    y: (eye.y - look.y) / reach,
    z: (eye.z - look.z) / reach,
  };
  /** Half the height the view shows at the point it looks at, in metres. */
  const halfHeight = (aspect: number) => editorStage.frustum(aspect).halfHeight / magnification;
  return {
    zoom(factor: number) {
      magnification = Math.max(zoomLimits.least, Math.min(zoomLimits.most, magnification * factor));
    },
    /** Slide the board with a pointer that moved `dx` and `dy` pixels on a view `height` tall. */
    pan(dx: number, dy: number, width: number, height: number) {
      if (!width || !height) return;
      const step = editorStage.pan(dx, dy, (2 * halfHeight(width / height)) / height);
      const clamp = (value: number, half: number) => Math.max(-half, Math.min(half, value));
      shift = {
        x: clamp(shift.x + step.x, mapSize.x / 2),
        z: clamp(shift.z + step.z, mapSize.z / 2),
      };
    },
    fit() {
      magnification = 1;
      shift = { x: 0, z: 0 };
    },
    /** The camera for a view `aspect` wide for each unit of height. */
    pose(aspect: number): CameraPose {
      const distance = halfHeight(aspect || 1) / Math.tan(lens.fov / 2);
      const target = { x: look.x + shift.x, y: look.y, z: look.z + shift.z };
      return {
        eye: {
          x: target.x + back.x * distance,
          y: target.y + back.y * distance,
          z: target.z + back.z * distance,
        },
        look: target,
      };
    },
  };
}

const lift = (point: Vec3, y: number): Vec3 => ({ x: point.x, y: point.y + y, z: point.z });
const plain = (color: string, opacity = 1) => ({ color, opacity });

/** The grid painted over the courtyard, every two metres. */
const gridDraws: Draw[] = (() => {
  const draws: Draw[] = [];
  const line = (from: Vec3, to: Vec3): Draw => ({
    kind: 'polyline',
    points: [from, to],
    closed: false,
    width: 0,
    ink: plain(colors.grid),
  });
  const [halfX, halfZ] = [mapSize.x / 2, mapSize.z / 2];
  for (let x = -halfX; x <= halfX; x += gridStep)
    draws.push(line({ x, y: 0.018, z: -halfZ }, { x, y: 0.018, z: halfZ }));
  for (let z = -halfZ; z <= halfZ; z += gridStep)
    draws.push(line({ x: -halfX, y: 0.018, z }, { x: halfX, y: 0.018, z }));
  return draws;
})();

/**
 * The board as a stage frame: models where they have loaded, a box where a block stands or a
 * model is still loading, the grid, the spawn, the selection's outline and the event region.
 */
export function editorStageFrame(
  frame: EditorFrame,
  camera: CameraPose,
  report: AssetReport,
): Frame {
  const nodes: NodeFrame[] = [];
  const draws: Draw[] = [...gridDraws];
  for (const [index, piece] of frame.pieces.entries()) {
    const { position, scale, size, appearance } = piece;
    const model = appearance.kind === 'model' ? editorModelId(appearance.model) : '';
    if (report.models[model]) {
      nodes.push({
        id: index,
        model,
        visible: true,
        position,
        yaw: 0,
        scale,
      });
      continue;
    }
    const height = size.height * scale;
    draws.push({
      kind: 'shape',
      shape: 'box',
      center: lift(position, height / 2),
      size: { x: 2 * size.halfX * scale, y: height, z: 2 * size.halfZ * scale },
      yaw: 0,
      ink: plain(appearance.kind === 'model' ? colors.loading : colors[appearance.kind]),
    });
  }
  draws.push({
    kind: 'ring',
    center: lift(frame.spawn, 0.06),
    radius: 0.7,
    thickness: 0.075,
    ink: plain(colors.spawn),
  });
  const selected = frame.pieces.find(({ id }) => id === frame.selected);
  if (selected) {
    const { position, scale, size } = selected;
    const [x, z] = [size.halfX * scale + 0.08, size.halfZ * scale + 0.08];
    const top = lift(position, size.height * scale + 0.05);
    draws.push({
      kind: 'polyline',
      points: [
        { x: top.x - x, y: top.y, z: top.z - z },
        { x: top.x + x, y: top.y, z: top.z - z },
        { x: top.x + x, y: top.y, z: top.z + z },
        { x: top.x - x, y: top.y, z: top.z + z },
      ],
      closed: true,
      width: 0,
      ink: plain(colors.selection),
    });
  }
  if (frame.region) {
    const center = lift(frame.region.center, 0.09);
    draws.push(
      {
        kind: 'disc',
        center: lift(center, -0.01),
        radius: frame.region.radius,
        ink: plain(colors.regionFill, 0.45),
      },
      { kind: 'ring', center, radius: frame.region.radius, ink: plain(colors.region) },
    );
  }
  return { camera, nodes, draws };
}

/** The piece whose box a ray from the camera meets first. */
export function editorPieceAt(frame: EditorFrame, ray: WorldRay) {
  let nearest: { id: string; distance: number } | undefined;
  for (const { id, position, scale, size } of frame.pieces) {
    const distance = rayActorBoxDistance(ray, position, 0, {
      foot: 0,
      head: size.height * scale,
      halfWidth: size.halfX * scale,
      halfDepth: size.halfZ * scale,
    });
    if (distance !== undefined && distance < (nearest?.distance ?? Infinity))
      nearest = { id, distance };
  }
  return nearest?.id;
}

/** Where a ray from the camera meets the courtyard's ground, if it does. */
export function editorGroundAt({ origin, direction }: WorldRay) {
  if (direction.y >= 0) return undefined;
  const along = -origin.y / direction.y;
  const x = origin.x + direction.x * along;
  const z = origin.z + direction.z * along;
  return Math.abs(x) <= mapSize.x / 2 && Math.abs(z) <= mapSize.z / 2 ? { x, z } : undefined;
}
