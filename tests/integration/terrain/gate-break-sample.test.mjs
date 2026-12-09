import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { URL } from 'node:url';
import { draftFieldMap } from '#content/terrain/map-draft.ts';
import { readLibrary } from '#content/terrain/map-project.ts';
import { MapScenarioRun } from '#game/session/map-scenario.ts';
import { HeroPractice } from '#game/survivors/hero-practice.ts';

test('the saved gate map opens in the editor format and wins when the gate collision clears', () => {
  const raw = readFileSync(
    new URL('../../../examples/maps/gate-break.json', import.meta.url),
    'utf8',
  );
  const library = readLibrary(raw);
  assert.deepEqual(library, JSON.parse(raw));
  const map = library.maps.find((m) => m.id === library.active);
  assert.equal(map.view, 'quarter');
  const field = draftFieldMap(map.pieces, map.scenario);
  const practice = new HeroPractice('longshot', 'practice', 1, field, 'direct');
  const run = new MapScenarioRun(map.scenario, practice.tickRate);
  const from = { x: 0, y: 1, z: -3 },
    to = { x: 0, y: 1, z: 5 };
  assert.ok(practice.terrain.rayBlocked(from, to));
  while (!run.outcome && practice.tick < 600) {
    practice.step({
      move: { x: 0, z: 0 },
      jump: false,
      auto: false,
      shoot: false,
      directBasic: { facing: 0, slope: 0 },
    });
    run.step(practice.tick, practice.position, practice.mapBattleState);
  }
  assert.equal(run.outcome, 'win');
  assert.deepEqual([...practice.mapBattleState.destroyed], ['north-gate']);
  assert.equal(practice.terrain.rayBlocked(from, to), false);
});
