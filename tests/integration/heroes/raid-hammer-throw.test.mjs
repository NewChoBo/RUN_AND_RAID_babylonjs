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
import { createHammerThrow } from '../../../src/platform/browser/babylon/effects/heroes/hammer/hammer-throw.ts';
import { ModelMotion } from '../../../src/platform/browser/babylon/actors/model-motion.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { createCombatEffects } from '../../../src/platform/browser/babylon/effects/combat-effects.ts';

test('heroes borrowing Hammer’s ultimate deal its damage without animating his thrown prop', () => {
  for (const hero of ['orc', 'general']) {
    const match = new RaidMatch([hero, 'jade', 'flare', 'swift']);
    const [caster, ally, target, other] = match.combatants;
    for (const runner of match.combatants) runner.basic = 300;
    Object.assign(caster, { x: 0, z: -13, rage: 100 });
    Object.assign(ally, { x: -5, z: -13 });
    Object.assign(target, { x: 0, z: -6 });
    Object.assign(other, { x: 5, z: -6 });
    assert.ok(match.cast(0, 3, target.slot));
    const cue = match.actions.at(-1);
    for (let i = 0; i < 60; i++) match.step(3);
    assert.ok(
      match.healthChanges.some(
        (hit) => hit.from === 0 && hit.target === target.slot && hit.skill === 3 && hit.amount < 0,
      ),
    );
    assert.equal(cue.motionImpact, undefined);
  }
});

test('each Hammer skin launches its equipped weapon and restores it after contact', async (t) => {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  for (const skin of ['default', 'doomguard', 'royalguard', 'warmachine']) {
    const scene = new Scene(engine);
    const rig = new TransformNode('hammer facing', scene);
    const path = new URL(
      `../../../public/assets/raid/characters/hammer/models/hammer-${skin}.glb`,
      import.meta.url,
    );
    const model = await LoadAssetContainerAsync(new Uint8Array(readFileSync(path)), scene, {
      pluginExtension: '.glb',
      pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
    });
    model.addAllToScene();
    model.meshes[0].parent = rig;
    const motion = new ModelMotion(model.animationGroups, ['fury'], 'fury');
    motion.once('fury', 17 / 30, 0);
    const body = model.meshes.find((mesh) => mesh.skeleton);
    const prop = model.transformNodes.find((node) => node.name === 'wp_bn');
    const original = [...body.getIndices()];
    const unrelated = body.clone('unused loaded actor mesh');
    const draw = createHammerThrow(scene, (slot) => (slot === 0 ? rig : undefined));
    const launchTick = 17;
    const shot = {
      hero: 'hammer',
      caster: 0,
      target: 'wagon',
      skill: 3,
      launchTick,
      metersPerTick: 0.5,
      previous: { x: 0, height: 1.3, z: 0 },
      x: 0,
      height: 1.3,
      z: 0,
      impactTick: null,
    };
    draw({ tick: 16, combatants: [], actions: [], homingShots: [] }, 0);
    assert.equal(scene.getMeshByName('Hammer thrown weapon'), null);
    draw({ tick: 17, combatants: [], actions: [], homingShots: [shot] }, 0);
    const thrown = scene.getMeshByName('Hammer thrown weapon');
    const wake = scene.getMeshByName('Hammer flight wake');
    assert.ok(thrown?.isEnabled(), skin);
    assert.ok(wake?.isEnabled(), skin);
    assert.ok(thrown.getTotalVertices() > 100, skin);
    assert.equal(thrown.getTotalIndices() + body.getTotalIndices(), original.length, skin);
    assert.equal(thrown.material, body.material, skin);
    assert.deepEqual([...unrelated.getIndices()], original, skin);
    const origin = prop.computeWorldMatrix(true).getTranslation();
    assert.ok(Vector3.Distance(thrown.position, origin) < 2, skin);
    const launchRotation = thrown.rotationQuaternion.clone();
    shot.x = 1;
    shot.z = 3;
    draw({ tick: 21, combatants: [], actions: [], homingShots: [shot] }, 0);
    assert.deepEqual(thrown.position.asArray(), [1, 1.3, 3], skin);
    assert.ok(!launchRotation.equals(thrown.rotationQuaternion), skin);
    shot.impactTick = 26;
    draw({ tick: 26, combatants: [], actions: [], homingShots: [shot] }, 0);
    assert.ok(!thrown.isEnabled(), skin);
    assert.ok(!wake.isEnabled(), skin);
    assert.deepEqual([...body.getIndices()], original, skin);
    scene.dispose();
  }
});

for (const targetMovesAway of [false, true]) {
  test(`Hammer R keeps its burst on the contact tile ${targetMovesAway ? 'after a longer chase' : 'after a direct hit'}`, (t) => {
    const engine = new NullEngine();
    t.after(() => engine.dispose());
    const scene = new Scene(engine);
    const draw = createCombatEffects(scene, {
      groundPointAfter: ({ x, z }, ticks) => ({ x, z: z - ticks / 4 }),
    });
    const match = new RaidMatch(['hammer', 'jade', 'flare', 'swift']);
    const [caster, ally, target, other] = match.combatants;
    for (const runner of match.combatants) runner.basic = 300;
    Object.assign(caster, { x: 0, z: -13, rage: 100 });
    Object.assign(ally, { x: -5, z: -13 });
    Object.assign(target, { x: 0, z: -6 });
    Object.assign(other, { x: 5, z: -6 });
    assert.ok(match.cast(0, 3, target.slot));
    const cue = match.actions.at(-1);

    while (match.tick <= cue.releaseTick) match.step(3);
    draw(match, 0);
    assert.equal(scene.getMeshByName('Hammer impact shell'), null);
    if (targetMovesAway) target.z = 5;
    for (let i = 0; i < 2 * match.tickRate && !cue.motionImpact; i++) match.step(3);
    const { tick, point, height } = cue.motionImpact;
    if (targetMovesAway) assert.ok(tick >= 40);
    assert.equal(match.tick, tick);
    draw(match, 0);
    const shell = scene.getMeshByName('Hammer impact shell');
    const ring = scene.getMeshByName('Hammer impact outer ring');
    const flash = scene.getMeshByName('Hammer impact flash');
    assert.ok(shell.isEnabled() && ring.isEnabled() && flash.isEnabled());
    assert.deepEqual(shell.position.asArray(), [point.x, height, point.z]);
    const firstRadius = ring.scaling.x;
    draw(match, 0, [], 0, true);
    assert.ok(!shell.isEnabled() && ring.isEnabled());
    assert.equal(ring.scaling.x, 3);

    const ringOnlyTick = Math.ceil(match.tickRate / 3);
    for (let i = 0; i < ringOnlyTick; i++) match.step(3);
    draw(match, 0);
    assert.ok(ring.isEnabled() && !shell.isEnabled() && !flash.isEnabled());
    assert.ok(ring.scaling.x > firstRadius && ring.scaling.x <= 6);
    assert.deepEqual(ring.position.asArray(), [point.x, 0.1, point.z - ringOnlyTick / 4]);
    while (match.tick < tick + Math.ceil(match.tickRate * 0.6)) match.step(3);
    draw(match, 0);
    assert.ok(!ring.isEnabled());
  });
}
