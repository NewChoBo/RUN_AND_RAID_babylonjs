/** Unity WebGL output of engines/unity, served next to the app by Vite (see tools/build/unity-web.js). */
export const UNITY_WEB_BUILD = './unity/survival/';
const loaderUrl = () => new URL(UNITY_WEB_BUILD + 'Build/Web.loader.js', document.baseURI).href;

export interface UnityInstance {
  SendMessage(object: string, method: string, value?: string | number): void;
  Quit(): Promise<void>;
}

/** Callbacks the stage's RaidHost.jslib reaches through Module.raidHost. */
export interface UnityPageHost {
  started(): void;
  models(json: string): void;
  failed(message: string): void;
}

type CreateUnityInstance = (
  canvas: HTMLCanvasElement,
  config: Record<string, unknown>,
  onProgress?: (progress: number) => void,
) => Promise<UnityInstance>;

let available: Promise<boolean> | undefined;
/** The web app offers Unity only when the engine build has been produced and deployed. */
export function unityWebAvailable() {
  available ??= fetch(loaderUrl(), { method: 'HEAD' }).then(
    (response) => response.ok,
    () => false,
  );
  return available;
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
  host: UnityPageHost,
  devicePixelRatio: number,
  signal: AbortSignal,
  onProgress?: (progress: number) => void,
) {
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
  return instance;
}
