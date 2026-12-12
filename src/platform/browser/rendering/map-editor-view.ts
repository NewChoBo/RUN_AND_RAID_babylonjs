import { perspectiveViewport } from '@run-and-raid/engine-core/runtime/viewport.ts';
import type { PaletteModel } from '#content/terrain/map-draft.ts';
import {
  createEditorCamera,
  editorGroundAt,
  editorModelCounts,
  editorModelId,
  editorModels,
  editorPieceAt,
  editorStageFrame,
  editorStageSpec,
  type EditorFrame,
} from '#presentation/terrain/editor-scene.ts';
import { openScreenStage } from './screen-stage.ts';

export interface MapEditorView {
  zoom(factor: number): void;
  pan(dx: number, dy: number): void;
  fit(): void;
  show(frame: EditorFrame): void;
  hit(x: number, y: number): string | undefined;
  ground(x: number, y: number): { x: number; z: number } | undefined;
}

/** Copies of a model the stage makes room for at once, so a few more pieces load nothing. */
const roomFor = (count: number) => Math.max(4, 2 ** Math.ceil(Math.log2(count)));
/** After a model loads, its textures may still arrive: draw again a little later. */
const settleDelays = [400, 1500];

/**
 * The map editor's board in `surface`, on whichever renderer can draw it. It draws when the board
 * changes, not on every display frame.
 */
export async function openMapEditorView(
  surface: HTMLElement,
  signal: AbortSignal,
  modelFailed: () => void,
): Promise<MapEditorView> {
  const spec = editorStageSpec();
  const stage = await openScreenStage(surface, spec, signal, { ...spec, models: editorModels() });
  const { session, canvas } = stage;
  const camera = createEditorCamera();
  const rect = () => canvas.getBoundingClientRect();
  const aspect = () => canvas.clientWidth / canvas.clientHeight || 1;
  // Questions about the board are answered for the camera as it is now, drawn or not.
  const viewport = perspectiveViewport(() => camera.pose(aspect()), spec.lens, rect);
  /** Copies of each model the stage has been asked to hold. */
  const room = new Map<PaletteModel, number>();
  let shown: EditorFrame | undefined;
  let raf = 0;
  const timers = new Set<number>();

  function draw() {
    if (!shown || signal.aborted || !canvas.clientWidth || !canvas.clientHeight) return;
    stage.present(editorStageFrame(shown, camera.pose(aspect()), session.report));
  }
  function schedule() {
    if (!raf && !signal.aborted)
      raf = requestAnimationFrame(() => {
        raf = 0;
        draw();
      });
  }
  function settle() {
    schedule();
    for (const delay of settleDelays) {
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        schedule();
      }, delay);
      timers.add(timer);
    }
  }
  /** Load the models a frame shows, with room for every copy of each. */
  function prepare(frame: EditorFrame) {
    const grown: PaletteModel[] = [];
    for (const [model, count] of editorModelCounts(frame))
      if (count > (room.get(model) ?? 0)) {
        room.set(model, roomFor(count));
        grown.push(model);
      }
    if (!grown.length) return;
    const ids = new Set(grown.map(editorModelId));
    const specs = editorModels(room).filter(({ id }) => ids.has(id));
    // A model that fails to load keeps its placeholder box and is not asked for again.
    void session.prepare(specs).then(
      (added) => {
        if (signal.aborted) return;
        if (specs.some(({ id }) => !added.models[id])) modelFailed();
        settle();
      },
      () => {
        if (!signal.aborted) modelFailed();
      },
    );
  }

  const resize = new ResizeObserver(schedule);
  resize.observe(surface);
  signal.addEventListener(
    'abort',
    () => {
      resize.disconnect();
      cancelAnimationFrame(raf);
      for (const timer of timers) clearTimeout(timer);
    },
    { once: true },
  );

  return {
    zoom(factor) {
      camera.zoom(factor);
      schedule();
    },
    pan(dx, dy) {
      camera.pan(dx, dy, canvas.clientWidth, canvas.clientHeight);
      schedule();
    },
    fit() {
      camera.fit();
      schedule();
    },
    show(frame) {
      shown = frame;
      prepare(frame);
      schedule();
    },
    hit(x, y) {
      const ray = viewport.rayAt({ clientX: x, clientY: y });
      return shown && ray ? editorPieceAt(shown, ray) : undefined;
    },
    ground(x, y) {
      const ray = viewport.rayAt({ clientX: x, clientY: y });
      return ray && editorGroundAt(ray);
    },
  };
}
