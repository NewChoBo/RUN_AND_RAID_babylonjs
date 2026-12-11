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
import { measureEdges } from '@run-and-raid/engine-driver-babylon/models.ts';
import {
  createWeaponTrails,
  weaponTrailEdges,
} from '#presentation/combat/effects/motion/weapon-trail.ts';
import { ModelMotion } from '../../../src/platform/browser/babylon/actors/model-motion.ts';

const fullTrail = { length: 1, brightness: 1 };

/**
 * A hero model posed by its clips under a moving actor, with the edges and bone points the Babylon
 * driver reports for it.
 */
async function posedHero(t, hero, skin, clips) {
  const engine = new NullEngine();
  t.after(() => engine.dispose());
  const scene = new Scene(engine);
  const actor = new TransformNode('runner', scene);
  actor.position.set(1, 0.4, -3);
  actor.scaling.setAll(0.96);
  actor.rotation.y = 0.6;
  const url = new URL(
    `../../../public/assets/raid/characters/${hero}/models/${hero}-${skin}.glb`,
    import.meta.url,
  );
  const asset = await LoadAssetContainerAsync(new Uint8Array(readFileSync(url)), scene, {
    pluginExtension: '.glb',
    pluginOptions: { gltf: { animationStartMode: 0, skipMaterials: true } },
  });
  asset.addAllToScene();
  asset.meshes[0].parent = actor;
  const body = asset.meshes.find((mesh) => mesh.skeleton);
  const edges = measureEdges(asset.meshes, weaponTrailEdges(hero));
  const bone = (name) => asset.transformNodes.find((node) => node.name === name);
  const at = (name, local) =>
    Vector3.TransformCoordinates(
      new Vector3(local.x, local.y, local.z),
      bone(name).computeWorldMatrix(true),
    );
  const motion = new ModelMotion(asset.animationGroups, clips, clips[0]);
  return {
    actor,
    edges,
    at,
    /** World positions of the skinned vertices as posed now. */
    vertices() {
      body.skeleton.prepare(true);
      const posed = body.getPositionData(true);
      const world = body.computeWorldMatrix(true);
      const points = [];
      for (let i = 0; i < posed.length; i += 3)
        points.push(Vector3.TransformCoordinates(Vector3.FromArray(posed, i), world));
      return points;
    },
    /** Answers bone points from the pose last shown, as the driver does. */
    host: {
      bonePoints: (node, name, points) => (bone(name) ? points.map((p) => at(name, p)) : undefined),
      enabled: () => true,
    },
    pose: (clip, seconds, dt) => motion.once(clip, seconds, dt),
  };
}

const nearest = (vertices, point) =>
  Math.min(...vertices.map((vertex) => Vector3.Distance(vertex, point)));
const vector = ({ x, y, z }) => new Vector3(x, y, z);

test('each trail reaches the equipped, animated blade and lies on where it was swung', async (t) => {
  for (const [hero, skin, skill, clip] of [
    ['rildin', 'default', 0, 'pulse'],
    ['rildin', 'rugged', 0, 'pulse'],
    ['kali', 'nurse', 0, 'pulse'],
    ['swift', 'default', 1, 'bolt'],
    ['kaiken', 'sin', 'basic', 'basic'],
  ]) {
    const model = await posedHero(t, hero, skin, [clip]);
    assert.equal(Object.keys(model.edges).length, hero === 'kali' ? 2 : 1, hero + ' ' + skin);
    const trails = createWeaponTrails(model.host, fullTrail);
    let measured = 0;
    let previous;
    for (let tick = 0; tick <= 20; tick++) {
      const draws = trails(
        [
          {
            node: 0,
            hero,
            edges: model.edges,
            cue: { id: 1, tick: 0, skill },
            origin: model.actor.position,
            empowered: hero === 'rildin' && tick >= 5,
          },
        ],
        tick,
      );
      // The stage poses the frame after it is built.
      model.pose(clip, tick / 30, 1 / 30);
      const vertices = model.vertices();
      for (const draw of draws) {
        if (draw.kind === 'shape') {
          // The empowered blade hangs on the weapon's bone.
          assert.equal(hero, 'rildin');
          assert.deepEqual(draw.socket, { node: 0, bone: 'Bip001 Prop1' });
          continue;
        }
        if (hero === 'rildin' && tick >= 5) assert.equal(draw.ramp.key, 'Unbound Sword');
        // The driver places the head on the bone as posed in this frame: it touches the blade.
        const head = model.at(draw.head.socket.bone, draw.head.outer);
        assert.ok(nearest(vertices, head) < 0.001, `${hero} head ${nearest(vertices, head)}`);
        // The newest row starts on the blade as the last frame showed it. A painted stroke may
        // open its outer edge past the tip.
        const { inner, outer } = draw.rows[0];
        for (const row of draw.ramp ? [inner] : [inner, outer])
          assert.ok(nearest(previous, vector(row)) < 0.001, `${hero} row`);
        measured++;
      }
      previous = vertices;
    }
    assert.ok(measured > 2, hero + ' motion produced no visible swing');
  }
});

test('Hammer sweeps and Kaiken spins stay on each equipped weapon at any frame rate', async (t) => {
  for (const [hero, skins, motions] of [
    [
      'hammer',
      ['default', 'doomguard', 'royalguard', 'warmachine'],
      [
        ['basic', { id: 2, tick: 0, skill: 'basic' }],
        ['pulse', { id: 3, tick: 0, skill: 0 }],
      ],
    ],
    [
      'kaiken',
      ['default', 'onimusha', 'sin', 'suit'],
      [
        ['fullMoonEnd', { id: 4, tick: 0, skill: 2, phase: 'spin' }],
        ['fury', { remaining: 75, skill: 3 }],
      ],
    ],
  ])
    for (const skin of skins) {
      const model = await posedHero(
        t,
        hero,
        skin,
        motions.map(([clip]) => clip),
      );
      for (const [clip, swing] of motions)
        for (const fps of [30, 60, 120]) {
          const trails = createWeaponTrails(model.host, fullTrail);
          let verified = 0;
          for (let frame = 0; frame < fps / 2; frame++) {
            const seconds = frame / fps;
            model.actor.position.set(1 + seconds, 0.2, -3);
            model.actor.rotation.y = seconds * 0.7;
            const draws = trails(
              [
                {
                  node: 0,
                  hero,
                  edges: model.edges,
                  cue: swing,
                  origin: model.actor.position.clone(),
                  empowered: false,
                },
              ],
              seconds * 30,
            );
            model.pose(clip, seconds, 1 / fps);
            if (!draws.length) continue;
            const vertices = model.vertices();
            for (const local of [draws[0].head.inner, draws[0].head.outer]) {
              const point = model.at(draws[0].head.socket.bone, local);
              assert.ok(nearest(vertices, point) < 0.001, `${hero} ${skin} ${clip} ${fps}fps`);
            }
            verified++;
          }
          assert.ok(verified >= 2, `${hero} ${skin} ${clip} ${fps}fps missing stroke`);
        }
    }
});

test('the twin Shadow Strike blades wait for the swing and are gone before the return animation', async (t) => {
  const model = await posedHero(t, 'kali', 'default', ['pulse']);
  for (const fps of [30, 60, 120]) {
    const trails = createWeaponTrails(model.host, fullTrail);
    const cue = { id: fps, tick: 100, skill: 0 };
    const visible = new Map();
    for (let frame = 0; frame <= fps * 0.8; frame++) {
      const age = (frame * 30) / fps;
      const draws = trails(
        [
          {
            node: 0,
            hero: 'kali',
            edges: model.edges,
            cue,
            origin: { x: 0, y: 0, z: 0 },
            empowered: false,
          },
        ],
        100 + age,
      );
      model.pose('pulse', age / 30, 1 / fps);
      if (age <= 6 || age >= 16) assert.deepEqual(draws, [], `${fps}fps at ${age}`);
      for (const draw of draws) {
        assert.equal(draw.ramp.key, 'Shadow Strike');
        const bone = draw.head.socket.bone;
        visible.set(bone, (visible.get(bone) ?? 0) + 1);
      }
    }
    assert.equal(visible.size, 2);
    for (const count of visible.values()) assert.ok(count > fps / 8, `${fps}fps ${count}`);
  }
});
