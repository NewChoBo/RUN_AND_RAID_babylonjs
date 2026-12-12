import type { StageSignal } from '@run-and-raid/engine-core/contract/driver.ts';
import { decodeHello } from '@run-and-raid/engine-core/runtime/wire-codec.ts';
import type { BridgeStageEvents, BridgeStageTransport } from '../rendering/bridge-stage.ts';

/**
 * The Unreal host's stage link: engines/unreal's RaidHost listens here with the engine's WebSocket
 * server (RaidStageLink), on this machine only. Every message is one envelope,
 * `{"session", "kind", "data"}`, as Unity's desktop host carries them.
 */
const UNREAL_STAGE_ADDRESS = 'ws://127.0.0.1:7782/';

/**
 * How long an answer about the host holds after it comes, and how long the host has to give one.
 * On this machine a port nobody listens on refuses at once, so a probe that waits has reached a
 * host that is busy: it serves its socket from its game thread, which loading the map and
 * compiling shaders hold up for many seconds.
 */
const probeLife = 2000;
const probeWait = 20000;
/** Frames waiting in the socket beyond this are dropped until the host catches up. */
const frameBacklog = 4 << 20;

interface Envelope {
  session: number;
  kind: string;
  data?: string;
}

/** What the host says it draws: the files it baked, by `bakedAssetKey`. */
interface UnrealHost {
  readonly assets: ReadonlySet<string>;
}

/**
 * Whether this page looks for a host at all: only a page served from this machine, as the dev
 * server and a local build are. A page from the web would ask the player for local network access.
 */
export function unrealLocalPage() {
  const host = globalThis.location?.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

function readEnvelope(data: unknown): Envelope | undefined {
  try {
    const text = typeof data === 'string' ? data : new TextDecoder().decode(data as ArrayBuffer);
    const envelope = JSON.parse(text) as Envelope;
    return typeof envelope?.session === 'number' && typeof envelope.kind === 'string'
      ? envelope
      : undefined;
  } catch {
    return undefined;
  }
}

let probe: { readonly host: Promise<UnrealHost | undefined>; answered?: number } | undefined;

/**
 * The host on this machine, from the `hello` it greets each connection with, or undefined when
 * none answers or it speaks another contract version. A host that takes the connection but is
 * still starting is waited for. Every question while a probe runs, and for a moment after its
 * answer, shares it, so the renderer list asks once for every renderer and stage.
 */
export function unrealHost(): Promise<UnrealHost | undefined> {
  if (probe && (probe.answered === undefined || performance.now() - probe.answered < probeLife))
    return probe.host;
  const host = new Promise<UnrealHost | undefined>((resolve) => {
    let socket: WebSocket;
    try {
      socket = new WebSocket(UNREAL_STAGE_ADDRESS);
    } catch {
      resolve(undefined);
      return;
    }
    socket.binaryType = 'arraybuffer';
    const finish = (found: UnrealHost | undefined) => {
      clearTimeout(timer);
      resolve(found);
      socket.close();
    };
    const timer = setTimeout(() => finish(undefined), probeWait);
    socket.onmessage = ({ data }) => {
      const envelope = readEnvelope(data);
      if (envelope?.kind !== 'hello' || typeof envelope.data !== 'string') return;
      try {
        const hello = JSON.parse(envelope.data) as { assets?: unknown };
        decodeHello(hello as Parameters<typeof decodeHello>[0]);
        const assets = Array.isArray(hello.assets) ? hello.assets : [];
        finish({ assets: new Set(assets.filter((file) => typeof file === 'string')) });
      } catch {
        finish(undefined);
      }
    };
    socket.onerror = socket.onclose = () => finish(undefined);
  });
  const asked: NonNullable<typeof probe> = { host };
  probe = asked;
  void host.then(() => (asked.answered = performance.now()));
  return host;
}

/** Session numbers start apart in each page, so two pages on one host never share one. */
let nextSession = Math.floor(Math.random() * 0x40000000);

/** Connect to the host and open a session on it. The host draws in its own window. */
export async function startUnreal(
  _canvas: HTMLCanvasElement,
  events: BridgeStageEvents,
  _pixelRatio: number,
  signal: StageSignal,
): Promise<BridgeStageTransport> {
  signal.throwIfAborted();
  const session = ++nextSession;
  const socket = new WebSocket(UNREAL_STAGE_ADDRESS);
  socket.binaryType = 'arraybuffer';
  let closed = false;
  const post = (kind: string, data?: string) =>
    socket.send(JSON.stringify(data === undefined ? { session, kind } : { session, kind, data }));
  await new Promise<void>((resolve, reject) => {
    const abort = () => {
      socket.close();
      try {
        signal.throwIfAborted();
      } catch (reason) {
        reject(reason);
      }
    };
    signal.addEventListener('abort', abort, { once: true });
    socket.onopen = () => {
      signal.removeEventListener('abort', abort);
      resolve();
    };
    socket.onerror = () => {
      signal.removeEventListener('abort', abort);
      reject(new Error(`No Unreal host at ${UNREAL_STAGE_ADDRESS}`));
    };
  });
  socket.onmessage = ({ data }) => {
    const message = readEnvelope(data);
    if (message?.session !== session) return;
    const text = message.data ?? '';
    if (message.kind === 'hello') events.hello(text);
    else if (message.kind === 'report') events.report(text);
    else if (message.kind === 'poses') events.poses(text);
    else if (message.kind === 'failed') events.failed(text || 'Unreal stage failed');
  };
  socket.onerror = socket.onclose = () => {
    if (!closed) events.failed('The Unreal host closed the link');
    closed = true;
  };
  post('open');
  return {
    send(kind, json) {
      if (closed) return;
      // A host that falls behind draws the newest frame it gets, so older ones can wait no longer.
      if (kind === 'frame' && socket.bufferedAmount > frameBacklog) return;
      post(kind, json);
    },
    async close() {
      if (closed) return;
      closed = true;
      post('close');
      socket.close();
    },
  };
}
