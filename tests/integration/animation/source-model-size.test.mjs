import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AssetContainer,
  Mesh,
  MeshBuilder,
  NullEngine,
  Scene,
  TransformNode,
} from '@babylonjs/core';
import { equipFallbackHero } from '../../../src/platform/browser/babylon/actors/hero-equipment.ts';
import { placeSourceModel } from '../../../src/platform/browser/babylon/actors/source-model-size.ts';
import {
  HERO_RIG_SCALE,
  HERO_BODY_SCALE,
} from '../../../src/platform/browser/babylon/actors/hero-appearance.ts';

test('the course preserves Player body and equipment dimensions across runners and outfits', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const runner = new TransformNode('runner', scene);
  runner.scaling.setAll(HERO_BODY_SCALE);
  const rig = new TransformNode('facing', scene);
  rig.parent = runner;
  rig.scaling.setAll(HERO_RIG_SCALE);
  for (const [id, height, width, factor] of [
    ['kaiken/default', 1.9337, 1.2, 1],
    ['magnus/default', 2.6969, 3.4, 1],
    ['magnus/armoredforces', 2.4135, 5.1, 1],
    ['bird/default', 0.9907, 4.32, 1],
    ['goblin/default', 30.344, 102.38, 0.02],
    ['shaman/default', 17.212, 19.68, 0.1],
    [undefined, 2, 4, 1],
  ]) {
    const root = new Mesh('GLB', scene);
    root.scaling.z = -1;
    const body = MeshBuilder.CreateBox('body', { height, width, depth: 1 }, scene);
    body.parent = root;
    body.position.y = -3;
    const size = placeSourceModel(root, id);
    root.parent = rig;
    const { min, max } = root.getHierarchyBoundingVectors(true);
    const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-4, id + ' ' + a + ' vs ' + b);
    close(min.y, 0);
    close(max.y, height * factor);
    close(max.x - min.x, width * factor);
    close(size.y * HERO_RIG_SCALE * HERO_BODY_SCALE, max.y);
    assert.ok(root.scaling.z < 0);
  }
});

test('fallback weapons follow their hand sockets and remain owned by the model', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const rig = new TransformNode('hero', scene);
  const model = new AssetContainer(scene);
  equipFallbackHero(model, 'hammer', rig);
  assert.equal(model.meshes.length, 0);

  const socket = new TransformNode('handslot.r', scene);
  socket.parent = rig;
  model.transformNodes.push(socket);
  equipFallbackHero(model, 'hammer', rig);
  assert.equal(model.meshes.find((mesh) => mesh.name === 'hammer haft')?.parent, socket);
  assert.ok(model.meshes.some((mesh) => mesh.name === 'warhammer head'));
  assert.ok(model.materials.length > 0);
  model.dispose();
  assert.equal(scene.getMeshByName('warhammer head'), null);
});
