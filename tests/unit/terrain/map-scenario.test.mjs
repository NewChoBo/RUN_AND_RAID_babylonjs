import assert from 'node:assert/strict';
import test from 'node:test';
import { MapScenarioRun } from '#game/session/map-scenario.ts';
import { initialLibrary, newEditorMap, readLibrary } from '#content/terrain/map-project.ts';
import { editorStage } from '#presentation/terrain/editor-scene.ts';
import { survivalCameraPose } from '#presentation/survivors/survival-camera.ts';

const point = { x: 0, z: 0 };
const events = [
  { id: 'brief', when: { kind: 'start' }, action: { kind: 'message', text: 'Reach the gate' } },
  {
    id: 'gate',
    when: { kind: 'region', x: 4, z: 0, radius: 1 },
    action: { kind: 'score', points: 2 },
  },
  { id: 'time', when: { kind: 'elapsed', seconds: 2 }, action: { kind: 'score', points: 1 } },
];
test('authored conditions run once per trial and resolve the goal before the deadline', () => {
  const scenario = { target: 3, limit: 2, events };
  const run = new MapScenarioRun(scenario, 30);
  run.step(0, point);
  assert.equal(run.message, 'Reach the gate');
  run.step(58, { x: 3, z: 0 });
  run.step(59, { x: 4, z: 0 });
  assert.equal(run.score, 2);
  run.step(60, point);
  assert.equal(run.outcome, 'win');
  const retry = new MapScenarioRun(scenario, 30);
  retry.step(60, point);
  assert.equal(retry.outcome, 'lose');
  retry.step(61, { x: 4, z: 0 });
  assert.equal(retry.score, 1);
});

test('scripted conditions share the authored score, fire once per run and stop at victory', () => {
  const authored = { id: 'opening', when: { kind: 'start' }, action: { kind: 'score', points: 1 } };
  const gate = { id: 'gate', hp: 60, maxHp: 60 };
  const battle = { objects: [gate] };
  const script = {
    id: 'weakened',
    when: ({ battle }) => battle.objects[0].hp <= 30,
    action: { kind: 'score', points: 1 },
  };
  const scenario = { target: 3, limit: 0, events: [authored] };
  const run = new MapScenarioRun(scenario, 30, [script]);
  run.step(0, point, battle);
  assert.equal(run.score, 1);
  gate.hp = 30;
  run.step(1, point, battle);
  run.step(2, point, battle);
  assert.equal(run.score, 2);
  const retry = new MapScenarioRun({ ...scenario, target: 2 }, 30, [
    script,
    { id: 'late', when: () => true, action: { kind: 'lose' } },
  ]);
  retry.step(0, point, battle);
  assert.equal(retry.outcome, 'win');
});

test('local maps preserve old geometry, independent settings and validated event order', () => {
  const original = initialLibrary('Courtyard', JSON.stringify({ version: 1, pieces: [] }));
  assert.deepEqual(original.maps[0].pieces, []);
  const other = { ...newEditorMap('second', 'Gate'), scenario: { target: 7, limit: 60, events } };
  const library = { ...original, active: other.id, maps: [...original.maps, other] };
  const read = (value) => readLibrary(JSON.stringify(value));
  assert.deepEqual(read(library), library);
  assert.equal(read({ ...library, active: 'unknown' }), undefined);
  assert.equal(
    read({
      ...library,
      maps: [{ ...other, scenario: { ...other.scenario, events: [events[1], events[1]] } }],
    }),
    undefined,
  );
});

test('editor overview matches the playable quarter camera and frames the courtyard on narrow and wide screens', () => {
  const pose = survivalCameraPose(point, 0);
  const { camera, size } = editorStage;
  const dir = ['x', 'y', 'z'].map((k) => camera.eye[k] - camera.look[k]);
  assert.deepEqual(
    dir.map((n, i) => n / [pose.eye.x, pose.eye.y, pose.eye.z][i]),
    [3, 3, 3],
  );
  const [dx, dy, dz] = dir,
    h = Math.hypot(dx, dz),
    l = Math.hypot(...dir);
  for (const aspect of [0.55, 1, 2.35]) {
    const { halfWidth, halfHeight } = editorStage.frustum(aspect);
    for (const x of [-size.x / 2, size.x / 2])
      for (const z of [-size.z / 2, size.z / 2])
        for (const y of [0, 2.8]) {
          assert.ok(Math.abs((x * dz - z * dx) / h) < halfWidth);
          assert.ok(
            Math.abs(((y - camera.look.y) * h) / l - ((x * dx + z * dz) * dy) / (l * h)) <
              halfHeight,
          );
        }
  }
});
