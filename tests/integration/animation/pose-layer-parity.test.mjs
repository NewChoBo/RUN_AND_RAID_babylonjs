import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { LoadAssetContainerAsync, NullEngine, Scene } from '@babylonjs/core';
import '@babylonjs/loaders/glTF/2.0/glTFLoader.js';
import { createPoseSampler } from '@run-and-raid/engine-driver-babylon/pose.ts';
import { clipTable } from '@run-and-raid/engine-core/runtime/clips.ts';
import { createActorPoses } from '#presentation/actors/actor-poses.ts';
import { heroLegMask } from '#presentation/actors/hero-rig.ts';
import { createRaidRunnerMotion } from '#presentation/raid/raid-runner-presentation.ts';
import { raidSkill } from '../../../src/game/raid/heroes/hero-catalog.ts';
import { HERO_IDS } from '../../../src/game/raid/heroes/hero-id.ts';
import { RaidMatch } from '../../../src/game/raid/raid-match.ts';
import { ReferenceTrackMixer } from '../../fixtures/reference-track-mixer.ts';

/**
 * What a raid runner's motion asks of its model over a scripted match: standing at the start
 * line, running, braking, and every skill cast while moving. Two rendered frames per tick.
 */
function scriptedCalls(hero) {
  const match = new RaidMatch(hero);
  const runner = match.combatants[0];
  const calls = [];
  let clips;
  const presenter = createRaidRunnerMotion(hero, {
    yaw: () => 0,
    face: () => {},
    idle: (seconds, blendSeconds) => calls.push({ kind: 'idle', seconds, blendSeconds }),
    death: (seconds, dt, settled) => calls.push({ kind: 'death', seconds, dt, settled }),
    combat: (take, dt) => calls.push({ kind: 'combat', take, dt }),
  });
  const frame = (extra = {}) => {
    for (const subtick of [0, 0.5])
      presenter.draw({
        runner,
        point: runner,
        actions: match.actions,
        tick: match.tick,
        subtick,
        dt: 1 / 60,
        targetPoint: (target) => match.actionTargetPoint(0, target),
        clips,
        ...extra,
      });
  };
  return {
    record(table) {
      clips = table;
      for (let wait = 0; wait < 12; wait++) frame({ waitingSeconds: wait / 30 });
      const enemy = () =>
        match.combatants.find((other) => other.team !== runner.team && other.hp > 0);
      const run = (ticks, speed) => {
        for (let tick = 0; tick < ticks; tick++) {
          runner.rage = 100;
          match.move(0, speed, 0);
          match.step();
          frame();
        }
      };
      run(24, 0.5);
      run(10, 0);
      for (const skill of [0, 1, 2, 3]) {
        run(8, 0.5);
        const { kind } = raidSkill(hero, skill);
        const target = enemy();
        match.cast(
          0,
          skill,
          kind === 'target'
            ? target?.slot
            : kind === 'ward'
              ? 0
              : kind === 'direction'
                ? { dx: 0, dz: 1 }
                : kind === 'pulse'
                  ? undefined
                  : target && { x: target.x, z: target.z },
        );
        run(14, 0.5);
        run(12, 0);
      }
      // Knocked out: the death take plays through, then holds its last pose.
      for (let frames = 0; frames < 150; frames += 6) frame({ corpseSeconds: frames / 60 });
      return calls;
    },
  };
}

const modelUrl = (hero) =>
  new URL(
    `../../../public/assets/raid/characters/${hero}/models/${hero}-default.glb`,
    import.meta.url,
  );

async function loadHero(scene, hero) {
  const url = modelUrl(hero);
  const asset = await LoadAssetContainerAsync(new Uint8Array(readFileSync(url)), scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
  });
  const bones = [...asset.transformNodes, ...asset.meshes].filter(
    (node) => node.rotationQuaternion,
  );
  return {
    asset,
    names: bones.map((node) => node.name),
    rotations: () => bones.map((node) => node.rotationQuaternion?.clone()),
  };
}

const degrees = (a, b) => (Math.acos(Math.min(1, Math.abs(a.dot(b)))) * 360) / Math.PI;

// Every hero that ships its own model.
for (const hero of HERO_IDS.filter((id) => existsSync(modelUrl(id)))) {
  test(`${hero}: pose layers move the bones as the Babylon mixer did`, async (t) => {
    const engine = new NullEngine();
    t.after(() => engine.dispose());
    const scene = new Scene(engine);
    // Each way of posing writes its own copy of the model.
    const before = await loadHero(scene, hero);
    const after = await loadHero(scene, hero);
    if (!before.names.length) return t.skip('the model has no bones');
    const takes = before.asset.animationGroups.map((group) => group.name);
    const mixer = new ReferenceTrackMixer(before.asset.animationGroups, takes);
    const sampler = createPoseSampler(after.asset.animationGroups, {
      aliases: { death: 'fall' },
      masks: { legs: heroLegMask },
    });
    const poses = createActorPoses(clipTable(sampler.clips));
    const calls = scriptedCalls(hero).record(mixer);
    assert.ok(calls.length > 300, 'the script drives the model every frame');

    let worst = { angle: 0 };
    let total = 0;
    let count = 0;
    let off = 0;
    calls.forEach((call, index) => {
      let layers;
      if (call.kind === 'idle') {
        if (call.blendSeconds !== undefined && mixer.has('idle')) {
          mixer.loop('idle', call.seconds, call.blendSeconds);
          layers = poses.loop('idle', call.seconds, call.blendSeconds);
        } else {
          mixer.idle(call.seconds);
          layers = poses.idle(call.seconds);
        }
      } else if (call.kind === 'death') {
        if (call.settled) {
          mixer.seek('death', 1, 0, false);
          layers = poses.seek('death', 1, 0, false);
        } else {
          mixer.once('death', call.seconds, call.dt);
          layers = poses.once('death', call.seconds, call.dt);
        }
      } else {
        mixer.play(call.take, call.dt);
        layers = poses.play(call.take, call.dt);
      }
      if (layers) sampler.pose(layers);
      const expected = before.rotations();
      const actual = after.rotations();
      let frameWorst = 0;
      expected.forEach((rotation, bone) => {
        if (!rotation || !actual[bone]) return;
        const angle = degrees(rotation, actual[bone]);
        total += angle;
        count++;
        frameWorst = Math.max(frameWorst, angle);
        if (angle > worst.angle)
          worst = { angle, frame: index, bone: before.names[bone], call: JSON.stringify(call) };
      });
      if (frameWorst > 1) off++;
    });
    t.diagnostic(
      `${hero}: ${calls.length} frames, mean ${(total / count).toFixed(4)}°, ` +
        `${off} frames over 1°, worst ${worst.angle.toFixed(2)}° on ${worst.bone} ` +
        `at frame ${worst.frame} ${worst.call}`,
    );
    assert.ok(worst.angle < 0.5, `a bone is ${worst.angle.toFixed(2)}° from the mixer's pose`);
  });
}
