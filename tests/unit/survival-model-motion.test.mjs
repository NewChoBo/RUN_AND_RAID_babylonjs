import assert from 'node:assert/strict';
import test from 'node:test';
import { createSurvivalModelMotion } from '#presentation/survivors/survival-model-motion.ts';

test('engine model metadata becomes separate clip catalogs and scaled camera height', () => {
  const motion = createSurvivalModelMotion(1.25, {
    hero: [{ name: 'run', length: 0.75 }],
    slime: [{ name: 'idle', length: 1.5 }],
    heroHeight: 2,
  });
  assert.equal(motion.heroHeight, 2.5);
  assert.equal(motion.hero.duration('run'), 0.75);
  assert.equal(motion.hero.has('idle'), false);
  assert.equal(motion.slime.duration('idle'), 1.5);
  assert.equal(motion.slime.duration('run'), 0);
});

test('the host can open a survival scene without a model report', () => {
  const motion = createSurvivalModelMotion(1.25);
  assert.equal(motion.heroHeight, 2.28);
  assert.equal(motion.hero.has('idle'), false);
  assert.equal(motion.slime.duration('idle'), 0);
});

test('a model report can contain null clip lists', () => {
  const motion = createSurvivalModelMotion(1.25, { hero: null, slime: null, heroHeight: null });
  assert.equal(motion.heroHeight, 2.28);
  assert.equal(motion.hero.duration('idle'), 0);
  assert.equal(motion.slime.has('idle'), false);
});
