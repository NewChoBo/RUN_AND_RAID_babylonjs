import type { Capabilities, EngineDriver, EngineStage, WarmSpec } from '../contract/driver.ts';
import type { Frame } from '../contract/frame.ts';
import type { RenderOptions } from '../contract/options.ts';
import type { AssetReport } from '../contract/report.ts';
import type { ModelSpec, StageSpec } from '../contract/stage.ts';
import { bindRenderRuntime } from '../runtime/render-loop.ts';

export interface StageRecording {
  readonly specs: StageSpec[];
  /** The models of each `prepare` call. */
  readonly prepared: (readonly ModelSpec[])[];
  /** What each `warm` call asked to make ready. */
  readonly warmed: WarmSpec[];
  readonly frames: Frame[];
  readonly options: RenderOptions[];
  /** Run the active render callback once, as an engine's loop would. */
  tick(): void;
  disposed: boolean;
}

/**
 * A driver that draws nothing and keeps what it was given, so scene builders can be compared with
 * reference frames without a browser. `report` stands in for the assets a real driver measures.
 */
export function createRecordingDriver(
  report: AssetReport,
  capabilities: Partial<Capabilities> = {},
): { driver: EngineDriver<unknown>; recording: StageRecording } {
  let active: (() => void) | undefined;
  const recording: StageRecording = {
    specs: [],
    prepared: [],
    warmed: [],
    frames: [],
    options: [],
    tick: () => active?.(),
    disposed: false,
  };
  const driver: EngineDriver<unknown> = {
    id: 'recording',
    capabilities: {
      custom: [],
      finishes: [],
      poseLayers: true,
      sameProcess: true,
      features: [],
      apis: [],
      ...capabilities,
    },
    async open(_surface, options) {
      let current = options;
      recording.options.push(current);
      const runtime = bindRenderRuntime(
        (frame) => (active = frame),
        () => (active = undefined),
        () => (recording.disposed = true),
      );
      const stage: EngineStage = {
        ...runtime,
        async load(spec) {
          recording.specs.push(spec);
          return report;
        },
        async prepare(models) {
          recording.prepared.push(models);
          return {
            models: Object.fromEntries(
              models.flatMap(({ id }) => (report.models[id] ? [[id, report.models[id]]] : [])),
            ),
          };
        },
        async warm(spec) {
          recording.warmed.push(spec);
        },
        present: (frame) => void recording.frames.push(frame),
        setOptions(next) {
          current = { ...current, ...next };
          recording.options.push(current);
        },
        extension: () => undefined,
      };
      return stage;
    },
  };
  return { driver, recording };
}

/** Drop what cannot be compared or sent across a bridge, and round to a stable precision. */
export function serializableFrame(frame: Frame, digits = 5): unknown {
  const scale = 10 ** digits;
  return JSON.parse(
    JSON.stringify(frame, (key, value: unknown) =>
      key === 'local'
        ? undefined
        : typeof value === 'number'
          ? Math.round(value * scale) / scale + 0
          : value,
    ),
  );
}
