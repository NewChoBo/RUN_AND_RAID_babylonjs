/**
 * Anonymous play counts for the public build: visits, the screens and modes opened, and the time
 * spent in each. Nothing leaves the browser until the player agrees; until then events wait in
 * memory. A random id kept in local storage tells returning players apart; nothing else about the
 * player is sent. docs/SERVER.md#이용-통계
 */

const visitorKey = 'run-and-raid.stats.visitor';
const consentKey = 'run-and-raid.stats.consent';
const endpoint = './api/event';
/** A full queue is sent at once rather than waiting for the page to hide. */
const batchSize = 10;
/** Events kept while the player has not answered; older ones are dropped first. */
const maxWaiting = 50;

/** The player's answer to the consent question. */
export type PlayStatsConsent = 'granted' | 'denied' | 'unanswered';

export interface PlayStatsEvent {
  readonly kind: 'visit' | 'enter' | 'time';
  readonly screen: string;
  readonly seconds?: number;
  readonly detail?: string;
}

export interface PlayStatsOptions {
  readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined;
  /** Sends one batch. It may throw; a failed send is dropped without notice. */
  readonly send: (body: string) => unknown;
  /** Milliseconds, from any fixed start. */
  readonly now: () => number;
  readonly mobile: boolean;
  /** The browser asked sites not to track or sell its data. */
  readonly privacyControl?: boolean;
}

function readStorage(storage: PlayStatsOptions['storage'], key: string) {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeStorage(storage: PlayStatsOptions['storage'], key: string, value: string | null) {
  try {
    if (value === null) storage?.removeItem(key);
    else storage?.setItem(key, value);
  } catch {
    // Private windows may refuse storage; counting then simply stops for the page.
  }
}

function randomId() {
  return crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function createPlayStats({ storage, send, now, mobile, privacyControl }: PlayStatsOptions) {
  const queue: PlayStatsEvent[] = [];
  let screen: string | undefined;
  let since = 0;
  let hidden = false;
  function consent(): PlayStatsConsent {
    if (privacyControl) return 'denied';
    const answer = readStorage(storage, consentKey);
    return answer === 'granted' || answer === 'denied' ? answer : 'unanswered';
  }
  const enabled = () => consent() === 'granted';

  function visitor() {
    const stored = readStorage(storage, visitorKey);
    if (stored) return stored;
    const id = randomId();
    writeStorage(storage, visitorKey, id);
    return id;
  }

  function flush() {
    const answer = consent();
    if (answer === 'unanswered' || !queue.length) return;
    const events = queue.splice(0);
    if (answer !== 'granted') return;
    try {
      send(JSON.stringify({ visitor: visitor(), mobile, events }));
    } catch {
      // Counting must never disturb play: a refused or failed send is simply lost.
    }
  }

  function push(event: PlayStatsEvent) {
    const answer = consent();
    if (answer === 'denied') return;
    queue.push(event);
    if (answer === 'unanswered') queue.splice(0, queue.length - maxWaiting);
    else if (queue.length >= batchSize) flush();
  }

  /** Records the time spent on the open screen since the clock last started. */
  function closeSpan() {
    if (screen === undefined || hidden) return;
    const seconds = Math.round((now() - since) / 1000);
    if (seconds > 0) push({ kind: 'time', screen, seconds });
  }

  return {
    /** Counts one page load, on the screen it opened. */
    visit(first: string, detail?: string) {
      push({ kind: 'visit', screen: first, ...(detail ? { detail } : {}) });
    },
    /** The player moved to `next`; the previous screen's time is recorded. */
    enter(next: string) {
      if (next === screen) return;
      closeSpan();
      screen = next;
      since = now();
      push({ kind: 'enter', screen: next });
    },
    /** The page was hidden or shown. Hidden time is not play time. */
    visibility(isHidden: boolean) {
      if (isHidden === hidden) return;
      if (isHidden) {
        closeSpan();
        hidden = true;
        flush();
      } else {
        hidden = false;
        since = now();
      }
    },
    /** Counts a start inside a screen, such as a raid match in its room. */
    count(name: string, detail?: string) {
      push({ kind: 'enter', screen: name, ...(detail ? { detail } : {}) });
    },
    flush,
    consent,
    enabled,
    /** Whether the player should still be asked. */
    needsConsent: () => consent() === 'unanswered',
    /** Records the player's answer. Refusing drops waiting events and forgets the id. */
    setEnabled(on: boolean) {
      writeStorage(storage, consentKey, on ? 'granted' : 'denied');
      if (on) return;
      queue.length = 0;
      writeStorage(storage, visitorKey, null);
    },
    /** Whether the browser's own privacy signal keeps counting off. */
    blockedByBrowser: () => privacyControl === true,
  };
}

export type PlayStats = ReturnType<typeof createPlayStats>;

let shared: PlayStats | undefined;

/** The page's counter once `installPlayStats` ran, which only the public build does. */
export function playStats(): PlayStats | undefined {
  return shared;
}

/** Counts a start inside a screen; does nothing where counting is not installed. */
export function countPlay(name: string, detail?: string) {
  shared?.count(name, detail);
}

/** Starts counting for this page: the visit, screen changes, and hiding the tab. */
export function installPlayStats(first: string, detail?: string) {
  const stats = (shared ??= createPlayStats({
    storage: typeof localStorage === 'undefined' ? undefined : localStorage,
    send: (body) => navigator.sendBeacon?.(endpoint, new Blob([body], { type: 'text/plain' })),
    now: () => performance.now(),
    mobile: document.documentElement.hasAttribute('data-mobile'),
    privacyControl: (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true,
  }));
  stats.visit(first, detail);
  stats.enter(first);
  document.addEventListener('visibilitychange', () =>
    stats.visibility(document.visibilityState === 'hidden'),
  );
  window.addEventListener('pagehide', () => stats.visibility(true));
  window.addEventListener('pageshow', () => stats.visibility(document.hidden));
  return stats;
}
