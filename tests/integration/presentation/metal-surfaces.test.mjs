import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AssetContainer,
  NullEngine,
  PBRMaterial,
  Scene,
  Texture,
  TransformNode,
} from '@babylonjs/core';
import { characterSurfacesFinish } from '@run-and-raid/engine-driver-babylon/character-surfaces.ts';
import { dressModel } from '@run-and-raid/engine-driver-babylon/model-parts.ts';
import { heroModelSpec } from '../../../src/presentation/actors/hero-model.ts';

/** The look a stage passes on, which a test sets by hand. */
function lookWatchers(initial) {
  const watchers = new Set();
  let look = initial;
  return {
    watchLook(apply) {
      apply(look);
      watchers.add(apply);
      return () => watchers.delete(apply);
    },
    set(next) {
      look = { ...look, ...next };
      for (const apply of watchers) apply(look);
    },
  };
}

test('metal settings restore matte parts and share one reflection of the light probe', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const container = new AssetContainer(scene);
  const socket = new TransformNode('handslot.r', scene);
  container.transformNodes.push(socket);
  const look = lookWatchers({ metals: 'plain' });
  const spec = heroModelSpec('hero', 'hammer', { url: './hero.glb', authored: false });
  dressModel({ spec, scene, container, watchLook: look.watchLook });
  const [haft, head, band] = container.meshes.map((mesh) => mesh.material);
  const matte = haft.specularColor.clone();
  const plain = band.specularColor.clone();
  look.set({ metals: 'polished' });
  assert.ok(band.specularColor.r > plain.r);
  assert.ok(haft.specularColor.equals(matte), 'wood stays matte');
  assert.equal(band.reflectionTexture, null);
  // Without a light probe a reflective metal shines as a polished one.
  look.set({ metals: 'reflective' });
  assert.equal(band.reflectionTexture, null);
  scene.environmentTexture = new Texture(null, scene);
  look.set({ metals: 'polished' });
  look.set({ metals: 'reflective' });
  const reflection = band.reflectionTexture;
  assert.ok(reflection && reflection !== scene.environmentTexture);
  assert.equal(head.reflectionTexture, reflection);
  assert.ok(!head.specularColor.equals(band.specularColor), 'steel and bronze shine apart');
  look.set({ metals: 'plain' });
  assert.equal(band.reflectionTexture, null);
  assert.ok(band.specularColor.equals(plain));
});

test('character surfaces polish in place and restore the original materials when off', (t) => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  t.after(() => engine.dispose());
  const container = new AssetContainer(scene);
  const atlas = new PBRMaterial('Material #57.002', scene);
  atlas.albedoTexture = new Texture(null, scene, { invertY: false });
  atlas.metallic = 0;
  atlas.roughness = 0.86;
  const authored = new PBRMaterial('metal surfaces', scene);
  authored.metallicTexture = new Texture(null, scene);
  const originalTexture = authored.metallicTexture;
  container.materials.push(atlas, authored);
  const spec = heroModelSpec('hero', 'hammer', {
    url: './hammer.glb',
    outfitId: 'hammer/default',
    authored: true,
  });
  const look = lookWatchers({ characterFinish: 'off' });
  const [, finish] = characterSurfacesFinish;
  finish.prepare({ spec, scene, container, watchLook: look.watchLook });
  assert.equal(atlas.metallicTexture, null);
  look.set({ characterFinish: 'weak' });
  assert.ok(atlas.metallicTexture?.name.endsWith('/hammer-default-orm.png'));
  assert.equal(atlas.metallicTexture.gammaSpace, false);
  assert.equal(atlas.metallicTexture.invertY, false);
  assert.equal(atlas.useRoughnessFromMetallicTextureGreen, true);
  assert.equal(atlas.useMetallnessFromMetallicTextureBlue, true);
  assert.equal(authored.metallicTexture, originalTexture);
  const mask = atlas.metallicTexture;
  const weak = atlas.specularIntensity;
  assert.equal(atlas.metallic, 0.3);
  look.set({ characterFinish: 'medium' });
  assert.equal(atlas.metallicTexture, mask);
  assert.equal(atlas.metallic, 0.65);
  const medium = atlas.specularIntensity;
  look.set({ characterFinish: 'strong' });
  assert.equal(atlas.metallicTexture, mask);
  assert.equal(atlas.metallic, 1);
  assert.ok(weak < medium && medium < atlas.specularIntensity);
  look.set({ characterFinish: 'off' });
  assert.equal(atlas.metallicTexture, null);
  assert.equal(atlas.metallic, 0);
  assert.equal(atlas.roughness, 0.86);
  assert.ok(!scene.textures.includes(mask));
  look.set({ characterFinish: 'strong' });
  assert.ok(atlas.metallicTexture !== mask);
  const nextMask = atlas.metallicTexture;
  atlas.dispose();
  assert.ok(!scene.textures.includes(nextMask));
});
