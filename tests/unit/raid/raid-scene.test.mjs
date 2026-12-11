import { heroFx } from '#content/combat/hero-fx/catalog.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { RAID_ELECTRIC_GRID, raidElectricRowZ } from '#game/raid/arena/raid-boss.ts';
import { wagonHeading } from '#game/raid/arena/wagon.ts';
import { RaidMatch } from '#game/raid/raid-match.ts';
import { trainingExhibits } from '#content/raid/training/training-effects.ts';
import { RAID_ARENA_SCENERY } from '#content/raid/arena/scenery.ts';
import { raidArenaModels, raidArenaNodes } from '#presentation/raid/raid-arena-scenery.ts';
import { createRaidPresentation } from '#presentation/raid/raid-presentation.ts';
import { raidWagonModels } from '#presentation/raid/raid-wagon-rig.ts';
import {
  RAID_DECOY_NODE,
  createRaidScene,
  raidHeroModel,
  raidStageSpec,
} from '#presentation/raid/raid-scene.ts';
import {
  composeRotations,
  pitchRotation,
  rollRotation,
  rotatePoint,
  turnOf,
  yawRotation,
} from '#presentation/rendering/turn.ts';

// Model and texture addresses carry a build revision. A test has none.
Object.defineProperty(globalThis, '__MODEL_VERSIONS__', { configurable: true, value: {} });

const clips = ['idle', 'run', 'fall', 'death', 'basic', 'pulse', 'bolt', 'field', 'fury'].map(
  (name) => ({
    name,
    seconds: 1,
  }),
);
const box = { foot: 0, head: 1.9, halfWidth: 0.4, halfDepth: 0.3 };

/** A stage that loads a model when the test lets it, and remembers what it was asked for. */
function stage(source = { url: 'hero.glb', authored: true, loop: 'run' }, extra = {}) {
  const asked = [];
  const pending = [];
  const host = {
    ...extra,
    model: (hero, outfit) => ({ ...source, url: `${hero}-${outfit ?? 'default'}.glb` }),
    prepare(models) {
      asked.push(...models);
      return new Promise((resolve, reject) => pending.push({ models, resolve, reject }));
    },
  };
  return {
    asked,
    scene: createRaidScene(host),
    /** Finish every load asked for so far. `fail` lists model ids that do not load. */
    async load(fail = []) {
      for (const { models, resolve } of pending.splice(0))
        resolve({
          models: Object.fromEntries(
            models
              .filter(({ id }) => !fail.includes(id))
              .map(({ id, edges }) => [
                id,
                { clips, box, ...(edges && { edges: measured(edges) }) },
              ]),
          ),
        });
      await new Promise((done) => setImmediate(done));
    },
  };
}

/** The edges a driver reports for the ones a model asks for: a metre-long weapon on each bone. */
const measured = (edges) =>
  Object.fromEntries(
    edges.map(({ bone }) => [bone, { inner: { x: 0.3, y: 0, z: 0 }, tip: { x: 1, y: 0, z: 0 } }]),
  );

/** Presentation frames of a match, as the raid screen makes them. */
function presenter(match, reducedMotion = false) {
  let frame;
  const presentation = createRaidPresentation(
    (next) => {
      frame = next;
    },
    () => reducedMotion,
  );
  return (subtick = 0, slot = 0, outfits = []) => {
    presentation.render(match, 1 / 60, subtick, slot, outfits);
    return frame;
  };
}

/** The nodes a frame shows besides the course's scenery. */
/** The runners' nodes: every node but the scenery's and the wagon's. */
const actors = (frame) => frame.nodes.filter(({ model }) => !/^raid\.(arena|wagon)\./.test(model));
const kinds = (frame, kind) => frame.draws.filter((draw) => draw.kind === kind);

test('a runner is a stand-in body until its model loads, then a posed node of the hero model', async () => {
  const match = new RaidMatch(['hammer', 'hammer', 'longshot', 'jade']);
  const present = presenter(match);
  const { scene, asked, load } = stage();
  const first = scene.frame(present(), null);
  // Two runners share the hammer model; every hero is asked for once.
  assert.deepEqual(
    asked.map(({ id, instances }) => [id, instances ?? 1]),
    [
      [raidHeroModel('hammer'), 2],
      [raidHeroModel('longshot'), 1],
      [raidHeroModel('jade'), 1],
    ],
  );
  assert.equal(actors(first.frame).length, 0);
  /** Solid shapes other than Jade's ward orb, which floats over her whatever body she has. */
  const bodies = (frame) =>
    kinds(frame, 'shape').filter((draw) => draw.ink.color !== heroFx('jade').wardOrb.color);
  assert.equal(bodies(first.frame).length, 4);
  assert.equal(kinds(first.frame, 'ring').length, 4);
  assert.equal(kinds(first.frame, 'bar').length, 4);
  assert.ok(first.state.combatants.every((mark) => mark.node === undefined && !mark.animated));

  await load();
  match.move(0, 0.5, 0);
  match.step();
  const { frame, state } = scene.frame(present(), null);
  assert.equal(asked.length, 3, 'a held model is not asked for again');
  assert.deepEqual(
    actors(frame).map(({ id, model }) => [id, model]),
    match.combatants.map(({ slot, hero }) => [slot, raidHeroModel(hero)]),
  );
  assert.equal(bodies(frame).length, 0);
  for (const node of actors(frame)) {
    assert.ok(node.pose?.length, 'a loaded runner is posed in its first frame');
    assert.deepEqual(node.position, state.combatants[node.id].position);
    assert.equal(node.yaw, state.combatants[node.id].yaw);
  }
  // The bar of a model with its own size sits over its measured head.
  const [bar] = kinds(frame, 'bar');
  assert.ok(Math.abs(bar.anchor.y - (box.head + 0.26)) < 1e-9);
  assert.equal(state.barHeight(0), box.head + 0.26);
  // The cursor picks a box as tall as the model.
  assert.equal(state.combatants[0].box.head, box.head);
  assert.equal(state.combatants[0].ally, true);
  assert.equal(state.combatants[2].ally, false);
});

test('the local ring, team rings and basic reach are told apart, and an aim replaces the reach', async () => {
  const match = new RaidMatch(['hammer', 'rend', 'longshot', 'jade']);
  const present = presenter(match);
  const { scene, load } = stage();
  scene.frame(present(), null);
  await load();
  const { frame } = scene.frame(present(), null);
  const rings = kinds(frame, 'ring').map((ring) => ring.ink.color);
  assert.equal(new Set(rings).size, 3);
  assert.equal(rings[2], rings[3], 'both rivals share a ring colour');
  assert.notEqual(rings[0], rings[1], 'the local runner is told apart from its ally');
  // The bearing arrows are shaped ribbons; the reach is a plain line.
  const reach = kinds(frame, 'polyline').filter((line) => !line.offsets);
  assert.equal(reach.length, 1);
  const [origin] = reach[0].points;
  assert.deepEqual([origin.x, origin.z], [match.combatants[0].x, match.combatants[0].z]);
  assert.deepEqual(reach[0].points.at(-1), origin);

  const aim = match.previewSkill(0, 1, { x: 1, z: 6 });
  const aimed = scene.frame(present(), aim).frame;
  assert.ok(!aimed.draws.some((draw) => draw.kind === 'polyline' && draw.ink === reach[0].ink));
  assert.ok(kinds(aimed, 'ring').length > 4, 'the landing footprint is drawn');
});

test('the scenery and the wagon are models of the stage, the same for every driver', () => {
  const match = new RaidMatch(['hammer', 'rend', 'longshot', 'jade']);
  const present = presenter(match);
  const full = stage();
  const input = present();
  const own = full.scene.frame(input, null);
  assert.equal(own.frame.statics, undefined);
  assert.deepEqual(raidStageSpec().statics, []);
  assert.deepEqual(raidStageSpec().models, [...raidArenaModels(), ...raidWagonModels()]);
  assert.ok(
    !own.frame.draws.some((draw) => draw.kind === 'label'),
    'a match has no training ground',
  );

  // Every driver draws the same scenery and wagon from the stage's models.
  const plain = stage();
  const scenery = (frame) =>
    frame.nodes.filter(({ model }) => /^raid\.(arena|wagon)\./.test(model));
  const shown = scenery(plain.scene.frame(input, null).frame);
  assert.deepEqual(shown, scenery(own.frame));
  assert.equal(plain.scene.frame(input, null).frame.statics, undefined);
  assert.ok(
    !plain.asked.some(({ id }) => !id.startsWith('raid.hero.')),
    'the wagon loads with the stage',
  );
  const chassis = shown.find(({ model }) => model === 'raid.wagon.chassis');
  assert.ok(chassis && Math.abs(chassis.yaw - wagonHeading(input.roadTick)) < 1e-9);
  for (const { id } of raidWagonModels())
    assert.ok(
      shown.some((node) => node.model === id),
      id,
    );
});

test('a model that fails to load is asked for again with the next match or when it is prepared', async () => {
  const match = new RaidMatch(['hammer', 'rend', 'longshot', 'jade']);
  const { scene, asked, load } = stage();
  const present = presenter(match);
  scene.frame(present(), null);
  await load([raidHeroModel('rend')]);
  const failed = scene.frame(present(), null);
  assert.equal(actors(failed.frame).length, 3);
  assert.equal(failed.state.combatants[1].node, undefined);
  assert.equal(asked.length, 4, 'the same match does not ask again');

  const retry = scene.prepare('rend');
  assert.equal(asked.length, 5);
  await load();
  assert.equal(await retry, true);
  assert.equal(actors(scene.frame(present(), null).frame).length, 4);

  // A change of outfit is another model of the same id.
  scene.frame(present(0, 0, ['gold']), null);
  assert.equal(asked.at(-1).url, 'hammer-gold.glb');
  assert.equal(asked.at(-1).id, raidHeroModel('hammer'));
});

test('a decoy is a second node of its hero with its own bar, and the caster fades as the decoy says', async () => {
  const match = new RaidMatch(['freesia', 'rend', 'longshot', 'jade']);
  const present = presenter(match);
  const { scene, asked, load } = stage();
  scene.frame(present(), null);
  assert.equal(asked[0].instances, 2, 'a hero with a decoy loads a copy for it');
  await load();
  const base = scene.frame(present(), null).frame;
  const input = present();
  const point = { x: 2, z: 5 };
  const decoys = input.decoys.slice();
  decoys[0] = {
    point,
    facing: 0.5,
    poseSeconds: 0.2,
    hp: 30,
    maxHp: 60,
    ally: true,
    casterOpacity: 0.4,
  };
  const { frame } = scene.frame({ ...input, decoys }, null);
  const node = frame.nodes.find(({ id }) => id === RAID_DECOY_NODE);
  assert.deepEqual(
    [node.model, node.position, node.yaw],
    [raidHeroModel('freesia'), { x: 2, y: 0, z: 5 }, 0.5],
  );
  assert.equal(frame.nodes.find(({ id }) => id === 0).opacity, 0.4);
  assert.equal(kinds(frame, 'bar').length, kinds(base, 'bar').length + 1);
  assert.ok(kinds(frame, 'bar').some(({ anchor }) => anchor.x === 2 && anchor.z === 5));
});

test('the haze keeps its distance as the camera pulls back and every frame is a whole snapshot', async () => {
  const match = new RaidMatch(['hof', 'rend', 'longshot', 'jade']);
  const present = presenter(match);
  const { scene, load } = stage();
  scene.frame(present(), null);
  await load();
  const input = present();
  const near = scene.frame({ ...input, fogOffset: 0 }, null).frame.fog;
  const far = scene.frame({ ...input, fogOffset: 3 }, null).frame.fog;
  assert.deepEqual([far.start - near.start, far.end - near.end], [3, 3]);
  // Hof's jet fuel is a gauge of two sprites over the health bar.
  const { frame, state } = scene.frame(input, null);
  assert.equal(kinds(frame, 'sprite').length, 2);
  assert.ok(state.barHeight(0) > state.barHeight(1));
  // The same input twice gives the same poses: nothing is left out for being unchanged.
  const again = scene.frame({ ...input, dt: 0 }, null).frame;
  assert.deepEqual(
    again.nodes.map(({ id, pose }) => [id, pose?.length]),
    frame.nodes.map(({ id, pose }) => [id, pose?.length]),
  );
});

test('a swung weapon leaves a trail draw on the bone of the runner that swings it', async () => {
  const match = new RaidMatch(['hammer', 'rend', 'longshot', 'jade']);
  const present = presenter(match);
  const asked = [];
  let turn = 0;
  const trails = {
    bonePoints(node, bone, points) {
      asked.push([node, bone]);
      // The weapon sweeps round its runner from frame to frame.
      const runner = match.combatants[node];
      return points.map(({ x }) => ({
        x: runner.x + x * Math.cos(turn),
        y: 1,
        z: runner.z + x * Math.sin(turn),
      }));
    },
    enabled: () => true,
  };
  const { scene, load, asked: models } = stage(undefined, { trails });
  scene.frame(present(), null);
  assert.deepEqual(models[0].edges, [{ bone: 'wp_bn', axis: 'x', innerFraction: 0.7 }]);
  await load();
  assert.ok(match.cast(0, 0), 'Hammer swings his Q');
  const drawn = [];
  for (let frame = 0; frame < 12; frame++) {
    match.step();
    turn += 0.4;
    drawn.push(...kinds(scene.frame(present(), null).frame, 'trail'));
  }
  assert.ok(drawn.length > 0);
  assert.ok(asked.every(([node, bone]) => node === 0 && bone === 'wp_bn'));
  assert.ok(drawn.every(({ head }) => head.socket.node === 0 && head.socket.bone === 'wp_bn'));
  // Without a trail host the scene draws none.
  const plain = stage();
  plain.scene.frame(present(), null);
  await plain.load();
  assert.equal(kinds(plain.scene.frame(present(), null).frame, 'trail').length, 0);
});

test('the scenery keeps its road coordinates and the paving stays on the boss grid', () => {
  const { depth } = RAID_ELECTRIC_GRID;
  const { spanLength, sections, pavingRepeat, gateZ } = RAID_ARENA_SCENERY;
  const ids = new Set(raidArenaModels().map(({ id }) => id));
  for (const tick of [0, 3, 250.5]) {
    const origin = raidElectricRowZ(0, tick);
    for (const focus of [-40, 0, 11, 300]) {
      const nodes = raidArenaNodes(focus, tick, tick);
      assert.ok(nodes.every(({ model }) => ids.has(model)));
      assert.equal(new Set(nodes.map(({ id }) => id)).size, nodes.length);
      const of = (name) => nodes.filter(({ model }) => model === `raid.arena.${name}`);
      for (const name of ['rails', 'banks', 'falls']) {
        const starts = of(name).map(({ position }) => position.z);
        assert.equal(starts.length, sections);
        for (const z of starts) {
          const span = (z - origin) / spanLength;
          assert.ok(Math.abs(span - Math.round(span)) < 1e-9, name);
        }
        // The sections cover the road from behind the runners to well ahead of them.
        assert.ok(Math.min(...starts) - spanLength / 2 <= focus);
        assert.ok(Math.max(...starts) + spanLength / 2 >= focus + 2 * spanLength);
      }
      const [paving] = of('causeway');
      const rows = (paving.position.z - origin) / depth;
      assert.ok(Math.abs(rows - Math.round(rows)) < 1e-9, 'the paving stays on the boss grid');
      const ahead = paving.position.z - focus;
      assert.ok(ahead > 3 * pavingRepeat - 1e-9 && ahead <= 4 * pavingRepeat + 1e-9);
      assert.deepEqual(of('joints')[0].position, paving.position);
      assert.equal(of('gate')[0].position.z, focus + gateZ);
    }
  }
  // A section is recycled as a whole: each node keeps its model and only moves.
  const shown = (focus) =>
    raidArenaNodes(focus, 0, 0)
      .map(({ id, model }) => `${id} ${model}`)
      .sort();
  assert.deepEqual(shown(0), shown(spanLength));
  // The falls run as time passes.
  const flow = (tick) => raidArenaNodes(0, 0, tick).find(({ model }) => model.endsWith('falls'));
  assert.notDeepEqual(flow(0).textureOffset, flow(20).textureOffset);
});

test('a turn splits a rotation into the yaw, pitch and roll a node takes', () => {
  const turn = { yaw: 0.7, pitch: -0.4, roll: 0.25 };
  const rotation = composeRotations(
    yawRotation(turn.yaw),
    pitchRotation(turn.pitch),
    rollRotation(turn.roll),
  );
  const back = turnOf(rotation);
  for (const axis of ['yaw', 'pitch', 'roll']) assert.ok(Math.abs(back[axis] - turn[axis]) < 1e-12);
  // +X is right, +Y up and +Z forward: yaw turns forward toward the right, and a positive pitch
  // tips the top of a body forward.
  const near = (actual, expected) =>
    ['x', 'y', 'z'].every((axis) => Math.abs(actual[axis] - expected[axis]) < 1e-12);
  assert.ok(
    near(rotatePoint(yawRotation(Math.PI / 2), { x: 0, y: 0, z: 1 }), { x: 1, y: 0, z: 0 }),
  );
  assert.ok(
    near(rotatePoint(pitchRotation(Math.PI / 2), { x: 0, y: 1, z: 0 }), { x: 0, y: 0, z: 1 }),
  );
  assert.ok(
    near(rotatePoint(rollRotation(Math.PI / 2), { x: 1, y: 0, z: 0 }), { x: 0, y: 1, z: 0 }),
  );
});

test('the training ground shows its dummy and exhibits as draws, and loads no model for the dummy', () => {
  const match = RaidMatch.trainingGround('hammer');
  const { scene, asked } = stage();
  const input = presenter(match)();
  const { frame, state } = scene.frame(input, null);
  const dummy = match.training.dummySlot;
  assert.ok(!asked.some(({ id }) => id === 'raid.hero.' + match.combatants[dummy].hero));
  assert.ok(!actors(frame).some(({ id }) => id === dummy));
  const { x, z } = input.positions[dummy];
  // The dummy stands where the match puts it, with its bar over the hat.
  assert.ok(
    kinds(frame, 'shape').some(
      ({ shape, center }) => shape === 'cylinder' && center.x === x && center.z === z,
    ),
  );
  assert.equal(state.barHeight(dummy), 2.58);
  assert.equal(scene.aimTargets(input)[dummy].box.head, 2.355);
  // Every exhibit stands on the ground as a dummy of its own.
  const feet = kinds(frame, 'shape').filter(({ size }) => size.y === 0.18);
  assert.equal(feet.length, 1 + trainingExhibits.length);
});
