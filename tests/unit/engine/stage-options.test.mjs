import assert from 'node:assert/strict';
import test from 'node:test';
import { battlePixelRatio } from '../../../src/platform/browser/rendering/battle-pixel-ratio.ts';
import { rendererGraphics } from '../../../src/platform/browser/rendering/battle-renderer.ts';
import {
  activeStage,
  drawnApi,
  observeActiveStage,
  showActiveStage,
} from '../../../src/platform/browser/rendering/active-stage.ts';
import { graphicsFeatures } from '@run-and-raid/engine-core/contract/options.ts';
import { graphicsPreset } from '@run-and-raid/engine-core/runtime/graphics-preset.ts';

test('a chosen resolution scales the screen density, which counts up to 2', () => {
  const screen = { width: 1728, height: 1117, density: 2 };
  assert.equal(battlePixelRatio(screen, 1), 2);
  assert.equal(battlePixelRatio(screen, 0.5), 1);
  assert.equal(battlePixelRatio({ ...screen, density: 3 }, 1), 2);
  assert.ok(Math.abs(battlePixelRatio({ ...screen, density: 1.5 }, 0.8) - 1.2) < 1e-9);
});

test('the automatic resolution stops near 1440p and never draws below the CSS size', () => {
  const pixels = ({ width, height, density }, resolution) => {
    const ratio = battlePixelRatio({ width, height, density }, resolution);
    return width * ratio * height * ratio;
  };
  // A dense laptop draws about 2560×1440 worth of pixels rather than four times its CSS size.
  const laptop = { width: 1728, height: 1117, density: 2 };
  assert.ok(Math.abs(pixels(laptop, 'auto') - 2560 * 1440) < 1);
  // A 1080p screen at density 1 draws at its own resolution.
  assert.equal(battlePixelRatio({ width: 1920, height: 1080, density: 1 }, 'auto'), 1);
  // A phone keeps its full density: it has fewer pixels than the bound.
  assert.equal(battlePixelRatio({ width: 390, height: 844, density: 3 }, 'auto'), 2);
  // A 4K screen at density 1 still draws one pixel per CSS pixel.
  assert.equal(battlePixelRatio({ width: 3840, height: 2160, density: 1 }, 'auto'), 1);
  // A canvas not laid out yet takes the screen's density.
  assert.equal(battlePixelRatio({ width: 0, height: 0, density: 2 }, 'auto'), 2);
});

test('each renderer names the settings it applies and those that wait for the next match', () => {
  assert.deepEqual(rendererGraphics('babylon').features, graphicsFeatures);
  assert.deepEqual(rendererGraphics('babylon').apis, ['webgpu', 'webgl']);
  assert.deepEqual(rendererGraphics('babylon').onOpen, ['api']);
  assert.deepEqual(rendererGraphics('babylon-lite').features, []);
  assert.deepEqual(rendererGraphics('babylon-lite').apis, ['webgpu']);
  assert.deepEqual(rendererGraphics('unity').features, [
    'shadows',
    'postProcessing',
    'antialiasing',
    'grading',
    'rimLight',
    'surfaceRelief',
    'characterFinish',
  ]);
  assert.deepEqual(rendererGraphics('unity').onOpen, ['grading', 'resolution']);
  assert.deepEqual(rendererGraphics('unreal').features, [
    'shadows',
    'postProcessing',
    'antialiasing',
    'grading',
    'rimLight',
  ]);
  assert.deepEqual(rendererGraphics('unreal').apis, []);
  assert.deepEqual(rendererGraphics('unreal').onOpen, []);
});

test('the stage on screen is known until it closes, and its interface is remembered', () => {
  const seen = [];
  const stop = observeActiveStage((stage) => seen.push(stage?.renderer));
  const raid = new AbortController();
  showActiveStage({ driver: 'babylon', api: 'webgl' }, raid.signal);
  assert.deepEqual(activeStage(), { renderer: 'babylon', api: 'webgl' });
  // A driver that is no battle renderer is not recorded.
  showActiveStage({ driver: 'recording', api: undefined }, new AbortController().signal);
  assert.equal(activeStage()?.renderer, 'babylon');
  raid.abort();
  stop();
  assert.equal(activeStage(), undefined);
  assert.deepEqual(seen, [undefined, 'babylon', undefined]);
  assert.equal(drawnApi('babylon'), 'webgl');
  assert.equal(drawnApi('babylon-lite'), undefined);
});

test('presets leave the resolution to its own setting', () => {
  assert.equal('resolutionScale' in graphicsPreset({ quality: 'low', strength: 'off' }), false);
});

test('WebGPU is reported missing where the browser offers no adapter', async () => {
  const { webgpuSupported } =
    await import('../../../src/platform/browser/rendering/webgpu-support.ts');
  assert.equal(await webgpuSupported(), false);
  assert.equal(webgpuSupported(), webgpuSupported());
});
