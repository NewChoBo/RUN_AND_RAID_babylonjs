import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import test from 'node:test';
import { openStage } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import {
  createRecordingDriver,
  serializableFrame,
} from '@run-and-raid/engine-core/testing/recording-driver.ts';
import { AIM_LANE, aimGuideDraws } from '#presentation/combat/aim-guide.ts';
import { survivalPracticeTarget } from '#content/survivors/field-assets.ts';
import { survivalTerrain, terrainTint } from '#content/survivors/field-terrain.ts';
import { SURVIVAL_FIELD_SIZE } from '#game/survivors/field-movement.ts';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { survivalSkills } from '#game/survivors/practice-session.ts';
import { survivalCameraPose } from '#presentation/survivors/survival-camera.ts';
import {
  createSurvivalScene,
  poseLayers,
  SURVIVAL_COMBAT_FX,
  survivalStageSpec,
} from '#presentation/survivors/survival-scene.ts';

/** The hammer and slime models as a driver reports them. */
const report = {
  models: {
    hero: {
      clips: [
        ['idle', 1.5],
        ['run', 0.8],
        ['walk', 0.8],
        ['jump', 0.8],
        ['fall', 1.1667],
        ['death', 1.1667],
        ['basic', 1],
        ['pulse', 0.8667],
        ['bolt', 0.8333],
        ['field', 2.3333],
        ['fury', 0.8667],
      ].map(([name, seconds]) => ({ name, seconds })),
      box: { foot: 0, head: 2.282, halfWidth: 1.029, halfDepth: 0.7 },
    },
    slime: {
      clips: [
        ['Bite_Front', 0.4],
        ['Death', 0.3667],
        ['HitRecieve', 0.3],
        ['Idle', 2],
        ['Walk', 0.4333],
      ].map(([name, seconds]) => ({ name, seconds })),
      box: { foot: 0, head: 1.1, halfWidth: 0.6, halfDepth: 0.55 },
    },
  },
};
const heroModel = { url: './hammer.glb', outfitId: 'hammer/default', authored: true, loop: 'run' };
const still = (practice) => ({
  position: practice.position,
  delta: { x: 0, z: 0 },
  height: 0,
  seconds: 1.5,
  dt: 1 / 60,
  subtick: 0.5,
  reducedMotion: false,
});
const close = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} != ${expected}`);

test('the survival stage describes the field once for every driver', () => {
  const spec = survivalStageSpec('hammer', 'slime', heroModel);
  assert.deepEqual(JSON.parse(JSON.stringify(spec)), spec, 'the stage must survive JSON');
  assert.deepEqual(
    spec.models.map(({ id, asset, scale }) => ({ id, asset, scale })),
    [
      { id: 'hero', asset: 'hammer', scale: 1 },
      { id: 'slime', asset: 'slime', scale: 0.7 },
    ],
  );
  const [hero] = spec.models;
  assert.deepEqual(hero.aliases, { death: 'fall' });
  assert.deepEqual(hero.finish, {
    key: 'hero',
    params: { hero: 'hammer', outfit: 'hammer/default', authored: true },
  });
  assert.ok(new RegExp(hero.masks.legs.pattern).test('Bip001 L Thigh'));
  assert.ok(!new RegExp(hero.masks.legs.pattern).test('Bip001 Spine'));
  assert.deepEqual(
    survivalStageSpec('hammer', 'slime', { ...heroModel, loop: 'Animation' }).models[0].aliases,
    { death: 'fall', run: 'Animation' },
  );
  assert.deepEqual(
    survivalStageSpec('longshot', 'practice', heroModel).models.map(({ id }) => id),
    ['hero'],
  );

  const [meadow, outside, scrub, stone] = spec.statics;
  const side = survivalTerrain.subdivisions + 1;
  assert.equal(meadow.size, SURVIVAL_FIELD_SIZE);
  assert.equal(meadow.vertexColors.length, side * side * 3);
  // Rows run from -Z to +Z and columns from -X to +X.
  const column = 17;
  const row = 93;
  const x = (column / survivalTerrain.subdivisions - 0.5) * SURVIVAL_FIELD_SIZE;
  const z = (row / survivalTerrain.subdivisions - 0.5) * SURVIVAL_FIELD_SIZE;
  const { blend, shade } = terrainTint(x, z);
  const red = (0x8c / 255 + ((0xb0 - 0x8c) / 255) * blend) * shade;
  close(meadow.vertexColors[(row * side + column) * 3], red, 'vertex red');
  assert.equal(meadow.texture.repeat, SURVIVAL_FIELD_SIZE / survivalTerrain.repeatMetres);
  assert.equal(outside.color, survivalTerrain.edge);
  assert.equal(outside.y, survivalTerrain.outsideY);
  assert.ok(scrub.items.length > 0 && stone.items.length > 0);
  assert.equal(scrub.color, survivalTerrain.edge);
  assert.equal(stone.color, survivalTerrain.stone);

  const { lighting, shadow, background } = spec.environment;
  assert.equal(background, '#212e26');
  assert.equal(lighting.levels.off.rimIntensity, 0);
  close(lighting.levels.weak.sunIntensity, 0.65 + (0.83 - 0.65) * 0.3, 'weak sun');
  assert.deepEqual(
    Object.values(lighting.levels).map(({ toneMapping }) => toneMapping),
    [false, false, true, true],
  );
  assert.deepEqual(shadow.max, { x: SURVIVAL_FIELD_SIZE / 2, y: 8, z: SURVIVAL_FIELD_SIZE / 2 });
});

test('pose layers put the fading take underneath and the stride on the legs', () => {
  const body = { clip: 'basic', seconds: 0.2, loop: false };
  const run = { clip: 'run', seconds: 0.4, loop: true };
  assert.deepEqual(poseLayers({ body }), [{ ...body, weight: 1 }]);
  assert.deepEqual(poseLayers({ body, legs: run }), [
    { ...body, weight: 1 },
    { ...run, weight: 1, mask: 'legs' },
  ]);
  assert.deepEqual(poseLayers({ body, fade: { from: run, weight: 0.25, legs: true } }), [
    { ...run, weight: 1 },
    { ...body, weight: 0.25 },
  ]);
  // The stride carried on under the new take, so the legs skip the fade.
  assert.deepEqual(poseLayers({ body: run, fade: { from: body, weight: 0.25, legs: false } }), [
    { ...body, weight: 1 },
    { ...run, weight: 0.25 },
    { ...run, weight: 1, mask: 'legs' },
  ]);
});

test('one survival frame becomes nodes and draws for every driver', () => {
  const practice = new HeroPractice('hammer', 'slime');
  const scene = createSurvivalScene(practice, report, { custom: [SURVIVAL_COMBAT_FX] });
  const { frame, state } = scene(still(practice));
  assert.deepEqual(frame.camera, survivalCameraPose(practice.position, 2.282));
  assert.deepEqual(
    frame.nodes.map(({ id, model, visible }) => ({ id, model, visible })),
    [
      { id: 0, model: 'hero', visible: true },
      { id: 1, model: 'slime', visible: true },
    ],
  );
  const [hero, slime] = frame.nodes;
  assert.deepEqual(hero.pose, [{ clip: 'idle', seconds: 1.5, loop: true, weight: 1 }]);
  assert.equal(hero.yaw, state.actors[0].yaw);
  assert.equal(typeof slime.yaw, 'number');
  assert.equal(hero.tint, undefined);

  const kinds = frame.draws.map(({ kind }) => kind);
  assert.deepEqual(kinds, ['blob', 'bar', 'blob', 'bar', 'custom']);
  const [heroBar, slimeBar] = frame.draws.filter(({ kind }) => kind === 'bar');
  const runner = practice.combatView.runners[0];
  assert.deepEqual(heroBar, {
    kind: 'bar',
    anchor: { x: practice.position.x, y: 2.282 + 0.31, z: practice.position.z },
    width: 1.48,
    thickness: 0.22,
    hp: runner.hp,
    barrier: 0,
    max: runner.stats.hp,
    ally: true,
    segment: 25,
  });
  assert.equal(slimeBar.ally, false);
  assert.equal(slimeBar.anchor.y, slime.position.y + 1.5);
  const custom = frame.draws.at(-1);
  assert.equal(custom.key, SURVIVAL_COMBAT_FX);
  assert.equal(custom.local.source, practice);
  assert.equal(custom.local.state, state);
  assert.deepEqual(custom.fallback, []);

  // A leap preview adds the cast range, the landing ring and the arc.
  const leap = practice.previewSkill(1, { x: practice.position.x + 3, z: practice.position.z + 4 });
  const aimed = createSurvivalScene(practice, report)({ ...still(practice), aim: leap }).frame;
  const guide = aimed.draws.filter(({ kind }) => kind === 'ring' || kind === 'polyline');
  assert.deepEqual(
    guide.map(({ kind, thickness }) => [kind, thickness !== undefined]),
    [
      ['ring', false],
      ['ring', true],
      ['polyline', false],
    ],
  );
  const arc = guide[2].points;
  assert.equal(arc.length, 25);
  close(arc[0].x, practice.position.x, 'arc start x');
  close(arc.at(-1).x, leap.landingImpact.x, 'arc end x');
  close(arc.at(-1).z, leap.landingImpact.z, 'arc end z');
  assert.ok(arc[12].y > arc[0].y, 'the arc rises');
  assert.deepEqual(aimGuideDraws(leap), aimed.draws.slice(4, -1));
});

test('a direction aim is a lane each driver may fill, with an arrow as its fallback', () => {
  const origin = { x: 1, z: 2 };
  const lane = aimGuideDraws({
    kind: 'direction',
    status: 'ready',
    origin,
    point: { x: 1, z: 7 },
    range: 6,
    radius: 0,
    count: 0,
    flight: { angles: [0], contact: { halfWidth: 0.4 } },
  }).find(({ kind }) => kind === 'custom');
  assert.equal(lane.key, AIM_LANE);
  assert.deepEqual(lane.params, {
    x: 1,
    y: 0.15,
    z: 2,
    yaw: 0,
    length: 6,
    halfWidth: 0.4,
    color: '#82e6ed',
  });
  const [arrow] = lane.fallback;
  assert.equal(arrow.kind, 'polyline');
  assert.deepEqual(arrow.points[1], { x: 1, y: 0.15, z: 8 });
  close(arrow.points[2].x, 1 - 0.27, 'left barb');
  close(arrow.points[4].x, 1 + 0.27, 'right barb');
  close(arrow.points[2].z, 2 + 6 * 0.86, 'barb depth');
});

test('drivers without their own combat effects draw a hit as primitives, and practice targets are shapes', () => {
  const practice = new HeroPractice('hammer', 'practice');
  const plain = createSurvivalScene(practice, report);
  const { frame, state } = plain(still(practice));
  assert.deepEqual(
    frame.nodes.map(({ model }) => model),
    ['hero'],
  );
  const shapes = frame.draws.filter(({ kind }) => kind === 'shape');
  assert.equal(shapes.length, (state.actors.length - 1) * 2);
  assert.deepEqual(frame.draws.at(-1).fallback, []);
  const [stand, face] = shapes;
  const target = state.actors[1];
  assert.equal(stand.shape, 'cylinder');
  assert.equal(stand.center.y, target.position.y + survivalPracticeTarget.stand.height / 2);
  assert.equal(face.shape, 'sphere');
  assert.equal(face.size.z, 1.25 * 0.42);
  assert.equal(face.ink.color, survivalPracticeTarget.face.color);
  // Targets have no bar; every standing actor has a ground mark.
  assert.equal(frame.draws.filter(({ kind }) => kind === 'bar').length, 1);
  assert.equal(frame.draws.filter(({ kind }) => kind === 'blob').length, state.actors.length);

  // Strike the target until the hit shows.
  let struck;
  for (let tick = 0; tick < 90 && !struck; tick++) {
    const enemy = practice.combatView.runners[1];
    practice.step({
      move: { x: 0, z: 0 },
      target: { x: enemy.x, z: enemy.z },
      auto: true,
      shoot: true,
      jump: false,
    });
    const next = plain(still(practice));
    if (next.state.actors.some(({ hit }) => hit)) struck = next;
  }
  assert.ok(struck, 'no hit landed');
  const hitSlot = struck.state.actors.findIndex(({ hit }) => hit);
  const hitFace = struck.frame.draws.filter(({ kind }) => kind === 'shape')[(hitSlot - 1) * 2 + 1];
  assert.equal(hitFace.ink.color, survivalPracticeTarget.face.hitColor);
  // The hit is no tint on a model: it arrives as fragments any driver can draw.
  assert.ok(struck.frame.nodes.every(({ tint }) => tint === undefined));
  const effects = struck.frame.draws.at(-1);
  assert.equal(effects.key, SURVIVAL_COMBAT_FX);
  const fragments = effects.fallback.filter(({ shape }) => shape === 'octahedron');
  assert.ok(fragments.length > 0, 'the hit drew no fragments');
  for (const { surface, center, size, pitch } of fragments) {
    assert.equal(surface, 'flat');
    assert.ok(center.y > 0 && size.y > 0 && Number.isFinite(pitch));
  }
  // An engine that draws the combat itself is sent no primitives for it.
  const own = createSurvivalScene(practice, report, { custom: [SURVIVAL_COMBAT_FX] });
  assert.deepEqual(own(still(practice)).frame.draws.at(-1).fallback, []);
});

/** The capture tool's session: stand, run, then aim and cast each skill. */
function scriptedFrames() {
  const practice = new HeroPractice('hammer', 'slime');
  const samples = {};
  const preview = (skill) => {
    const runners = practice.combatView.runners;
    const enemy = runners.find((runner) => runner.team !== runners[0].team && !runner.respawn);
    return practice.previewSkill(skill, enemy ? { x: enemy.x, z: enemy.z } : null, enemy?.slot);
  };
  const timeline = [
    { ticks: 60, shot: 'idle' },
    { ticks: 30, move: true, shot: 'run' },
    ...['q', 'w', 'e', 'r'].flatMap((key, skill) => [
      { ticks: 6, aim: skill, shot: `${key}-aim` },
      { ticks: 5, cast: skill, shot: `${key}-early` },
      { ticks: 8, shot: `${key}-late` },
      { ticks: 17 },
    ]),
  ];
  return { practice, timeline, preview, samples };
}

test('the survival scene matches its reference frames through a recording driver', async () => {
  const { practice, timeline, preview, samples } = scriptedFrames();
  const { driver, recording } = createRecordingDriver(report);
  const spec = survivalStageSpec('hammer', 'slime', heroModel);
  const session = await openStage(driver, null, spec, {}, new AbortController().signal, () => ({
    left: 0,
    top: 0,
    width: 1280,
    height: 720,
  }));
  // The recording driver has no combat effects of its own, so they arrive as primitives.
  const scene = createSurvivalScene(practice, session.report, session.capabilities);
  let seconds = 0;
  let aim = null;
  for (const { ticks, shot, move, aim: aimed, cast } of timeline) {
    for (let step = 0; step < ticks; step++) {
      const previous = practice.position;
      const height = practice.height;
      let queued;
      if (cast !== undefined && step === 0) {
        const { point, target } = preview(cast);
        aim = null;
        queued = {
          skill: survivalSkills[cast],
          target: point ?? undefined,
          skillTarget: typeof target === 'number' ? target : undefined,
        };
      }
      practice.step({
        move: move ? { x: 0.8, z: 0.6 } : { x: 0, z: 0 },
        auto: true,
        shoot: false,
        jump: false,
        ...queued,
      });
      if (aimed !== undefined) aim = preview(aimed);
      seconds += 1 / practice.tickRate;
      const { x, z } = practice.position;
      session.present(
        scene({
          position: previous,
          delta: { x: x - previous.x, z: z - previous.z },
          height,
          seconds,
          dt: 1 / practice.tickRate,
          subtick: 0,
          aim,
          reducedMotion: false,
        }).frame,
      );
    }
    if (shot) samples[shot] = serializableFrame(recording.frames.at(-1));
  }
  assert.equal(recording.specs[0], spec);
  assert.equal(Object.keys(samples).length, 14);
  // Every frame crosses a bridge as it is, apart from the same-process handle.
  for (const frame of recording.frames) {
    const plain = serializableFrame(frame, 12);
    assert.deepEqual(JSON.parse(JSON.stringify(plain)), plain);
    assert.ok(frame.nodes.every(({ yaw }) => Number.isFinite(yaw)));
  }

  const fixture = new URL('../fixtures/survival-scene-frames.json', import.meta.url);
  if (process.env.UPDATE_FIXTURES || !existsSync(fixture))
    writeFileSync(fixture, JSON.stringify(samples, null, 1) + '\n');
  assert.deepEqual(samples, JSON.parse(readFileSync(fixture, 'utf8')));
});
