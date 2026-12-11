import assert from 'node:assert/strict';
import test from 'node:test';
import { openStage } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import { conformanceStage } from '@run-and-raid/engine-core/testing/conformance.ts';
import { createRecordingDriver } from '@run-and-raid/engine-core/testing/recording-driver.ts';
import { graphicsPreset } from '@run-and-raid/engine-core/runtime/graphics-preset.ts';

const { resolutionScale: _scale, ...features } = graphicsPreset({
  quality: 'high',
  strength: 'weak',
});
const options = {
  ...features,
  pixelRatio: 1,
  api: 'auto',
  fpsLimit: null,
  reducedMotion: false,
  capture: false,
  debug: '',
};
const rect = { left: 0, top: 0, width: 1280, height: 720 };
const model = { id: 'hero', url: './hero.glb', asset: 'hero', scale: 1 };
const report = { models: {} };

test('a session hands what a match will draw to a driver that warms', async () => {
  const { driver, recording } = createRecordingDriver(report);
  const session = await openStage(
    driver,
    null,
    conformanceStage(model),
    options,
    new AbortController().signal,
    () => rect,
  );
  const spec = {
    customs: { 'raid.combat': { heroes: ['hof'] } },
    lights: [{ pattern: 'halo', roughness: 0.25 }],
  };
  await session.warm(spec);
  assert.deepEqual(recording.warmed, [spec]);
});

test('a driver that does not warm still lets the match load', async () => {
  const { driver } = createRecordingDriver(report);
  const open = driver.open.bind(driver);
  // A stage without `warm`, as a driver built before warming has.
  const plain = {
    ...driver,
    async open(...args) {
      const { warm: _warm, ...stage } = await open(...args);
      return stage;
    },
  };
  const session = await openStage(
    plain,
    null,
    conformanceStage(model),
    options,
    new AbortController().signal,
    () => rect,
  );
  await session.warm({ lights: [{ pattern: 'glint' }] });
});
