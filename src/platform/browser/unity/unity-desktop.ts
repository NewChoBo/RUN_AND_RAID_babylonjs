import type { StageSignal } from '@run-and-raid/engine-core/contract/driver.ts';
import type { BridgeStageEvents, BridgeStageTransport } from '../rendering/bridge-stage.ts';

interface WebViewMessages extends EventTarget {
  postMessage(message: unknown): void;
}

interface StageEvent {
  session: number;
  kind: 'hello' | 'report' | 'poses' | 'failed';
  data?: string;
}

let nextSession = 0;

export function startUnityDesktop(
  canvas: HTMLCanvasElement,
  events: BridgeStageEvents,
  signal: StageSignal,
): BridgeStageTransport {
  signal.throwIfAborted();
  const webview = (window as Window & { chrome?: { webview?: WebViewMessages } }).chrome?.webview;
  if (!webview) throw new Error('Unity desktop message host is unavailable');
  const session = ++nextSession;
  const listener = new AbortController();
  let closed = false;

  const post = (kind: string, data?: string) => webview.postMessage({ session, kind, data });
  const abort = () => void close().catch(() => undefined);

  async function close() {
    if (closed) return;
    closed = true;
    listener.abort();
    signal.removeEventListener('abort', abort);
    delete canvas.dataset.nativeRenderer;
    post('close');
  }

  webview.addEventListener(
    'message',
    (event) => {
      const message = (event as MessageEvent<StageEvent>).data;
      if (message?.session !== session || typeof message.data !== 'string') return;
      if (message.kind === 'hello') {
        canvas.dataset.nativeRenderer = 'unity';
        events.hello(message.data);
      } else if (message.kind === 'report') events.report(message.data);
      else if (message.kind === 'poses') events.poses(message.data);
      else if (message.kind === 'failed') events.failed(message.data || 'Unity stage failed');
    },
    { signal: listener.signal },
  );
  signal.addEventListener('abort', abort, { once: true });
  try {
    post('open');
  } catch (error) {
    abort();
    throw error;
  }
  return { send: post, close };
}
