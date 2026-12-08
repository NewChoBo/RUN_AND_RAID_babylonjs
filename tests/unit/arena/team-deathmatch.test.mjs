import assert from 'node:assert/strict';
import test from 'node:test';
import { teamDeathmatchSeats, Deathmatch } from '#game/arena/deathmatch.ts';
import { idleFieldInput } from '#game/arena/arena-session.ts';
test('both seats use their own hero and resolve manual attacks in the same tick', () => {
  const game = new Deathmatch(teamDeathmatchSeats(['hammer', 'longshot']));
  assert.equal(game.players[1].hero, 'longshot');
  for (let i = 0; i < 45; i++) game.step([idleFieldInput(), idleFieldInput()]);
  assert.equal(game.match.actions.length, 0);
  Object.assign(game.match.runners[1], { x: 0, z: -2.4 });
  const fire = (facing) => ({ ...idleFieldInput(), facing, directBasic: { facing, slope: 0 } });
  game.step([fire(0), fire(Math.PI)]);
  assert.deepEqual(
    game.match.actions.filter((x) => x.skill === 'basic').map((x) => x.slot),
    [0, 1],
  );
  for (let i = 0; i < 30; i++) game.step([idleFieldInput(), idleFieldInput()]);
  for (const r of game.match.runners) assert.ok(r.hp < r.stats.hp);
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
  assert.ok(game.match.runners[1].hp > 0);
});
