import type {
  Capabilities,
  EngineDriver,
  EngineStage,
  StageRequirements,
  StageSignal,
} from '@run-and-raid/engine-core/contract/driver.ts';
import type { RenderOptions } from '@run-and-raid/engine-core/contract/options.ts';
import type { AssetReport } from '@run-and-raid/engine-core/contract/report.ts';
import { createBonePoses } from '@run-and-raid/engine-core/runtime/bone-poses.ts';
import { bindRenderRuntime } from '@run-and-raid/engine-core/runtime/render-loop.ts';
import {
  decodeHello,
  decodeReport,
  encodeFrame,
  encodeModels,
  encodeOptions,
  encodeStage,
  encodeWarm,
} from '@run-and-raid/engine-core/runtime/wire-codec.ts';

/**
 * What an engine says over a bridge: who it is, what it loaded, where it posed bones, or that it
 * failed.
 */
export interface BridgeStageEvents {
  /** A `Hello` message, once the engine is ready for a stage. */
  hello(json: string): void;
  /** A `Report` message, one for each `stage`, `models` or `warm` message, in order. */
  report(json: string): void;
  /** A `Poses` message, after a frame that asked for bones. */
  poses(json: string): void;
  failed(message: string): void;
}

/** The wire messages the page sends to the engine, by what each carries. */
export type BridgeStageMessage = 'stage' | 'models' | 'warm' | 'frame' | 'options';

export interface BridgeStageTransport {
  send(kind: BridgeStageMessage, json: string): void;
  close(): Promise<void>;
}

/** Start the engine for a canvas and connect its bridge. */
export type StartBridge = (
  canvas: HTMLCanvasElement,
  events: BridgeStageEvents,
  pixelRatio: number,
  signal: StageSignal,
) => BridgeStageTransport | Promise<BridgeStageTransport>;

/** An engine that draws in another player or process, reached over a bridge. */
export interface BridgeEngine {
  readonly id: string;
  /** The engine's name in errors. */
  readonly name: string;
  readonly capabilities: Capabilities;
  readonly available: (requirements: StageRequirements) => Promise<boolean>;
  readonly start: StartBridge;
}

/**
 * Draws the engine contract in an engine on the far side of a bridge: the Unity player in the
 * page or beside it, or an Unreal host on this machine. Every message crosses as the wire JSON of
 * `contract/wire.ts`. Bone questions are answered from the poses the engine sends back after the
 * frames that asked for them.
 */
export function createBridgeStageDriver(engine: BridgeEngine): EngineDriver<HTMLCanvasElement> {
  return {
    id: engine.id,
    capabilities: engine.capabilities,
    available: engine.available,
    open: (canvas, options, signal) => openBridgeStage(engine, canvas, options, signal),
  };
}

async function openBridgeStage(
  { name, start }: BridgeEngine,
  canvas: HTMLCanvasElement,
  initial: RenderOptions,
  signal: StageSignal,
): Promise<EngineStage> {
  signal.throwIfAborted();
  let options: RenderOptions = initial;
  let failure: Error | undefined;
  /** Requests waiting for their report, in the order they were sent. */
  const waiting: { resolve(report: AssetReport): void; reject(error: Error): void }[] = [];
  const bones = createBonePoses();
  let greet!: () => void;
  let refuse!: (error: Error) => void;
  const greeted = new Promise<void>((resolve, reject) => {
    greet = resolve;
    refuse = reject;
  });
  void greeted.catch(() => undefined);
  const fail = (error: Error) => {
    failure ??= error;
    refuse(error);
    for (const request of waiting.splice(0)) request.reject(error);
  };
  const events: BridgeStageEvents = {
    hello(json) {
      try {
        const told = decodeHello(JSON.parse(json));
        if (!told.poseLayers) throw new Error(`The ${name} stage does not sample pose layers`);
        greet();
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)));
      }
    },
    report(json) {
      const request = waiting.shift();
      try {
        request?.resolve(decodeReport(JSON.parse(json)));
      } catch {
        request?.reject(new Error(`${name} returned an invalid report`));
      }
    },
    poses(json) {
      try {
        bones.receive(JSON.parse(json));
      } catch {
        // Poses that cannot be read leave the last ones in place.
      }
    },
    failed: (message) => fail(new Error(message || `${name} stage failed`)),
  };
  const transport = await start(canvas, events, initial.pixelRatio, signal);

  let running = true;
  const quit = () => {
    if (!running) return;
    running = false;
    fail(new Error(`${name} stage closed`));
    void transport.close().catch(() => undefined);
  };
  signal.addEventListener('abort', quit, { once: true });
  const send = (kind: BridgeStageMessage, json: string) => {
    if (running) transport.send(kind, json);
  };
  function request(kind: BridgeStageMessage, json: string) {
    return new Promise<AssetReport>((resolve, reject) => {
      if (failure) return reject(failure);
      waiting.push({ resolve, reject });
      send(kind, json);
    });
  }

  try {
    await greeted;
    signal.throwIfAborted();
  } catch (error) {
    quit();
    throw error;
  }
  send('options', JSON.stringify(encodeOptions(options)));

  let animation = 0;
  const runtime = bindRenderRuntime(
    (frame) => {
      let last = -Infinity;
      const tick = (now: number) => {
        animation = requestAnimationFrame(tick);
        // A little slack keeps a 60 FPS limit from skipping frames of a 60 Hz screen.
        if (options.fpsLimit && now - last < 1000 / options.fpsLimit - 2) return;
        last = now;
        frame();
      };
      animation = requestAnimationFrame(tick);
    },
    () => cancelAnimationFrame(animation),
    quit,
  );
  signal.addEventListener('abort', runtime.dispose, { once: true });

  const stage: EngineStage = {
    ...runtime,
    load: (spec) => request('stage', JSON.stringify(encodeStage(spec))),
    prepare: (models) => request('models', JSON.stringify(encodeModels(models))),
    // The engine answers with a report of no models once it has made ready what the match draws.
    warm: async (spec) => void (await request('warm', JSON.stringify(encodeWarm(spec)))),
    present(frame) {
      send('frame', JSON.stringify(encodeFrame(frame, bones.next())));
    },
    bonePoints: bones.bonePoints,
    setOptions(next) {
      options = { ...options, ...next };
      send('options', JSON.stringify(encodeOptions(options)));
    },
    extension: () => undefined,
  };
  return stage;
}
