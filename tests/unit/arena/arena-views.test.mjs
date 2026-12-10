import assert from 'node:assert/strict';
import test from 'node:test';
import { perspectiveViewport } from '@run-and-raid/engine-core/runtime/viewport.ts';
import { frameNodeCandidates } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import { Deathmatch, teamDeathmatchSeats } from '#game/arena/deathmatch.ts';
import { idleFieldInput } from '#game/arena/arena-session.ts';
import { arenaLens, arenaStageSpec, createArenaScene } from '#presentation/combat/arena-scene.ts';
import { createArenaAim } from '#presentation/combat/aim/arena-aim.ts';
import { createThirdPersonCamera } from '#presentation/third-person/camera.ts';
import { practiceCameraPose } from '#presentation/field/practice-camera.ts';

const rect = { left: 20, top: 40, width: 900, height: 600 };
const box = { halfWidth: 0.4, halfDepth: 0.35, foot: 0, head: 1.8 };
const report = { models: { longshot: { box } } };
const target = { x: 0, y: 1, z: 4 };

test('first-person and third-person centre aim and quarter-view cursor aim resolve the same duel', () => {
  const thirdPerson = createThirdPersonCamera();
  const level = thirdPerson({ yaw: 0, pitch: 0 }).camera({ x: 0, z: -4 }, box.head, 0);
  const shoulder = level.eye.x;
  const depth = target.z + 4;
  const thirdYaw = -Math.asin(shoulder / depth);
  const thirdPitch = Math.atan2(target.y - level.eye.y, Math.sqrt(depth ** 2 - shoulder ** 2));
  const looks = {
    first: () => ({
      hideLocalBody: true,
      camera: (p, height, feet) => ({
        eye: { ...p, y: feet + height },
        look: target,
      }),
    }),
    third: () => thirdPerson({ yaw: thirdYaw, pitch: thirdPitch }),
    quarter: () => ({ camera: practiceCameraPose }),
  };
  const results = [];
  const eyes = [];
  for (const [view, look] of Object.entries(looks)) {
    const game = new Deathmatch(teamDeathmatchSeats(['longshot', 'longshot']), {
      scoreLimit: 1,
      timeLimitTicks: 1800,
    });
    const local = game.players[0];
    const scene = createArenaScene(game, 0, report, look);
    const frame = scene(
      { position: local.position, height: 0, delta: { x: 0, z: 0 }, seconds: 0, dt: 0, subtick: 0 },
      false,
    );
    const viewport = perspectiveViewport(
      () => frame.camera,
      arenaLens,
      () => rect,
    );
    eyes.push(frame.camera.eye);
    assert.equal(frame.nodes[0].visible, view !== 'first');
    assert.equal(frame.draws.filter((d) => d.kind === 'bar').length, view === 'first' ? 1 : 2);
    const stage = { frame, viewport, nodeCandidates: () => frameNodeCandidates(frame, () => box) };
    const field = createArenaAim(stage, () => rect, game.terrain, arenaLens.far);
    const caster = { ...local.position, slot: 0 };
    let attack;
    if (view === 'quarter') {
      const cursor = viewport.projectToScreen(target);
      assert.equal(
        field.pickTarget(cursor, 0, (id) => id !== 0),
        1,
      );
      const feet = viewport.projectToScreen({ ...target, y: 0 });
      const { point } = field.placement(feet, caster, 12);
      attack = {
        facing: Math.atan2(point.x - local.position.x, point.z - local.position.z),
        slope: 0,
      };
    } else {
      const aim = field.crosshair(caster, 12);
      assert.equal(aim.target, 1);
      attack = { facing: aim.facing, slope: aim.slope };
    }
    const order = { ...idleFieldInput(), facing: attack.facing, directBasic: attack };
    while (!game.match.result) game.step([order, idleFieldInput()]);
    assert.equal(game.match.result.winner, 0);
    results.push({ tick: game.match.tick, scores: [...game.scores] });
  }
  assert.notDeepEqual(eyes[0], eyes[1]);
  assert.notDeepEqual(eyes[1], eyes[2]);
  assert.deepEqual(results[0], results[1]);
  assert.deepEqual(results[1], results[2]);
});

test('a crowded team loads each distinct hero model once and gives every seat an independent instance', () => {
  const heroes = Array.from({ length: 30 }, (_, i) => (i % 3 ? 'longshot' : 'flare'));
  const game = new Deathmatch(teamDeathmatchSeats(heroes));
  const requests = [];
  const { models } = arenaStageSpec(game, (hero) => {
    requests.push(hero);
    return { url: hero + '.glb', authored: true };
  });
  assert.deepEqual(requests, ['flare', 'longshot']);
  assert.deepEqual(
    models.map((m) => [m.id, m.instances]),
    [
      ['flare', 10],
      ['longshot', 20],
    ],
  );
  const frame = createArenaScene(
    game,
    0,
    report,
    createThirdPersonCamera(),
  )(
    {
      position: game.players[0].position,
      height: 0,
      delta: { x: 0, z: 0 },
      seconds: 0,
      dt: 0,
      subtick: 0,
    },
    false,
  );
  assert.deepEqual(
    frame.nodes.map((n) => n.model),
    heroes,
  );
  assert.equal(new Set(frame.nodes.map((n) => n.id)).size, 30);
});

test('a jump lifts the hero up the screen before the third-person camera follows it up', () => {
  const look = createThirdPersonCamera()({ yaw: 0 });
  const at = { x: 0, z: 0 };
  const ground = look.camera(at, 1.8, 0, undefined, 1 / 60).eye.y;
  // A tenth of a second into a jump that has risen a metre and a half.
  let eye;
  for (let frame = 0; frame < 6; frame++) eye = look.camera(at, 1.8, 1.5, undefined, 1 / 60).eye;
  assert.ok(eye.y - ground < 0.6, `rose ${eye.y - ground}`);
  for (let frame = 0; frame < 120; frame++) eye = look.camera(at, 1.8, 1.5, undefined, 1 / 60).eye;
  assert.ok(Math.abs(eye.y - ground - 1.5) < 0.05, 'it settles on the new height');
});
