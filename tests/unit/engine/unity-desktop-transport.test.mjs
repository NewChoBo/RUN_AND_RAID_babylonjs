import assert from 'node:assert/strict';
import test from 'node:test';
import { startUnityDesktop } from '../../../src/platform/browser/unity/unity-desktop.ts';

test('desktop Unity stage messages are scoped to their scene and released on abort', async (t) => {
  const webview = Object.assign(new EventTarget(), { postMessage: t.mock.fn() });
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { chrome: { webview } },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else delete globalThis.window;
  });

  const controller = new AbortController();
  const canvas = { dataset: {} };
  const events = {
    hello: t.mock.fn(),
    report: t.mock.fn(),
    poses: t.mock.fn(),
    failed: t.mock.fn(),
  };
  const transport = startUnityDesktop(canvas, events, controller.signal);
  const messages = () => webview.postMessage.mock.calls.map(({ arguments: [message] }) => message);
  const { session } = messages()[0];
  const notify = (kind, data, id = session) =>
    webview.dispatchEvent(new MessageEvent('message', { data: { session: id, kind, data } }));

  notify('hello', '{"version":"3.1"}', session + 1);
  assert.equal(events.hello.mock.callCount(), 0);
  notify('hello', '{"version":"3.1"}');
  assert.equal(canvas.dataset.nativeRenderer, 'unity');
  transport.send('stage', '{"version":"3.1"}');
  notify('report', '{"models":[]}');
  transport.send('frame', '{"nodes":[]}');
  notify('poses', '{"bones":[]}');
  assert.equal(events.hello.mock.callCount(), 1);
  assert.deepEqual(events.report.mock.calls[0].arguments, ['{"models":[]}']);
  assert.deepEqual(events.poses.mock.calls[0].arguments, ['{"bones":[]}']);
  controller.abort();
  await transport.close();
  notify('failed', 'previous scene');
  assert.equal(events.failed.mock.callCount(), 0);
  assert.equal(canvas.dataset.nativeRenderer, undefined);
  assert.deepEqual(
    messages().map(({ kind }) => kind),
    ['open', 'stage', 'frame', 'close'],
  );
});
