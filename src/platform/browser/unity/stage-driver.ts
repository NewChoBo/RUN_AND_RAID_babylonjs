import type {
  Capabilities,
  EngineDriver,
  EngineStage,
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
import { unityDesktop } from '../rendering/native-shell.ts';
import { unityFinishes, unityGraphics } from './graphics.ts';
import type {
  UnityStageEvents,
  UnityStageMessage,
  UnityStageTransport,
} from './stage-transport.ts';

const capabilities: Capabilities = { finishes: unityFinishes, poseLayers: true, ...unityGraphics };

/** Start the Unity player for a canvas and connect its bridge. */
export type StartUnity = (
  canvas: HTMLCanvasElement,
  events: UnityStageEvents,
  pixelRatio: number,
  signal: StageSignal,
) => UnityStageTransport | Promise<UnityStageTransport>;

/** The player in the page on the web, or beside the shared UI on Windows. */
const startUnity: StartUnity = async (canvas, events, pixelRatio, signal) =>
  unityDesktop
    ? (await import('./unity-desktop.ts')).startUnityDesktop(canvas, events, signal)
    : (await import('./unity-web.ts')).startUnityWeb(canvas, events, pixelRatio, signal);

/**
 * Draws the engine contract in the Unity player. Every message crosses the bridge as the wire JSON
 * of `contract/wire.ts`. Bone questions are answered from the poses Unity sends back after the
 * frames that asked for them.
 */
export function createUnityStageDriver(start: StartUnity): EngineDriver<HTMLCanvasElement> {
  return {
    id: 'unity',
    capabilities,
    open: (canvas, options, signal) => openUnityStage(start, canvas, options, signal),
  };
}

export const unityStageDriver = createUnityStageDriver(startUnity);

async function openUnityStage(
  start: StartUnity,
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
  const events: UnityStageEvents = {
    hello(json) {
      try {
        const told = decodeHello(JSON.parse(json));
        if (!told.poseLayers) throw new Error('The Unity stage does not sample pose layers');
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
        request?.reject(new Error('Unity returned an invalid report'));
      }
    },
    poses(json) {
      try {
        bones.receive(JSON.parse(json));
      } catch {
        // Poses that cannot be read leave the last ones in place.
      }
    },
    failed: (message) => fail(new Error(message)),
  };
  const transport = await start(canvas, events, initial.pixelRatio, signal);

  let running = true;
  const quit = () => {
    if (!running) return;
    running = false;
    fail(new Error('Unity stage closed'));
    void transport.close().catch(() => undefined);
  };
  signal.addEventListener('abort', quit, { once: true });
  const send = (kind: UnityStageMessage, json: string) => {
    if (running) transport.send(kind, json);
  };
  function request(kind: UnityStageMessage, json: string) {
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
    // Unity answers with a report of no models once it has made ready what the match draws.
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
