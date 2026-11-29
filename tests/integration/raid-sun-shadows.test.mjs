import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DirectionalLight,
  MeshBuilder,
  NullEngine,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { createRaidSunShadows } from '../../src/platform/babylon/raid/arena/raid-sun-shadows.ts';
import { createRaidWagonVisual } from '../../src/platform/babylon/raid/arena/raid-wagon-visual.ts';

test('the high-quality sun follows visible models and releases its render target at lower quality', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  engine.getCaps().maxTextureSize = 4096;
  const light = new DirectionalLight('sun', new Vector3(0.55, -0.9, 0.32), scene);
  const shadows = createRaidSunShadows(light);
  createRaidWagonVisual(scene, shadows);
  const runner = new TransformNode('runner', scene);
  const placeholder = MeshBuilder.CreateBox('loading body', {}, scene);
  const model = MeshBuilder.CreateBox('runner skin', {}, scene);
  const cast = [model];
  shadows.setCasters(runner, [placeholder]);
  assert.ok(!light.getShadowGenerator());
  shadows.setEnabled(true);
  const generator = light.getShadowGenerator();
  const map = generator.getShadowMap();
  const names = () => map.renderList.map((mesh) => mesh.name);
  assert.equal(map.getSize().width, 2048);
  assert.ok(generator.usePoissonSampling, 'devices without comparison samplers use Poisson');
  assert.equal(names().filter((name) => name === 'iron wheel').length, 4);
  assert.ok(names().includes('commander mask'));
  assert.ok(names().includes('loading body'));
  assert.ok(!names().includes('wagon hit volume'));
  assert.ok(!names().includes('commander hit volume'));
  shadows.setCasters(runner, cast);
  shadows.setCasters(runner, cast);
  assert.ok(!names().includes('loading body'));
  assert.equal(names().filter((name) => name === 'runner skin').length, 1);
  shadows.setCasters(runner);
  assert.ok(!names().includes('runner skin'));
  shadows.setEnabled(false);
  assert.ok(!light.getShadowGenerator());
  assert.ok(!scene.textures.includes(map));
  engine.getCaps().maxTextureSize = 1024;
  shadows.setCasters(runner, cast);
  shadows.setEnabled(true);
  const newMap = light.getShadowGenerator().getShadowMap();
  assert.notEqual(newMap, map);
  assert.equal(newMap.getSize().width, 1024);
  assert.ok(newMap.renderList.includes(model));
  shadows.setEnabled(true);
  assert.equal(light.getShadowGenerator().getShadowMap(), newMap);
});
