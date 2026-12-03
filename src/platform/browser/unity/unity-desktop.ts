import type { UnityStageEvents, UnityStageTransport } from './stage-transport.ts';

interface WebViewMessages extends EventTarget {
  postMessage(message: unknown): void;
}

interface StageEvent {
  session: number;
  kind: 'started' | 'models' | 'failed';
  data?: string;
}

let nextSession = 0;

export function startUnityDesktop(
  canvas: HTMLCanvasElement,
  events: UnityStageEvents,
  signal: AbortSignal,
): UnityStageTransport {
  signal.throwIfAborted();
  const webview = (window as Window & { chrome?: { webview?: WebViewMessages } }).chrome?.webview;
  if (!webview) throw new Error('Unity desktop message host is unavailable');
  const session = ++nextSession;
  const listener = new AbortController();
  let closed = false;

  const send = (kind: string, data?: string) => webview.postMessage({ session, kind, data });
  const abort = () => void close().catch(() => undefined);

  async function close() {
    if (closed) return;
    closed = true;
    listener.abort();
    signal.removeEventListener('abort', abort);
    delete canvas.dataset.nativeRenderer;
    send('close');
  }

  webview.addEventListener(
    'message',
    (event) => {
      const message = (event as MessageEvent<StageEvent>).data;
      if (message?.session !== session) return;
      if (message.kind === 'started') events.started();
      else if (message.kind === 'models' && typeof message.data === 'string') {
        canvas.dataset.nativeRenderer = 'unity';
        events.models(message.data);
      } else if (message.kind === 'failed') events.failed(message.data ?? 'Unity stage failed');
    },
    { signal: listener.signal },
  );
  signal.addEventListener('abort', abort, { once: true });
  try {
    send('open');
  } catch (error) {
    abort();
    throw error;
  }
  return {
    configure: (json) => send('configure', json),
    draw: (json) => send('frame', json),
    close,
  };
}
