import assert from 'node:assert/strict';
import test from 'node:test';
import { unrealStageAvailable } from '../../../src/platform/browser/unreal/stage-availability.ts';
import { unrealStageDriver } from '../../../src/platform/browser/unreal/stage-driver.ts';
import { ENGINE_CONTRACT_VERSION } from '@run-and-raid/engine-core/contract/driver.ts';
import { graphicsPreset } from '@run-and-raid/engine-core/runtime/graphics-preset.ts';
import { conformanceStage } from '@run-and-raid/engine-core/testing/conformance.ts';

const hello = JSON.stringify({
  version: ENGINE_CONTRACT_VERSION,
  finishes: [],
  assets: ['assets/heroes/hammer.glb', 'assets/monsters/green-blob.glb'],
  poseLayers: true,
  features: ['shadows', 'grading'],
  apis: [],
});
const report = JSON.stringify({
  models: [
    {
      id: 'hero',
      clips: [{ name: 'run', seconds: 0.8 }],
      box: { foot: 0, head: 1.8, halfWidth: 0.4, halfDepth: 0.3 },
      edges: [],
    },
  ],
});
const renderOptions = {
  ...graphicsPreset({ quality: 'high', strength: 'medium' }),
  pixelRatio: 1,
  api: 'auto',
  fpsLimit: null,
  reducedMotion: false,
  capture: false,
  debug: '',
};

/** The RaidHost link: it greets each socket, answers `open` and each stage, models and warm. */
function fakeHost(t, { up = true } = {}) {
  const sockets = [];
  const binary = (envelope) => new TextEncoder().encode(JSON.stringify(envelope)).buffer;
  class FakeSocket {
    constructor(url) {
      this.url = url;
      this.sent = [];
      this.bufferedAmount = 0;
      sockets.push(this);
      queueMicrotask(() => {
        if (!up) {
          this.onerror?.();
          this.onclose?.();
          return;
        }
        this.onopen?.();
        this.onmessage?.({ data: binary({ session: 0, kind: 'hello', data: hello }) });
      });
    }
    send(text) {
      const envelope = JSON.parse(text);
      this.sent.push(envelope);
      const answer = (kind, data) =>
        queueMicrotask(() =>
          this.onmessage?.({ data: binary({ session: envelope.session, kind, data }) }),
        );
      if (envelope.kind === 'open') answer('hello', hello);
      if (envelope.kind === 'stage' || envelope.kind === 'models') answer('report', report);
      if (envelope.kind === 'warm') answer('report', '{"models":[]}');
    }
    close() {
      if (this.closed) return;
      this.closed = true;
      this.onclose?.();
    }
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket');
  Object.defineProperty(globalThis, 'WebSocket', { configurable: true, value: FakeSocket });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'WebSocket', previous);
    else delete globalThis.WebSocket;
  });
  return sockets;
}

/** A page served from `host`. */
function servedFrom(t, hostname) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { hostname } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'location', previous);
    else delete globalThis.location;
  });
}

const needs = (...files) => ({
  files: files.map((url) => ({ url, asset: 'model' })),
  poseLayers: true,
});

test('a page from the web never looks for an Unreal host', async (t) => {
  const sockets = fakeHost(t);
  servedFrom(t, 'example.invalid');
  assert.equal(await unrealStageAvailable(needs()), false);
  assert.equal(sockets.length, 0);
});

test('Unreal draws a stage when its host answers and baked every file the stage needs', async (t) => {
  const sockets = fakeHost(t);
  servedFrom(t, '127.0.0.1');
  assert.equal(await unrealStageAvailable(needs('./assets/heroes/hammer.glb?v=1')), true);
  assert.equal(
    await unrealStageAvailable(
      needs('./assets/heroes/hammer.glb', './assets/monsters/mushnub.glb'),
    ),
    false,
  );
  // Parts and paints on a model are left to a renderer that draws them.
  assert.equal(
    await unrealStageAvailable({ ...needs('./assets/heroes/hammer.glb'), modelParts: true }),
    false,
  );
  // One greeting answers the questions, and the probe hangs up.
  assert.equal(sockets.length, 1);
  assert.equal(sockets[0].url, 'ws://127.0.0.1:7782/');
  assert.equal(sockets[0].closed, true);
  assert.deepEqual(sockets[0].sent, []);
});

test('the Unreal driver opens its own session and closes it with the stage', async (t) => {
  const sockets = fakeHost(t);
  const controller = new AbortController();
  const stage = await unrealStageDriver.open({}, renderOptions, controller.signal);
  const socket = sockets.at(-1);
  const loaded = await stage.load(conformanceStage());
  assert.deepEqual(loaded.models.hero.clips, [{ name: 'run', seconds: 0.8 }]);
  await stage.warm({ lights: [], textures: [] });
  const session = socket.sent[0].session;
  assert.ok(session > 0, 'a session outside the greeting');
  assert.ok(socket.sent.every((envelope) => envelope.session === session));
  // A report for another page's session is not this one's.
  socket.onmessage({
    data: JSON.stringify({ session: session + 1, kind: 'failed', data: 'not ours' }),
  });
  await stage.prepare([]);
  controller.abort();
  assert.deepEqual(
    socket.sent.map(({ kind }) => kind),
    ['open', 'options', 'stage', 'warm', 'models', 'close'],
  );
  assert.equal(socket.closed, true);
});

test('a host that is not running fails the stage instead of waiting', async (t) => {
  fakeHost(t, { up: false });
  await assert.rejects(
    unrealStageDriver.open({}, renderOptions, new AbortController().signal),
    /No Unreal host/,
  );
});
