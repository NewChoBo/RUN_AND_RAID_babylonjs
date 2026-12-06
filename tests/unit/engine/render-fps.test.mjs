import assert from 'node:assert/strict';
import test from 'node:test';
import { RenderFps } from '../../../src/platform/browser/performance/render-fps.ts';

test('FPS counts actual render intervals across jitter and excludes time spent paused', () => {
  const fps = new RenderFps();
  assert.equal(fps.frame(0), null);
  for (let i = 1; i < 60; i++) assert.equal(fps.frame((i * 1000) / 60 + (i % 2 ? 1 : -1)), null);
  assert.equal(fps.frame(1000), 60);
  for (let i = 1; i < 30; i++) assert.equal(fps.frame(1000 + (i * 1000) / 30), null);
  assert.equal(fps.frame(2000), 30);
  fps.reset();
  assert.equal(fps.frame(60000), null);
  assert.equal(fps.frame(60700), null);
  assert.equal(fps.frame(61500), 1);
});
