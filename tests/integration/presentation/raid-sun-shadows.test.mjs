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
import { raidSunShadowProfile } from '../../fixtures/raid-sun-shadow-profile.ts';
import { createDrawPools } from '@run-and-raid/engine-driver-babylon/draws.ts';
import { createSunShadows } from '@run-and-raid/engine-driver-babylon/sun-shadows.ts';
import { actorShadow } from '#presentation/combat/actor-shadow.ts';
import { observeGraphicsSettings } from '../../../src/platform/browser/device/battle-settings.ts';
import { createRaidWagonVisual } from '../../../src/platform/browser/babylon/raid/arena/raid-wagon-visual.ts';

/** The device settings as the look a scene is drawn with. */
const watchLook = (apply) =>
  observeGraphicsSettings(({ detail }) => apply({ ...detail, debug: '' }));

test('the high-quality sun follows visible models and releases its render target at lower quality', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  engine.getCaps().maxTextureSize = 4096;
  const light = new DirectionalLight('sun', new Vector3(0.55, -0.9, 0.32), scene);
  const shadows = createSunShadows(light, raidSunShadowProfile());
  createRaidWagonVisual(scene, watchLook, shadows);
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

test('contact shade follows the actor only when the shadow map is off and the actor is drawn', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const light = new DirectionalLight('sun', new Vector3(0.55, -0.9, 0.32), scene);
  const shadows = createSunShadows(light, raidSunShadowProfile());
  const pools = createDrawPools(scene, shadows);
  const shade = (x, z) => ({
    kind: 'blob',
    center: { x, y: 0.03, z },
    radius: 0.5,
    ink: { color: '#1a1b23', opacity: 0.55 },
  });
  const shown = () => scene.meshes.filter((mesh) => mesh.isEnabled() && mesh.name !== 'sun');
  assert.equal(shown().length, 0);
  pools.draw(shade(2, 3));
  pools.finish();
  const [mesh] = shown();
  assert.deepEqual(mesh.position.asArray(), [2, 0.03, 3]);
  assert.ok(!mesh.isPickable);
  shadows.setEnabled(true);
  pools.draw(shade(4, 5));
  pools.finish();
  assert.equal(shown().length, 0);
  shadows.setEnabled(false);
  pools.finish();
  assert.equal(shown().length, 0);
  pools.draw(shade(4, 5));
  pools.finish();
  assert.deepEqual(shown()[0].position.asArray(), [4, 0.03, 5]);
  pools.finish();
  assert.equal(shown().length, 0);
});

test('the optional foot contact fades above a raised floor and relinquishes its pooled mesh', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const light = new DirectionalLight('sun', new Vector3(0.55, -0.9, 0.32), scene);
  const shadows = createSunShadows(light, raidSunShadowProfile());
  let enabled = true;
  const pools = createDrawPools(scene, shadows, () => enabled);
  const draw = (y) => {
    pools.draw(
      actorShadow({ x: 4, y, z: 2 }, 3, 0.02, 0.5, { color: '#182018', opacity: 0.5 }, 0.8),
    );
    pools.finish();
    return scene.meshes.filter((mesh) => mesh.isEnabled());
  };
  shadows.setEnabled(true);
  const [mesh] = draw(3);
  assert.deepEqual(mesh.position.asArray(), [4, 3.02, 2]);
  assert.equal(mesh.material.alpha, 0.4);
  assert.equal(mesh.material.disableDepthWrite, true);
  assert.equal(draw(3.25)[0], mesh);
  assert.equal(mesh.material.alpha, 0.2);
  assert.deepEqual(draw(4), []);
  assert.equal(draw(3)[0], mesh);
  enabled = false;
  assert.deepEqual(draw(3), []);
  enabled = true;
  shadows.setEnabled(false);
  const [fallback] = draw(4);
  assert.notEqual(fallback, mesh);
  assert.equal(fallback.material.alpha, 0.5);
});
