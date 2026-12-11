import assert from 'node:assert/strict';
import test from 'node:test';
import { createPlayStats } from '../../../src/platform/browser/stats/play-stats.ts';
import {
  handlePlayStats,
  parseBatch,
} from '../../../src/platform/server/stats/play-stats-worker.ts';

function memoryStorage() {
  const values = new Map();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

function counter({ consent = 'granted', ...options } = {}) {
  const sent = [];
  let time = 0;
  const storage = memoryStorage();
  if (consent) storage.setItem('run-and-raid.stats.consent', consent);
  const stats = createPlayStats({
    storage,
    send: (body) => (sent.push(JSON.parse(body)), true),
    now: () => time,
    mobile: false,
    ...options,
  });
  return { stats, sent, storage, advance: (ms) => (time += ms) };
}

test('a hidden page sends its visit, screens and the time spent on each', () => {
  const { stats, sent, advance } = counter();
  stats.visit('home', 'babylon');
  stats.enter('home');
  advance(4000);
  stats.enter('survival');
  advance(61_000);
  stats.visibility(true);
  assert.equal(sent.length, 1);
  assert.match(sent[0].visitor, /^[a-z0-9-]{8,40}$/);
  assert.deepEqual(sent[0].events, [
    { kind: 'visit', screen: 'home', detail: 'babylon' },
    { kind: 'enter', screen: 'home' },
    { kind: 'time', screen: 'home', seconds: 4 },
    { kind: 'enter', screen: 'survival' },
    { kind: 'time', screen: 'survival', seconds: 61 },
  ]);
});

test('time while the page is hidden is not counted', () => {
  const { stats, sent, advance } = counter();
  stats.enter('ready');
  advance(10_000);
  stats.visibility(true);
  advance(600_000);
  stats.visibility(false);
  advance(5000);
  stats.visibility(true);
  const times = sent.flatMap((batch) => batch.events).filter((event) => event.kind === 'time');
  assert.deepEqual(
    times.map((event) => event.seconds),
    [10, 5],
  );
});

test('the same visitor id is kept across pages and forgotten when counting is turned off', () => {
  const { stats, sent, storage } = counter();
  stats.count('raid-match', 'solo');
  stats.flush();
  const id = sent[0].visitor;
  const again = createPlayStats({
    storage,
    send: (body) => (sent.push(JSON.parse(body)), true),
    now: () => 0,
    mobile: true,
  });
  again.count('raid-match', 'online');
  again.flush();
  assert.equal(sent[1].visitor, id);
  assert.equal(sent[1].mobile, true);

  again.count('raid-match', 'solo');
  again.setEnabled(false);
  again.count('raid-match', 'solo');
  again.flush();
  assert.equal(sent.length, 2, 'nothing is sent after opting out, not even the queued event');
  assert.equal(storage.values.has('run-and-raid.stats.visitor'), false);
  again.setEnabled(true);
  again.count('raid-match', 'solo');
  again.flush();
  assert.notEqual(sent[2].visitor, id);
});

test('nothing is counted before the player agrees; agreeing starts from now', () => {
  const { stats, sent, advance } = counter({ consent: null });
  assert.equal(stats.needsConsent(), true);
  assert.equal(stats.enabled(), false, 'counting is off by default');
  stats.visit('title', 'babylon');
  stats.enter('title');
  advance(3000);
  stats.enter('home');
  stats.count('raid-match', 'solo');
  advance(2000);
  stats.visibility(true);
  stats.flush();
  assert.equal(sent.length, 0);

  stats.visibility(false);
  stats.setEnabled(true);
  assert.equal(stats.needsConsent(), false);
  advance(4000);
  stats.visibility(true);
  assert.deepEqual(sent[0].events, [
    { kind: 'visit', screen: 'title', detail: 'babylon' },
    { kind: 'enter', screen: 'home' },
    { kind: 'time', screen: 'home', seconds: 4 },
  ]);
});

test('declining drops waiting events and sends nothing later', () => {
  const { stats, sent, storage } = counter({ consent: null });
  stats.visit('home');
  stats.setEnabled(false);
  stats.count('raid-match', 'solo');
  stats.flush();
  assert.equal(sent.length, 0);
  assert.equal(stats.needsConsent(), false);
  assert.equal(storage.values.has('run-and-raid.stats.visitor'), false);
});

test('a failed send is dropped without an error', () => {
  const { stats } = counter({
    send: () => {
      throw new TypeError('refused');
    },
  });
  stats.count('raid-match', 'solo');
  assert.doesNotThrow(() => stats.flush());
  assert.doesNotThrow(() => stats.visibility(true));
});

test('a browser privacy signal keeps counting off', () => {
  const { stats, sent } = counter({ consent: null, privacyControl: true });
  assert.equal(stats.needsConsent(), false, 'the player is not asked');
  stats.visit('home');
  stats.enter('home');
  stats.visibility(true);
  assert.equal(stats.enabled(), false);
  assert.equal(sent.length, 0);
});

test('a full queue is sent without waiting for the page to hide', () => {
  const { stats, sent } = counter();
  for (let index = 0; index < 10; index++) stats.count('raid-match', 'solo');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].events.length, 10);
});

test('the worker accepts only well-formed batches', () => {
  const event = { kind: 'enter', screen: 'survival' };
  const batch = (fields) => JSON.stringify({ visitor: 'abcd1234-ef', events: [event], ...fields });
  assert.ok(parseBatch(batch({})));
  assert.equal(parseBatch('not json'), undefined);
  assert.equal(parseBatch(batch({ visitor: 'x' })), undefined);
  assert.equal(parseBatch(batch({ events: [] })), undefined);
  assert.equal(parseBatch(batch({ events: Array(21).fill(event) })), undefined);
  assert.equal(parseBatch(batch({ events: [{ kind: 'drop', screen: 'home' }] })), undefined);
  assert.equal(parseBatch(batch({ events: [{ kind: 'enter', screen: 'Home Page' }] })), undefined);
  assert.equal(parseBatch(batch({ events: [{ kind: 'time', screen: 'home' }] })), undefined);
  assert.equal(
    parseBatch(batch({ events: [{ kind: 'time', screen: 'home', seconds: 1e9 }] })).events[0]
      .seconds,
    6 * 60 * 60,
  );
  assert.equal(parseBatch('x'.repeat(5000)), undefined);
});

test('the worker records events and passes other paths to the static build', async () => {
  const points = [];
  const assets = [];
  const env = {
    EVENTS: { writeDataPoint: (point) => points.push(point) },
    ASSETS: { fetch: async (request) => (assets.push(request.url), new Response('page')) },
  };
  const post = (body, headers = {}) =>
    new Request('https://game.example/api/event', { method: 'POST', body, headers });
  const body = JSON.stringify({
    visitor: 'abcd1234-ef',
    mobile: true,
    events: [
      { kind: 'visit', screen: 'home', detail: 'babylon' },
      { kind: 'time', screen: 'home', seconds: 12 },
    ],
  });
  const recorded = post(body, { origin: 'https://game.example' });
  recorded.cf = { country: 'KR' };
  assert.equal((await handlePlayStats(recorded, env)).status, 204);
  assert.deepEqual(points, [
    {
      blobs: ['visit', 'home', 'babylon', 'mobile', 'KR'],
      doubles: [0],
      indexes: ['abcd1234-ef'],
    },
    { blobs: ['time', 'home', '', 'mobile', 'KR'], doubles: [12], indexes: ['abcd1234-ef'] },
  ]);

  assert.equal(
    (await handlePlayStats(post(body, { origin: 'https://elsewhere.example' }), env)).status,
    403,
  );
  assert.equal((await handlePlayStats(post('{}'), env)).status, 400);
  assert.equal(
    (await handlePlayStats(new Request('https://game.example/api/event'), env)).status,
    405,
  );
  assert.equal((await handlePlayStats(new Request('https://game.example/api/x'), env)).status, 404);
  assert.equal(points.length, 2);

  const page = await handlePlayStats(new Request('https://game.example/index.html'), env);
  assert.equal(await page.text(), 'page');
  assert.deepEqual(assets, ['https://game.example/index.html']);

  const unbound = await handlePlayStats(post(body), { ASSETS: env.ASSETS });
  assert.equal(unbound.status, 204, 'an unbound dataset drops events without failing the page');
});
