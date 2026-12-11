import assert from 'node:assert/strict';
import test from 'node:test';
import { AssetContainer, NullEngine, PBRMaterial, Scene, Texture } from '@babylonjs/core';
import { raidMaterial } from '../../../src/platform/browser/babylon/raid/effects/raid-material.ts';
import { setRaidSurfaceMetals } from '../../../src/platform/browser/babylon/raid/arena/raid-surface-light.ts';
import { applyCharacterFinishes } from '../../../src/platform/browser/babylon/actors/character-finishes.ts';
import {
  graphicsQuality,
  graphicsStrength,
  observeGraphicsSettings,
  setGraphicsQuality,
  setGraphicsStrength,
} from '../../../src/platform/browser/device/battle-settings.ts';

test('metal settings restore matte surfaces and share one environment among polished materials', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const oak = raidMaterial(scene, 'oak', '#aa8263');
  const brass = raidMaterial(scene, 'band', '#cba264', 0, 'bronze');
  const matte = oak.specularColor.clone();
  const original = brass.specularColor.clone();
  setRaidSurfaceMetals(scene, 'polished');
  assert.ok(brass.specularColor.r > original.r);
  assert.equal(brass.reflectionTexture, null);
  setRaidSurfaceMetals(scene, 'reflective');
  const environment = brass.reflectionTexture;
  assert.ok(environment);
  const steel = raidMaterial(scene, 'blade', '#4d566a', 0, 'steel');
  assert.equal(steel.reflectionTexture, environment);
  assert.ok(!steel.specularColor.equals(brass.specularColor));
  setRaidSurfaceMetals(scene, 'reflective');
  assert.equal(scene.textures.length, 1);
  assert.equal(oak.reflectionTexture, null);
  assert.ok(oak.specularColor.equals(matte));
  setRaidSurfaceMetals(scene, 'plain');
  assert.equal(scene.textures.length, 0);
  assert.equal(brass.reflectionTexture, null);
  assert.ok(brass.specularColor.equals(original));
  setRaidSurfaceMetals(scene, 'reflective');
  assert.equal(scene.textures.length, 1);
  assert.equal(steel.reflectionTexture, brass.reflectionTexture);
});

test('outfit finishes scale in place and restore the original materials when disabled', (t) => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const originalQuality = graphicsQuality();
  const originalStrength = graphicsStrength();
  t.after(() => {
    engine.dispose();
    setGraphicsQuality(originalQuality);
    setGraphicsStrength(originalStrength);
  });
  const model = new AssetContainer(scene);
  const atlas = new PBRMaterial('Material #57.002', scene);
  atlas.albedoTexture = new Texture(null, scene, { invertY: false });
  atlas.metallic = 0;
  atlas.roughness = 0.86;
  const authored = new PBRMaterial('metal surfaces', scene);
  authored.metallicTexture = new Texture(null, scene);
  const originalTexture = authored.metallicTexture;
  model.materials.push(atlas, authored);
  setGraphicsStrength('off');
  setGraphicsQuality('medium');
  // The finish follows whatever look its owner passes on: here, the device settings.
  applyCharacterFinishes(model, 'hammer/default', (apply) =>
    observeGraphicsSettings(({ detail }) => apply({ ...detail, debug: '' })),
  );
  setGraphicsQuality('high');
  assert.equal(atlas.metallicTexture, null);
  setGraphicsStrength('weak');
  assert.ok(atlas.metallicTexture?.name.endsWith('/hammer-default-orm.png'));
  assert.equal(atlas.metallicTexture.gammaSpace, false);
  assert.equal(atlas.metallicTexture.invertY, false);
  assert.equal(atlas.useRoughnessFromMetallicTextureGreen, true);
  assert.equal(atlas.useMetallnessFromMetallicTextureBlue, true);
  assert.equal(authored.metallicTexture, originalTexture);
  const mask = atlas.metallicTexture;
  const weak = atlas.specularIntensity;
  assert.equal(atlas.metallic, 0.3);
  setGraphicsQuality('medium');
  setGraphicsStrength('medium');
  assert.equal(atlas.metallicTexture, mask);
  assert.equal(atlas.metallic, 0.65);
  const medium = atlas.specularIntensity;
  setGraphicsStrength('strong');
  assert.equal(atlas.metallicTexture, mask);
  assert.equal(atlas.metallic, 1);
  assert.ok(weak < medium && medium < atlas.specularIntensity);
  setGraphicsStrength('off');
  assert.equal(atlas.metallicTexture, null);
  assert.equal(atlas.metallic, 0);
  assert.equal(atlas.roughness, 0.86);
  assert.ok(!scene.textures.includes(mask));
  setGraphicsQuality('high');
  setGraphicsStrength('strong');
  assert.ok(atlas.metallicTexture !== mask);
  const nextMask = atlas.metallicTexture;
  atlas.dispose();
  assert.ok(!scene.textures.includes(nextMask));
});
