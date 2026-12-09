import assert from 'node:assert/strict';
import test from 'node:test';
import { draftFieldMap } from '#content/terrain/map-draft.ts';
import { initialLibrary, readLibrary } from '#content/terrain/map-project.ts';
import { MapScenarioRun } from '#game/session/map-scenario.ts';
import { HeroPractice } from '#game/survivors/hero-practice.ts';
import { buildTerrain } from '#game/terrain/build-terrain.ts';
import { createFlowField } from '#game/terrain/flow-field.ts';

const input = { move: { x: 0, z: 0 }, auto: true, shoot: false, jump: false };
test('a destroyed gate opens the previously disconnected route for subsequent opponents', () => {
  const wall = { kind: 'wall', x: 0, z: 0, halfX: 5, halfZ: 0.5, height: 4 };
  const terrain = buildTerrain(
    {
      id: 'gated',
      sizeX: 10,
      sizeZ: 10,
      cell: 0.5,
      base: 0,
      shapes: [],
      spawn: { x: 0, z: -2 },
      placements: [{ x: 0, z: 0, colliders: [wall] }],
    },
    undefined,
    new Set([0]),
  );
  function routeDistance() {
    const field = createFlowField(terrain, { radius: 0.5 });
    field.retarget({ x: 0, z: 2 });
    return field.distanceAt(0, -2);
  }
  assert.equal(routeDistance(), Infinity);
  terrain.removePlacement(0);
  assert.equal(routeDistance(), 4);
});
function trial(when, action = 'win', pieces = [], hero = 'hammer', controls = 'assisted') {
  const scenario = {
    target: 0,
    limit: 0,
    events: [{ id: 'result', when, action: { kind: action } }],
  };
  const map = draftFieldMap(pieces, scenario);
  const practice = new HeroPractice(hero, 'practice', 1, map, controls);
  const run = new MapScenarioRun(scenario, practice.tickRate);
  const step = (command = input) => {
    practice.step(command);
    run.step(practice.tick, practice.position, practice.mapBattleState);
  };
  return { practice, run, step, scenario };
}
test('five individual kills win across enemy respawns and retry starts at zero', () => {
  const game = trial({ kind: 'kills', count: 5 }, 'win', [], 'longshot');
  while (!game.run.outcome && game.practice.tick < 4500) {
    game.practice.combatant.hp = game.practice.combatant.stats.hp;
    assert.ok(game.practice.mapBattleState.kills < 5);
    game.step();
  }
  assert.equal(game.run.outcome, 'win');
  assert.equal(game.practice.combatant.kills, 5);
  assert.equal(trial({ kind: 'kills', count: 5 }).practice.mapBattleState.kills, 0);
});
test('last survivor requires the living player and eliminates the three real opponents permanently', () => {
  const game = trial({ kind: 'soleSurvivor' });
  game.step();
  assert.equal(game.practice.mapBattleState.participants, 4);
  assert.equal(game.run.outcome, undefined);
  while (!game.run.outcome && game.practice.tick < 1000) game.step();
  assert.equal(game.run.outcome, 'win');
  assert.equal(game.practice.mapBattleState.alive, 1);
  assert.ok(game.practice.match.combatants.slice(1).every((r) => r.respawn > 100000));
  const defeated = trial({ kind: 'soleSurvivor' }, 'win', [], 'longshot');
  defeated.practice.combatant.hp = 1;
  while (!defeated.run.outcome && defeated.practice.tick < 1000)
    defeated.step({ ...input, auto: false });
  assert.equal(defeated.run.outcome, 'lose');
  assert.equal(defeated.practice.mapBattleState.playerAlive, false);
});
test('opponents destroy the chosen instance. Its model slot and collision disappear, its twin stays', () => {
  const first = { id: 'north', asset: 'crate', x: 0, z: 2, scale: 1 },
    twin = { ...first, id: 'west', x: -8 };
  const game = trial({ kind: 'destroyed', object: first.id }, 'lose', [twin, first]);
  const map = game.practice.terrain;
  assert.ok(map.supportAt(0, 2, 10) > 0);
  let damaged = false;
  while (!game.run.outcome && game.practice.tick < 1400) {
    game.step({ ...input, auto: false });
    const hp = game.practice.mapBattleState.objects[0].hp;
    if (hp > 0 && hp < game.practice.mapBattleState.objects[0].maxHp) damaged = true;
  }
  assert.ok(damaged);
  assert.equal(game.run.outcome, 'lose');
  assert.deepEqual([...game.practice.mapBattleState.destroyed], ['north']);
  assert.deepEqual([...game.practice.structures.removedPlacements], [1]);
  assert.equal(map.supportAt(0, 2, 10), 0);
  assert.ok(map.supportAt(-8, 2, 10) > 0);
  assert.equal(game.practice.combatant.kills, 0);
});
test('a direct player shot can destroy an enemy crate. Its destruction never awards a player kill', () => {
  const crate = { id: 'gate', asset: 'crate', x: 0, z: -1, scale: 1.5, side: 'attack' };
  const game = trial({ kind: 'destroyed', object: crate.id }, 'win', [crate], 'longshot', 'direct');
  let killsBeforeDestruction = 0;
  while (!game.run.outcome && game.practice.tick < 1800) {
    game.practice.combatant.hp = game.practice.combatant.stats.hp;
    killsBeforeDestruction = game.practice.combatant.kills;
    game.step({ ...input, directBasic: { facing: 0, slope: 0 } });
  }
  assert.equal(game.run.outcome, 'win');
  assert.equal(game.practice.combatant.kills, killsBeforeDestruction);
  const library = initialLibrary('Castle', null);
  const saved = {
    ...library,
    maps: [{ ...library.maps[0], pieces: [crate], scenario: game.scenario }],
  };
  assert.deepEqual(readLibrary(JSON.stringify(saved)), saved);
});
