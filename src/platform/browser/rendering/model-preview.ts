import type { ModelReport } from '@run-and-raid/engine-core/contract/report.ts';
import {
  createPreviewOrbit,
  PREVIEW_MODEL,
  previewFrame,
  previewModelSpec,
  previewStageSpec,
} from '#presentation/actors/model-preview-scene.ts';
import { openScreenStage, screenRenderer, type ScreenStage } from './screen-stage.ts';

export interface PreviewClip {
  readonly name: string;
  playLoop(): void;
}

interface ModelPreview {
  clear(): void;
  load(
    url: string,
    request: {
      ready(clips: readonly PreviewClip[]): void;
      failed(): void;
    },
  ): Promise<void>;
}

/**
 * One model at a time in `surface`, turned by dragging and zoomed by the wheel or two fingers, on
 * whichever renderer can draw it. `background` is sRGB hex.
 */
export function createModelPreview(
  surface: HTMLElement,
  visible: () => boolean,
  background = '#24303b',
): ModelPreview {
  const lifetime = new AbortController();
  const spec = previewStageSpec(background);
  const orbit = createPreviewOrbit();
  let generation = 0;
  let stage: { opened: Promise<ScreenStage>; controller: AbortController } | undefined;
  let shown: { stage: ScreenStage; report: ModelReport } | undefined;
  let clip: { name: string; started: number } | undefined;

  const seconds = () => (clip ? (performance.now() - clip.started) / 1000 : 0);
  function frame() {
    if (!shown) return;
    shown.stage.present(
      previewFrame(shown.report, orbit, clip && { name: clip.name, seconds: seconds() }),
    );
  }
  function sync() {
    if (!shown) return;
    const { session } = shown.stage;
    if (document.hidden || !visible() || !surface.clientWidth || !surface.clientHeight)
      session.stopRendering(frame);
    else session.startRendering(frame);
  }

  /** The open stage when it can draw `url`, or a new one on the renderer that can. */
  async function stageFor(url: string) {
    const picked = await screenRenderer({ ...spec, models: [previewModelSpec(url)] });
    const current = stage && (await stage.opened.catch(() => undefined));
    if (current && current.picked === picked) return current;
    stage?.controller.abort();
    const controller = new AbortController();
    const stop = () => controller.abort();
    lifetime.signal.addEventListener('abort', stop, { once: true });
    controller.signal.addEventListener(
      'abort',
      () => lifetime.signal.removeEventListener('abort', stop),
      { once: true },
    );
    const opened = openScreenStage(surface, spec, controller.signal, {
      ...spec,
      models: [previewModelSpec(url)],
    });
    stage = { opened, controller };
    try {
      return await opened;
    } catch (error) {
      if (stage?.opened === opened) stage = undefined;
      controller.abort();
      throw error;
    }
  }

  function clear() {
    generation++;
    clip = undefined;
    if (!shown) return;
    const { stage: open } = shown;
    shown = undefined;
    open.session.stopRendering(frame);
    // Nothing shows until the next model is ready.
    open.present(previewFrame(undefined, orbit));
  }

  const load: ModelPreview['load'] = async (url, { ready, failed }) => {
    clear();
    const id = generation;
    try {
      const open = await stageFor(url);
      if (id !== generation) return;
      const added = await open.session.prepare([previewModelSpec(url)]);
      if (id !== generation) return;
      const report = added.models[PREVIEW_MODEL];
      if (!report) throw new Error('The model could not be loaded: ' + url);
      orbit.reset();
      shown = { stage: open, report };
      frame();
      sync();
      ready(
        report.clips
          .filter(({ seconds }) => seconds > 0)
          .map(({ name }) => ({
            name,
            playLoop() {
              if (shown?.report !== report) return;
              clip = { name, started: performance.now() };
            },
          })),
      );
    } catch {
      if (id !== generation || lifetime.signal.aborted) return;
      clear();
      failed();
    }
  };

  // Drag to turn, wheel or pinch to zoom.
  const pointers = new Map<number, { x: number; y: number }>();
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  surface.addEventListener('pointerdown', (event) => {
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    surface.setPointerCapture(event.pointerId);
  });
  surface.addEventListener('pointermove', (event) => {
    const last = pointers.get(event.pointerId);
    if (!last) return;
    const before = spread();
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) orbit.drag(event.clientX - last.x, event.clientY - last.y);
    else if (before) orbit.zoom(spread() / before);
  });
  const release = (event: PointerEvent) => pointers.delete(event.pointerId);
  surface.addEventListener('pointerup', release);
  surface.addEventListener('pointercancel', release);
  surface.addEventListener(
    'wheel',
    (event) => {
      if (!shown) return;
      event.preventDefault();
      if (event.deltaY) orbit.zoom(event.deltaY < 0 ? 1.1 : 1 / 1.1);
    },
    { passive: false },
  );

  // A hidden surface or ancestor reports zero size, including on hash-route changes.
  const resize = new ResizeObserver(sync);
  resize.observe(surface);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pageshow', sync);
  window.addEventListener('pagehide', (event) => {
    shown?.stage.session.stopRendering(frame);
    if (event.persisted) return;
    resize.disconnect();
    document.removeEventListener('visibilitychange', sync);
    window.removeEventListener('pageshow', sync);
    lifetime.abort();
  });

  return { clear, load };
}
