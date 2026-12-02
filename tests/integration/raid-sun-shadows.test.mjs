import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DirectionalLight,
  MeshBuilder,
  NullEngine,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { raidSunShadowProfile } from '../../src/platform/browser/babylon/raid/arena/raid-shadow-profile.ts';
import { createContactShadow } from '../../src/platform/browser/babylon/rendering/contact-shadow.ts';
import { createSunShadows } from '../../src/platform/browser/babylon/rendering/sun-shadows.ts';
import { createRaidWagonVisual } from '../../src/platform/browser/babylon/raid/arena/raid-wagon-visual.ts';

test('the high-quality sun follows visible models and releases its render target at lower quality', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  engine.getCaps().maxTextureSize = 4096;
  const light = new DirectionalLight('sun', new Vector3(0.55, -0.9, 0.32), scene);
  const shadows = createSunShadows(light, raidSunShadowProfile());
  createRaidWagonVisual(scene, shadows);
  const runner = new TransformNode('runner', scene);
  const placeholder = MeshBuilder.CreateBox('loading body', {}, scene);
  const model = MeshBuilder.CreateBox('runner skin', {}, scene);
  const cast = [model];
  shadows.setShadowMeshes(runner, [placeholder]);
  assert.ok(placeholder.receiveShadows);
  assert.ok(!light.getShadowGenerator());
  shadows.setEnabled(true);
  const generator = light.getShadowGenerator();
  const map = generator.getShadowMap();
  const names = () => map.renderList.map((mesh) => mesh.name);
  assert.equal(map.getSize().width, 3072);
  const projection = generator.getTransformMatrix();
  for (const x of [-11, 11]) {
    for (const y of [0, 8]) {
      for (const z of [-63, 0, 77, 120]) {
        const clip = Vector3.TransformCoordinates(new Vector3(x, y, z), projection);
        assert.ok(
          Math.max(Math.abs(clip.x), Math.abs(clip.y), Math.abs(clip.z)) < 1,
          `${x},${y},${z}`,
        );
      }
    }
  }
  assert.ok(generator.usePoissonSampling, 'devices without comparison samplers use Poisson');
  assert.ok(generator.normalBias > 0, 'solid surfaces can receive self-shadowing');
  assert.equal(names().filter((name) => name === 'iron wheel').length, 4);
  for (const name of ['wagon deck plank', 'wagon red banner', 'commander staff cloth']) {
    assert.ok(names().includes(name), name);
    assert.ok(scene.getMeshByName(name).receiveShadows, name);
  }
  assert.ok(names().includes('commander mask'));
  assert.ok(names().includes('loading body'));
  assert.ok(!names().includes('wagon hit volume'));
  assert.ok(!names().includes('commander hit volume'));
  assert.ok(!scene.getMeshByName('wagon hit volume').receiveShadows);
  shadows.setShadowMeshes(runner, cast);
  shadows.setShadowMeshes(runner, cast);
  assert.ok(model.receiveShadows);
  assert.ok(!names().includes('loading body'));
  assert.equal(names().filter((name) => name === 'runner skin').length, 1);
  shadows.setShadowMeshes(runner);
  assert.ok(!names().includes('runner skin'));
  shadows.setEnabled(false);
  assert.ok(!light.getShadowGenerator());
  assert.ok(!scene.textures.includes(map));
  engine.getCaps().maxTextureSize = 1024;
  shadows.setShadowMeshes(runner, cast);
  shadows.setEnabled(true);
  const newMap = light.getShadowGenerator().getShadowMap();
  assert.notEqual(newMap, map);
  assert.equal(newMap.getSize().width, 1024);
  assert.ok(newMap.renderList.includes(model));
  shadows.setEnabled(true);
  assert.equal(light.getShadowGenerator().getShadowMap(), newMap);
  runner.dispose();
  assert.ok(!newMap.renderList.includes(model));
});

test('contact shade follows the actor only when the shadow map is off and the actor is visible', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const light = new DirectionalLight('sun', new Vector3(0.55, -0.9, 0.32), scene);
  const shadows = createSunShadows(light, raidSunShadowProfile());
  const material = new StandardMaterial('shade', scene);
  const contact = createContactShadow(scene, 'contact', 0.5, material, shadows);
  const mesh = scene.getMeshByName('contact');
  assert.ok(!mesh.isEnabled());
  contact.draw(2, 0.03, 3);
  assert.ok(mesh.isEnabled());
  assert.deepEqual(mesh.position.asArray(), [2, 0.03, 3]);
  assert.ok(!mesh.isPickable);
  shadows.setEnabled(true);
  contact.draw(4, 0.03, 5);
  assert.ok(!mesh.isEnabled());
  shadows.setEnabled(false);
  contact.draw(4, 0.03, 5, false);
  assert.ok(!mesh.isEnabled());
  contact.draw(4, 0.03, 5);
  assert.ok(mesh.isEnabled());
  assert.deepEqual(mesh.position.asArray(), [4, 0.03, 5]);
  contact.hide();
  assert.ok(!mesh.isEnabled());
});
