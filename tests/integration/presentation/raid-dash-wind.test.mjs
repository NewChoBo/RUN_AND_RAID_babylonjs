import assert from 'node:assert/strict';
import test from 'node:test';
import { raidEffectSpace } from '#presentation/raid/raid-effect-space.ts';
import { readFileSync } from 'node:fs';
import {
  LoadAssetContainerAsync,
  NullEngine,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/index.js';
import { RaidMatch, raidRunnerPositionAfter } from '../../../src/game/raid/raid-match.ts';
import { createDashWind } from '../../../src/platform/browser/babylon/effects/dash-wind.ts';
import { ModelMotion } from '../../../src/platform/browser/babylon/actors/model-motion.ts';

test('wind follows the actual ground dash, disappears on early recast, and reuses its mesh', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createDashWind(scene, undefined, raidEffectSpace.dashPosition);
  const match = new RaidMatch('kaiken'),
    runner = match.combatants[0];
  assert.ok(match.cast(0, 0, { dx: 0.6, dz: -0.8 }));
  // A skill pressed during a cast time waits for its release (docs/architecture/COMBAT.md#스킬-입력).
  const halfMoon = match.actions.at(-1);
  while (halfMoon.releaseTick > match.tick) match.step();
  assert.ok(match.cast(0, 2));
  draw(match, 0);
  assert.equal(scene.meshes.length, 0);
  match.step();
  draw(match, 0.5);
  const wind = scene.getMeshByName('rush wind'),
    dash = runner.dash;
  const { x, z } = raidRunnerPositionAfter(runner, 0.5);
  const second = scene.meshes[1];
  const midpoint = Vector3.Center(wind.position, second.position);
  assert.ok(Vector3.Distance(midpoint, new Vector3(x, 0.88, z)) < 1e-6);
  assert.ok(
    Math.abs(wind.rotation.y - Math.atan2(dash.to.x - dash.from.x, dash.to.z - dash.from.z)) < 1e-8,
  );
  const length = wind.scaling.z;
  draw(match, 0.5);
  assert.equal(wind.scaling.z, length);
  assert.ok(length > 0 && !wind.isPickable);
  assert.ok(match.cast(0, 2));
  draw(match, 0.5);
  assert.ok(!wind.isEnabled());
  assert.ok(!second.isEnabled());

  const rematch = new RaidMatch('rildin');
  assert.ok(rematch.move(0, -1, 0));
  assert.ok(rematch.cast(0, 2));
  rematch.step();
  draw(rematch, 0.5);
  assert.ok(wind.isEnabled() && wind.rotation.y < 0);
  rematch.combatants[0].stunned = 3;
  draw(rematch, 0.5);
  assert.ok(!wind.isEnabled());
  assert.equal(scene.meshes.length, 2);
});

test('Swift and Kaiken retain distinct shoulder ribbons when pooled meshes change owners', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createDashWind(scene, undefined, raidEffectSpace.dashPosition);
  function cast(hero) {
    const match = new RaidMatch(hero);
    const [runner, , enemy] = match.combatants;
    enemy.x = runner.x + 3;
    enemy.z = runner.z;
    const aim = hero === 'swift' ? enemy.slot : undefined;
    assert.ok(match.cast(0, hero === 'swift' ? 1 : 2, aim));
    match.step();
    draw(match, 0.5);
    const [left, right] = scene.meshes;
    assert.equal(scene.meshes.length, 2);
    assert.equal(left.geometry, right.geometry);
    assert.equal(left.material, right.material);
    assert.equal(left.isEnabled() && right.isEnabled(), true);
    for (const mesh of [left, right]) {
      assert.equal(mesh.subMeshes.length, 1);
      assert.equal(mesh.subMeshes[0].indexCount, mesh.geometry.getTotalIndices());
    }
    return left.geometry;
  }
  function crossSection(geometry) {
    const positions = geometry.getVerticesData('position');
    const colors = geometry.getVerticesData('color');
    const result = [];
    for (let i = 0; i < colors.length / 4; i++) {
      if (positions[i * 3 + 2] === -0.5)
        result.push({ x: positions[i * 3], red: colors[i * 4], alpha: colors[i * 4 + 3] });
    }
    return result;
  }
  const swift = cast('swift');
  const blue = crossSection(swift);
  const kaiken = cast('kaiken');
  const white = crossSection(kaiken);
  const standard = cast('rildin');
  const plain = crossSection(standard);
  const width = (section) => section.at(-1).x - section[0].x;
  assert.ok(width(blue) > 2 * width(white));
  assert.ok(width(white) > width(plain));
  for (const section of [blue, white]) {
    assert.equal(section[0].alpha, 0);
    assert.equal(section.at(-1).alpha, 0);
    const rim = section.at(-2);
    assert.ok(rim.alpha > 0.7 && section[1].alpha < rim.alpha / 2);
    assert.ok(section.at(-1).x - rim.x < width(section) / 5);
  }
  assert.ok(blue[1].red < 0.4 && white[1].red > 0.9);
  assert.equal(plain.length, 2);
  assert.equal(cast('swift'), swift);
  assert.equal(scene.geometries.length, 3);
});

test('Swift W keeps a longer ribbon behind the actual dash and hides it on arrival', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createDashWind(scene, undefined, raidEffectSpace.dashPosition);
  const match = new RaidMatch(['swift', 'hammer', 'flare', 'longshot']);
  for (const runner of match.combatants) runner.basic = 999;
  const [swift, , target] = match.combatants;
  Object.assign(swift, { x: 0, z: -24 });
  Object.assign(target, { x: 0, z: -15 });
  assert.ok(match.cast(0, 1, target.slot));
  for (let i = 0; i < 4; i++) match.step();
  draw(match, 0.5);
  const wind = scene.getMeshByName('rush wind');
  assert.ok(wind?.isEnabled());
  assert.ok(wind.scaling.z > 2 && wind.scaling.z <= 2.8);
  assert.ok(!match.healthChanges.some((hit) => hit.from === swift.slot && hit.skill === 1));
  for (let i = 0; i < 2; i++) match.step();
  draw(match, 0);
  assert.ok(!wind.isEnabled());
  assert.ok(match.healthChanges.some((hit) => hit.from === swift.slot && hit.skill === 1));
});

test('dash streamlines start at both posed shoulders on a charging Magnus skin', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const model = await LoadAssetContainerAsync(
    new Uint8Array(
      readFileSync(
        new URL(
          '../../../public/assets/raid/characters/magnus/models/magnus-armoredforces.glb',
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
  const actor = new TransformNode('fighter', scene);
  model.meshes[0].parent = actor;
  actor.rotation.y = 0.8;
  actor.scaling.setAll(0.96);
  const motion = new ModelMotion(model.animationGroups, ['shieldCharge'], 'shieldCharge');
  const left = model.transformNodes.find((node) => node.name === 'Bip001 L UpperArm');
  const right = model.transformNodes.find((node) => node.name === 'Bip001 R UpperArm');
  assert.ok(left && right);
  const draw = createDashWind(scene, () => ({ left, right }), raidEffectSpace.dashPosition);
  const match = new RaidMatch('magnus');
  match.combatants[0].rage = 100;
  assert.ok(match.cast(0, 3));
  assert.ok(match.cast(0, 0));
  for (const time of [1, 2, 3, 4]) {
    match.step();
    actor.position.x += 0.3;
    motion.once('shieldCharge', time / 30, 1 / 30);
    draw(match, 0.5);
    const wind = scene.meshes.filter((mesh) => mesh.name === 'rush wind' && mesh.isEnabled());
    assert.equal(wind.length, 2);
    for (const [i, joint] of [left, right].entries()) {
      const shoulder = joint.computeWorldMatrix(true).getTranslation();
      const strandOrigin = wind[i].computeWorldMatrix(true).getTranslation();
      assert.ok(Vector3.Distance(shoulder, strandOrigin) < 1e-5);
    }
  }
});

test('recoil, airborne volleys and shadow blades retain their own effects', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createDashWind(scene, undefined, raidEffectSpace.dashPosition);
  for (const [hero, skill] of [
    ['vallet', 1],
    ['longshot', 2],
    ['kali', 3],
  ]) {
    const match = new RaidMatch(hero);
    match.combatants[0].rage = 100;
    if (hero === 'longshot') assert.ok(match.move(0, 1, 0));
    assert.ok(match.cast(0, skill, hero === 'longshot' ? undefined : { dx: 1, dz: 0 }));
    assert.ok(match.combatants[0].dash);
    match.step();
    draw(match, 0.5);
  }
  assert.equal(scene.meshes.length, 0);
});

test('Drizz leaves shoulder wind to other rushes even after his thrown hand connects', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const drawScene = new Scene(engine),
    draw = createDashWind(drawScene, undefined, raidEffectSpace.dashPosition);
  const match = new RaidMatch(['drizz', 'magnus', 'swift', 'hof']);
  const [drizz, , target] = match.combatants;
  target.x = drizz.x;
  target.z = drizz.z + 3;
  drizz.rage = 100;
  for (const r of match.combatants) r.basic = 999;
  assert.ok(match.cast(0, 3, { dx: 0, dz: 1 }));
  draw(match, 0.5);
  assert.equal(drawScene.meshes.length, 0);
  while (!drizz.dash && match.tick < 24) match.step();
  assert.ok(drizz.dash);
  assert.ok(match.cast(1, 3));
  assert.ok(match.cast(1, 0));
  draw(match, 0.9);
  assert.equal(drawScene.meshes.length, 2);
  const [left, right] = drawScene.meshes;
  assert.ok(left.isEnabled() && right.isEnabled());
  assert.equal(left.geometry, right.geometry);
  assert.equal(left.material, right.material);
  while (match.combatants[1].dash) match.step();
  draw(match, 0.5);
  assert.ok(!left.isEnabled() && !right.isEnabled());
});
