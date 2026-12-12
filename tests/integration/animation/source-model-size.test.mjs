import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AssetContainer,
  MeshBuilder,
  NullEngine,
  Scene,
  StandardMaterial,
  TransformNode,
} from '@babylonjs/core';
import { dressModel } from '@run-and-raid/engine-driver-babylon/model-parts.ts';
import { heroModelSpec } from '../../../src/presentation/actors/hero-model.ts';
import {
  heroBodyScale,
  heroRigScale,
} from '../../../src/content/characters/catalogs/hero-scale.ts';

const source = (outfitId, authored = true) => ({ url: './hero.glb', outfitId, authored });

test('a fitted hero model keeps one authored metre as one metre, a stand-in the rig size', () => {
  for (const [id, scale] of [
    ['kaiken/default', 1],
    ['magnus/armoredforces', 1],
    ['bird/default', 1],
    ['goblin/default', 0.02],
    ['shaman/default', 0.1],
    [undefined, 1],
  ])
    assert.equal(heroModelSpec('hero', 'kaiken', source(id)).scale, scale, id);
  const standIn = heroModelSpec('hero', 'rend', source(undefined, false), { fitted: false });
  assert.equal(standIn.scale, heroBodyScale * heroRigScale);
});

test('a stand-in model wears its kit as parts on its hand slots and paints its cape', () => {
  const authored = heroModelSpec('hero', 'bastion', source(undefined));
  assert.equal(authored.parts, undefined, 'a model with its own weapons wears no stand-ins');
  const bastion = heroModelSpec('hero', 'bastion', source(undefined, false));
  assert.deepEqual([...new Set(bastion.parts.map(({ bone }) => bone))].sort(), [
    'handslot.l',
    'handslot.r',
  ]);
  assert.ok(
    bastion.parts.some(({ metal }) => metal),
    'the blade and shield are metal',
  );
  assert.deepEqual(
    bastion.paints.map(({ mesh }) => new RegExp(mesh).test('Skeleton_Warrior_Cloak')),
    [true],
  );
  const rend = heroModelSpec('hero', 'rend', source(undefined, false));
  assert.deepEqual(rend.parts, [], 'Rend carries what his file holds');
});

test('the Babylon driver hangs a model part on its bone and lets it go with the model', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const container = new AssetContainer(scene);
  const cloak = MeshBuilder.CreateBox('Skeleton_Warrior_Cloak', { size: 1 }, scene);
  cloak.material = new StandardMaterial('skeleton', scene);
  container.meshes.push(cloak);
  container.materials.push(cloak.material);
  const socket = new TransformNode('handslot.r', scene);
  container.transformNodes.push(socket);
  const spec = heroModelSpec('hero', 'hammer', source(undefined, false));
  const watchers = [];
  dressModel({
    spec,
    scene,
    container,
    watchLook: (apply) => {
      apply({ metals: 'plain' });
      watchers.push(apply);
      return () => {};
    },
  });
  // The haft, the head and three bands of the warhammer.
  const parts = container.meshes.filter((mesh) => mesh.parent === socket);
  assert.equal(parts.length, spec.parts.length);
  assert.equal(cloak.material.diffuseColor.toHexString().toLowerCase(), '#a64028');
  const head = parts[1];
  const matte = head.material.specularColor.clone();
  for (const apply of watchers) apply({ metals: 'polished' });
  assert.ok(head.material.specularColor.b > matte.b, 'polished steel takes a cool highlight');
  for (const apply of watchers) apply({ metals: 'plain' });
  assert.ok(head.material.specularColor.equals(matte));
  container.dispose();
  assert.equal(scene.meshes.length, 0);
});
