import assert from 'node:assert/strict';
import test from 'node:test';
import { courtyard } from '#content/terrain/courtyard.ts';
import { BattleRoyale } from '#game/arena/battle-royale.ts';
import { freeForAll } from '#game/arena/arena-match.ts';

const entrants = [0, 1, 2, 3].map((x) => ({ hero: 'longshot', facing: 0, spawn: { x, z: 0 } }));
const zone = {
  center: { x: 0, z: 0 },
  initialRadius: 4,
  finalRadius: 1,
  waitTicks: 30,
  shrinkTicks: 60,
  damagePerSecond: 9999,
};
test('the zone waits, shrinks in match ticks and can eliminate the last opposing squad', () => {
  const game = new BattleRoyale(
    entrants.map((p, i) => ({ ...p, team: [7, 7, 9, 11][i] })),
    courtyard,
    zone,
  );
  assert.equal(game.safeRadius(0), 4);
  assert.equal(game.safeRadius(30), 4);
  assert.equal(game.safeRadius(60), 2.5);
  assert.equal(game.safeRadius(90), 1);
  for (let i = 0; i < 89; i++) game.step([]);
  assert.equal(game.match.result, null);
  assert.equal(game.match.combatants[3].hp, 0);
  game.step([]);
  assert.equal(game.match.combatants[1].hp, game.match.combatants[1].stats.hp);
  assert.deepEqual(game.match.result, { reason: 'last-standing', winner: 7 });
});
test('eliminated solo players stay out and simultaneous final eliminations draw', () => {
  const game = new BattleRoyale(freeForAll(entrants.slice(0, 3)), courtyard, {
    ...zone,
    waitTicks: 999,
  });
  game.match.strikeFromArena(0, 9999);
  for (let i = 0; i < 120; i++) game.step([]);
  assert.equal(game.match.combatants[0].hp, 0);
  assert.ok(game.match.combatants[0].respawn);
  game.match.strikeFromArena(1, 9999);
  game.match.strikeFromArena(2, 9999);
  game.step([]);
  assert.equal(game.match.result.winner, 'draw');
});
