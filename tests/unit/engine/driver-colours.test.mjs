import assert from 'node:assert/strict';
import test from 'node:test';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import {
  linearRgb,
  srgbRgb,
  surfaceRgb,
} from '../../../packages/engine-driver-babylon-lite/src/colors.ts';

const near = (actual, expected, tolerance = 1e-6) =>
  actual.forEach((value, index) =>
    assert.ok(
      Math.abs(value - expected[index]) <= tolerance,
      `${actual.join(', ')} is not ${expected.join(', ')}`,
    ),
  );

test('sRGB hex becomes linear channels on the sRGB curve', () => {
  near(linearRgb('#000000'), [0, 0, 0]);
  near(linearRgb('#ffffff'), [1, 1, 1]);
  near(linearRgb('#808080'), [0.2158605, 0.2158605, 0.2158605]);
  // 10/255 sits below the curve's knee, where it is a straight line.
  near(linearRgb('#0a0a0a'), [10 / 255 / 12.92, 10 / 255 / 12.92, 10 / 255 / 12.92]);
  near(linearRgb('#ff8000'), [1, 0.2158605, 0]);
  // Alpha after the colour is ignored.
  near(linearRgb('#80808000'), linearRgb('#808080'));
});

test('sRGB hex stays as gamma channels for Standard materials', () => {
  near(srgbRgb('#000000'), [0, 0, 0]);
  near(srgbRgb('#ff8000'), [1, 128 / 255, 0]);
});

test('a tint or flash takes the space of the material colour it meets', () => {
  near(surfaceRgb('#808080', 'baseColorFactor'), linearRgb('#808080'));
  near(surfaceRgb('#808080', 'diffuseColor'), srgbRgb('#808080'));
});

test('Babylon and Lite tint a glTF base colour alike', () => {
  for (const hex of ['#808080', '#ff8000', '#3a7bd5', '#ffffff']) {
    const babylon = Color3.FromHexString(hex).toLinearSpace();
    near(linearRgb(hex), [babylon.r, babylon.g, babylon.b], 0.01);
  }
});
