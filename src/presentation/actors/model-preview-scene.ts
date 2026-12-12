import type { CameraPose } from '@run-and-raid/engine-core/camera.ts';
import type { Frame, NodeFrame } from '@run-and-raid/engine-core/contract/frame.ts';
import type { ActorBox, ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import type { ModelSpec, StageSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { screenLighting } from '../rendering/screen-lighting.ts';

/** The id of the model a preview shows. Its report is keyed by it. */
export const PREVIEW_MODEL = 'preview';

/** Every model is shown this many metres across its box, whatever units its file uses. */
const previewSpan = 2;
/** How far the camera stands, in spans, when a model is first shown. */
const startDistance = 1.5;
const nearest = 0.15;
const farthest = 8;
/** Radians the camera turns for each pixel the pointer drags. */
const dragTurn = 0.01;
/** The lowest and highest the camera goes, from straight above, in radians. */
const lowestTilt = Math.PI - 0.1;
const highestTilt = 0.1;
/** The camera starts in front of the model and a little to its left, looking slightly down. */
const startTurn = -0.47;
const startTilt = 1.3;

/** A stage for one model on a plain backdrop, lit from the sky. `background` is sRGB hex. */
export function previewStageSpec(background: string): StageSpec {
  return {
    lens: { fov: 0.8, near: 0.01, far: 100 },
    environment: {
      background,
      lighting: screenLighting({ fill: { direction: [-0.3, 1, 0.5], intensity: 1.2 } }),
    },
    models: [],
    statics: [],
  };
}

/** Any model file, in its own units, for the preview to show. */
export function previewModelSpec(url: string): ModelSpec {
  const name = url.slice(url.lastIndexOf('/') + 1);
  return {
    id: PREVIEW_MODEL,
    url,
    asset: name.slice(0, name.lastIndexOf('.')) || name,
    scale: 1,
  };
}

/** The scale that shows a box `previewSpan` metres across, and the middle of the scaled box. */
function framing(box: ActorBox) {
  const span = Math.hypot(2 * box.halfWidth, box.head - box.foot, 2 * box.halfDepth);
  const scale = Number.isFinite(span) && span > 0 ? previewSpan / span : 1;
  return { scale, middle: { x: 0, y: (scale * (box.foot + box.head)) / 2, z: 0 } };
}

/**
 * A camera that circles the model: dragged to turn about it and tilt over it, zoomed nearer or
 * farther within limits.
 */
export function createPreviewOrbit() {
  let turn = startTurn;
  let tilt = startTilt;
  let distance = startDistance;
  return {
    /** Back to where a newly shown model is seen from. */
    reset() {
      turn = startTurn;
      tilt = startTilt;
      distance = startDistance;
    },
    /** Follow a pointer that moved `dx` and `dy` pixels. */
    drag(dx: number, dy: number) {
      turn -= dx * dragTurn;
      tilt = Math.min(lowestTilt, Math.max(highestTilt, tilt - dy * dragTurn));
    },
    /** Move nearer by `factor` above 1, farther below it. */
    zoom(factor: number) {
      distance = Math.min(farthest, Math.max(nearest, distance / factor));
    },
    /** Where the camera stands looking at `look`. */
    pose(look: CameraPose['look']): CameraPose {
      const reach = distance * previewSpan;
      return {
        eye: {
          x: look.x + reach * Math.sin(tilt) * Math.sin(turn),
          y: look.y + reach * Math.cos(tilt),
          z: look.z + reach * Math.sin(tilt) * Math.cos(turn),
        },
        look,
      };
    },
  };
}

type PreviewOrbit = ReturnType<typeof createPreviewOrbit>;

/**
 * The preview frame: the model scaled to the preview's size and framed by the orbit, playing
 * `clip` on a loop when one is given.
 */
export function previewFrame(
  report: ModelReport | undefined,
  orbit: PreviewOrbit,
  clip?: { name: string; seconds: number },
): Frame {
  const { scale, middle } = framing(
    report?.box ?? { foot: 0, head: 1, halfWidth: 0, halfDepth: 0 },
  );
  const node: NodeFrame = {
    id: 0,
    model: PREVIEW_MODEL,
    visible: !!report,
    position: { x: 0, y: 0, z: 0 },
    yaw: 0,
    scale,
    ...(clip && {
      pose: [{ clip: clip.name, seconds: clip.seconds, loop: true, weight: 1 }],
    }),
  };
  return { camera: orbit.pose(middle), nodes: [node], draws: [] };
}
