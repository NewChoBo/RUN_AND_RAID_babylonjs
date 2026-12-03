import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { raidEffectSpace } from '../../src/platform/browser/babylon/raid/raid-effect-space.ts';
import { LoadAssetContainerAsync, NullEngine, Scene, TransformNode } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/index.js';
import { RaidMatch } from '../../src/game/raid/raid-match.ts';
import { createDrizzGrasp } from '../../src/platform/browser/babylon/effects/heroes/drizz/drizz-grasp.ts';
import { raidVisualRunnerPosition } from '../../src/platform/browser/babylon/raid/arena/raid-ending-view.ts';
import { createFlyingShots } from '../../src/platform/browser/babylon/effects/flying-shots.ts';

function lineup() {
  const match = new RaidMatch(['drizz', 'alice', 'froze', 'jade']);
  for (const runner of match.runners)
    Object.assign(runner, { x: 0, z: -4, basic: 10000, brake: 0.4, appliedBrake: 0.4 });
  match.runners[1].x = -5;
  match.runners[2].z = 3;
  match.runners[3].x = 5;
  return match;
}

async function equipDrizz(scene) {
  const rig = new TransformNode('drizz facing', scene);
  const file = new URL(
    '../../public/assets/raid/characters/drizz/models/drizz-demon.glb',
    import.meta.url,
  );
  const model = await LoadAssetContainerAsync(new Uint8Array(readFileSync(file)), scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
  });
  model.addAllToScene();
  model.meshes[0].parent = rig;
}

test('an absorbed Drizz Q passes its skin hand to the moving victim and releases it at arrival', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const draw = createDrizzGrasp(scene, raidEffectSpace.actorPosition);
  const shots = createFlyingShots(
    scene,
    () => assert.fail('expected the equipped hand'),
    raidEffectSpace.homing,
  );
  await equipDrizz(scene);
  const match = lineup(),
    victim = match.runners[2];
  victim.barrier = { amount: 100, until: 100 };
  function drawAt(subtick, reduced = false) {
    draw(match, subtick, 0, reduced, match.tick + subtick);
    shots(match, subtick, reduced);
  }
  assert.ok(match.cast(0, 0, { dx: 0, dz: 1 }));
  drawAt(0.5);
  assert.equal(scene.getMeshByName('Drizz grasp mist'), null);
  assert.equal(scene.getMeshByName('Drizz flying hand'), null);
  while (match.tick < match.actions.at(-1).releaseTick) match.step();
  drawAt(0.5);
  assert.ok(scene.getMeshByName('Drizz flying hand').isEnabled());
  // Give the wake room to form behind the hand instead of drawing smoke in front.
  match.step();
  drawAt(0.5);
  const flightHand = scene.getMeshByName('Drizz flying hand');
  const flightMist = scene.getMeshByName('Drizz flying hand mist');
  assert.ok(flightMist.isEnabled() && flightMist.position.z < flightHand.position.z);
  while (!victim.displacement && match.tick < 30) match.step();
  assert.equal(victim.displacement?.from, 0);
  const contact = match.healthChanges.find((hit) => hit.target === victim.slot);
  assert.equal(contact?.amount, 0);
  assert.ok(contact.absorbed > 0);
  drawAt(0);
  assert.equal(scene.getMeshByName('Drizz grasp mist'), null);
  assert.equal(scene.getMeshByName('Drizz grasping hand'), null);
  assert.ok(scene.getMeshByName('Drizz flying hand').isEnabled());
  match.step();
  drawAt(0.4);
  const hand = scene.getMeshByName('Drizz grasping hand');
  assert.equal(hand.getTotalVertices(), 250);
  assert.ok(hand.isEnabled() && !scene.getMeshByName('Drizz flying hand').isEnabled());
  assert.ok(!flightMist.isEnabled());
  const moving = raidVisualRunnerPosition(victim, 0.4, false);
  assert.ok(Math.abs(hand.position.z - (moving.z - 0.2)) < 1e-6);
  const mist = scene.meshes.filter((mesh) => mesh.name === 'Drizz grasp mist' && mesh.isEnabled());
  assert.equal(mist.length, 3);
  for (const puff of mist) {
    assert.ok(puff.position.z < hand.position.z && hand.position.z - puff.position.z <= 1.7);
    assert.ok(puff.visibility < 0.38);
  }
  const poolSize = scene.meshes.length;
  drawAt(0.4, true);
  assert.ok(hand.isEnabled() && mist.every((puff) => !puff.isEnabled()));
  assert.equal(scene.meshes.length, poolSize);
  while (victim.displacement) match.step();
  drawAt(0);
  assert.ok(!hand.isEnabled() && mist.every((puff) => !puff.isEnabled()));
});

test('miss, control immunity, wagon and hidden bodies do not receive a grasp', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createDrizzGrasp(scene, raidEffectSpace.actorPosition);
  await equipDrizz(scene);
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
      assert.ok(
        !scene.meshes.some((mesh) => mesh.name.startsWith('Drizz grasp') && mesh.isEnabled()),
        outcome,
      );
      if (victim.displacement && hidden) {
        draw(view, 0.5, 1 - team, false, match.tick + 0.5);
        if (
          !match.endedProjectiles.some((shot) => shot.caster === caster.slot && shot.skill === 0)
        ) {
          assert.ok(scene.getMeshByName('Drizz grasping hand')?.isEnabled(), outcome);
          grips++;
        }
      }
    }
    if (hidden) assert.ok(grips > 0);
    if (outcome === 'immune')
      assert.ok(match.healthChanges.some((hit) => hit.target === victim.slot));
    if (outcome === 'wagon') assert.ok(match.healthChanges.some((hit) => hit.target === 'wagon'));
  }
});

test('Drizz R leaves mist behind his own rush and follows its bearing through a blink', (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine),
    draw = createDrizzGrasp(scene, raidEffectSpace.actorPosition);
  const match = lineup(),
    caster = match.runners[0];
  caster.rage = 100;
  assert.ok(match.cast(0, 3, { dx: 0, dz: 1 }));
  draw(match, 0.5, 0, false, 0.5);
  assert.equal(scene.meshes.length, 0);
  while (!caster.dash && match.tick < 30) match.step();
  assert.equal(caster.dash?.target, 2);
  draw(match, 0.5, 0, false, match.tick + 0.5);
  const mist = scene.getMeshByName('Drizz grasp mist');
  const before = mist.position.clone();
  assert.ok(mist.isEnabled());
  assert.ok(match.cast(2, 1, 3));
  draw(match, 0.5, 0, false, match.tick + 0.5);
  assert.deepEqual(mist.position.asArray(), before.asArray());
  draw(match, 0.5, 0, true, match.tick + 0.5);
  assert.ok(!mist.isEnabled());
  while (caster.dash) match.step();
  draw(match, 0, 0, false, match.tick);
  assert.ok(!mist.isEnabled());
});
