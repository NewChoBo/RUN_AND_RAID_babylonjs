import assert from 'node:assert/strict';
import test from 'node:test';
import { graphicsPreset } from '@run-and-raid/engine-core/runtime/graphics-preset.ts';

test('presets turn on the features each quality and strength used to imply', () => {
  assert.deepEqual(graphicsPreset({ quality: 'high', strength: 'strong' }), {
    shadows: 'wide',
    postProcessing: true,
    antialiasing: true,
    grading: 'strong',
    rimLight: true,
    surfaceRelief: 'strong',
    characterFinish: 'strong',
    metals: 'reflective',
    resolutionScale: 1,
  });
  assert.deepEqual(graphicsPreset({ quality: 'medium', strength: 'weak' }), {
    shadows: 'off',
    postProcessing: false,
    antialiasing: true,
    grading: 'weak',
    rimLight: true,
    surfaceRelief: 'weak',
    characterFinish: 'weak',
    metals: 'polished',
    resolutionScale: 0.8,
  });
  assert.deepEqual(graphicsPreset({ quality: 'low', strength: 'medium' }), {
    shadows: 'off',
    postProcessing: false,
    antialiasing: false,
    grading: 'medium',
    rimLight: false,
    surfaceRelief: 'off',
    characterFinish: 'off',
    metals: 'plain',
    resolutionScale: 0.6,
  });
  const plain = graphicsPreset({ quality: 'high', strength: 'off' });
  assert.equal(plain.shadows, 'near');
  assert.equal(plain.postProcessing, false);
  assert.equal(plain.rimLight, false);
});
