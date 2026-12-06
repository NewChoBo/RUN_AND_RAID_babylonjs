import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LoadAssetContainerAsync, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/index.js';
import { ModelMotion } from '../../../src/platform/browser/babylon/actors/model-motion.ts';
import { createSwordAfterimage } from '../../../src/platform/browser/babylon/effects/sword-afterimage.ts';

async function blades(t, hero, clip) {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const model = await LoadAssetContainerAsync(
    new Uint8Array(
      readFileSync(
        new URL(
          `../../../public/assets/raid/characters/${hero}/models/${hero}-default.glb`,
          import.meta.url,
        ),
      ),
    ),
    scene,
    {
      pluginExtension: '.glb',
      pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
    },
  );
  model.addAllToScene();
  const motion = new ModelMotion(model.animationGroups, [clip], clip);
  const effect = createSwordAfterimage(hero, model.meshes);
  const ribbons = scene.meshes.filter((mesh) => mesh.name === hero + ' blade afterimage');
  return {
    ribbons,
    effect,
    scene,
    draw(cue, age, fps, empowered = false) {
      motion.once(clip, age / 30, 1 / fps);
      effect.draw(cue, 100 + age, Vector3.ZeroReadOnly, empowered);
    },
  };
}

test('the twin Shadow Strike blades wait for the swing and disappear before the return animation', async (t) => {
  const { ribbons, effect, scene, draw } = await blades(t, 'kali', 'pulse');
  assert.equal(ribbons.length, 2);
  for (const fps of [30, 60, 120]) {
    const cue = { id: fps, tick: 100, skill: 0 };
    const visible = [0, 0];
    for (let frame = 0; frame <= fps * 0.8; frame++) {
      const age = (frame * 30) / fps;
      draw(cue, age, fps);
      for (const [i, ribbon] of ribbons.entries()) {
        if (age <= 6 || age >= 16) assert.equal(ribbon.isEnabled(), false);
        if (!ribbon.isEnabled()) continue;
        assert.equal(ribbon.material.diffuseTexture.name, 'Shadow Strike blade ink');
        assert.ok(ribbon.material.useAlphaFromDiffuseTexture);
        if (age === 12 && fps === 30) {
          const points = ribbon.getVerticesData('position');
          const span = (row) =>
            Vector3.Distance(
              Vector3.FromArray(points, row * 6),
              Vector3.FromArray(points, row * 6 + 3),
            );
          assert.ok(span(8) > 2 * span(0), 'the departing wake opens beyond the moving dagger');
        }
        visible[i]++;
      }
    }
    assert.ok(visible.every((count) => count > fps / 8));
  }
  effect.draw(undefined, 125, Vector3.ZeroReadOnly);
  assert.ok(ribbons.every((m) => !m.isEnabled()));
  effect.dispose();
  assert.ok(scene.textures.every((texture) => texture.name !== 'Shadow Strike blade ink'));
});

test('Full Moon adds its ivory crescent only to the ending cut and restores the ordinary blade on a basic', async (t) => {
  const {
    ribbons: [blade],
    effect,
    draw,
  } = await blades(t, 'kaiken', 'fullMoonEnd');
  const dash = { id: 1, tick: 100, skill: 2, phase: 'dash' };
  for (let age = 0; age < 4; age++) draw(dash, age, 30);
  assert.equal(blade.isEnabled(), false);

  const spin = { id: 2, tick: 100, skill: 2, phase: 'spin' };
  let frames = 0;
  for (let age = 0; age <= 16; age++) {
    draw(spin, age, 30);
    if (age >= 13) assert.equal(blade.isEnabled(), false);
    if (blade.isEnabled()) {
      assert.equal(blade.material.diffuseTexture.name, 'Full Moon blade ink');
      frames++;
    }
  }
  assert.ok(frames > 5);
  const basic = { id: 3, tick: 100, skill: 'basic' };
  draw(basic, 0, 30);
  draw(basic, 1, 30);
  assert.equal(blade.material.diffuseTexture, null);
  effect.dispose();
});

test('Unbound Sword gives the moving greatsword a separate band only during empowerment', async (t) => {
  const {
    ribbons: [blade],
    effect,
    draw,
  } = await blades(t, 'rildin', 'pulse');
  const cue = { id: 1, tick: 100, skill: 0 };
  draw(cue, 0, 30);
  draw(cue, 1, 30);
  assert.equal(blade.material.diffuseTexture, null);
  draw(cue, 2, 30, true);
  assert.equal(blade.material.diffuseTexture.name, 'Unbound Sword blade ink');
  draw(cue, 3, 30);
  assert.equal(blade.material.diffuseTexture, null);
  effect.dispose();
});
