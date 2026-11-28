import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  LoadAssetContainerAsync,
  NullEngine,
  Scene,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF/index.js';
import { RaidMatch } from '../../src/game/raid/raid-match.ts';
import { createDrizzGrasp } from '../../src/platform/babylon/raid/raid-drizz-grasp.ts';
import { raidVisualRunnerPosition } from '../../src/platform/babylon/raid/raid-ending-view.ts';
import { createFlyingShots } from '../../src/platform/babylon/raid/raid-flying-shots.ts';

function lineup() {
  const match = new RaidMatch(['drizz', 'alice', 'froze', 'jade']);
  for (const runner of match.runners)
    Object.assign(runner, { x: 0, z: -4, basic: 10000, brake: 0.4, appliedBrake: 0.4 });
  match.runners[1].x = -5;
  match.runners[2].z = 3;
  match.runners[3].x = 5;
  return match;
}

test('an absorbed Drizz Q passes its skin hand to the moving victim and releases it at arrival', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const rig = new TransformNode('drizz facing', scene);
  const shoulder = new TransformNode('test shoulder', scene);
  shoulder.position.set(0.3, 1.45, -4);
  const draw = createDrizzGrasp(scene, () => ({ right: shoulder }));
  const shots = createFlyingShots(scene, () => assert.fail('expected the equipped hand'));
  const file = new URL('../../public/assets/fighters/drizz-demon.glb', import.meta.url);
  const model = await LoadAssetContainerAsync(new Uint8Array(readFileSync(file)), scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
  });
  model.addAllToScene();
  model.meshes[0].parent = rig;
  const match = lineup(),
    victim = match.runners[2];
  victim.barrier = { amount: 100, until: 100 };
  function drawAt(subtick, reduced = false) {
    draw(match, subtick, 0, reduced, match.tick + subtick);
    shots(match, subtick, reduced);
  }
  assert.ok(match.cast(0, 0, { dx: 0, dz: 1 }));
  drawAt(0.5);
  assert.equal(scene.getMeshByName('Drizz grasp tendons'), null);
  assert.ok(scene.getMeshByName('Drizz flying hand').isEnabled());
  while (!victim.displacement && match.tick < 30) match.step();
  assert.equal(victim.displacement?.from, 0);
  assert.ok(!match.healthChanges.some((hit) => hit.target === victim.slot));
  drawAt(0);
  const cord = scene.getMeshByName('Drizz grasp tendons');
  const light = scene.getMeshByName('Drizz hand contact light');
  assert.ok(cord.isEnabled() && light.isEnabled());
  assert.ok(Vector3.Distance(cord.position, shoulder.position) < 1e-6);
  assert.equal(scene.getMeshByName('Drizz grasping hand'), null);
  assert.ok(scene.getMeshByName('Drizz flying hand').isEnabled());
  const initialLength = cord.scaling.z;
  match.step();
  drawAt(0.4);
  const hand = scene.getMeshByName('Drizz grasping hand');
  assert.equal(hand.getTotalVertices(), 250);
  assert.ok(hand.isEnabled() && !scene.getMeshByName('Drizz flying hand').isEnabled());
  const moving = raidVisualRunnerPosition(victim, 0.4, false);
  assert.ok(Math.abs(hand.position.z - (moving.z - 0.2)) < 1e-6);
  const cordEnd = Vector3.TransformCoordinates(Vector3.Forward(), cord.computeWorldMatrix(true));
  assert.ok(Vector3.Distance(cordEnd, hand.position) < 1e-5);
  assert.ok(cord.scaling.z < initialLength);
  const poolSize = scene.meshes.length;
  drawAt(0.4, true);
  assert.ok(cord.isEnabled() && hand.isEnabled() && !light.isEnabled());
  assert.equal(scene.meshes.length, poolSize);
  while (victim.displacement) match.step();
  drawAt(0);
  assert.ok(!cord.isEnabled() && !hand.isEnabled() && !light.isEnabled());
});

test('miss, control immunity, wagon and hidden bodies do not receive a grasp', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createDrizzGrasp(scene);
  for (const outcome of ['miss', 'immune', 'wagon', 'hidden victim', 'hidden caster']) {
    const match = lineup(),
      victim = match.runners[2],
      caster = match.runners[0];
    const team = outcome === 'hidden caster' ? 1 : 0;
    if (outcome === 'immune') victim.controlGuardUntil = 100;
    if (outcome === 'wagon') {
      victim.x = 6;
      caster.z = 5;
    }
    const hidden =
      outcome === 'hidden victim' ? victim : outcome === 'hidden caster' ? caster : null;
    let grips = 0;
    assert.ok(match.cast(0, 0, { dx: 0, dz: outcome === 'miss' ? -1 : 1 }));
    for (let tick = 0; tick < 25; tick++) {
      match.step();
      const view = {
        tick: match.tick,
        endedProjectiles: match.endedProjectiles,
        runners: match.runners.map((r) =>
          r === hidden ? { ...r, heroView: { ...r.heroView, concealedUntil: 100 } } : r,
        ),
      };
      draw(view, 0.5, team, false, match.tick + 0.5);
      assert.ok(!scene.meshes.some((mesh) => mesh.isEnabled()), outcome);
      if (victim.displacement && hidden) {
        grips++;
        draw(view, 0.5, 1 - team, false, match.tick + 0.5);
        assert.ok(scene.getMeshByName('Drizz grasp tendons').isEnabled(), outcome);
      }
    }
    if (hidden) assert.ok(grips > 0);
    if (outcome === 'immune')
      assert.ok(match.healthChanges.some((hit) => hit.target === victim.slot));
    if (outcome === 'wagon') assert.ok(match.healthChanges.some((hit) => hit.target === 'wagon'));
  }
});

test('Drizz R lights his own rush after the hand lands and follows the fixed bearing through a blink', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createDrizzGrasp(scene);
  const match = lineup(),
    caster = match.runners[0];
  caster.rage = 100;
  assert.ok(match.cast(0, 3, { dx: 0, dz: 1 }));
  draw(match, 0.5, 0, false, 0.5);
  assert.equal(scene.meshes.length, 0);
  while (!caster.dash && match.tick < 30) match.step();
  assert.equal(caster.dash?.target, 2);
  draw(match, 0.5, 0, false, match.tick + 0.5);
  const flash = scene.getMeshByName('Drizz hand contact light');
  const before = flash.position.clone();
  assert.ok(flash.isEnabled());
  assert.equal(scene.getMeshByName('Drizz grasp tendons'), null);
  assert.ok(match.cast(2, 1, 3));
  draw(match, 0.5, 0, false, match.tick + 0.5);
  assert.deepEqual(flash.position.asArray(), before.asArray());
  draw(match, 0.5, 0, true, match.tick + 0.5);
  assert.ok(!flash.isEnabled());
  while (caster.dash) match.step();
  draw(match, 0, 0, false, match.tick);
  assert.ok(!flash.isEnabled());
});
