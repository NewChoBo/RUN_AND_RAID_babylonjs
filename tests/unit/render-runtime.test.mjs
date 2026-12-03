import assert from 'node:assert/strict';
import test from 'node:test';
import { bindRenderRuntime } from '../../src/platform/browser/rendering/render-runtime.ts';

test('the shared runtime owns one callback and releases it once', () => {
  const events = [];
  const runtime = bindRenderRuntime(
    (frame) => events.push(['start', frame]),
    (frame) => events.push(['stop', frame]),
    () => events.push(['release']),
  );
  const match = () => {};
  const replay = () => {};

  runtime.startRendering(match);
  runtime.startRendering(match);
  runtime.startRendering(replay);
  runtime.stopRendering(match);
  runtime.dispose();
  runtime.dispose();
  runtime.startRendering(match);

  assert.deepEqual(events, [
    ['start', match],
    ['stop', match],
    ['start', replay],
    ['stop', replay],
    ['release'],
  ]);
});
