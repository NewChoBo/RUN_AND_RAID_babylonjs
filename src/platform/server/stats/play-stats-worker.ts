/**
 * The public build's Worker. It records anonymous play counts at `/api/event` in Workers
 * Analytics Engine and serves every other request from the static build.
 * docs/SERVER.md#이용-통계
 */

/** The parts of an Analytics Engine dataset binding this Worker uses. */
export interface EventDataset {
  writeDataPoint(point: { blobs?: string[]; doubles?: number[]; indexes?: string[] }): void;
}

export interface PlayStatsEnv {
  /** Missing until the dataset is bound, which turns recording off. */
  readonly EVENTS?: EventDataset;
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
}

/** One event as the browser sends it. */
export interface PlayEvent {
  readonly kind: 'visit' | 'enter' | 'time';
  readonly screen: string;
  readonly seconds?: number;
  readonly detail?: string;
}

const kinds: ReadonlySet<string> = new Set(['visit', 'enter', 'time']);
const word = /^[a-z0-9-]{1,24}$/;
const visitorId = /^[a-z0-9-]{8,40}$/;
const maxBody = 4096;
const maxEvents = 20;
/** Longer spans are clamped, so a tab left open overnight does not skew play time. */
const maxSeconds = 6 * 60 * 60;

function parseEvent(value: unknown): PlayEvent | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { kind, screen, seconds, detail } = value as Record<string, unknown>;
  if (typeof kind !== 'string' || !kinds.has(kind)) return undefined;
  if (typeof screen !== 'string' || !word.test(screen)) return undefined;
  if (detail !== undefined && (typeof detail !== 'string' || !word.test(detail))) return undefined;
  if (kind === 'time' && (typeof seconds !== 'number' || !(seconds >= 0))) return undefined;
  return {
    kind: kind as PlayEvent['kind'],
    screen,
    ...(kind === 'time' ? { seconds: Math.min(seconds as number, maxSeconds) } : {}),
    ...(detail === undefined ? {} : { detail }),
  };
}

/** Reads a batch, or returns `undefined` when any part of it is malformed. */
export function parseBatch(
  text: string,
): { visitor: string; mobile: boolean; events: PlayEvent[] } | undefined {
  if (text.length > maxBody) return undefined;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof body !== 'object' || body === null) return undefined;
  const { visitor, mobile, events } = body as Record<string, unknown>;
  if (typeof visitor !== 'string' || !visitorId.test(visitor)) return undefined;
  if (!Array.isArray(events) || events.length === 0 || events.length > maxEvents) return undefined;
  const parsed = events.map(parseEvent);
  if (parsed.some((event) => !event)) return undefined;
  return { visitor, mobile: mobile === true, events: parsed as PlayEvent[] };
}

/** Accepts only posts from the page the Worker serves. */
function sameOrigin(request: Request, url: URL) {
  const origin = request.headers.get('origin');
  return origin === null || origin === url.origin;
}

async function recordEvents(request: Request, url: URL, events: EventDataset | undefined) {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (!sameOrigin(request, url)) return new Response(null, { status: 403 });
  const batch = parseBatch(await request.text());
  if (!batch) return new Response(null, { status: 400 });
  const country = (request as { cf?: { country?: unknown } }).cf?.country;
  const region = typeof country === 'string' ? country : '';
  const device = batch.mobile ? 'mobile' : 'desktop';
  for (const event of batch.events)
    events?.writeDataPoint({
      // Column order is the query schema: blob1 kind, blob2 screen, blob3 detail, blob4 device,
      // blob5 country, double1 seconds, index1 visitor.
      blobs: [event.kind, event.screen, event.detail ?? '', device, region],
      doubles: [event.seconds ?? 0],
      indexes: [batch.visitor],
    });
  return new Response(null, { status: 204 });
}

export async function handlePlayStats(request: Request, env: PlayStatsEnv): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === '/api/event') return recordEvents(request, url, env.EVENTS);
  if (url.pathname.startsWith('/api/')) return new Response(null, { status: 404 });
  return env.ASSETS.fetch(request);
}

export default { fetch: handlePlayStats };
