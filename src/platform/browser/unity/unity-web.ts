import type { StageSignal } from '@run-and-raid/engine-core/contract/driver.ts';
import type {
  BridgeStageEvents,
  BridgeStageMessage,
  BridgeStageTransport,
} from '../rendering/bridge-stage.ts';

/** Unity WebGL output of engines/unity, served next to the app by Vite (see tools/build/unity-web.js). */
export const UNITY_WEB_BUILD = './unity/survival/';
const loaderUrl = () => new URL(UNITY_WEB_BUILD + 'Build/Web.loader.js', document.baseURI).href;

interface UnityInstance {
  SendMessage(object: string, method: string, value?: string | number): void;
  Quit(): Promise<void>;
}

type CreateUnityInstance = (
  canvas: HTMLCanvasElement,
  config: Record<string, unknown>,
  onProgress?: (progress: number) => void,
) => Promise<UnityInstance>;

/** The scene object that receives the wire messages, and its method for each. */
const UNITY_STAGE_HOST = 'Stage host';
const receivers: Readonly<Record<BridgeStageMessage, string>> = {
  stage: 'LoadStage',
  models: 'PrepareModels',
  warm: 'WarmStage',
  frame: 'PresentFrame',
  options: 'SetStageOptions',
};

let available: Promise<boolean> | undefined;
/** The web app offers Unity only when the engine build has been produced and deployed. */
export function unityWebAvailable() {
  const probe = (available ??= fetch(loaderUrl(), { method: 'HEAD' }).then(
    (response) => response.ok,
    () => {
      // A network error says nothing about the build: ask again next time.
      if (available === probe) available = undefined;
      return false;
    },
  ));
  return probe;
}

let loader: Promise<CreateUnityInstance> | undefined;
function loadUnityLoader() {
  loader ??= new Promise<CreateUnityInstance>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = loaderUrl();
    script.async = true;
    script.onload = () => {
      const create = (globalThis as { createUnityInstance?: CreateUnityInstance })
        .createUnityInstance;
      if (create) resolve(create);
      else reject(new Error('Unity loader did not define createUnityInstance'));
    };
    script.onerror = () => reject(new Error('Could not load the Unity Web build'));
    document.head.append(script);
  }).catch((error: unknown) => {
    loader = undefined;
    throw error;
  });
  return loader;
}

export async function startUnityWeb(
  canvas: HTMLCanvasElement,
  host: BridgeStageEvents,
  devicePixelRatio: number,
  signal: StageSignal,
  onProgress?: (progress: number) => void,
): Promise<BridgeStageTransport> {
  const create = await loadUnityLoader();
  signal.throwIfAborted();
  const base = new URL(UNITY_WEB_BUILD, document.baseURI).href;
  // Unity reads this element by id for its own CSS selectors; keep one stable id per page.
  canvas.id ||= 'unity-survival-canvas';
  const instance = await create(
    canvas,
    {
      dataUrl: base + 'Build/Web.data',
      frameworkUrl: base + 'Build/Web.framework.js',
      codeUrl: base + 'Build/Web.wasm',
      streamingAssetsUrl: base + 'StreamingAssets',
      companyName: 'Run and Raid',
      productName: 'RaidPractice',
      productVersion: '0.1.0',
      devicePixelRatio,
      matchWebGLToCanvasSize: true,
      raidHost: host,
    },
    onProgress,
  );
  if (signal.aborted) {
    await instance.Quit().catch(() => undefined);
    signal.throwIfAborted();
  }
  return {
    send: (kind, json) => instance.SendMessage(UNITY_STAGE_HOST, receivers[kind], json),
    close: () => instance.Quit(),
  };
}
