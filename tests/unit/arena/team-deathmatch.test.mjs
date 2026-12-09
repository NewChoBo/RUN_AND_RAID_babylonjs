import assert from 'node:assert/strict';
import test from 'node:test';
import { teamDeathmatchSeats, Deathmatch } from '#game/arena/deathmatch.ts';
import { idleFieldInput } from '#game/arena/arena-session.ts';
test('both seats use their own hero and resolve manual attacks in the same tick', () => {
  const game = new Deathmatch(teamDeathmatchSeats(['hammer', 'longshot']));
  assert.equal(game.players[1].hero, 'longshot');
  for (let i = 0; i < 45; i++) game.step([idleFieldInput(), idleFieldInput()]);
  assert.equal(game.match.actions.length, 0);
  Object.assign(game.match.combatants[1], { x: 0, z: -2.4 });
  const fire = (facing) => ({ ...idleFieldInput(), facing, directBasic: { facing, slope: 0 } });
  game.step([fire(0), fire(Math.PI)]);
  assert.deepEqual(
    game.match.actions.filter((x) => x.skill === 'basic').map((x) => x.slot),
    [0, 1],
  );
  for (let i = 0; i < 30; i++) game.step([idleFieldInput(), idleFieldInput()]);
  for (const r of game.match.combatants) assert.ok(r.hp < r.stats.hp);
});
test('a same-tick trade counts both teams before declaring a result and does not score twice', () => {
  const game = new Deathmatch(teamDeathmatchSeats(['hammer', 'longshot']), {
    scoreLimit: 1,
    timeLimitTicks: 120,
  });
  for (const [from, target] of [
    [0, 1],
    [1, 0],
  ])
    game.match.enqueueHit({ from, target, amount: 9999 });
  game.step([idleFieldInput(), idleFieldInput()]);
  assert.deepEqual([...game.scores.values()], [1, 1]);
  assert.equal(game.match.result?.winner, 'draw');
  game.step([]);
  assert.equal(game.match.tick, 1);
});
test('timeout is final and an environmental knockout gives neither team a point', () => {
  const game = new Deathmatch(teamDeathmatchSeats(['longshot', 'hammer']), {
    scoreLimit: 3,
    timeLimitTicks: 75,
  });
  game.match.strikeFromArena(1, 9999);
  for (let i = 0; i < 80; i++) game.step([]);
  assert.deepEqual([...game.scores.values()], [0, 0]);
  assert.equal(game.match.result.winner, 'draw');
  assert.equal(game.match.tick, 75);
  assert.ok(game.match.combatants[1].hp > 0);
});

test('duplicate heroes keep separate K/D/A through assists, environmental deaths and respawns', () => {
  const game = new Deathmatch(teamDeathmatchSeats(Array(4).fill('longshot')));
  const records = () => game.readStandings().map((p) => [p.kills, p.deaths, p.assists]);
  const hit = (from, target, amount) => game.match.enqueueHit({ from, target, amount });
  const initial = game.readStandings();
  hit(0, 1, 5);
  hit(0, 1, 5);
  hit(2, 1, 9999);
  game.step([]);
  assert.deepEqual(records(), [
    [0, 0, 1],
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, 0],
  ]);
  assert.deepEqual([...game.scores.values()], [1, 0]);
  assert.equal(initial[0].assists, 0);
  assert.deepEqual(
    initial.map((p) => p.slot),
    [0, 1, 2, 3],
  );
  hit(0, 3, 5);
  for (let i = 0; i < game.match.tickRate * 5 + 2; i++) game.step([]);
  hit(2, 3, 9999);
  game.match.strikeFromArena(1, 9999);
  game.step([]);
  assert.deepEqual(records(), [
    [0, 0, 1],
    [0, 2, 0],
    [2, 0, 0],
    [0, 1, 0],
  ]);
  assert.deepEqual([...game.scores.values()], [2, 0]);
});
